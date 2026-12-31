// Ecossistema: automações (21 eventos + caixa de saída demonstrativa), integrações (Serpro/Senatran, Mercatta, n8n) e Portal do Cliente com JWT e expiração/revogação
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const prisma = require('../../db');
const { badRequest, notFound, unauthorized, forbidden } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { encrypt, sha256 } = require('../../lib/crypto');
const { hasModule } = require('../../services/modules');
const { assertDemoAllowed, isDemoEnvironment } = require('../lib/demoGuard');
const { AUTOMATION_EVENTS, INTEGRATION_PROVIDERS } = require('../constants');
const { recordMileage } = require('./fleet');

const onlyDigits = (v) => String(v || '').replace(/\D/g, '');
const maskName = (name) => {
  const parts = String(name || 'Cliente').trim().split(/\s+/);
  return parts.map((p, i) => (i === 0 ? p : `${p[0]}***`)).join(' ');
};
const maskDocHint = (doc) => {
  const d = onlyDigits(doc);
  if (!d) return null;
  return `••••${d.slice(-4)}`;
};

// ── Automações & Caixa de Saída Demonstrativa ──
async function ensureAutomationRules(companyId) {
  for (const ev of AUTOMATION_EVENTS) {
    await prisma.rentAutomationRule.upsert({
      where: { company_id_evento: { company_id: companyId, evento: ev.evento } },
      create: { company_id: companyId, ...ev },
      update: {},
    });
  }
}

async function listAutomations(ctx) {
  await ensureAutomationRules(ctx.companyId);
  return prisma.rentAutomationRule.findMany({
    where: { company_id: ctx.companyId },
    orderBy: { nome: 'asc' },
  });
}

async function updateAutomation(ctx, evento, data) {
  await ensureAutomationRules(ctx.companyId);
  const cur = await prisma.rentAutomationRule.findUnique({
    where: { company_id_evento: { company_id: ctx.companyId, evento } },
  });
  if (!cur) throw notFound('Regra de automação');
  const patch = {};
  for (const f of ['canal', 'ativo', 'horario_envio', 'destinatario', 'template']) {
    if (data[f] !== undefined) patch[f] = data[f];
  }
  if (data.antecedencia_horas !== undefined) patch.antecedencia_horas = Number(data.antecedencia_horas || 0);
  const upd = await prisma.rentAutomationRule.update({ where: { id: cur.id }, data: patch });
  await audit(ctx, 'update', 'automacao_locadora', cur.id, `Automação ${evento} atualizada (${upd.ativo ? 'ativa' : 'inativa'})`);
  return upd;
}

function renderTemplate(tpl, vars = {}) {
  let out = tpl || '';
  for (const [k, v] of Object.entries(vars)) out = out.split(`{{${k}}}`).join(String(v ?? ''));
  return out;
}

async function triggerAutomationDemo(ctx, evento, { destinatario_contato, entidade_tipo, entidade_id, vars = {}, idempotency_key } = {}) {
  assertDemoAllowed('Simulação de disparo na caixa de saída');
  if (!(await hasModule(ctx.companyId, 'LOCADORA_VEICULOS'))) {
    return { disparado: false, motivo: 'Módulo desativado nesta empresa — automações suspensas' };
  }
  await ensureAutomationRules(ctx.companyId);
  const rule = await prisma.rentAutomationRule.findUnique({
    where: { company_id_evento: { company_id: ctx.companyId, evento } },
  });
  if (!rule) throw notFound('Evento de automação');
  if (!rule.ativo) return { disparado: false, motivo: 'Automação desativada para esta empresa' };

  const key = idempotency_key || `${ctx.companyId}:${evento}:${entidade_id || 'TESTE'}:${Date.now()}`;
  const dup = await prisma.rentOutboxMessage.findUnique({ where: { idempotency_key: key } });
  if (dup) return { disparado: false, duplicada: true, message: dup };

  const conteudo = renderTemplate(rule.template, {
    cliente_nome: vars.cliente_nome || 'Cliente Demonstração',
    codigo: vars.codigo || 'LOC-0001',
    veiculo: vars.veiculo || 'VW T-Cross Highline',
    placa: vars.placa || 'MER1A23',
    data_retirada: vars.data_retirada || new Date().toLocaleDateString('pt-BR'),
    data_fim: vars.data_fim || new Date(Date.now() + 7 * 86400000).toLocaleDateString('pt-BR'),
    filial_retirada: vars.filial_retirada || 'Matriz Paulista',
    filial_devolucao: vars.filial_devolucao || 'Matriz Paulista',
    valor: vars.valor || 'R$ 1.250,00',
    valor_caucao: vars.valor_caucao || 'R$ 1.500,00',
    vencimento: vars.vencimento || new Date().toLocaleDateString('pt-BR'),
    km_saida: vars.km_saida || '18.400',
    auto_infracao: vars.auto_infracao || 'AIT-2026-991',
    prazo: vars.prazo || '15 dias',
    portal_url: vars.portal_url || 'http://localhost:5173/portal-locacao/demo',
    empresa: vars.empresa || 'Mercatta Drive Locadora',
    ...vars,
  });

  // Em ambiente local NUNCA dispara para WhatsApp/e-mail real; grava na caixa de saída demonstrativa
  const msg = await prisma.rentOutboxMessage.create({
    data: {
      company_id: ctx.companyId,
      evento,
      canal: rule.canal,
      destinatario: destinatario_contato || `${rule.destinatario} (demonstrativo local)`,
      assunto: `[SIMULAÇÃO LOCAL] ${rule.nome}`,
      conteudo,
      idempotency_key: key,
      status: 'SIMULADO_LOCAL',
      modo: 'DEMONSTRATIVO_LOCAL',
      entidade_tipo: entidade_tipo || 'SIMULACAO',
      entidade_id: entidade_id || null,
    },
  });
  return { disparado: true, modo: msg.modo, message: msg };
}

async function listOutbox(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.evento) where.evento = q.evento;
  if (q.canal) where.canal = q.canal;
  return prisma.rentOutboxMessage.findMany({
    where,
    orderBy: { created_date: 'desc' },
    take: 200,
  });
}

// ── Integrações & Serpro / Senatran ──
async function listIntegrations(ctx) {
  const existing = await prisma.rentIntegrationConfig.findMany({ where: { company_id: ctx.companyId } });
  const byProv = new Map(existing.map((e) => [e.provedor, e]));
  return INTEGRATION_PROVIDERS.map((p) => {
    const rec = byProv.get(p.provedor);
    return {
      provedor: p.provedor,
      nome: p.nome,
      categoria: p.categoria,
      ambiente: rec?.ambiente || 'HOMOLOGACAO',
      ativo: !!rec?.ativo,
      credenciais_configuradas: !!rec?.credenciais_cripto,
      certificado_info: rec?.certificado_info || null,
      config_extra: rec?.config_extra || null,
      ultima_sincronizacao: rec?.ultima_sincronizacao || null,
      consumo_mes: rec?.consumo_mes || 0,
      modo_execucao: rec?.credenciais_cripto && rec?.ativo ? 'CONFIGURADO_AGUARDANDO_API_OFICIAL' : 'DEMONSTRATIVO_LOCAL',
    };
  });
}

async function saveIntegration(ctx, provedor, { ambiente, ativo, credenciais, certificado_info, config_extra } = {}) {
  if (!INTEGRATION_PROVIDERS.some((p) => p.provedor === provedor)) throw notFound('Provedor de integração');
  const existing = await prisma.rentIntegrationConfig.findUnique({
    where: { company_id_provedor: { company_id: ctx.companyId, provedor } },
  });
  const encCred = credenciais ? encrypt(JSON.stringify(credenciais)) : existing?.credenciais_cripto || null;

  const saved = await prisma.rentIntegrationConfig.upsert({
    where: { company_id_provedor: { company_id: ctx.companyId, provedor } },
    create: {
      company_id: ctx.companyId,
      provedor,
      ambiente: ambiente || 'HOMOLOGACAO',
      ativo: !!ativo,
      credenciais_cripto: encCred,
      certificado_info: certificado_info || null,
      config_extra: config_extra || null,
    },
    update: {
      ...(ambiente !== undefined && { ambiente }),
      ...(ativo !== undefined && { ativo: !!ativo }),
      ...(credenciais && { credenciais_cripto: encCred }),
      ...(certificado_info !== undefined && { certificado_info }),
      ...(config_extra !== undefined && { config_extra }),
    },
  });
  await audit(ctx, 'update', 'integracao', saved.id, `Conector ${provedor} atualizado (${saved.ambiente})`);
  return { ...saved, credenciais_cripto: undefined, credenciais_configuradas: !!saved.credenciais_cripto };
}

async function runDemoIntegrationSync(ctx, provedor, { tipo_consulta = 'VEICULOS_E_INFRACOES', placa, renavam } = {}) {
  assertDemoAllowed(`Sincronização demonstrativa (${provedor})`);
  if (!INTEGRATION_PROVIDERS.some((p) => p.provedor === provedor)) throw notFound('Provedor');

  const log = await prisma.rentIntegrationLog.create({
    data: {
      company_id: ctx.companyId,
      provedor,
      acao: tipo_consulta,
      status: 'DEMONSTRATIVO',
      detalhes: {
        modo: 'DEMONSTRATIVO_LOCAL',
        aviso: 'Nenhuma consulta governamental ou API externa real foi executada. A integração real depende de contratação, certificado digital e documentação oficial.',
        parametros: { placa: placa || null, renavam: renavam || null },
        exemplo_retorno: provedor === 'SERPRO' || provedor === 'SENATRAN'
          ? { renavam_verificado: true, restricoes: 'Nenhuma restrição judicial no exemplo demonstrativo', recall_pendente: false, renainf_registros: 0 }
          : { sincronizado: true, registros_simulados: 1 },
      },
    },
  });

  await prisma.rentIntegrationConfig.upsert({
    where: { company_id_provedor: { company_id: ctx.companyId, provedor } },
    create: { company_id: ctx.companyId, provedor, ambiente: 'HOMOLOGACAO', ativo: false, ultima_sincronizacao: new Date(), consumo_mes: 1 },
    update: { ultima_sincronizacao: new Date(), consumo_mes: { increment: 1 } },
  });

  return log;
}

async function listIntegrationLogs(ctx, q = {}) {
  return prisma.rentIntegrationLog.findMany({
    where: { company_id: ctx.companyId, ...(q.provedor && { provedor: q.provedor }) },
    orderBy: { created_date: 'desc' },
    take: 100,
  });
}

// ── Área Autenticada do Cliente (token + verificação cadastral -> JWT com expiração e revogação) ──
async function findValidPortalClient(token) {
  if (!token) throw badRequest('Token do portal inválido');
  const client = await prisma.bizClient.findUnique({
    where: { portal_token: token },
    include: {
      company: { select: { id: true, razao_social: true, nome_fantasia: true, cnpj: true, telefone: true, email: true, cor_primaria: true, cor_secundaria: true, logo_url: true, ativo: true } },
      additionalDrivers: { where: { ativo: true } },
    },
  });
  if (!client || client.status === 'INATIVO' || client.company?.ativo === false) {
    throw notFound('Portal do cliente');
  }
  if (client.portal_token_revoked_at) {
    throw unauthorized('Este link de acesso ao portal foi revogado. Solicite um novo link à locadora.');
  }
  if (client.portal_token_expires_at && new Date(client.portal_token_expires_at) < new Date()) {
    throw unauthorized('Este link de acesso ao portal expirou. Solicite um novo link à locadora.');
  }
  if (!(await hasModule(client.company_id, 'LOCADORA_VEICULOS'))) {
    throw forbidden('O módulo de locação está desativado para esta empresa no momento.');
  }
  return client;
}

async function getPortalInfo(token) {
  const client = await findValidPortalClient(token);
  return {
    auth_required: true,
    empresa: {
      nome_fantasia: client.company.nome_fantasia,
      razao_social: client.company.razao_social,
      cor_primaria: client.company.cor_primaria,
      cor_secundaria: client.company.cor_secundaria,
      logo_url: client.company.logo_url,
      telefone: client.company.telefone,
      email: client.company.email,
    },
    cliente_resumo: {
      nome_mascarado: maskName(client.nome_fantasia || client.nome),
      tipo_pessoa: client.tipo_pessoa,
      documento_dica: maskDocHint(client.documento),
      possui_email: !!client.email,
      expires_at: client.portal_token_expires_at,
    },
    is_local_demo: isDemoEnvironment(),
  };
}

async function authenticatePortal(token, { documento, email } = {}) {
  const client = await findValidPortalClient(token);
  const inputDigits = onlyDigits(documento);
  const storedDigits = onlyDigits(client.documento);
  const inputEmail = String(email || '').trim().toLowerCase();
  const storedEmail = String(client.email || '').trim().toLowerCase();

  const docOk = !!storedDigits && !!inputDigits && inputDigits === storedDigits;
  const emailOk = !!storedEmail && !!inputEmail && inputEmail === storedEmail;
  if (!docOk && !emailOk) {
    throw unauthorized('CPF/CNPJ ou e-mail não confere com o titular deste contrato.');
  }

  const secret = process.env.JWT_SECRET || 'freedom-local-dev-secret';
  const accessToken = jwt.sign(
    {
      purpose: 'rent_portal',
      clientId: client.id,
      companyId: client.company_id,
      tokenHash: sha256(token),
    },
    secret,
    { expiresIn: '4h' },
  );

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: 14400,
    cliente_nome: client.nome_fantasia || client.nome,
    tipo_pessoa: client.tipo_pessoa,
  };
}

async function verifyPortalSession(reqToken, authHeader) {
  const raw = String(authHeader || '').replace(/^Bearer\s+/i, '').trim();
  if (!raw) throw unauthorized('Autenticação do portal necessária. Informe CPF/CNPJ ou e-mail do titular.');
  let decoded;
  try {
    decoded = jwt.verify(raw, process.env.JWT_SECRET || 'freedom-local-dev-secret');
  } catch {
    throw unauthorized('Sessão do portal inválida ou expirada. Faça login novamente.');
  }
  if (decoded?.purpose !== 'rent_portal' || decoded?.tokenHash !== sha256(reqToken)) {
    throw unauthorized('Sessão incompatível com este token de portal.');
  }
  const client = await findValidPortalClient(reqToken);
  if (client.id !== decoded.clientId || client.company_id !== decoded.companyId) {
    throw forbidden('Acesso não autorizado a este cliente');
  }
  return client;
}

async function getPortalDataForClient(client) {
  const [rentals, transactions, fines, requests] = await Promise.all([
    prisma.rentRental.findMany({
      where: { company_id: client.company_id, client_id: client.id, status: { not: 'CANCELADA' } },
      include: {
        vehicle: { select: { id: true, placa: true, marca: true, modelo: true, versao: true, ano_modelo: true, cor: true, km_atual: true, status: true, category: { select: { nome: true } } } },
        pickupBranch: { select: { id: true, nome: true, telefone: true } },
        returnBranch: { select: { id: true, nome: true, telefone: true } },
        inspections: { orderBy: { data_vistoria: 'desc' } },
      },
      orderBy: { data_inicio: 'desc' },
    }),
    prisma.bizTransaction.findMany({
      where: { company_id: client.company_id, client_id: client.id, status: { not: 'CANCELADO' } },
      orderBy: { vencimento: 'desc' },
    }),
    prisma.rentFine.findMany({
      where: { company_id: client.company_id, client_id: client.id },
      include: { vehicle: { select: { placa: true, marca: true, modelo: true } } },
      orderBy: { data_infracao: 'desc' },
    }),
    prisma.rentClientRequest.findMany({
      where: { company_id: client.company_id, client_id: client.id },
      orderBy: { created_date: 'desc' },
    }),
  ]);

  // Para clientes corporativos (PJ), consolida apenas os veículos alocados a este cliente
  const fleetByVehicle = new Map();
  for (const r of rentals) {
    if (!r.vehicle) continue;
    if (!fleetByVehicle.has(r.vehicle.id)) {
      fleetByVehicle.set(r.vehicle.id, {
        vehicle_id: r.vehicle.id,
        placa: r.vehicle.placa,
        veiculo: `${r.vehicle.marca} ${r.vehicle.modelo}`,
        categoria: r.vehicle.category?.nome || '—',
        km_atual: r.vehicle.km_atual,
        status_veiculo: r.vehicle.status,
        contrato_codigo: r.codigo,
        contrato_status: r.status,
        data_fim_prevista: r.data_fim_prevista,
      });
    }
  }

  return {
    empresa: client.company,
    cliente: {
      id: client.id,
      tipo_pessoa: client.tipo_pessoa,
      nome: client.nome,
      nome_fantasia: client.nome_fantasia,
      documento: client.documento,
      email: client.email,
      telefone: client.telefone,
      cnh_numero: client.cnh_numero,
      cnh_validade: client.cnh_validade,
      corporativo: client.tipo_pessoa === 'PJ',
      additional_drivers: client.additionalDrivers,
      portal_expires_at: client.portal_token_expires_at,
    },
    locacoes: rentals,
    frota_corporativa: client.tipo_pessoa === 'PJ' ? Array.from(fleetByVehicle.values()) : [],
    cobrancas: transactions,
    multas: fines,
    solicitacoes: requests,
  };
}

async function createPortalRequestForClient(client, { tipo, rental_id, descricao, dados } = {}) {
  if (!tipo) throw badRequest('Tipo de solicitação é obrigatório');

  if (rental_id) {
    const owned = await prisma.rentRental.findFirst({
      where: { id: rental_id, client_id: client.id, company_id: client.company_id },
    });
    if (!owned) throw forbidden('Contrato não pertence a este cliente');

    if (tipo === 'ATUALIZACAO_KM' && dados?.km_novo && owned.vehicle_id) {
      await recordMileage(
        { companyId: client.company_id, email: client.email || client.nome, origem: 'PORTAL_CLIENTE' },
        owned.vehicle_id,
        { km_novo: Number(dados.km_novo), origem: 'LOCACAO', rental_id: owned.id },
      );
    }
  }

  return prisma.rentClientRequest.create({
    data: {
      company_id: client.company_id,
      client_id: client.id,
      rental_id: rental_id || null,
      tipo,
      descricao: descricao || null,
      dados: dados || null,
      status: 'ABERTA',
    },
  });
}

async function getPortalContractDocument(client, rentalId) {
  const rental = await prisma.rentRental.findFirst({
    where: { id: rentalId, company_id: client.company_id, client_id: client.id },
    include: {
      vehicle: true,
      pickupBranch: true,
      returnBranch: true,
      client: true,
    },
  });
  if (!rental) throw notFound('Contrato não encontrado para este cliente');
  return {
    tipo: 'CONTRATO',
    codigo: rental.codigo,
    versao: rental.versao,
    contrato_assinado: rental.contrato_assinado,
    assinado_em: rental.assinado_em,
    assinado_por: rental.assinado_por,
    assinatura_evidencias: rental.assinatura_evidencias,
    empresa: client.company,
    cliente: rental.client,
    veiculo: rental.vehicle,
    data_inicio: rental.data_inicio,
    data_fim_prevista: rental.data_fim_prevista,
    valor_total_previsto: rental.valor_total_previsto,
    valor_caucao: rental.valor_caucao,
    contrato_texto: rental.contrato_texto || `Contrato ${rental.codigo} — ${client.nome}`,
    aditivos: rental.aditivos || [],
  };
}

async function getPortalInspectionDocument(client, inspectionId) {
  const inspection = await prisma.rentInspection.findFirst({
    where: {
      id: inspectionId,
      company_id: client.company_id,
      rental: { client_id: client.id, company_id: client.company_id },
    },
    include: {
      vehicle: true,
      rental: { select: { id: true, codigo: true, modalidade: true, data_inicio: true, data_fim_prevista: true } },
    },
  });
  if (!inspection) throw notFound('Laudo de vistoria não encontrado para este cliente');
  return {
    tipo: 'LAUDO_VISTORIA',
    empresa: client.company,
    cliente: { nome: client.nome, documento: client.documento },
    inspection,
  };
}

async function ensurePortalTokenForClient(ctx, clientId, { regenerate = false, expires_in_days = 30 } = {}) {
  const c = await prisma.bizClient.findFirst({ where: { id: clientId, company_id: ctx.companyId } });
  if (!c) throw notFound('Cliente');
  const now = new Date();
  const validExisting = c.portal_token && !c.portal_token_revoked_at && (!c.portal_token_expires_at || new Date(c.portal_token_expires_at) > now);
  if (validExisting && !regenerate) {
    return { token: c.portal_token, expires_at: c.portal_token_expires_at };
  }
  const tok = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + Math.max(1, Number(expires_in_days || 30)) * 86400000);
  await prisma.bizClient.update({
    where: { id: clientId },
    data: {
      portal_token: tok,
      portal_token_expires_at: expiresAt,
      portal_token_revoked_at: null,
    },
  });
  await audit(ctx, regenerate ? 'regenerate_portal_token' : 'generate_portal_token', 'cliente', clientId, `Link do portal gerado (expira em ${expiresAt.toISOString().slice(0, 10)})`);
  return { token: tok, expires_at: expiresAt };
}

async function revokePortalTokenForClient(ctx, clientId) {
  const c = await prisma.bizClient.findFirst({ where: { id: clientId, company_id: ctx.companyId } });
  if (!c) throw notFound('Cliente');
  await prisma.bizClient.update({
    where: { id: clientId },
    data: { portal_token_revoked_at: new Date() },
  });
  await audit(ctx, 'revoke_portal_token', 'cliente', clientId, `Acesso ao portal revogado para ${c.nome}`);
  return { ok: true, revoked_at: new Date() };
}

module.exports = {
  ensureAutomationRules,
  listAutomations,
  updateAutomation,
  triggerAutomationDemo,
  listOutbox,
  listIntegrations,
  saveIntegration,
  runDemoIntegrationSync,
  listIntegrationLogs,
  getPortalInfo,
  authenticatePortal,
  verifyPortalSession,
  getPortalDataForClient,
  createPortalRequestForClient,
  getPortalContractDocument,
  getPortalInspectionDocument,
  ensurePortalTokenForClient,
  revokePortalTokenForClient,
};
