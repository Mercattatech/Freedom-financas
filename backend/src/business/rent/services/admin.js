// Administração da locadora: filiais/pátios, categorias/tarifas, modelos de contrato e políticas
const prisma = require('../../db');
const { badRequest, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { assertLimit } = require('../../services/modules');
const { DEFAULT_RENT_CONFIG } = require('../constants');

const digits = (s) => (s ? String(s).replace(/\D/g, '') : s);

// ── Políticas e configurações da locadora (armazenadas em BizCompany.rent_config) ──
async function getConfig(ctx) {
  const company = await prisma.bizCompany.findUnique({
    where: { id: ctx.companyId },
    select: {
      id: true, razao_social: true, nome_fantasia: true, cnpj: true,
      email: true, telefone: true, endereco: true, rent_config: true,
    },
  });
  if (!company) throw notFound('Empresa');
  return {
    empresa: {
      id: company.id,
      razao_social: company.razao_social,
      nome_fantasia: company.nome_fantasia,
      cnpj: company.cnpj,
      email: company.email,
      telefone: company.telefone,
      endereco: company.endereco,
    },
    config: { ...DEFAULT_RENT_CONFIG, ...(company.rent_config || {}) },
  };
}

async function updateConfig(ctx, patch = {}) {
  const current = await getConfig(ctx);
  const next = { ...current.config, ...patch };
  await prisma.bizCompany.update({
    where: { id: ctx.companyId },
    data: { rent_config: next },
  });
  await audit(ctx, 'update', 'rent_config', ctx.companyId, 'Políticas e configurações da locadora atualizadas');
  return next;
}

// ── Filiais, Lojas, Pátios e Pontos de Retirada/Devolução ──
async function listBranches(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.ativa !== undefined && q.ativa !== '') where.ativa = q.ativa === 'true' || q.ativa === true;
  if (q.tipo) where.tipo = q.tipo;
  return prisma.rentBranch.findMany({
    where,
    include: { _count: { select: { vehicles: true } } },
    orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
  });
}

async function createBranch(ctx, data) {
  if (!data.nome) throw badRequest('Informe o nome da filial/unidade');
  const activeCount = await prisma.rentBranch.count({ where: { company_id: ctx.companyId, ativa: true } });
  await assertLimit(ctx.companyId, 'LOCADORA_VEICULOS', 'limite_filiais', activeCount, 'filiais');

  const item = await prisma.rentBranch.create({
    data: {
      company_id: ctx.companyId,
      codigo: data.codigo || null,
      nome: data.nome,
      tipo: data.tipo || 'FILIAL',
      cnpj: digits(data.cnpj) || null,
      telefone: data.telefone || null,
      email: data.email || null,
      responsavel: data.responsavel || null,
      endereco: data.endereco || null,
      horarios: data.horarios || { seg_sex: '08:00-18:00', sab: '08:00-13:00', dom: 'Plantão aeroporto' },
      ponto_retirada: data.ponto_retirada !== false,
      ponto_devolucao: data.ponto_devolucao !== false,
      ativa: data.ativa !== false,
    },
  });
  await audit(ctx, 'create', 'filial', item.id, `Unidade ${item.nome} criada`);
  return item;
}

async function updateBranch(ctx, id, data) {
  const cur = await prisma.rentBranch.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Filial');
  const fields = ['codigo', 'nome', 'tipo', 'telefone', 'email', 'responsavel', 'endereco', 'horarios', 'ponto_retirada', 'ponto_devolucao', 'ativa'];
  const patch = {};
  for (const f of fields) if (data[f] !== undefined) patch[f] = data[f];
  if (data.cnpj !== undefined) patch.cnpj = digits(data.cnpj) || null;
  const upd = await prisma.rentBranch.update({ where: { id }, data: patch });
  await audit(ctx, 'update', 'filial', id, `Unidade ${upd.nome} atualizada`);
  return upd;
}

async function removeBranch(ctx, id) {
  const cur = await prisma.rentBranch.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Filial');
  const vehCount = await prisma.rentVehicle.count({ where: { company_id: ctx.companyId, branch_id: id } });
  if (vehCount > 0) {
    await prisma.rentBranch.update({ where: { id }, data: { ativa: false } });
    return { success: true, inativada: true };
  }
  await prisma.rentBranch.delete({ where: { id } });
  return { success: true };
}

// ── Categorias de Veículos & Tabelas de Preços por Modalidade ──
async function listCategories(ctx) {
  return prisma.rentVehicleCategory.findMany({
    where: { company_id: ctx.companyId },
    include: { _count: { select: { vehicles: true } } },
    orderBy: [{ tarifa_diaria: 'asc' }, { nome: 'asc' }],
  });
}

async function createCategory(ctx, data) {
  if (!data.nome) throw badRequest('Informe o nome da categoria');
  const item = await prisma.rentVehicleCategory.create({
    data: {
      company_id: ctx.companyId,
      codigo: data.codigo || null,
      nome: data.nome,
      descricao: data.descricao || null,
      tarifa_diaria: Number(data.tarifa_diaria || 0),
      tarifa_semanal: Number(data.tarifa_semanal || 0),
      tarifa_quinzenal: Number(data.tarifa_quinzenal || 0),
      tarifa_mensal: Number(data.tarifa_mensal || 0),
      tarifa_app_semanal: Number(data.tarifa_app_semanal || 0),
      tarifa_corporativa: Number(data.tarifa_corporativa || 0),
      tarifa_assinatura: Number(data.tarifa_assinatura || 0),
      km_franquia_dia: data.km_franquia_dia != null && data.km_franquia_dia !== '' ? Number(data.km_franquia_dia) : null,
      km_franquia_mes: data.km_franquia_mes != null && data.km_franquia_mes !== '' ? Number(data.km_franquia_mes) : null,
      valor_km_excedente: Number(data.valor_km_excedente || 0),
      valor_hora_extra: Number(data.valor_hora_extra || 0),
      caucao_padrao: Number(data.caucao_padrao || 0),
      protecoes: data.protecoes || null,
      ativo: data.ativo !== false,
    },
  });
  await audit(ctx, 'create', 'categoria_veiculo', item.id, `Categoria ${item.nome} criada`);
  return item;
}

async function updateCategory(ctx, id, data) {
  const cur = await prisma.rentVehicleCategory.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Categoria');
  const numFields = ['tarifa_diaria', 'tarifa_semanal', 'tarifa_quinzenal', 'tarifa_mensal', 'tarifa_app_semanal', 'tarifa_corporativa', 'tarifa_assinatura', 'valor_km_excedente', 'valor_hora_extra', 'caucao_padrao'];
  const patch = {};
  for (const f of ['codigo', 'nome', 'descricao', 'protecoes', 'ativo']) if (data[f] !== undefined) patch[f] = data[f];
  for (const f of numFields) if (data[f] !== undefined) patch[f] = Number(data[f] || 0);
  for (const f of ['km_franquia_dia', 'km_franquia_mes']) {
    if (data[f] !== undefined) patch[f] = data[f] === null || data[f] === '' ? null : Number(data[f]);
  }
  const upd = await prisma.rentVehicleCategory.update({ where: { id }, data: patch });
  await audit(ctx, 'update', 'categoria_veiculo', id, `Categoria ${upd.nome} atualizada`);
  return upd;
}

async function removeCategory(ctx, id) {
  const cur = await prisma.rentVehicleCategory.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Categoria');
  const [vehCount, resCount, renCount] = await Promise.all([
    prisma.rentVehicle.count({ where: { company_id: ctx.companyId, category_id: id } }),
    prisma.rentReservation.count({ where: { company_id: ctx.companyId, category_id: id } }),
    prisma.rentRental.count({ where: { company_id: ctx.companyId, category_id: id } }),
  ]);
  if (vehCount + resCount + renCount > 0) {
    await prisma.rentVehicleCategory.update({ where: { id }, data: { ativo: false } });
    await audit(ctx, 'inactivate', 'categoria_veiculo', id, `Categoria ${cur.nome} inativada (vínculos existentes)`);
    return { success: true, inativada: true };
  }
  await prisma.rentVehicleCategory.delete({ where: { id } });
  await audit(ctx, 'delete', 'categoria_veiculo', id, `Categoria ${cur.nome} removida`);
  return { success: true };
}

// ── Modelos de Contrato ──
async function listTemplates(ctx) {
  return prisma.rentContractTemplate.findMany({
    where: { company_id: ctx.companyId },
    orderBy: [{ padrao: 'desc' }, { nome: 'asc' }],
  });
}

async function createTemplate(ctx, data) {
  if (!data.nome || !data.conteudo) throw badRequest('Informe nome e conteúdo do modelo de contrato');
  const item = await prisma.rentContractTemplate.create({
    data: {
      company_id: ctx.companyId,
      nome: data.nome,
      modalidade: data.modalidade || 'GERAL',
      versao: Number(data.versao || 1),
      conteudo: data.conteudo,
      clausulas: data.clausulas || [],
      padrao: !!data.padrao,
      ativo: data.ativo !== false,
    },
  });
  await audit(ctx, 'create', 'modelo_contrato', item.id, `Modelo de contrato "${item.nome}" criado`);
  return item;
}

async function updateTemplate(ctx, id, data) {
  const cur = await prisma.rentContractTemplate.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Modelo de contrato');
  const patch = {};
  for (const f of ['nome', 'modalidade', 'conteudo', 'clausulas', 'padrao', 'ativo']) {
    if (data[f] !== undefined) patch[f] = data[f];
  }
  if (data.conteudo && data.conteudo !== cur.conteudo) patch.versao = cur.versao + 1;
  const upd = await prisma.rentContractTemplate.update({ where: { id }, data: patch });
  await audit(ctx, 'update', 'modelo_contrato', id, `Modelo "${upd.nome}" atualizado`);
  return upd;
}

async function removeTemplate(ctx, id) {
  const cur = await prisma.rentContractTemplate.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Modelo de contrato');
  const used = await prisma.rentRental.count({ where: { company_id: ctx.companyId, template_id: id } });
  if (used > 0) {
    await prisma.rentContractTemplate.update({ where: { id }, data: { ativo: false, padrao: false } });
    await audit(ctx, 'inactivate', 'modelo_contrato', id, `Modelo "${cur.nome}" inativado (possui ${used} contratos)`);
    return { success: true, inativado: true };
  }
  await prisma.rentContractTemplate.delete({ where: { id } });
  return { success: true };
}

module.exports = {
  getConfig,
  updateConfig,
  listBranches,
  createBranch,
  updateBranch,
  removeBranch,
  listCategories,
  createCategory,
  updateCategory,
  removeCategory,
  listTemplates,
  createTemplate,
  updateTemplate,
  removeTemplate,
};
