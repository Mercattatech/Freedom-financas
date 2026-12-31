const prisma = require('../db');
const { seedCompany } = require('./seed');
const { encrypt, decrypt, randomToken, mask } = require('../lib/crypto');
const { notFound, badRequest, forbidden } = require('../lib/errors');
const { audit } = require('../lib/audit');
const modulesSvc = require('./modules');

const PUBLIC_FIELDS_OMIT = ['asaas_api_key', 'asaas_webhook_token'];

const present = (c, modulosAtivos) => {
  if (!c) return c;
  const out = { ...c };
  for (const f of PUBLIC_FIELDS_OMIT) delete out[f];
  out.asaas_configurado = !!c.asaas_api_key;
  out.asaas_api_key_mascarada = c.asaas_api_key ? mask(decrypt(c.asaas_api_key)) : null;
  if (modulosAtivos !== undefined) out.modulos_ativos = modulosAtivos;
  return out;
};

async function listForUser(user) {
  const members = await prisma.bizCompanyMember.findMany({
    where: { user_id: user.id, ativo: true },
    include: {
      company: {
        include: {
          modules: { where: { ativo: true }, select: { module_code: true, limite_veiculos: true, limite_usuarios: true, limite_filiais: true, pendente_encerramento: true } },
        },
      },
    },
    orderBy: { created_date: 'asc' },
  });
  return members.map((m) => {
    const mods = (m.company.modules || []).map((x) => x.module_code);
    const { modules, ...companyPlain } = m.company;
    return { ...present(companyPlain, mods), modules_meta: modules, papel: m.papel, branch_id: m.branch_id || null };
  });
}

async function create(user, data) {
  if (!data.razao_social) throw badRequest('Informe a razão social');
  const isPlatformAdmin = ['admin', 'owner'].includes(user?.role);
  const modList = Array.isArray(data.modulos) ? data.modulos.filter(Boolean) : [];
  if (modList.length > 0 && !isPlatformAdmin) {
    throw forbidden('Somente o administrador do aplicativo pode ativar módulos comerciais.');
  }
  const company = await prisma.$transaction(async (tx) => {
    const c = await tx.bizCompany.create({
      data: {
        razao_social: data.razao_social,
        nome_fantasia: data.nome_fantasia || null,
        cnpj: data.cnpj ? String(data.cnpj).replace(/\D/g, '') : null,
        email: data.email || user.email,
        telefone: data.telefone || null,
        regime_tributario: data.regime_tributario || 'SIMPLES',
        aliquota_imposto: data.aliquota_imposto ?? 6,
        cor_primaria: data.cor_primaria || '#0F172A',
        cor_secundaria: data.cor_secundaria || '#10B981',
        asaas_webhook_token: encrypt(randomToken(32)),
        plano: data.plano || 'TRIAL',
        created_by: user.id,
      },
    });
    await tx.bizCompanyMember.create({ data: { company_id: c.id, user_id: user.id, email: user.email, papel: 'OWNER' } });
    const { asaasBankAccountId } = await seedCompany(tx, c.id);
    return tx.bizCompany.update({ where: { id: c.id }, data: { asaas_conta_financeira_id: asaasBankAccountId } });
  });
  if (isPlatformAdmin) {
    for (const code of modList) {
      try {
        await modulesSvc.toggleModule({ companyId: company.id, userId: user.id, email: user.email, isPlatformAdmin: true }, code, {
          ativo: true,
          plano_vinculado: company.plano,
          motivo: 'Ativação inicial no cadastro da empresa',
        });
      } catch (e) {
        console.error('[companies create module]', code, e.message);
      }
    }
  }
  await audit({ companyId: company.id, userId: user.id }, 'create', 'empresa', company.id, `Empresa ${company.razao_social} criada`);
  const activeMods = await modulesSvc.getActiveModuleCodes(company.id);
  return { ...present(company, activeMods), papel: 'OWNER' };
}

async function get(ctx) {
  const c = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId } });
  if (!c) throw notFound('Empresa');
  const activeMods = await modulesSvc.getActiveModuleCodes(ctx.companyId);
  return present(c, activeMods);
}

const EDITABLE = [
  'razao_social', 'nome_fantasia', 'cnpj', 'email', 'telefone', 'site', 'endereco', 'logo_url', 'cor_primaria',
  'cor_secundaria', 'regime_tributario', 'aliquota_imposto', 'aliquota_comissao', 'meta_margem_contrato', 'meta_prolabore_mensal',
  'rateio_overhead', 'asaas_ambiente', 'asaas_conta_financeira_id', 'proposta_validade_dias', 'proposta_termos',
  'proposta_rodape',
  'municipal_service_code', 'municipal_service_name', 'nfse_descricao_padrao',
  'nfse_emitir_ao_receber', 'nfse_reter_iss', 'nfse_aliquota_iss',
];

async function update(ctx, data) {
  const patch = {};
  for (const k of EDITABLE) if (data[k] !== undefined) patch[k] = data[k];
  if (patch.cnpj) patch.cnpj = String(patch.cnpj).replace(/\D/g, '');
  const c = await prisma.bizCompany.update({ where: { id: ctx.companyId }, data: patch });
  await audit(ctx, 'update', 'empresa', c.id, 'Dados da empresa atualizados', Object.keys(patch));
  return present(c);
}

async function setAsaasKey(ctx, apiKey, ambiente) {
  const data = {};
  // undefined = manter a chave atual; null/'' = remover
  if (apiKey !== undefined) data.asaas_api_key = apiKey ? encrypt(String(apiKey).trim()) : null;
  if (ambiente) data.asaas_ambiente = ambiente;
  const c = await prisma.bizCompany.update({ where: { id: ctx.companyId }, data });
  await audit(ctx, 'update', 'empresa', c.id, apiKey ? 'Chave do Asaas configurada' : apiKey === undefined ? `Ambiente do Asaas: ${ambiente}` : 'Chave do Asaas removida');
  return present(c);
}

async function getWebhookInfo(ctx, baseUrl) {
  let c = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId } });
  if (!c.asaas_webhook_token) {
    c = await prisma.bizCompany.update({ where: { id: c.id }, data: { asaas_webhook_token: encrypt(randomToken(32)) } });
  }
  return {
    url: `${baseUrl}/api/biz/webhooks/asaas/${c.id}`,
    token: decrypt(c.asaas_webhook_token),
    eventos: [
      'PAYMENT_CREATED', 'PAYMENT_UPDATED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_OVERDUE', 'PAYMENT_DELETED', 'PAYMENT_REFUNDED', 'PAYMENT_RECEIVED_IN_CASH_UNDONE',
      'INVOICE_CREATED', 'INVOICE_SYNCHRONIZED', 'INVOICE_AUTHORIZED', 'INVOICE_PROCESSING_CANCELLATION', 'INVOICE_CANCELED', 'INVOICE_ERROR',
    ],
  };
}

// ── Membros ──
async function listMembers(ctx) {
  return prisma.bizCompanyMember.findMany({ where: { company_id: ctx.companyId }, orderBy: { created_date: 'asc' } });
}

async function addMember(ctx, { email, papel, branch_id }) {
  const user = await prisma.user.findUnique({ where: { email: String(email || '').toLowerCase().trim() } });
  if (!user) throw badRequest('Usuário não encontrado. Ele precisa ter uma conta no Freedom.');
  const existing = await prisma.bizCompanyMember.findUnique({
    where: { company_id_user_id: { company_id: ctx.companyId, user_id: user.id } },
  });
  if (!existing || !existing.ativo) {
    const activeCount = await prisma.bizCompanyMember.count({ where: { company_id: ctx.companyId, ativo: true } });
    await modulesSvc.assertLimit(ctx.companyId, 'LOCADORA_VEICULOS', 'limite_usuarios', activeCount, 'usuários');
  }
  const m = await prisma.bizCompanyMember.upsert({
    where: { company_id_user_id: { company_id: ctx.companyId, user_id: user.id } },
    create: { company_id: ctx.companyId, user_id: user.id, email: user.email, papel: papel || 'LEITURA', branch_id: branch_id || null },
    update: { papel: papel || 'LEITURA', ativo: true, ...(branch_id !== undefined && { branch_id: branch_id || null }) },
  });
  await audit(ctx, 'create', 'membro', m.id, `Acesso de ${user.email} como ${m.papel}`);
  return m;
}

async function updateMember(ctx, id, { papel, ativo, branch_id }) {
  const m = await prisma.bizCompanyMember.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!m) throw notFound('Membro');
  if (m.papel === 'OWNER' && (papel && papel !== 'OWNER' || ativo === false)) {
    const owners = await prisma.bizCompanyMember.count({ where: { company_id: ctx.companyId, papel: 'OWNER', ativo: true } });
    if (owners <= 1) throw badRequest('A empresa precisa de pelo menos um proprietário ativo');
  }
  const upd = await prisma.bizCompanyMember.update({
    where: { id },
    data: { ...(papel && { papel }), ...(ativo !== undefined && { ativo }), ...(branch_id !== undefined && { branch_id: branch_id || null }) },
  });
  await audit(ctx, 'update', 'membro', id, `Acesso de ${m.email} alterado`);
  return upd;
}

module.exports = { listForUser, create, get, update, setAsaasKey, getWebhookInfo, listMembers, addMember, updateMember, present };
