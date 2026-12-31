// Motor global de módulos contratados do ERP Freedom Empresas
const prisma = require('../db');
const { badRequest, notFound, forbidden } = require('../lib/errors');
const { audit } = require('../lib/audit');

const DEFAULT_CATALOG = [
  {
    codigo: 'LOCADORA_VEICULOS',
    nome: 'Freedom Rent — Gestão de Locadoras de Veículos',
    descricao: 'ERP completo para locadoras: frota, reservas, contratos, funil 17 etapas, entregas/devoluções, vistorias digitais, oficina, manutenção preventiva, pneus, documentos, multas, sinistros, rentabilidade por veículo, desmobilização, portal do cliente e conectores.',
    categoria: 'MOBILIDADE',
    versao: '1.0.0',
    planos_incluidos: ['PRO', 'ENTERPRISE'],
    limites_padrao: { limite_veiculos: 50, limite_usuarios: 15, limite_filiais: 5 },
    disponivel: true,
    ativo: true,
  },
  {
    codigo: 'CLINICAS_SAUDE',
    nome: 'Freedom Care — Gestão de Clínicas (Roadmap)',
    descricao: 'Estrutura modular preparada para futuros segmentos: prontuário, agenda médica e repasse.',
    categoria: 'SAUDE',
    versao: '0.1.0',
    planos_incluidos: ['ENTERPRISE'],
    limites_padrao: { limite_usuarios: 20, limite_filiais: 3 },
    disponivel: false,
    ativo: true,
  },
  {
    codigo: 'IMOBILIARIAS',
    nome: 'Freedom Imob — Gestão Imobiliária (Roadmap)',
    descricao: 'Estrutura modular preparada para administração de imóveis e repasse de aluguéis.',
    categoria: 'IMOBILIARIO',
    versao: '0.1.0',
    planos_incluidos: ['ENTERPRISE'],
    limites_padrao: { limite_usuarios: 20, limite_filiais: 3 },
    disponivel: false,
    ativo: true,
  },
];

async function ensureCatalog() {
  for (const item of DEFAULT_CATALOG) {
    await prisma.bizModuleCatalog.upsert({
      where: { codigo: item.codigo },
      create: item,
      update: {
        nome: item.nome,
        descricao: item.descricao,
        categoria: item.categoria,
        planos_incluidos: item.planos_incluidos,
        limites_padrao: item.limites_padrao,
        disponivel: item.disponivel,
      },
    });
  }
  return prisma.bizModuleCatalog.findMany({ where: { ativo: true }, orderBy: [{ disponivel: 'desc' }, { nome: 'asc' }] });
}

async function listCatalog() {
  return ensureCatalog();
}

async function getCompanyModules(companyId) {
  const [catalog, company, installed] = await Promise.all([
    ensureCatalog(),
    prisma.bizCompany.findUnique({ where: { id: companyId }, select: { id: true, plano: true } }),
    prisma.bizCompanyModule.findMany({ where: { company_id: companyId } }),
  ]);
  if (!company) throw notFound('Empresa');

  const byCode = new Map(installed.map((m) => [m.module_code, m]));
  const [vehiclesCount, usersCount, branchesCount, activeRentalsCount] = await Promise.all([
    prisma.rentVehicle.count({ where: { company_id: companyId, status: { notIn: ['VENDIDO', 'INATIVO'] } } }),
    prisma.bizCompanyMember.count({ where: { company_id: companyId, ativo: true } }),
    prisma.rentBranch.count({ where: { company_id: companyId, ativa: true } }),
    prisma.rentRental.count({ where: { company_id: companyId, status: { in: ['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO'] } } }),
  ]);

  return catalog.map((cat) => {
    const rec = byCode.get(cat.codigo) || null;
    const padrao = cat.limites_padrao || {};
    return {
      codigo: cat.codigo,
      nome: cat.nome,
      descricao: cat.descricao,
      categoria: cat.categoria,
      versao: cat.versao,
      disponivel: cat.disponivel,
      planos_incluidos: cat.planos_incluidos,
      incluido_no_plano: (cat.planos_incluidos || []).includes(company.plano),
      ativo: !!rec?.ativo,
      origem: rec?.origem || ((cat.planos_incluidos || []).includes(company.plano) ? 'PLANO' : 'ADICIONAL'),
      plano_vinculado: rec?.plano_vinculado || company.plano,
      limite_veiculos: rec?.limite_veiculos ?? padrao.limite_veiculos ?? null,
      limite_usuarios: rec?.limite_usuarios ?? padrao.limite_usuarios ?? null,
      limite_filiais: rec?.limite_filiais ?? padrao.limite_filiais ?? null,
      limites_extra: rec?.limites_extra || null,
      ativado_em: rec?.ativado_em || null,
      desativado_em: rec?.desativado_em || null,
      motivo_desativacao: rec?.motivo_desativacao || null,
      pendente_encerramento: !!rec?.pendente_encerramento,
      uso_atual: cat.codigo === 'LOCADORA_VEICULOS'
        ? { veiculos: vehiclesCount, usuarios: usersCount, filiais: branchesCount, contratos_ativos: activeRentalsCount }
        : { usuarios: usersCount },
    };
  });
}

async function getActiveModuleCodes(companyId) {
  const rows = await prisma.bizCompanyModule.findMany({
    where: { company_id: companyId, ativo: true },
    select: { module_code: true },
  });
  return rows.map((r) => r.module_code);
}

async function hasModule(companyId, moduleCode) {
  const row = await prisma.bizCompanyModule.findUnique({
    where: { company_id_module_code: { company_id: companyId, module_code: moduleCode } },
    select: { ativo: true },
  });
  return !!row?.ativo;
}

async function assertModuleActive(companyId, moduleCode) {
  const ok = await hasModule(companyId, moduleCode);
  if (!ok) throw forbidden(`O módulo ${moduleCode} não está ativado para esta empresa.`);
}

async function assertLimit(companyId, moduleCode, limitField, currentCount, entityLabel) {
  const mod = await prisma.bizCompanyModule.findUnique({
    where: { company_id_module_code: { company_id: companyId, module_code: moduleCode } },
  });
  if (!mod || !mod.ativo) return;
  const max = mod[limitField];
  if (max !== null && max !== undefined && currentCount >= max) {
    throw badRequest(`Limite contratado atingido para ${entityLabel}: máximo de ${max} permitido pelo módulo ${moduleCode}. Ajuste o limite em Configurações › Módulos Contratados.`);
  }
}

async function toggleModule(ctx, moduleCode, {
  ativo,
  origem,
  plano_vinculado,
  limite_veiculos,
  limite_usuarios,
  limite_filiais,
  limites_extra,
  motivo,
  confirmar_com_contratos_ativos,
} = {}) {
  await ensureCatalog();
  const cat = await prisma.bizModuleCatalog.findUnique({ where: { codigo: moduleCode } });
  if (!cat) throw notFound('Módulo');
  if (!cat.disponivel && ativo) {
    throw badRequest(`O módulo "${cat.nome}" está previsto no roadmap e ainda não está disponível para ativação.`);
  }

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId } });
  if (!company) throw notFound('Empresa');

  const existing = await prisma.bizCompanyModule.findUnique({
    where: { company_id_module_code: { company_id: ctx.companyId, module_code: moduleCode } },
  });

  const targetAtivo = ativo !== undefined ? !!ativo : !existing?.ativo;
  const padrao = cat.limites_padrao || {};

  let activeRentalsCount = 0;
  let pendingClosure = false;
  if (!targetAtivo && moduleCode === 'LOCADORA_VEICULOS') {
    activeRentalsCount = await prisma.rentRental.count({
      where: { company_id: ctx.companyId, status: { in: ['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO'] } },
    });
    if (activeRentalsCount > 0 && !confirmar_com_contratos_ativos) {
      throw badRequest(
        `Existem ${activeRentalsCount} contrato(s)/locação(ões) ativo(s) neste módulo. Confirme a desativação para preservar todos os dados e sinalizar pendência administrativa de encerramento.`,
        { requires_confirmation: true, active_rentals_count: activeRentalsCount },
      );
    }
    pendingClosure = activeRentalsCount > 0;
  }

  const data = {
    ativo: targetAtivo,
    origem: origem || existing?.origem || ((cat.planos_incluidos || []).includes(plano_vinculado || company.plano) ? 'PLANO' : 'ADICIONAL'),
    plano_vinculado: plano_vinculado !== undefined ? plano_vinculado : (existing?.plano_vinculado || company.plano),
    limite_veiculos: limite_veiculos !== undefined ? (limite_veiculos === null || limite_veiculos === '' ? null : Number(limite_veiculos)) : (existing?.limite_veiculos ?? padrao.limite_veiculos ?? null),
    limite_usuarios: limite_usuarios !== undefined ? (limite_usuarios === null || limite_usuarios === '' ? null : Number(limite_usuarios)) : (existing?.limite_usuarios ?? padrao.limite_usuarios ?? null),
    limite_filiais: limite_filiais !== undefined ? (limite_filiais === null || limite_filiais === '' ? null : Number(limite_filiais)) : (existing?.limite_filiais ?? padrao.limite_filiais ?? null),
    ...(limites_extra !== undefined && { limites_extra }),
    ...(targetAtivo
      ? { ativado_em: new Date(), ativado_por: ctx.email || ctx.userId, pendente_encerramento: false }
      : { desativado_em: new Date(), desativado_por: ctx.email || ctx.userId, motivo_desativacao: motivo || 'Desativação administrativa', pendente_encerramento: pendingClosure }),
  };

  const saved = await prisma.bizCompanyModule.upsert({
    where: { company_id_module_code: { company_id: ctx.companyId, module_code: moduleCode } },
    create: { company_id: ctx.companyId, module_code: moduleCode, ...data },
    update: data,
  });

  await prisma.bizCompanyModuleHistory.create({
    data: {
      company_id: ctx.companyId,
      module_code: moduleCode,
      acao: targetAtivo ? 'ATIVAR' : 'DESATIVAR',
      ativo_antes: existing ? existing.ativo : false,
      ativo_depois: targetAtivo,
      motivo: motivo || null,
      detalhes: {
        origem: saved.origem,
        plano_vinculado: saved.plano_vinculado,
        limite_veiculos: saved.limite_veiculos,
        limite_usuarios: saved.limite_usuarios,
        limite_filiais: saved.limite_filiais,
        contratos_ativos_na_desativacao: activeRentalsCount,
        dados_preservados: true,
      },
      user_id: ctx.userId || null,
      user_email: ctx.email || null,
    },
  });

  await audit(
    ctx,
    targetAtivo ? 'activate_module' : 'deactivate_module',
    'modulo',
    saved.id,
    `Módulo ${moduleCode} ${targetAtivo ? 'ativado' : 'desativado'} (dados preservados${pendingClosure ? `, ${activeRentalsCount} contratos pendentes` : ''})`,
  );

  return {
    module: saved,
    dados_preservados: true,
    pendente_encerramento: pendingClosure,
    contratos_ativos: activeRentalsCount,
  };
}

async function updateLimits(ctx, moduleCode, { origem, plano_vinculado, limite_veiculos, limite_usuarios, limite_filiais, limites_extra, motivo } = {}) {
  await ensureCatalog();
  const cat = await prisma.bizModuleCatalog.findUnique({ where: { codigo: moduleCode } });
  if (!cat) throw notFound('Módulo');

  const existing = await prisma.bizCompanyModule.findUnique({
    where: { company_id_module_code: { company_id: ctx.companyId, module_code: moduleCode } },
  });
  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { plano: true } });

  const parseLim = (val, fallback) => {
    if (val === undefined) return fallback;
    if (val === null || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) throw badRequest('Limite inválido');
    return Math.trunc(n);
  };

  const patch = {
    origem: origem || existing?.origem || 'ADICIONAL',
    plano_vinculado: plano_vinculado !== undefined ? plano_vinculado : (existing?.plano_vinculado || company?.plano || 'PRO'),
    limite_veiculos: parseLim(limite_veiculos, existing?.limite_veiculos ?? cat.limites_padrao?.limite_veiculos ?? null),
    limite_usuarios: parseLim(limite_usuarios, existing?.limite_usuarios ?? cat.limites_padrao?.limite_usuarios ?? null),
    limite_filiais: parseLim(limite_filiais, existing?.limite_filiais ?? cat.limites_padrao?.limite_filiais ?? null),
    ...(limites_extra !== undefined && { limites_extra }),
  };

  const saved = await prisma.bizCompanyModule.upsert({
    where: { company_id_module_code: { company_id: ctx.companyId, module_code: moduleCode } },
    create: { company_id: ctx.companyId, module_code: moduleCode, ativo: false, ...patch },
    update: patch,
  });

  if (plano_vinculado && company && plano_vinculado !== company.plano) {
    await prisma.bizCompany.update({ where: { id: ctx.companyId }, data: { plano: plano_vinculado } });
  }

  await prisma.bizCompanyModuleHistory.create({
    data: {
      company_id: ctx.companyId,
      module_code: moduleCode,
      acao: 'LIMITES',
      ativo_antes: existing?.ativo ?? false,
      ativo_depois: saved.ativo,
      motivo: motivo || 'Atualização de plano e limites',
      detalhes: { antes: existing ? { limite_veiculos: existing.limite_veiculos, limite_usuarios: existing.limite_usuarios, limite_filiais: existing.limite_filiais, plano: existing.plano_vinculado } : null, depois: patch },
      user_id: ctx.userId || null,
      user_email: ctx.email || null,
    },
  });

  await audit(ctx, 'update_module_limits', 'modulo', saved.id, `Limites/plano do módulo ${moduleCode} atualizados`);
  return saved;
}

async function listHistory(companyId, moduleCode) {
  return prisma.bizCompanyModuleHistory.findMany({
    where: { company_id: companyId, ...(moduleCode && { module_code: moduleCode }) },
    orderBy: { created_date: 'desc' },
    take: 200,
  });
}

async function getPendingClosures(companyId, moduleCode) {
  if (moduleCode !== 'LOCADORA_VEICULOS') {
    return { module_code: moduleCode, contratos_pendentes: [], lancamentos_abertos: [] };
  }
  const [contratos, lancamentos] = await Promise.all([
    prisma.rentRental.findMany({
      where: { company_id: companyId, status: { in: ['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO'] } },
      include: {
        client: { select: { id: true, nome: true, documento: true } },
        vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      },
      orderBy: { data_fim_prevista: 'asc' },
    }),
    prisma.bizTransaction.findMany({
      where: {
        company_id: companyId,
        status: { in: ['PENDENTE', 'PARCIAL'] },
        OR: [{ rental_id: { not: null } }, { vehicle_id: { not: null } }, { origem: 'LOCADORA' }],
      },
      orderBy: { vencimento: 'asc' },
      take: 100,
    }),
  ]);
  return {
    module_code: moduleCode,
    contratos_pendentes: contratos,
    lancamentos_abertos: lancamentos,
  };
}

module.exports = {
  DEFAULT_CATALOG,
  ensureCatalog,
  listCatalog,
  getCompanyModules,
  getActiveModuleCodes,
  hasModule,
  assertModuleActive,
  assertLimit,
  toggleModule,
  updateLimits,
  listHistory,
  getPendingClosures,
};
