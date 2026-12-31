// Gestão completa da frota, status, quilometragem, combustível/pedágios e desmobilização
const prisma = require('../../db');
const { badRequest, notFound, forbidden } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { num, round2 } = require('../../lib/money');
const { toDate } = require('../../lib/dates');
const { assertLimit } = require('../../services/modules');
const { can } = require('../../lib/permissions');
const { parsePageParams, buildPaginationMeta } = require('./pagination');
const { computeVehicleMetrics, FORMULAS_META } = require('./metricsEngine');
const {
  VEHICLE_STATUSES,
  NON_ALLOCATABLE_STATUSES,
  VALID_STATUS_TRANSITIONS,
} = require('../constants');

const normPlate = (p) => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const VEHICLE_INCLUDE = {
  branch: { select: { id: true, nome: true, codigo: true, tipo: true } },
  category: { select: { id: true, nome: true, codigo: true, tarifa_diaria: true, tarifa_mensal: true, tarifa_app_semanal: true } },
  costCenter: { select: { id: true, nome: true, codigo: true } },
};

async function listVehicles(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  const scopedBranch = ctx.branchId || q.branch_id;
  if (scopedBranch) where.branch_id = scopedBranch;
  if (q.category_id) where.category_id = q.category_id;
  if (q.modalidade_aquisicao) where.modalidade_aquisicao = q.modalidade_aquisicao;
  if (q.disponivel === 'true') where.disponivel_para_locacao = true;
  if (q.q) {
    where.OR = [
      { placa: { contains: String(q.q), mode: 'insensitive' } },
      { modelo: { contains: String(q.q), mode: 'insensitive' } },
      { marca: { contains: String(q.q), mode: 'insensitive' } },
      { codigo_interno: { contains: String(q.q), mode: 'insensitive' } },
      { chassi: { contains: String(q.q), mode: 'insensitive' } },
      { renavam: { contains: String(q.q), mode: 'insensitive' } },
    ];
  }

  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    maxLimit: 200,
    defaultSort: 'modelo',
    allowedSorts: ['placa', 'modelo', 'marca', 'status', 'km_atual', 'valor_aquisicao', 'created_date'],
  });
  const orderBy = sort ? [{ [sort]: dir }] : [{ status: 'asc' }, { modelo: 'asc' }, { placa: 'asc' }];

  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentVehicle.count({ where }),
      prisma.rentVehicle.findMany({ where, include: VEHICLE_INCLUDE, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }

  return prisma.rentVehicle.findMany({
    where,
    include: VEHICLE_INCLUDE,
    orderBy,
    take: Math.min(Number(q.limit || 500), 1000),
  });
}

async function getVehicleDossier(ctx, id) {
  const v = await prisma.rentVehicle.findFirst({
    where: { id, company_id: ctx.companyId, ...(ctx.branchId && { branch_id: ctx.branchId }) },
    include: VEHICLE_INCLUDE,
  });
  if (!v) throw notFound('Veículo');

  const [company, statusLogs, mileageLogs, rentals, workOrders, tires, documents, fines, claims, fuelTolls, txns] = await Promise.all([
    prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { aliquota_imposto: true } }),
    prisma.rentVehicleStatusLog.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { created_date: 'desc' }, take: 50 }),
    prisma.rentMileageLog.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { data_registro: 'desc' }, take: 100 }),
    prisma.rentRental.findMany({
      where: { company_id: ctx.companyId, vehicle_id: id },
      include: { client: { select: { id: true, nome: true, documento: true } } },
      orderBy: { data_inicio: 'desc' },
      take: 30,
    }),
    prisma.rentWorkOrder.findMany({
      where: { company_id: ctx.companyId, vehicle_id: id },
      include: { supplier: { select: { id: true, nome: true } } },
      orderBy: { data_entrada: 'desc' },
      take: 30,
    }),
    prisma.rentTire.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { posicao: 'asc' } }),
    prisma.rentVehicleDocument.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { vencimento: 'asc' } }),
    prisma.rentFine.findMany({
      where: { company_id: ctx.companyId, vehicle_id: id },
      include: { client: { select: { id: true, nome: true } } },
      orderBy: { data_infracao: 'desc' },
    }),
    prisma.rentClaim.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { data_ocorrencia: 'desc' } }),
    prisma.rentFuelTollLog.findMany({ where: { company_id: ctx.companyId, vehicle_id: id }, orderBy: { data: 'desc' }, take: 50 }),
    prisma.bizTransaction.findMany({
      where: { company_id: ctx.companyId, vehicle_id: id, status: { not: 'CANCELADO' } },
      orderBy: { vencimento: 'desc' },
      take: 100,
    }),
  ]);

  const taxRate = num(company?.aliquota_imposto ?? 6) / 100;
  const metrics = computeVehicleMetrics(v, { txns, workOrders, rentals, mileageLogs, taxRate, from: null, to: new Date() });

  return {
    ...v,
    status_logs: statusLogs,
    mileage_logs: mileageLogs,
    rentals,
    work_orders: workOrders,
    tires,
    documents,
    fines,
    claims,
    fuel_tolls: fuelTolls,
    transactions: txns,
    formulas: FORMULAS_META,
    resumo_financeiro: {
      receita_total: metrics.receita_bruta,
      receita_liquida: metrics.receita_liquida,
      despesa_total: metrics.despesas_totais_efetivas,
      custo_manutencao: metrics.manutencoes,
      depreciacao_mensal: metrics.depreciacao_mensal,
      depreciacao_acumulada: metrics.depreciacao_acumulada,
      resultado: metrics.resultado_operacional,
      resultado_patrimonial: metrics.resultado_acumulado_patrimonial,
      km_total: v.km_atual,
      km_periodo: metrics.km_periodo,
      km_periodo_status: metrics.km_periodo_status,
      custo_por_km: metrics.custo_por_km,
      receita_por_km: metrics.receita_por_km,
      dias_produtivos: metrics.dias_produtivos,
      taxa_ocupacao: metrics.taxa_ocupacao,
    },
  };
}

async function createVehicle(ctx, data) {
  const placa = normPlate(data.placa);
  if (!placa || !data.marca || !data.modelo) throw badRequest('Placa, marca e modelo são obrigatórios');
  const activeCount = await prisma.rentVehicle.count({
    where: { company_id: ctx.companyId, status: { notIn: ['VENDIDO', 'INATIVO'] } },
  });
  await assertLimit(ctx.companyId, 'LOCADORA_VEICULOS', 'limite_veiculos', activeCount, 'veículos');

  const dup = await prisma.rentVehicle.findFirst({ where: { company_id: ctx.companyId, placa } });
  if (dup) throw badRequest(`Já existe um veículo cadastrado com a placa ${placa}`);
  if (data.chassi) {
    const dupCh = await prisma.rentVehicle.findFirst({ where: { company_id: ctx.companyId, chassi: String(data.chassi).trim().toUpperCase() } });
    if (dupCh) throw badRequest(`Já existe veículo com o chassi ${data.chassi}`);
  }

  const status = VEHICLE_STATUSES.includes(data.status) ? data.status : 'DISPONIVEL';
  const kmInicial = Math.max(0, Number(data.km_atual || 0));

  const vehicle = await prisma.$transaction(async (tx) => {
    const v = await tx.rentVehicle.create({
      data: {
        company_id: ctx.companyId,
        branch_id: data.branch_id || null,
        category_id: data.category_id || null,
        cost_center_id: data.cost_center_id || null,
        codigo_interno: data.codigo_interno || null,
        placa,
        renavam: data.renavam ? String(data.renavam).trim() : null,
        chassi: data.chassi ? String(data.chassi).trim().toUpperCase() : null,
        marca: data.marca.trim(),
        modelo: data.modelo.trim(),
        versao: data.versao || null,
        ano_fabricacao: data.ano_fabricacao ? Number(data.ano_fabricacao) : null,
        ano_modelo: data.ano_modelo ? Number(data.ano_modelo) : null,
        cor: data.cor || null,
        combustivel: data.combustivel || 'FLEX',
        cambio: data.cambio || 'AUTOMATICO',
        capacidade_passageiros: Number(data.capacidade_passageiros || 5),
        km_atual: kmInicial,
        patio: data.patio || null,
        localizacao: data.localizacao || null,
        status,
        disponivel_para_locacao: !NON_ALLOCATABLE_STATUSES.has(status),
        data_entrada_frota: toDate(data.data_entrada_frota) || new Date(),
        fotografias: data.fotografias || [],
        modalidade_aquisicao: data.modalidade_aquisicao || 'PROPRIO',
        proprietario_nome: data.proprietario_nome || null,
        valor_aquisicao: Number(data.valor_aquisicao || 0),
        data_aquisicao: toDate(data.data_aquisicao) || null,
        valor_residual: Number(data.valor_residual || 0),
        valor_mercado: Number(data.valor_mercado || data.valor_aquisicao || 0),
        fipe_codigo: data.fipe_codigo || null,
        fipe_valor: data.fipe_valor != null && data.fipe_valor !== '' ? Number(data.fipe_valor) : null,
        depreciacao_mensal: Number(data.depreciacao_mensal || 0),
        financiamento: data.financiamento || null,
        seguro_info: data.seguro_info || null,
        rastreador_info: data.rastreador_info || null,
        observacoes: data.observacoes || null,
      },
      include: VEHICLE_INCLUDE,
    });

    await tx.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: v.id,
        status_anterior: null,
        status_novo: v.status,
        motivo: 'Cadastro inicial na frota',
        origem: ctx.origem || 'APP',
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
    await tx.rentMileageLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: v.id,
        km_anterior: 0,
        km_novo: kmInicial,
        origem: 'CADASTRO',
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
    return v;
  });

  await audit(ctx, 'create', 'veiculo', vehicle.id, `Veículo ${vehicle.placa} (${vehicle.marca} ${vehicle.modelo}) cadastrado`);
  return vehicle;
}

async function updateVehicle(ctx, id, data) {
  const cur = await prisma.rentVehicle.findFirst({ where: { id, company_id: ctx.companyId, ...(ctx.branchId && { branch_id: ctx.branchId }) } });
  if (!cur) throw notFound('Veículo');

  const patch = {};
  const strFields = ['branch_id', 'category_id', 'cost_center_id', 'codigo_interno', 'renavam', 'marca', 'modelo', 'versao', 'cor', 'combustivel', 'cambio', 'patio', 'localizacao', 'modalidade_aquisicao', 'proprietario_nome', 'fipe_codigo', 'observacoes'];
  for (const f of strFields) if (data[f] !== undefined) patch[f] = data[f] === '' ? null : data[f];
  if (data.placa !== undefined) {
    const p = normPlate(data.placa);
    if (!p) throw badRequest('Placa inválida');
    if (p !== cur.placa) {
      const dup = await prisma.rentVehicle.findFirst({ where: { company_id: ctx.companyId, placa: p, id: { not: id } } });
      if (dup) throw badRequest(`Placa ${p} já está em uso nesta empresa`);
    }
    patch.placa = p;
  }
  if (data.chassi !== undefined) patch.chassi = data.chassi ? String(data.chassi).trim().toUpperCase() : null;
  for (const f of ['ano_fabricacao', 'ano_modelo', 'capacidade_passageiros']) {
    if (data[f] !== undefined) patch[f] = data[f] === '' || data[f] === null ? null : Number(data[f]);
  }
  for (const f of ['valor_aquisicao', 'valor_residual', 'valor_mercado', 'depreciacao_mensal']) {
    if (data[f] !== undefined) patch[f] = Number(data[f] || 0);
  }
  if (data.fipe_valor !== undefined) patch.fipe_valor = data.fipe_valor === '' || data.fipe_valor === null ? null : Number(data.fipe_valor);
  for (const f of ['data_entrada_frota', 'data_aquisicao']) {
    if (data[f] !== undefined) patch[f] = toDate(data[f]);
  }
  for (const f of ['fotografias', 'financiamento', 'seguro_info', 'rastreador_info']) {
    if (data[f] !== undefined) patch[f] = data[f];
  }

  const upd = await prisma.rentVehicle.update({ where: { id }, data: patch, include: VEHICLE_INCLUDE });
  await audit(ctx, 'update', 'veiculo', id, `Veículo ${upd.placa} atualizado`, Object.keys(patch));
  return upd;
}

async function changeVehicleStatus(ctx, id, { status_novo, motivo, branch_id, patio, localizacao, origem } = {}) {
  if (!VEHICLE_STATUSES.includes(status_novo)) throw badRequest(`Status operacional inválido: ${status_novo}`);
  const cur = await prisma.rentVehicle.findFirst({ where: { id, company_id: ctx.companyId, ...(ctx.branchId && { branch_id: ctx.branchId }) } });
  if (!cur) throw notFound('Veículo');
  if (cur.status === status_novo) return cur;

  const allowed = VALID_STATUS_TRANSITIONS[cur.status] || [];
  if (!allowed.includes(status_novo)) {
    throw badRequest(`Transição de status inválida: "${cur.status}" → "${status_novo}". Transições permitidas: ${allowed.join(', ')}`);
  }

  const upd = await prisma.$transaction(async (tx) => {
    const v = await tx.rentVehicle.update({
      where: { id },
      data: {
        status: status_novo,
        disponivel_para_locacao: !NON_ALLOCATABLE_STATUSES.has(status_novo),
        ...(branch_id !== undefined && { branch_id: branch_id || null }),
        ...(patio !== undefined && { patio }),
        ...(localizacao !== undefined && { localizacao }),
      },
      include: VEHICLE_INCLUDE,
    });
    await tx.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: id,
        status_anterior: cur.status,
        status_novo,
        motivo: motivo || `Alteração de status ${cur.status} → ${status_novo}`,
        origem: origem || ctx.origem || 'APP',
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
    return v;
  });

  await audit(ctx, 'status_change', 'veiculo', id, `${cur.placa}: ${cur.status} → ${status_novo} (${motivo || 'sem motivo'})`);
  return upd;
}

async function recordMileage(ctx, id, { km_novo, origem = 'MANUAL', rental_id, foto_hodometro_url, correcao_autorizada = false, justificativa } = {}) {
  const cur = await prisma.rentVehicle.findFirst({ where: { id, company_id: ctx.companyId, ...(ctx.branchId && { branch_id: ctx.branchId }) } });
  if (!cur) throw notFound('Veículo');

  const km = Number(km_novo);
  if (!Number.isFinite(km) || km < 0) throw badRequest('Quilometragem inválida');

  if (km < cur.km_atual) {
    if (!correcao_autorizada) {
      throw badRequest(
        `Quilometragem regressiva bloqueada: atual ${cur.km_atual} km, informada ${km} km. Utilize correção autorizada com justificativa.`,
      );
    }
    if (!can(ctx.papel, 'rent:fleet:write') && !can(ctx.papel, '*')) {
      throw forbidden('Sem permissão para correção regressiva de hodômetro');
    }
    if (!justificativa || String(justificativa).trim().length < 5) {
      throw badRequest('Informe uma justificativa detalhada para a correção regressiva autorizada');
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    const log = await tx.rentMileageLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: id,
        rental_id: rental_id || null,
        km_anterior: cur.km_atual,
        km_novo: Math.trunc(km),
        origem,
        foto_hodometro_url: foto_hodometro_url || null,
        correcao_autorizada: km < cur.km_atual ? !!correcao_autorizada : false,
        justificativa: justificativa || null,
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
    const vehicle = await tx.rentVehicle.update({
      where: { id },
      data: { km_atual: Math.trunc(km) },
      include: VEHICLE_INCLUDE,
    });
    return { vehicle, log };
  });

  await audit(ctx, 'mileage', 'veiculo', id, `${cur.placa}: ${cur.km_atual} → ${Math.trunc(km)} km (${origem})${km < cur.km_atual ? ' [CORREÇÃO AUTORIZADA]' : ''}`);
  return result;
}

function parseCsvRows(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const sep = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(sep).map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  return lines.slice(1).map((line) => {
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const obj = {};
    headers.forEach((h, idx) => { if (h) obj[h] = cols[idx] ?? ''; });
    return obj;
  });
}

async function previewVehiclesImport(ctx, payload) {
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.rows)
      ? payload.rows
      : typeof payload?.csv === 'string'
        ? parseCsvRows(payload.csv)
        : [];
  if (!rows.length) throw badRequest('Envie ao menos uma linha válida de planilha CSV para pré-visualização');

  const [existing, branches, categories] = await Promise.all([
    prisma.rentVehicle.findMany({ where: { company_id: ctx.companyId }, select: { placa: true, chassi: true, renavam: true } }),
    prisma.rentBranch.findMany({ where: { company_id: ctx.companyId } }),
    prisma.rentVehicleCategory.findMany({ where: { company_id: ctx.companyId } }),
  ]);

  const dbPlates = new Set(existing.map((v) => normPlate(v.placa)).filter(Boolean));
  const dbChassis = new Set(existing.map((v) => String(v.chassi || '').trim().toUpperCase()).filter(Boolean));
  const dbRenavams = new Set(existing.map((v) => String(v.renavam || '').replace(/\D/g, '')).filter(Boolean));
  const seenPlates = new Set();
  const seenChassis = new Set();
  const seenRenavams = new Set();

  const branchByName = new Map(branches.map((b) => [b.nome.toLowerCase(), b]));
  const catByName = new Map(categories.map((c) => [c.nome.toLowerCase(), c]));

  const linhas = rows.map((r, idx) => {
    const erros = [];
    const placa = normPlate(r.placa);
    const chassi = r.chassi ? String(r.chassi).trim().toUpperCase() : '';
    const renavam = r.renavam ? String(r.renavam).replace(/\D/g, '') : '';
    const marca = String(r.marca || '').trim();
    const modelo = String(r.modelo || '').trim();

    if (!placa || placa.length < 7) erros.push('Placa ausente ou inválida (mín. 7 caracteres)');
    if (!marca) erros.push('Marca obrigatória');
    if (!modelo) erros.push('Modelo obrigatório');

    if (placa && dbPlates.has(placa)) erros.push(`Placa ${placa} já cadastrada na frota`);
    else if (placa && seenPlates.has(placa)) erros.push(`Placa ${placa} duplicada na planilha`);

    if (chassi && dbChassis.has(chassi)) erros.push(`Chassi ${chassi} já cadastrado`);
    else if (chassi && seenChassis.has(chassi)) erros.push(`Chassi ${chassi} duplicado na planilha`);

    if (renavam && dbRenavams.has(renavam)) erros.push(`RENAVAM ${renavam} já cadastrado`);
    else if (renavam && seenRenavams.has(renavam)) erros.push(`RENAVAM ${renavam} duplicado na planilha`);

    if (placa) seenPlates.add(placa);
    if (chassi) seenChassis.add(chassi);
    if (renavam) seenRenavams.add(renavam);

    const branchMatch = r.branch_id ? branches.find((b) => b.id === r.branch_id) : (branchByName.get(String(r.filial || '').toLowerCase()) || branches[0]);
    const catMatch = r.category_id ? categories.find((c) => c.id === r.category_id) : (catByName.get(String(r.categoria || '').toLowerCase()) || categories[0]);

    const statusLinha = erros.length === 0 ? 'VALIDO' : erros.some((e) => e.includes('já cadastrad') || e.includes('duplicad')) ? 'DUPLICADO' : 'ERRO';
    return {
      linha: idx + 1,
      status: statusLinha,
      erros,
      dados: {
        ...r,
        placa,
        marca,
        modelo,
        chassi: chassi || null,
        renavam: renavam || null,
        ano_modelo: r.ano_modelo ? Number(r.ano_modelo) : null,
        km_atual: Number(r.km_atual || 0),
        valor_aquisicao: Number(r.valor_aquisicao || 0),
        filial_resolvida: branchMatch?.nome || '—',
        branch_id: branchMatch?.id || null,
        categoria_resolvida: catMatch?.nome || '—',
        category_id: catMatch?.id || null,
      },
    };
  });

  const validos = linhas.filter((l) => l.status === 'VALIDO').length;
  const duplicados = linhas.filter((l) => l.status === 'DUPLICADO').length;
  const invalidos = linhas.filter((l) => l.status === 'ERRO').length;

  return {
    resumo: { total: linhas.length, validos, duplicados, erros: invalidos },
    linhas,
  };
}

async function importVehicles(ctx, rows = []) {
  if (!Array.isArray(rows) || !rows.length) throw badRequest('Envie uma lista de veículos para importar');
  const existing = await prisma.rentVehicle.findMany({ where: { company_id: ctx.companyId }, select: { placa: true, chassi: true, renavam: true } });
  const existingPlates = new Set(existing.map((v) => normPlate(v.placa)).filter(Boolean));
  const existingChassis = new Set(existing.map((v) => String(v.chassi || '').trim().toUpperCase()).filter(Boolean));
  const existingRenavams = new Set(existing.map((v) => String(v.renavam || '').replace(/\D/g, '')).filter(Boolean));
  const branches = await prisma.rentBranch.findMany({ where: { company_id: ctx.companyId } });
  const categories = await prisma.rentVehicleCategory.findMany({ where: { company_id: ctx.companyId } });
  const branchByName = new Map(branches.map((b) => [b.nome.toLowerCase(), b.id]));
  const catByName = new Map(categories.map((c) => [c.nome.toLowerCase(), c.id]));

  const created = [];
  const skipped = [];
  const errors = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const placa = normPlate(r.placa);
    const chassi = r.chassi ? String(r.chassi).trim().toUpperCase() : '';
    const renavam = r.renavam ? String(r.renavam).replace(/\D/g, '') : '';
    if (!placa || !r.marca || !r.modelo) {
      errors.push({ linha: i + 1, placa: r.placa || '', motivo: 'Placa, marca e modelo são obrigatórios' });
      continue;
    }
    if (existingPlates.has(placa)) {
      skipped.push({ linha: i + 1, placa, motivo: 'Placa duplicada (já cadastrada na frota)' });
      continue;
    }
    if (chassi && existingChassis.has(chassi)) {
      skipped.push({ linha: i + 1, placa, motivo: `Chassi ${chassi} duplicado` });
      continue;
    }
    if (renavam && existingRenavams.has(renavam)) {
      skipped.push({ linha: i + 1, placa, motivo: `RENAVAM ${renavam} duplicado` });
      continue;
    }
    try {
      const branch_id = ctx.branchId || r.branch_id || branchByName.get(String(r.filial || '').toLowerCase()) || branches[0]?.id || null;
      const category_id = r.category_id || catByName.get(String(r.categoria || '').toLowerCase()) || categories[0]?.id || null;
      const v = await createVehicle(ctx, { ...r, placa, chassi: chassi || null, renavam: renavam || null, branch_id, category_id });
      existingPlates.add(placa);
      if (chassi) existingChassis.add(chassi);
      if (renavam) existingRenavams.add(renavam);
      created.push(v);
    } catch (e) {
      errors.push({ linha: i + 1, placa, motivo: e.message });
    }
  }
  return { total_linhas: rows.length, importados: created.length, duplicados_ignorados: skipped.length, erros: errors.length, detalhes_duplicados: skipped, detalhes_erros: errors };
}

// ── Combustível, Recarga Elétrica, Pedágios, Tags & Telemetria ──
async function listFuelTolls(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.tipo) where.tipo = q.tipo;
  return prisma.rentFuelTollLog.findMany({
    where,
    include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true } } },
    orderBy: { data: 'desc' },
    take: Math.min(Number(q.limit || 200), 1000),
  });
}

async function createFuelToll(ctx, data) {
  if (!data.vehicle_id || !data.tipo) throw badRequest('Veículo e tipo são obrigatórios');
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId } });
  if (!v) throw notFound('Veículo');

  let txId = null;
  const valor = round2(data.valor || 0);
  if (data.lancar_financeiro && valor > 0) {
    const dt = toDate(data.data) || new Date();
    const tx = await prisma.bizTransaction.create({
      data: {
        company_id: ctx.companyId,
        tipo: 'DESPESA',
        descricao: `${data.tipo} — ${v.placa} (${data.fornecedor || data.local || 'Operacional'})`,
        valor,
        vencimento: dt,
        competencia: new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), 1)),
        status: data.pago ? 'PAGO' : 'PENDENTE',
        valor_pago: data.pago ? valor : 0,
        data_pagamento: data.pago ? dt : null,
        vehicle_id: v.id,
        rental_id: data.rental_id || null,
        branch_id: v.branch_id || null,
        rent_categoria: data.tipo === 'PEDAGIO' || data.tipo === 'ESTACIONAMENTO' ? 'PEDAGIO' : 'COMBUSTIVEL',
        origem: 'LOCADORA',
        created_by: ctx.userId || null,
      },
    });
    txId = tx.id;
  }

  const log = await prisma.rentFuelTollLog.create({
    data: {
      company_id: ctx.companyId,
      vehicle_id: v.id,
      rental_id: data.rental_id || null,
      tipo: data.tipo,
      data: toDate(data.data) || new Date(),
      km: data.km ? Number(data.km) : null,
      litros_kwh: data.litros_kwh != null && data.litros_kwh !== '' ? Number(data.litros_kwh) : null,
      valor,
      fornecedor: data.fornecedor || null,
      tag_cartao: data.tag_cartao || null,
      local: data.local || null,
      origem: data.origem || 'MANUAL',
      transaction_id: txId,
    },
    include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true } } },
  });

  if (data.km && Number(data.km) > v.km_atual) {
    await recordMileage(ctx, v.id, { km_novo: Number(data.km), origem: data.tipo === 'ABASTECIMENTO' ? 'ABASTECIMENTO' : 'TELEMETRIA', rental_id: data.rental_id });
  }
  return log;
}

// ── Desmobilização e Renovação de Frota ──
async function listDemobilizationCandidates(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  const scopedBranch = ctx.branchId || q.branch_id;
  if (scopedBranch) where.branch_id = scopedBranch;
  if (q.status) where.status = q.status;
  if (q.q) {
    where.OR = [
      { placa: { contains: String(q.q), mode: 'insensitive' } },
      { marca: { contains: String(q.q), mode: 'insensitive' } },
      { modelo: { contains: String(q.q), mode: 'insensitive' } },
    ];
  }
  const vehicles = await prisma.rentVehicle.findMany({
    where,
    include: {
      ...VEHICLE_INCLUDE,
      _count: { select: { workOrders: true, rentals: true, claims: true } },
    },
  });

  const woSums = await prisma.rentWorkOrder.groupBy({
    by: ['vehicle_id'],
    where: { company_id: ctx.companyId, status: { not: 'CANCELADA' } },
    _sum: { custo_total: true },
  });
  const woByVeh = new Map(woSums.map((w) => [w.vehicle_id, num(w._sum.custo_total)]));

  const nowYear = new Date().getFullYear();
  let rows = vehicles.map((v) => {
    const idade = v.ano_modelo ? Math.max(0, nowYear - v.ano_modelo) : 0;
    const manut = woByVeh.get(v.id) || 0;
    const aq = num(v.valor_aquisicao);
    const ratioManut = aq > 0 ? round2((manut / aq) * 100) : 0;
    let score = 0;
    const motivos = [];
    if (v.km_atual >= 80000) { score += 35; motivos.push(`Alta quilometragem (${v.km_atual.toLocaleString('pt-BR')} km)`); }
    else if (v.km_atual >= 50000) { score += 15; motivos.push(`Quilometragem intermediária (${v.km_atual.toLocaleString('pt-BR')} km)`); }
    if (idade >= 3) { score += 25; motivos.push(`Idade ${idade} ano(s)`); }
    if (v._count.workOrders >= 4 || ratioManut >= 15) { score += 25; motivos.push(`Manutenção acumulada (${ratioManut}% do valor)`); }
    if (v._count.claims > 0) { score += 15; motivos.push(`${v._count.claims} sinistro(s)`); }
    return {
      ...v,
      idade_anos: idade,
      custo_manutencao_acumulado: manut,
      percentual_manutencao_aquisicao: ratioManut,
      score_renovacao: Math.min(100, score),
      recomendacao: v.status === 'VENDIDO' ? 'VENDIDO' : v.status === 'EM_DESMOBILIZACAO' ? 'EM_DESMOBILIZACAO' : score >= 50 ? 'CANDIDATO_VENDA' : score >= 25 ? 'MONITORAR' : 'MANTER_FROTA',
      motivos,
    };
  });
  if (q.recomendacao) rows = rows.filter((r) => r.recomendacao === q.recomendacao);
  rows.sort((a, b) => b.score_renovacao - a.score_renovacao);

  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  if (paginated) {
    return { items: rows.slice(skip, skip + limit), pagination: buildPaginationMeta(rows.length, page, limit) };
  }
  return rows;
}

async function demobilizeVehicle(ctx, id, { acao = 'INICIAR', valor_venda, comprador_nome, comprador_documento, observacoes, lancar_financeiro = true } = {}) {
  const cur = await prisma.rentVehicle.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Veículo');
  if (cur.status === 'LOCADO') throw badRequest('Não é possível desmobilizar um veículo atualmente locado.');

  const status_novo = acao === 'CONCLUIR_VENDA' ? 'VENDIDO' : 'EM_DESMOBILIZACAO';
  if (acao === 'CONCLUIR_VENDA' && (!valor_venda || Number(valor_venda) <= 0)) {
    throw badRequest('Informe o valor de venda para concluir a desmobilização');
  }

  const upd = await prisma.$transaction(async (tx) => {
    const v = await tx.rentVehicle.update({
      where: { id },
      data: {
        status: status_novo,
        disponivel_para_locacao: false,
        data_desmobilizacao: new Date(),
        ...(valor_venda !== undefined && { valor_venda: round2(valor_venda) }),
        ...(comprador_nome !== undefined && { comprador_nome }),
        ...(comprador_documento !== undefined && { comprador_documento }),
        ...(observacoes && { observacoes }),
      },
      include: VEHICLE_INCLUDE,
    });
    await tx.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: id,
        status_anterior: cur.status,
        status_novo,
        motivo: acao === 'CONCLUIR_VENDA' ? `Venda concluída para ${comprador_nome || 'comprador'} por R$ ${round2(valor_venda)}` : 'Veículo colocado em desmobilização',
        origem: ctx.origem || 'APP',
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
    if (acao === 'CONCLUIR_VENDA' && lancar_financeiro) {
      const now = new Date();
      await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: `Venda / Desmobilização ${cur.placa} (${cur.marca} ${cur.modelo})`,
          valor: round2(valor_venda),
          vencimento: now,
          competencia: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
          status: 'PENDENTE',
          vehicle_id: id,
          branch_id: cur.branch_id || null,
          rent_categoria: 'VENDA_VEICULO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
    }
    return v;
  });
  await audit(ctx, 'demobilize', 'veiculo', id, `${cur.placa}: ${acao}`);
  return upd;
}

module.exports = {
  listVehicles,
  getVehicleDossier,
  createVehicle,
  updateVehicle,
  changeVehicleStatus,
  recordMileage,
  previewVehiclesImport,
  importVehicles,
  listFuelTolls,
  createFuelToll,
  listDemobilizationCandidates,
  demobilizeVehicle,
};
