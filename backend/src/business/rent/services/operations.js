// Operações Freedom Rent: clientes/condutores, disponibilidade/reservas, contratos/locações, funil 17 etapas, entregas/devoluções e vistorias
const crypto = require('crypto');
const prisma = require('../../db');
const { HttpError, badRequest, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { num, round2 } = require('../../lib/money');
const { toDate } = require('../../lib/dates');
const { FUNNEL_STAGES, NON_ALLOCATABLE_STATUSES, DEFAULT_RENT_CONFIG } = require('../constants');
const { assertDemoAllowed } = require('../lib/demoGuard');
const { ensureRentChartAccounts } = require('../../services/seed');
const { recordMileage } = require('./fleet');
const { parsePageParams, buildPaginationMeta } = require('./pagination');

const digits = (s) => (s ? String(s).replace(/\D/g, '') : s);

// ── Clientes & Condutores Adicionais (reutiliza BizClient) ──
async function listClients(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.tipo_pessoa) where.tipo_pessoa = q.tipo_pessoa;
  if (q.q) {
    where.OR = [
      { nome: { contains: String(q.q), mode: 'insensitive' } },
      { nome_fantasia: { contains: String(q.q), mode: 'insensitive' } },
      { documento: { contains: String(q.q), mode: 'insensitive' } },
      { cnh_numero: { contains: String(q.q), mode: 'insensitive' } },
      { email: { contains: String(q.q), mode: 'insensitive' } },
    ];
  }
  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'nome',
    allowedSorts: ['nome', 'tipo_pessoa', 'status', 'created_date'],
  });
  const include = {
    additionalDrivers: { where: { ativo: true } },
    _count: { select: { rentRentals: true, rentFines: true, transactions: true } },
  };
  const orderBy = sort ? { [sort]: dir } : { nome: 'asc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.bizClient.count({ where }),
      prisma.bizClient.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.bizClient.findMany({
    where,
    include,
    orderBy,
    take: Math.min(Number(q.limit || 300), 1000),
  });
}

async function getClientDossier(ctx, id) {
  const c = await prisma.bizClient.findFirst({
    where: { id, company_id: ctx.companyId },
    include: {
      additionalDrivers: true,
      rentRentals: {
        include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true } } },
        orderBy: { data_inicio: 'desc' },
      },
      rentFines: { orderBy: { data_infracao: 'desc' } },
      transactions: { where: { status: { not: 'CANCELADO' } }, orderBy: { vencimento: 'desc' }, take: 50 },
    },
  });
  if (!c) throw notFound('Cliente');
  return c;
}

async function upsertClient(ctx, id, data) {
  const payload = {};
  const strFields = [
    'tipo_pessoa', 'nome', 'nome_fantasia', 'email', 'telefone', 'whatsapp', 'contato_nome',
    'segmento', 'origem', 'status', 'observacoes', 'cnh_numero', 'cnh_categoria',
    'responsavel_financeiro', 'responsavel_frota', 'restricao_motivo', 'validacao_externa_status',
  ];
  for (const f of strFields) if (data[f] !== undefined) payload[f] = data[f] === '' ? null : data[f];
  if (data.documento !== undefined) payload.documento = digits(data.documento) || null;
  if (data.cnh_validade !== undefined) payload.cnh_validade = toDate(data.cnh_validade);
  if (data.limite_credito !== undefined) payload.limite_credito = data.limite_credito === '' || data.limite_credito === null ? null : round2(data.limite_credito);
  if (data.restricao_ativa !== undefined) payload.restricao_ativa = !!data.restricao_ativa;
  if (data.endereco !== undefined) payload.endereco = data.endereco;
  if (data.documentos !== undefined) payload.documentos = data.documentos;
  if (data.tags !== undefined) payload.tags = data.tags;

  if (!id) {
    if (!payload.nome) throw badRequest('Nome/Razão social do cliente é obrigatório');
    payload.portal_token = crypto.randomBytes(18).toString('hex');
    const c = await prisma.bizClient.create({ data: { company_id: ctx.companyId, ...payload } });
    await audit(ctx, 'create', 'cliente_locadora', c.id, `Cliente ${c.nome} cadastrado`);
    return c;
  }
  const existing = await prisma.bizClient.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!existing) throw notFound('Cliente');
  if (!existing.portal_token) payload.portal_token = crypto.randomBytes(18).toString('hex');
  const c = await prisma.bizClient.update({ where: { id }, data: payload });
  await audit(ctx, 'update', 'cliente_locadora', id, `Cliente ${c.nome} atualizado`);
  return c;
}

async function addDriver(ctx, clientId, data) {
  const cl = await prisma.bizClient.findFirst({ where: { id: clientId, company_id: ctx.companyId } });
  if (!cl) throw notFound('Cliente');
  if (!data.nome) throw badRequest('Nome do condutor adicional é obrigatório');
  return prisma.rentAdditionalDriver.create({
    data: {
      company_id: ctx.companyId,
      client_id: clientId,
      nome: data.nome,
      cpf: digits(data.cpf) || null,
      cnh_numero: data.cnh_numero || null,
      cnh_categoria: data.cnh_categoria || null,
      cnh_validade: toDate(data.cnh_validade),
      telefone: data.telefone || null,
      email: data.email || null,
    },
  });
}

async function removeDriver(ctx, clientId, driverId) {
  const d = await prisma.rentAdditionalDriver.findFirst({ where: { id: driverId, client_id: clientId, company_id: ctx.companyId } });
  if (!d) throw notFound('Condutor adicional');
  await prisma.rentAdditionalDriver.update({ where: { id: driverId }, data: { ativo: false } });
  return { success: true };
}

// ── Verificação transacional de conflito de alocação de veículo ──
async function assertNoVehicleConflict(tx, companyId, vehicleId, start, end, { excludeReservationId = null, excludeRentalId = null, allowCurrentStatus = false } = {}) {
  if (!vehicleId) return;
  const v = await tx.rentVehicle.findFirst({ where: { id: vehicleId, company_id: companyId } });
  if (!v) throw notFound('Veículo');
  if (!allowCurrentStatus && NON_ALLOCATABLE_STATUSES.has(v.status)) {
    throw new HttpError(409, `Veículo ${v.placa} não está disponível para alocação (status atual: ${v.status})`);
  }

  const resConflict = await tx.rentReservation.findFirst({
    where: {
      company_id: companyId,
      vehicle_id: vehicleId,
      status: { in: ['PRE_RESERVA', 'CONFIRMADA'] },
      ...(excludeReservationId && { id: { not: excludeReservationId } }),
      AND: [{ data_retirada: { lt: end } }, { data_devolucao: { gt: start } }],
    },
  });
  if (resConflict) {
    throw new HttpError(409, `Conflito de agenda: veículo ${v.placa} já possui reserva (${resConflict.codigo}) neste período`);
  }

  const rentalConflict = await tx.rentRental.findFirst({
    where: {
      company_id: companyId,
      vehicle_id: vehicleId,
      status: { in: ['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO'] },
      ...(excludeRentalId && { id: { not: excludeRentalId } }),
      AND: [{ data_inicio: { lt: end } }, { data_fim_prevista: { gt: start } }],
    },
  });
  if (rentalConflict) {
    throw new HttpError(409, `Conflito de agenda: veículo ${v.placa} já está alocado no contrato ${rentalConflict.codigo} neste período`);
  }
}

// ── Disponibilidade & Reservas ──
async function getAvailability(ctx, q = {}) {
  const from = toDate(q.from) || new Date();
  const to = toDate(q.to) || new Date(from.getTime() + 14 * 86400000);
  const vehWhere = { company_id: ctx.companyId, status: { notIn: ['VENDIDO', 'INATIVO'] } };
  if (q.branch_id || ctx.branchId) vehWhere.branch_id = q.branch_id || ctx.branchId;
  if (q.category_id) vehWhere.category_id = q.category_id;

  const [vehicles, reservations, rentals] = await Promise.all([
    prisma.rentVehicle.findMany({
      where: vehWhere,
      include: { category: { select: { id: true, nome: true } }, branch: { select: { id: true, nome: true } } },
      orderBy: [{ category_id: 'asc' }, { modelo: 'asc' }],
    }),
    prisma.rentReservation.findMany({
      where: {
        company_id: ctx.companyId,
        status: { in: ['PRE_RESERVA', 'CONFIRMADA'] },
        data_retirada: { lte: to },
        data_devolucao: { gte: from },
      },
      include: { client: { select: { id: true, nome: true } } },
    }),
    prisma.rentRental.findMany({
      where: {
        company_id: ctx.companyId,
        status: { in: ['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO'] },
        data_inicio: { lte: to },
        data_fim_prevista: { gte: from },
      },
      include: { client: { select: { id: true, nome: true } } },
    }),
  ]);

  const busyIds = new Set([
    ...reservations.filter((r) => r.vehicle_id).map((r) => r.vehicle_id),
    ...rentals.filter((r) => r.vehicle_id).map((r) => r.vehicle_id),
  ]);

  return {
    periodo: { from, to },
    total_veiculos: vehicles.length,
    disponiveis_no_periodo: vehicles.filter((v) => !NON_ALLOCATABLE_STATUSES.has(v.status) && !busyIds.has(v.id)).length,
    vehicles: vehicles.map((v) => ({
      ...v,
      reservas: reservations.filter((r) => r.vehicle_id === v.id),
      locacoes: rentals.filter((l) => l.vehicle_id === v.id),
      livre_no_periodo: !NON_ALLOCATABLE_STATUSES.has(v.status) && !busyIds.has(v.id),
    })),
    reservas_sem_veiculo: reservations.filter((r) => !r.vehicle_id),
  };
}

async function listReservations(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.modalidade) where.modalidade = q.modalidade;
  const scopedBranch = ctx.branchId || q.branch_id;
  if (scopedBranch) where.pickup_branch_id = scopedBranch;
  if (q.q) {
    where.OR = [
      { codigo: { contains: String(q.q), mode: 'insensitive' } },
      { client: { nome: { contains: String(q.q), mode: 'insensitive' } } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const include = {
    client: { select: { id: true, nome: true, documento: true, telefone: true } },
    category: { select: { id: true, nome: true, tarifa_diaria: true } },
    vehicle: { select: { id: true, placa: true, marca: true, modelo: true, status: true } },
    pickupBranch: { select: { id: true, nome: true } },
    returnBranch: { select: { id: true, nome: true } },
  };
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const orderBy = { data_retirada: 'asc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentReservation.count({ where }),
      prisma.rentReservation.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentReservation.findMany({
    where,
    include,
    orderBy,
    take: 300,
  });
}

async function createReservation(ctx, data) {
  const start = toDate(data.data_retirada);
  const end = toDate(data.data_devolucao);
  if (!start || !end || end <= start) throw badRequest('Informe datas de retirada e devolução válidas (devolução posterior à retirada)');

  const count = await prisma.rentReservation.count({ where: { company_id: ctx.companyId } });
  const codigo = data.codigo || `RES-${String(count + 1).padStart(4, '0')}`;

  const created = await prisma.$transaction(async (tx) => {
    if (data.vehicle_id && ['PRE_RESERVA', 'CONFIRMADA'].includes(data.status || 'CONFIRMADA')) {
      await assertNoVehicleConflict(tx, ctx.companyId, data.vehicle_id, start, end);
    }
    const r = await tx.rentReservation.create({
      data: {
        company_id: ctx.companyId,
        codigo,
        client_id: data.client_id || null,
        category_id: data.category_id || null,
        vehicle_id: data.vehicle_id || null,
        pickup_branch_id: data.pickup_branch_id || null,
        return_branch_id: data.return_branch_id || data.pickup_branch_id || null,
        modalidade: data.modalidade || 'DIARIA',
        status: data.status || 'CONFIRMADA',
        data_retirada: start,
        data_devolucao: end,
        valor_previsto: round2(data.valor_previsto || 0),
        valor_caucao: round2(data.valor_caucao || 0),
        protecao_nome: data.protecao_nome || null,
        servicos_extras: data.servicos_extras || [],
        origem: data.origem || 'BALCAO',
        observacoes: data.observacoes || null,
        created_by: ctx.userId || null,
      },
      include: {
        client: { select: { id: true, nome: true } },
        category: { select: { id: true, nome: true } },
        vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      },
    });
    if (r.vehicle_id && r.status === 'CONFIRMADA') {
      const v = await tx.rentVehicle.findUnique({ where: { id: r.vehicle_id } });
      if (v && v.status === 'DISPONIVEL') {
        await tx.rentVehicle.update({ where: { id: v.id }, data: { status: 'RESERVADO', disponivel_para_locacao: false } });
        await tx.rentVehicleStatusLog.create({
          data: {
            company_id: ctx.companyId,
            vehicle_id: v.id,
            status_anterior: 'DISPONIVEL',
            status_novo: 'RESERVADO',
            motivo: `Reserva ${r.codigo} confirmada`,
            user_id: ctx.userId || null,
            user_email: ctx.email || null,
          },
        });
      }
    }
    return r;
  }, { isolationLevel: 'Serializable' });

  await audit(ctx, 'create', 'reserva', created.id, `Reserva ${created.codigo} criada`);
  return created;
}

async function updateReservationStatus(ctx, id, { status, vehicle_id, motivo } = {}) {
  const cur = await prisma.rentReservation.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Reserva');

  const upd = await prisma.$transaction(async (tx) => {
    const targetVeh = vehicle_id !== undefined ? vehicle_id : cur.vehicle_id;
    const targetStatus = status || cur.status;
    if (targetVeh && ['PRE_RESERVA', 'CONFIRMADA'].includes(targetStatus)) {
      await assertNoVehicleConflict(tx, ctx.companyId, targetVeh, cur.data_retirada, cur.data_devolucao, {
        excludeReservationId: id,
        allowCurrentStatus: targetVeh === cur.vehicle_id,
      });
    }
    const r = await tx.rentReservation.update({
      where: { id },
      data: {
        status: targetStatus,
        ...(vehicle_id !== undefined && { vehicle_id: vehicle_id || null }),
        ...(motivo && { observacoes: [cur.observacoes, motivo].filter(Boolean).join(' | ') }),
      },
    });
    if (['CANCELADA', 'NO_SHOW'].includes(targetStatus) && cur.vehicle_id) {
      const v = await tx.rentVehicle.findUnique({ where: { id: cur.vehicle_id } });
      if (v && v.status === 'RESERVADO') {
        await tx.rentVehicle.update({ where: { id: v.id }, data: { status: 'DISPONIVEL', disponivel_para_locacao: true } });
        await tx.rentVehicleStatusLog.create({
          data: {
            company_id: ctx.companyId,
            vehicle_id: v.id,
            status_anterior: 'RESERVADO',
            status_novo: 'DISPONIVEL',
            motivo: `Reserva ${cur.codigo} marcada como ${targetStatus}`,
            user_id: ctx.userId || null,
            user_email: ctx.email || null,
          },
        });
      }
    }
    return r;
  }, { isolationLevel: 'Serializable' });

  await audit(ctx, 'update', 'reserva', id, `Reserva ${cur.codigo} → ${upd.status}`);
  return upd;
}

// ── Contratos, Locações & Funil Operacional (17 etapas) ──
function renderContractText(template, rental, company, client, vehicle) {
  const base = template?.conteudo || (
    'CONTRATO DE LOCAÇÃO DE VEÍCULO Nº {{codigo}}\n\n' +
    'LOCADORA: {{empresa_nome}} (CNPJ {{empresa_cnpj}})\n' +
    'LOCATÁRIO: {{cliente_nome}} (CPF/CNPJ {{cliente_documento}} | CNH {{cliente_cnh}})\n' +
    'VEÍCULO: {{veiculo_desc}} — PLACA {{veiculo_placa}} — KM SAÍDA {{km_saida}}\n' +
    'MODALIDADE: {{modalidade}} | PERÍODO: {{data_inicio}} até {{data_fim}}\n' +
    'VALOR TARIFA: R$ {{valor_total}} | CAUÇÃO: R$ {{valor_caucao}}\n\n' +
    'CLÁUSULAS GERAIS:\n' +
    '1. O locatário declara receber o veículo em perfeitas condições conforme vistoria digital anexa.\n' +
    '2. Multas de trânsito e avarias identificadas no período são de responsabilidade do locatário, acrescidas de taxa administrativa contratual.\n' +
    '3. Documento demonstrativo gerado localmente pelo Freedom Rent (sem validade jurídica até integração com provedor de assinatura).'
  );
  const map = {
    '{{codigo}}': rental.codigo,
    '{{empresa_nome}}': company?.nome_fantasia || company?.razao_social || 'Locadora',
    '{{empresa_cnpj}}': company?.cnpj || '—',
    '{{cliente_nome}}': client?.nome || '—',
    '{{cliente_documento}}': client?.documento || '—',
    '{{cliente_cnh}}': client?.cnh_numero || '—',
    '{{veiculo_desc}}': vehicle ? `${vehicle.marca} ${vehicle.modelo} ${vehicle.versao || ''}`.trim() : 'A definir',
    '{{veiculo_placa}}': vehicle?.placa || '—',
    '{{km_saida}}': String(rental.km_saida ?? vehicle?.km_atual ?? 0),
    '{{modalidade}}': rental.modalidade,
    '{{data_inicio}}': new Date(rental.data_inicio).toLocaleDateString('pt-BR'),
    '{{data_fim}}': new Date(rental.data_fim_prevista).toLocaleDateString('pt-BR'),
    '{{valor_total}}': num(rental.valor_total_previsto).toFixed(2),
    '{{valor_caucao}}': num(rental.valor_caucao).toFixed(2),
  };
  let out = base;
  for (const [k, v] of Object.entries(map)) out = out.split(k).join(v);
  return out;
}

const RENTAL_INCLUDE = {
  client: { select: { id: true, nome: true, nome_fantasia: true, documento: true, cnh_numero: true, cnh_validade: true, telefone: true, email: true, restricao_ativa: true } },
  vehicle: { select: { id: true, placa: true, marca: true, modelo: true, versao: true, km_atual: true, status: true, combustivel: true } },
  category: { select: { id: true, nome: true } },
  pickupBranch: { select: { id: true, nome: true } },
  returnBranch: { select: { id: true, nome: true } },
  _count: { select: { inspections: true, fines: true, claims: true } },
};

async function listRentals(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.modalidade) where.modalidade = q.modalidade;
  if (q.etapa_funil) where.etapa_funil = Number(q.etapa_funil);
  const scopedBranch = ctx.branchId || q.branch_id;
  if (scopedBranch) where.pickup_branch_id = scopedBranch;
  if (q.responsavel) where.responsavel = { contains: String(q.responsavel), mode: 'insensitive' };
  if (q.from) where.data_inicio = { ...(where.data_inicio || {}), gte: toDate(q.from) };
  if (q.to) where.data_fim_prevista = { ...(where.data_fim_prevista || {}), lte: new Date(toDate(q.to).getTime() + 86399999) };
  if (q.client_id) where.client_id = q.client_id;
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.q) {
    where.OR = [
      { codigo: { contains: String(q.q), mode: 'insensitive' } },
      { client: { nome: { contains: String(q.q), mode: 'insensitive' } } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
      { vehicle: { modelo: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'created_date',
    allowedSorts: ['codigo', 'data_inicio', 'data_fim_prevista', 'valor_total_previsto', 'status', 'created_date'],
  });
  const orderBy = sort ? [{ [sort]: dir }] : [{ created_date: 'desc' }];
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentRental.count({ where }),
      prisma.rentRental.findMany({ where, include: RENTAL_INCLUDE, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentRental.findMany({
    where,
    include: RENTAL_INCLUDE,
    orderBy,
    take: Math.min(Number(q.limit || 300), 1000),
  });
}

async function getRental(ctx, id) {
  const r = await prisma.rentRental.findFirst({
    where: { id, company_id: ctx.companyId, ...(ctx.branchId && { pickup_branch_id: ctx.branchId }) },
    include: {
      ...RENTAL_INCLUDE,
      inspections: { orderBy: { data_vistoria: 'asc' } },
      fines: true,
      claims: true,
    },
  });
  if (!r) throw notFound('Locação/Contrato');
  const transactions = await prisma.bizTransaction.findMany({
    where: { company_id: ctx.companyId, rental_id: id, status: { not: 'CANCELADO' } },
    orderBy: { vencimento: 'asc' },
  });
  return { ...r, transactions, caucao_resumo: summarizeRentalDeposits(r, transactions) };
}

function summarizeRentalDeposits(rental, transactions = []) {
  const caucaoTx = transactions.filter((t) => t.rent_categoria === 'CAUCAO' && t.status !== 'CANCELADO');
  const devTx = transactions.filter((t) => t.rent_categoria === 'DEVOLUCAO_CAUCAO' && t.status !== 'CANCELADO');
  const recebida = round2(caucaoTx.reduce((s, t) => s + num(t.valor_pago), 0));
  const pendente = round2(caucaoTx.reduce((s, t) => s + Math.max(0, num(t.valor) - num(t.valor_pago)), 0));
  const utilizada = round2(devTx.filter((t) => String(t.observacoes || '').includes('[CAUCAO_UTILIZADA]')).reduce((s, t) => s + num(t.valor_pago || t.valor), 0));
  const devolvida = round2(devTx.filter((t) => !String(t.observacoes || '').includes('[CAUCAO_UTILIZADA]')).reduce((s, t) => s + num(t.valor_pago || t.valor), 0));
  const retida = round2(Math.max(0, recebida - devolvida - utilizada));
  return {
    valor_previsto: round2(rental?.valor_caucao || 0),
    recebida,
    pendente,
    devolvida,
    utilizada,
    retida,
    status: rental?.caucao_status || (retida > 0 ? 'RETIDA' : devolvida > 0 ? 'DEVOLVIDA' : 'PENDENTE'),
    classificacao_contabil: 'PASSIVO_CIRCULANTE_DEPOSITO_TERCEIROS',
    nota_contabil: 'Caução restituível contabilizada em conta de passivo não operacional (1.3.03 / 9.1.05). Somente valores utilizados para quitar obrigações convertem-se em receita operacional.',
  };
}

async function createRental(ctx, data) {
  if (!data.client_id) throw badRequest('Cliente é obrigatório');
  const start = toDate(data.data_inicio);
  const end = toDate(data.data_fim_prevista);
  if (!start || !end || end <= start) throw badRequest('Período da locação inválido');

  const client = await prisma.bizClient.findFirst({ where: { id: data.client_id, company_id: ctx.companyId } });
  if (!client) throw notFound('Cliente');
  if (client.restricao_ativa) throw badRequest(`Cliente com restrição cadastral: ${client.restricao_motivo || 'consulte o financeiro'}`);

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId } });
  const maxNum = await prisma.rentRental.aggregate({ where: { company_id: ctx.companyId }, _max: { numero: true } });
  const numero = (maxNum._max.numero || 0) + 1;
  const codigo = data.codigo || `LOC-${String(numero).padStart(4, '0')}`;

  const valorTarifa = round2(data.valor_tarifa || 0);
  const valorProtecao = round2(data.valor_protecao || 0);
  const valorTaxas = round2(data.valor_taxas || 0);
  const valorDesconto = round2(data.valor_desconto || 0);
  const totalPrevisto = round2(data.valor_total_previsto || Math.max(0, valorTarifa + valorProtecao + valorTaxas - valorDesconto));

  const template = data.template_id
    ? await prisma.rentContractTemplate.findFirst({ where: { id: data.template_id, company_id: ctx.companyId } })
    : await prisma.rentContractTemplate.findFirst({ where: { company_id: ctx.companyId, padrao: true, ativo: true } });

  const created = await prisma.$transaction(async (tx) => {
    let vehicle = null;
    if (data.vehicle_id) {
      await assertNoVehicleConflict(tx, ctx.companyId, data.vehicle_id, start, end, {
        excludeReservationId: data.reservation_id || null,
        allowCurrentStatus: !!data.reservation_id,
      });
      vehicle = await tx.rentVehicle.findUnique({ where: { id: data.vehicle_id } });
    }

    const etapa = Number(data.etapa_funil || (data.reservation_id ? 4 : 3));
    const status = data.status || (etapa >= 11 && etapa <= 16 ? 'ATIVA' : etapa === 17 ? 'ENCERRADA' : 'CONFIRMADA');
    const draft = {
      codigo,
      modalidade: data.modalidade || 'DIARIA',
      data_inicio: start,
      data_fim_prevista: end,
      km_saida: data.km_saida ?? vehicle?.km_atual ?? 0,
      valor_total_previsto: totalPrevisto,
      valor_caucao: round2(data.valor_caucao || 0),
    };

    const rental = await tx.rentRental.create({
      data: {
        company_id: ctx.companyId,
        numero,
        codigo,
        reservation_id: data.reservation_id || null,
        client_id: client.id,
        driver_id: data.driver_id || null,
        vehicle_id: data.vehicle_id || null,
        category_id: data.category_id || vehicle?.category_id || null,
        pickup_branch_id: data.pickup_branch_id || vehicle?.branch_id || null,
        return_branch_id: data.return_branch_id || data.pickup_branch_id || vehicle?.branch_id || null,
        cost_center_id: data.cost_center_id || vehicle?.cost_center_id || null,
        template_id: template?.id || null,
        modalidade: draft.modalidade,
        etapa_funil: etapa,
        status,
        data_inicio: start,
        data_fim_prevista: end,
        periodicidade_cobranca: data.periodicidade_cobranca || 'UNICA',
        valor_tarifa: valorTarifa,
        valor_protecao: valorProtecao,
        valor_taxas: valorTaxas,
        valor_desconto: valorDesconto,
        valor_total_previsto: totalPrevisto,
        valor_caucao: draft.valor_caucao,
        caucao_status: draft.valor_caucao > 0 ? (data.caucao_status || 'PENDENTE') : 'DEVOLVIDA',
        km_franquia: data.km_franquia != null && data.km_franquia !== '' ? Number(data.km_franquia) : null,
        km_livre: !!data.km_livre,
        valor_km_excedente: round2(data.valor_km_excedente || 0),
        km_saida: draft.km_saida,
        contrato_texto: data.contrato_texto || renderContractText(template, draft, company, client, vehicle),
        responsavel: data.responsavel || ctx.email || null,
        sla_horas_substituicao: data.sla_horas_substituicao ? Number(data.sla_horas_substituicao) : null,
        historico_funil: [{ etapa, nome: FUNNEL_STAGES.find((s) => s.etapa === etapa)?.nome || `Etapa ${etapa}`, data: new Date().toISOString(), autor: ctx.email || 'sistema' }],
        observacoes: data.observacoes || null,
        created_by: ctx.userId || null,
      },
      include: RENTAL_INCLUDE,
    });

    if (data.reservation_id) {
      await tx.rentReservation.updateMany({
        where: { id: data.reservation_id, company_id: ctx.companyId },
        data: { status: 'CONVERTIDA', rental_id: rental.id },
      });
    }

    if (data.gerar_financeiro !== false && totalPrevisto > 0) {
      await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: `Locação ${codigo} — ${client.nome}`,
          valor: totalPrevisto,
          vencimento: start,
          competencia: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)),
          status: 'PENDENTE',
          client_id: client.id,
          vehicle_id: rental.vehicle_id,
          rental_id: rental.id,
          branch_id: rental.pickup_branch_id,
          cost_center_id: rental.cost_center_id,
          rent_categoria: 'LOCACAO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
    }
    if (data.gerar_financeiro !== false && draft.valor_caucao > 0) {
      const rentAccounts = await ensureRentChartAccounts(tx, ctx.companyId);
      await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: `Caução contrato ${codigo} — ${client.nome}`,
          valor: draft.valor_caucao,
          vencimento: start,
          competencia: new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1)),
          status: 'PENDENTE',
          client_id: client.id,
          vehicle_id: rental.vehicle_id,
          rental_id: rental.id,
          branch_id: rental.pickup_branch_id,
          account_id: rentAccounts['1.3.03']?.id || null,
          rent_categoria: 'CAUCAO',
          origem: 'LOCADORA',
          observacoes: 'Caução de garantia (Passivo circulante) — não contabilizar como receita operacional.',
          created_by: ctx.userId || null,
        },
      });
    }
    return rental;
  }, { isolationLevel: 'Serializable' });

  await audit(ctx, 'create', 'locacao', created.id, `Contrato/Locação ${created.codigo} criado`);
  return created;
}

async function updateRental(ctx, id, data) {
  const cur = await prisma.rentRental.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Locação/Contrato');

  // Regra crítica: contratos assinados não podem ter texto ou valores-base sobrescritos diretamente
  if (cur.contrato_assinado && (data.contrato_texto !== undefined || data.valor_tarifa !== undefined || data.valor_total_previsto !== undefined)) {
    throw badRequest('Contratos assinados não podem ser sobrescritos. Crie um aditivo contratual ou uma nova versão.');
  }

  const patch = {};
  for (const f of ['vehicle_id', 'driver_id', 'pickup_branch_id', 'return_branch_id', 'cost_center_id', 'responsavel', 'observacoes', 'contrato_texto', 'caucao_status']) {
    if (data[f] !== undefined) patch[f] = data[f] === '' ? null : data[f];
  }
  for (const f of ['valor_tarifa', 'valor_protecao', 'valor_taxas', 'valor_desconto', 'valor_total_previsto', 'valor_caucao']) {
    if (data[f] !== undefined) patch[f] = round2(data[f]);
  }
  if (data.data_fim_prevista !== undefined) patch.data_fim_prevista = toDate(data.data_fim_prevista);
  return prisma.rentRental.update({ where: { id }, data: patch, include: RENTAL_INCLUDE });
}

async function signRentalDemo(ctx, id, { assinado_por, metodo = 'ASSINATURA_DEMO_LOCAL' } = {}) {
  assertDemoAllowed('Assinatura demonstrativa de contrato');
  const cur = await prisma.rentRental.findFirst({ where: { id, company_id: ctx.companyId }, include: { client: true } });
  if (!cur) throw notFound('Locação/Contrato');
  if (cur.contrato_assinado) throw badRequest('Este contrato já está assinado');

  const evidences = {
    modo: 'DEMONSTRATIVO_LOCAL',
    aviso: 'Assinatura demonstrativa em ambiente local — sem validade jurídica nem envio a provedor real.',
    metodo,
    hash_documento: crypto.createHash('sha256').update(cur.contrato_texto || cur.codigo).digest('hex'),
    assinado_em: new Date().toISOString(),
    responsavel: ctx.email || 'local',
  };

  const upd = await prisma.rentRental.update({
    where: { id },
    data: {
      contrato_assinado: true,
      assinado_em: new Date(),
      assinado_por: assinado_por || cur.client?.nome || 'Cliente',
      assinatura_evidencias: evidences,
      etapa_funil: cur.etapa_funil < 7 ? 7 : cur.etapa_funil,
    },
    include: RENTAL_INCLUDE,
  });
  await audit(ctx, 'sign', 'locacao', id, `Contrato ${cur.codigo} assinado (modo demonstrativo local)`);
  return upd;
}

async function createAddendum(ctx, id, { tipo = 'ADITIVO', descricao, novo_valor_tarifa, nova_data_fim, motivo } = {}) {
  const cur = await prisma.rentRental.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Locação/Contrato');
  if (!descricao) throw badRequest('Descreva o aditivo/alteração contratual');

  const novaVersao = cur.versao + 1;
  const aditivos = Array.isArray(cur.aditivos) ? [...cur.aditivos] : [];
  aditivos.push({
    versao: novaVersao,
    data: new Date().toISOString(),
    tipo,
    descricao,
    motivo: motivo || null,
    valor_anterior: num(cur.valor_total_previsto),
    valor_novo: novo_valor_tarifa != null ? round2(novo_valor_tarifa) : num(cur.valor_total_previsto),
    data_fim_anterior: cur.data_fim_prevista,
    data_fim_nova: nova_data_fim || cur.data_fim_prevista,
    autor: ctx.email || 'sistema',
  });

  const upd = await prisma.rentRental.update({
    where: { id },
    data: {
      versao: novaVersao,
      aditivos,
      ...(novo_valor_tarifa != null && { valor_total_previsto: round2(novo_valor_tarifa) }),
      ...(nova_data_fim && { data_fim_prevista: toDate(nova_data_fim) }),
    },
    include: RENTAL_INCLUDE,
  });
  await audit(ctx, 'addendum', 'locacao', id, `Aditivo v${novaVersao} (${tipo}) em ${cur.codigo}: ${descricao}`);
  return upd;
}

async function moveFunnelStage(ctx, id, { etapa_funil, observacao, responsavel, prazo_etapa } = {}) {
  const stageNum = Number(etapa_funil);
  const stageDef = FUNNEL_STAGES.find((s) => s.etapa === stageNum);
  if (!stageDef) throw badRequest('Etapa do funil inválida (1 a 17)');

  const cur = await prisma.rentRental.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Locação/Contrato');

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };

  if (stageNum >= 8 && !cur.vehicle_id) {
    throw badRequest(`Para avançar para "${stageDef.nome}", vincule um veículo ao contrato primeiro.`);
  }
  if (stageNum >= 10 && cfg.exigir_contrato_assinado_entrega && !cur.contrato_assinado) {
    throw badRequest(`Para avançar para "${stageDef.nome}", o contrato precisa estar assinado.`);
  }

  const hist = Array.isArray(cur.historico_funil) ? [...cur.historico_funil] : [];
  hist.push({
    de: cur.etapa_funil,
    para: stageNum,
    nome: stageDef.nome,
    observacao: observacao || null,
    data: new Date().toISOString(),
    autor: ctx.email || 'sistema',
  });

  const nextStatus = stageNum >= 11 && stageNum <= 16 ? 'ATIVA' : stageNum === 17 ? 'ENCERRADA' : cur.status;
  const upd = await prisma.rentRental.update({
    where: { id },
    data: {
      etapa_funil: stageNum,
      status: nextStatus,
      ...(responsavel !== undefined && { responsavel }),
      ...(prazo_etapa !== undefined && { prazo_etapa: toDate(prazo_etapa) }),
      historico_funil: hist,
    },
    include: RENTAL_INCLUDE,
  });
  await audit(ctx, 'funnel_move', 'locacao', id, `${cur.codigo}: etapa ${cur.etapa_funil} → ${stageNum} (${stageDef.nome})`);
  return upd;
}

// ── Entrega e Devolução ──
async function deliverRental(ctx, id, { km_saida, combustivel_saida = 'CHEIO', checklist, avarias, assinatura_cliente_nome, responsavel_nome, observacoes } = {}) {
  const cur = await prisma.rentRental.findFirst({
    where: { id, company_id: ctx.companyId },
    include: { client: true, vehicle: true },
  });
  if (!cur) throw notFound('Locação');
  if (!cur.vehicle_id || !cur.vehicle) throw badRequest('Vincule um veículo antes de registrar a entrega');

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };
  if (cfg.exigir_contrato_assinado_entrega && !cur.contrato_assinado) {
    throw badRequest('Entrega bloqueada: contrato ainda não foi assinado.');
  }
  if (cfg.exigir_cnh_valida_entrega && cur.client?.cnh_validade && new Date(cur.client.cnh_validade) < new Date()) {
    throw badRequest('Entrega bloqueada: CNH do cliente/condutor está vencida.');
  }

  const km = km_saida != null ? Number(km_saida) : cur.vehicle.km_atual;
  if (km > cur.vehicle.km_atual) {
    await recordMileage(ctx, cur.vehicle_id, { km_novo: km, origem: 'ENTREGA', rental_id: cur.id });
  }

  const result = await prisma.$transaction(async (tx) => {
    const inspection = await tx.rentInspection.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: cur.vehicle_id,
        rental_id: cur.id,
        tipo: 'SAIDA',
        km,
        nivel_combustivel: combustivel_saida,
        checklist: checklist || { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK', equipamentos: 'OK' },
        avarias: avarias || [],
        assinatura_cliente_nome: assinatura_cliente_nome || cur.client?.nome || null,
        responsavel_nome: responsavel_nome || ctx.email || null,
        observacoes: observacoes || null,
      },
    });

    await tx.rentVehicle.update({
      where: { id: cur.vehicle_id },
      data: { status: 'LOCADO', disponivel_para_locacao: false },
    });
    await tx.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: cur.vehicle_id,
        status_anterior: cur.vehicle.status,
        status_novo: 'LOCADO',
        motivo: `Entrega do contrato ${cur.codigo}`,
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });

    const hist = Array.isArray(cur.historico_funil) ? [...cur.historico_funil] : [];
    hist.push({ de: cur.etapa_funil, para: 12, nome: 'Locação ativa', data: new Date().toISOString(), autor: ctx.email || 'sistema' });

    const rental = await tx.rentRental.update({
      where: { id },
      data: {
        status: 'ATIVA',
        etapa_funil: 12,
        data_entrega_real: new Date(),
        km_saida: km,
        combustivel_saida,
        historico_funil: hist,
      },
      include: RENTAL_INCLUDE,
    });
    return { rental, inspection };
  });

  await audit(ctx, 'deliver', 'locacao', id, `Veículo ${cur.vehicle.placa} entregue no contrato ${cur.codigo} com ${km} km`);
  return result;
}

const FUEL_LEVEL_PCT = { RESERVA: 0.1, '1/4': 0.25, '1/2': 0.5, '3/4': 0.75, CHEIO: 1 };

async function returnRental(ctx, id, {
  km_retorno,
  combustivel_retorno = 'CHEIO',
  data_devolucao_real,
  valor_avarias = 0,
  outras_taxas = 0,
  checklist,
  avarias,
  assinatura_cliente_nome,
  responsavel_nome,
  observacoes,
  confirmar_cobrancas = false,
} = {}) {
  const cur = await prisma.rentRental.findFirst({
    where: { id, company_id: ctx.companyId },
    include: { client: true, vehicle: true, category: true },
  });
  if (!cur) throw notFound('Locação');
  if (!cur.vehicle_id || !cur.vehicle) throw badRequest('Locação sem veículo vinculado');

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };

  const kmSaida = cur.km_saida ?? cur.vehicle.km_atual;
  const kmRet = km_retorno != null ? Number(km_retorno) : kmSaida;
  if (kmRet < kmSaida) throw badRequest(`Quilometragem de retorno (${kmRet} km) não pode ser menor que a de saída (${kmSaida} km)`);

  const dtRet = toDate(data_devolucao_real) || new Date();
  const kmRodados = Math.max(0, kmRet - kmSaida);
  const kmFranquia = cur.km_livre ? null : cur.km_franquia;
  const kmExcedente = kmFranquia != null ? Math.max(0, kmRodados - kmFranquia) : 0;
  const rateKm = num(cur.valor_km_excedente || cur.category?.valor_km_excedente || 0);
  const valorKmExc = round2(kmExcedente * rateKm);

  const saidaFuel = FUEL_LEVEL_PCT[cur.combustivel_saida || 'CHEIO'] ?? 1;
  const retFuel = FUEL_LEVEL_PCT[combustivel_retorno || 'CHEIO'] ?? 1;
  const litrosFaltantes = retFuel < saidaFuel ? round2((saidaFuel - retFuel) * 50) : 0;
  const valorCombustivel = round2(litrosFaltantes * num(cfg.valor_litro_combustivel_diferenca || 6.49));

  const diffMs = dtRet.getTime() - new Date(cur.data_fim_prevista).getTime();
  const tolMs = (cfg.tolerancia_atraso_minutos || 60) * 60000;
  const diasExtras = diffMs > tolMs ? Math.ceil(diffMs / 86400000) : 0;
  const valorDiariaRef = num(cur.category?.tarifa_diaria || (num(cur.valor_tarifa) / Math.max(1, Math.ceil((new Date(cur.data_fim_prevista) - new Date(cur.data_inicio)) / 86400000))));
  const valorDiariasExtras = round2(diasExtras * valorDiariaRef);

  const cobrancas = {
    km_saida: kmSaida,
    km_retorno: kmRet,
    km_rodados: kmRodados,
    km_excedente: kmExcedente,
    valor_km_excedente: valorKmExc,
    litros_combustivel_faltantes: litrosFaltantes,
    valor_combustivel: valorCombustivel,
    dias_extras: diasExtras,
    valor_diarias_extras: valorDiariasExtras,
    valor_avarias: round2(valor_avarias),
    outras_taxas: round2(outras_taxas),
    total_adicional: round2(valorKmExc + valorCombustivel + valorDiariasExtras + num(valor_avarias) + num(outras_taxas)),
  };

  if (kmRet > cur.vehicle.km_atual) {
    await recordMileage(ctx, cur.vehicle_id, { km_novo: kmRet, origem: 'DEVOLUCAO', rental_id: cur.id });
  }

  const result = await prisma.$transaction(async (tx) => {
    const inspection = await tx.rentInspection.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: cur.vehicle_id,
        rental_id: cur.id,
        tipo: 'RETORNO',
        km: kmRet,
        nivel_combustivel: combustivel_retorno,
        checklist: checklist || { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK', equipamentos: 'OK' },
        avarias: avarias || [],
        assinatura_cliente_nome: assinatura_cliente_nome || cur.client?.nome || null,
        responsavel_nome: responsavel_nome || ctx.email || null,
        observacoes: observacoes || null,
      },
    });

    const nextVehStatus = num(valor_avarias) > 0 ? 'EM_MANUTENCAO_CORRETIVA' : 'EM_PREPARACAO';
    await tx.rentVehicle.update({
      where: { id: cur.vehicle_id },
      data: { status: nextVehStatus, disponivel_para_locacao: false },
    });
    await tx.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: cur.vehicle_id,
        status_anterior: cur.vehicle.status,
        status_novo: nextVehStatus,
        motivo: `Devolução do contrato ${cur.codigo}`,
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });

    const hist = Array.isArray(cur.historico_funil) ? [...cur.historico_funil] : [];
    const nextEtapa = confirmar_cobrancas || cobrancas.total_adicional === 0 ? 17 : 16;
    hist.push({ de: cur.etapa_funil, para: nextEtapa, nome: nextEtapa === 17 ? 'Contrato encerrado' : 'Conferência financeira', data: new Date().toISOString(), autor: ctx.email || 'sistema' });

    const rental = await tx.rentRental.update({
      where: { id },
      data: {
        data_devolucao_real: dtRet,
        km_retorno: kmRet,
        combustivel_retorno,
        cobrancas_devolucao: cobrancas,
        cobrancas_confirmadas: confirmar_cobrancas || cobrancas.total_adicional === 0,
        etapa_funil: nextEtapa,
        status: nextEtapa === 17 ? 'ENCERRADA' : 'PENDENTE_DEVOLUCAO',
        historico_funil: hist,
      },
      include: RENTAL_INCLUDE,
    });

    if (confirmar_cobrancas && cobrancas.total_adicional > 0) {
      await postReturnChargesTx(tx, ctx, rental, cobrancas);
    }

    return { rental, inspection, cobrancas };
  });

  await audit(ctx, 'return', 'locacao', id, `Devolução de ${cur.vehicle.placa} (${cur.codigo}) — adicionais R$ ${cobrancas.total_adicional.toFixed(2)}`);
  return result;
}

async function postReturnChargesTx(tx, ctx, rental, cobrancas) {
  const now = new Date();
  const comp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const items = [
    ['KM_EXCEDENTE', `KM excedente (${cobrancas.km_excedente} km) — ${rental.codigo}`, cobrancas.valor_km_excedente],
    ['COMBUSTIVEL', `Diferença de combustível — ${rental.codigo}`, cobrancas.valor_combustivel],
    ['LOCACAO', `Diárias extras (${cobrancas.dias_extras}d) — ${rental.codigo}`, cobrancas.valor_diarias_extras],
    ['AVARIA', `Avarias na devolução — ${rental.codigo}`, cobrancas.valor_avarias],
    ['LOCACAO', `Outras taxas de devolução — ${rental.codigo}`, cobrancas.outras_taxas],
  ];
  for (const [cat, desc, val] of items) {
    if (num(val) > 0) {
      await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: desc,
          valor: round2(val),
          vencimento: now,
          competencia: comp,
          status: 'PENDENTE',
          client_id: rental.client_id,
          vehicle_id: rental.vehicle_id,
          rental_id: rental.id,
          branch_id: rental.return_branch_id || rental.pickup_branch_id,
          rent_categoria: cat,
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
    }
  }
}

async function confirmReturnCharges(ctx, id) {
  const cur = await prisma.rentRental.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Locação');
  if (cur.cobrancas_confirmadas) throw badRequest('Cobranças adicionais desta devolução já foram confirmadas');
  const cob = cur.cobrancas_devolucao || {};

  const upd = await prisma.$transaction(async (tx) => {
    await postReturnChargesTx(tx, ctx, cur, cob);
    return tx.rentRental.update({
      where: { id },
      data: { cobrancas_confirmadas: true, etapa_funil: 17, status: 'ENCERRADA' },
      include: RENTAL_INCLUDE,
    });
  });
  await audit(ctx, 'confirm_charges', 'locacao', id, `Cobranças adicionais de ${cur.codigo} lançadas no financeiro`);
  return upd;
}

// ── Vistorias Digitais ──
async function listInspections(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.rental_id) where.rental_id = q.rental_id;
  if (q.tipo) where.tipo = q.tipo;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { responsavel_nome: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
      { rental: { codigo: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const include = {
    vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
    rental: { select: { id: true, codigo: true, client: { select: { id: true, nome: true } } } },
  };
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const orderBy = { data_vistoria: 'desc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentInspection.count({ where }),
      prisma.rentInspection.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentInspection.findMany({
    where,
    include,
    orderBy,
    take: 200,
  });
}

async function createInspection(ctx, data) {
  if (!data.vehicle_id || !data.tipo) throw badRequest('Veículo e tipo de vistoria são obrigatórios');
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId, ...(ctx.branchId && { branch_id: ctx.branchId }) } });
  if (!v) throw notFound('Veículo');

  const km = data.km != null ? Number(data.km) : v.km_atual;
  if (km > v.km_atual) {
    await recordMileage(ctx, v.id, { km_novo: km, origem: 'VISTORIA', rental_id: data.rental_id });
  }
  const checklistObj = typeof data.checklist === 'object' && data.checklist !== null ? { ...data.checklist } : {};
  if (Array.isArray(data.documentos) && data.documentos.length) {
    checklistObj.documentos_anexos = data.documentos;
  }
  if (data.assinatura_cliente_url) {
    checklistObj.assinatura_modalidade = 'CAPTURA_MANUSCRITA_LOCAL';
  }
  const insp = await prisma.rentInspection.create({
    data: {
      company_id: ctx.companyId,
      vehicle_id: v.id,
      rental_id: data.rental_id || null,
      tipo: data.tipo,
      data_vistoria: toDate(data.data_vistoria) || new Date(),
      km,
      nivel_combustivel: data.nivel_combustivel || 'CHEIO',
      carga_bateria_percent: data.carga_bateria_percent != null && data.carga_bateria_percent !== '' ? Number(data.carga_bateria_percent) : null,
      checklist: checklistObj,
      avarias: data.avarias || [],
      fotografias: data.fotografias || [],
      videos: data.videos || [],
      assinatura_cliente_url: data.assinatura_cliente_url || null,
      assinatura_cliente_nome: data.assinatura_cliente_nome || null,
      responsavel_nome: data.responsavel_nome || ctx.email || null,
      observacoes: data.observacoes || null,
    },
    include: {
      vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      rental: { select: { id: true, codigo: true } },
    },
  });
  await audit(ctx, 'create', 'vistoria', insp.id, `Vistoria ${insp.tipo} do veículo ${v.placa}`);
  return insp;
}

async function compareRentalInspections(ctx, rentalId) {
  const list = await prisma.rentInspection.findMany({
    where: { company_id: ctx.companyId, rental_id: rentalId },
    orderBy: { data_vistoria: 'asc' },
  });
  const saida = list.find((i) => i.tipo === 'SAIDA') || null;
  const retorno = [...list].reverse().find((i) => i.tipo === 'RETORNO') || null;
  const avSaida = Array.isArray(saida?.avarias) ? saida.avarias : [];
  const avRet = Array.isArray(retorno?.avarias) ? retorno.avarias : [];
  const chavesSaida = new Set(avSaida.map((a) => `${a.regiao}:${a.descricao || ''}`));
  const novasAvarias = avRet.filter((a) => !chavesSaida.has(`${a.regiao}:${a.descricao || ''}`));
  return {
    saida,
    retorno,
    km_percorrido: saida && retorno ? Math.max(0, retorno.km - saida.km) : null,
    novas_avarias: novasAvarias,
    todas: list,
  };
}

// ── Ciclo Completo de Cauções (Passivo Circulante — sem inflar DRE) ──
async function receiveRentalDeposit(ctx, rentalId, { valor, bank_account_id, forma_pagamento = 'PIX', observacoes } = {}) {
  const rental = await prisma.rentRental.findFirst({ where: { id: rentalId, company_id: ctx.companyId }, include: { client: true } });
  if (!rental) throw notFound('Locação/Contrato');

  const val = round2(valor != null ? valor : rental.valor_caucao);
  if (val <= 0) throw badRequest('Informe um valor positivo para recebimento da caução');

  const txResult = await prisma.$transaction(async (tx) => {
    const rentAccounts = await ensureRentChartAccounts(tx, ctx.companyId);
    const defaultBank = bank_account_id || (await tx.bizBankAccount.findFirst({ where: { company_id: ctx.companyId, ativo: true }, orderBy: { nome: 'asc' } }))?.id || null;

    const pending = await tx.bizTransaction.findFirst({
      where: { company_id: ctx.companyId, rental_id: rentalId, rent_categoria: 'CAUCAO', status: { in: ['PENDENTE', 'PARCIAL'] } },
      orderBy: { vencimento: 'asc' },
    });

    const now = new Date();
    let rec;
    if (pending) {
      const novoPago = round2(num(pending.valor_pago) + val);
      rec = await tx.bizTransaction.update({
        where: { id: pending.id },
        data: {
          valor: Math.max(num(pending.valor), novoPago),
          valor_pago: novoPago,
          status: novoPago >= num(pending.valor) ? 'PAGO' : 'PARCIAL',
          data_pagamento: now,
          forma_pagamento,
          bank_account_id: defaultBank,
          account_id: rentAccounts['1.3.03']?.id || pending.account_id,
          observacoes: [pending.observacoes, observacoes || 'Caução recebida (Passivo circulante)'].filter(Boolean).join(' | '),
        },
      });
    } else {
      rec = await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: `Caução recebida ${rental.codigo} — ${rental.client?.nome || ''}`,
          valor: val,
          valor_pago: val,
          vencimento: now,
          competencia: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
          data_pagamento: now,
          status: 'PAGO',
          forma_pagamento,
          bank_account_id: defaultBank,
          account_id: rentAccounts['1.3.03']?.id || null,
          client_id: rental.client_id,
          vehicle_id: rental.vehicle_id,
          rental_id: rental.id,
          branch_id: rental.pickup_branch_id,
          rent_categoria: 'CAUCAO',
          origem: 'LOCADORA',
          observacoes: observacoes || 'Caução recebida (Passivo circulante — não operacional)',
          created_by: ctx.userId || null,
        },
      });
    }

    await tx.rentRental.update({ where: { id: rentalId }, data: { caucao_status: 'RETIDA' } });
    return rec;
  });

  await audit(ctx, 'deposit_receive', 'locacao', rentalId, `Caução recebida R$ ${val.toFixed(2)} (${rental.codigo})`);
  return getRental(ctx, rentalId).then((r) => ({ lancamento: txResult, ...r }));
}

async function refundRentalDeposit(ctx, rentalId, { valor, tipo = 'INTEGRAL', bank_account_id, forma_pagamento = 'PIX', motivo } = {}) {
  const rental = await prisma.rentRental.findFirst({ where: { id: rentalId, company_id: ctx.companyId }, include: { client: true } });
  if (!rental) throw notFound('Locação/Contrato');

  const existingTx = await prisma.bizTransaction.findMany({ where: { company_id: ctx.companyId, rental_id: rentalId, status: { not: 'CANCELADO' } } });
  const resumo = summarizeRentalDeposits(rental, existingTx);
  if (resumo.retida <= 0) throw badRequest('Não há saldo de caução retida disponível para devolução neste contrato');

  const targetVal = tipo === 'INTEGRAL' && valor == null ? resumo.retida : round2(valor);
  if (targetVal <= 0 || targetVal > resumo.retida + 0.01) {
    throw badRequest(`Valor de devolução (R$ ${targetVal.toFixed(2)}) excede o saldo retido de caução (R$ ${resumo.retida.toFixed(2)})`);
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const rentAccounts = await ensureRentChartAccounts(tx, ctx.companyId);
    const defaultBank = bank_account_id || (await tx.bizBankAccount.findFirst({ where: { company_id: ctx.companyId, ativo: true }, orderBy: { nome: 'asc' } }))?.id || null;
    const now = new Date();
    const isParcial = targetVal < resumo.retida - 0.01;

    const dev = await tx.bizTransaction.create({
      data: {
        company_id: ctx.companyId,
        tipo: 'DESPESA',
        descricao: `Devolução ${isParcial ? 'parcial ' : 'integral '}de caução ${rental.codigo} — ${rental.client?.nome || ''}`,
        valor: targetVal,
        valor_pago: targetVal,
        vencimento: now,
        competencia: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
        data_pagamento: now,
        status: 'PAGO',
        forma_pagamento,
        bank_account_id: defaultBank,
        account_id: rentAccounts['9.1.05']?.id || null,
        client_id: rental.client_id,
        vehicle_id: rental.vehicle_id,
        rental_id: rental.id,
        branch_id: rental.return_branch_id || rental.pickup_branch_id,
        rent_categoria: 'DEVOLUCAO_CAUCAO',
        origem: 'LOCADORA',
        observacoes: `[DEVOLUCAO_${isParcial ? 'PARCIAL' : 'INTEGRAL'}] ${motivo || 'Restituição de caução ao cliente (Passivo circulante)'}`,
        created_by: ctx.userId || null,
      },
    });

    const novoSaldo = round2(resumo.retida - targetVal);
    await tx.rentRental.update({
      where: { id: rentalId },
      data: { caucao_status: novoSaldo <= 0.01 ? 'DEVOLVIDA' : 'RETIDA_PARCIALMENTE' },
    });
    return dev;
  });

  await audit(ctx, 'deposit_refund', 'locacao', rentalId, `Devolução de caução R$ ${targetVal.toFixed(2)} (${rental.codigo})`);
  return getRental(ctx, rentalId).then((r) => ({ lancamento: txResult, ...r }));
}

async function applyRentalDeposit(ctx, rentalId, { valor, categoria_destino = 'AVARIA', descricao, motivo } = {}) {
  const allowedDest = ['AVARIA', 'LOCACAO', 'MULTA', 'KM_EXCEDENTE', 'COMBUSTIVEL'];
  if (!allowedDest.includes(categoria_destino)) {
    throw badRequest(`Categoria de compensação inválida. Permitidas: ${allowedDest.join(', ')}`);
  }
  const rental = await prisma.rentRental.findFirst({ where: { id: rentalId, company_id: ctx.companyId }, include: { client: true } });
  if (!rental) throw notFound('Locação/Contrato');

  const existingTx = await prisma.bizTransaction.findMany({ where: { company_id: ctx.companyId, rental_id: rentalId, status: { not: 'CANCELADO' } } });
  const resumo = summarizeRentalDeposits(rental, existingTx);
  if (resumo.retida <= 0) throw badRequest('Não há saldo de caução retida para compensação neste contrato');

  const targetVal = round2(valor != null ? valor : resumo.retida);
  if (targetVal <= 0 || targetVal > resumo.retida + 0.01) {
    throw badRequest(`Valor a utilizar (R$ ${targetVal.toFixed(2)}) excede o saldo retido de caução (R$ ${resumo.retida.toFixed(2)})`);
  }

  const out = await prisma.$transaction(async (tx) => {
    const rentAccounts = await ensureRentChartAccounts(tx, ctx.companyId);
    const now = new Date();
    const comp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    // 1) Baixa do passivo circulante (sem movimentar banco, pois o caixa já recebeu quando a caução entrou)
    const baixaPassivo = await tx.bizTransaction.create({
      data: {
        company_id: ctx.companyId,
        tipo: 'DESPESA',
        descricao: `Compensação de caução retida (${categoria_destino}) — ${rental.codigo}`,
        valor: targetVal,
        valor_pago: targetVal,
        vencimento: now,
        competencia: comp,
        data_pagamento: now,
        status: 'PAGO',
        bank_account_id: null,
        account_id: rentAccounts['9.1.05']?.id || null,
        client_id: rental.client_id,
        vehicle_id: rental.vehicle_id,
        rental_id: rental.id,
        branch_id: rental.return_branch_id || rental.pickup_branch_id,
        rent_categoria: 'DEVOLUCAO_CAUCAO',
        origem: 'LOCADORA',
        observacoes: `[CAUCAO_UTILIZADA] Compensação de passivo para ${categoria_destino}: ${motivo || 'Quitação contratual'}`,
        created_by: ctx.userId || null,
      },
    });

    // 2) Conversão efetiva em receita operacional realizada (sem duplicar entrada bancária)
    const recOp = await tx.bizTransaction.create({
      data: {
        company_id: ctx.companyId,
        tipo: 'RECEITA',
        descricao: descricao || `Quitação via caução (${categoria_destino}) — ${rental.codigo}`,
        valor: targetVal,
        valor_pago: targetVal,
        vencimento: now,
        competencia: comp,
        data_pagamento: now,
        status: 'PAGO',
        forma_pagamento: 'COMPENSACAO_CAUCAO',
        bank_account_id: null,
        client_id: rental.client_id,
        vehicle_id: rental.vehicle_id,
        rental_id: rental.id,
        branch_id: rental.return_branch_id || rental.pickup_branch_id,
        rent_categoria: categoria_destino,
        origem: 'LOCADORA',
        observacoes: `[CAUCAO_CONVERTIDA_RECEITA] Quitada por retenção de caução. ${motivo || ''}`.trim(),
        created_by: ctx.userId || null,
      },
    });

    const novoSaldo = round2(resumo.retida - targetVal);
    await tx.rentRental.update({
      where: { id: rentalId },
      data: { caucao_status: novoSaldo <= 0.01 ? 'UTILIZADA' : 'RETIDA_PARCIALMENTE' },
    });
    return { baixaPassivo, recOp };
  });

  await audit(ctx, 'deposit_apply', 'locacao', rentalId, `Caução R$ ${targetVal.toFixed(2)} aplicada em ${categoria_destino} (${rental.codigo})`);
  return getRental(ctx, rentalId).then((r) => ({ ...out, ...r }));
}

async function cancelRentalDeposit(ctx, rentalId, { motivo } = {}) {
  const rental = await prisma.rentRental.findFirst({ where: { id: rentalId, company_id: ctx.companyId } });
  if (!rental) throw notFound('Locação/Contrato');

  const pending = await prisma.bizTransaction.findMany({
    where: { company_id: ctx.companyId, rental_id: rentalId, rent_categoria: 'CAUCAO', status: { in: ['PENDENTE', 'PARCIAL'] } },
  });
  const paidAny = pending.some((t) => num(t.valor_pago) > 0);
  if (paidAny) {
    throw badRequest('Existe valor de caução já recebido. Utilize devolução parcial/integral ou compensação em obrigação.');
  }

  await prisma.$transaction(async (tx) => {
    if (pending.length) {
      await tx.bizTransaction.updateMany({
        where: { id: { in: pending.map((t) => t.id) } },
        data: { status: 'CANCELADO', observacoes: motivo || 'Caução pendente cancelada' },
      });
    }
    await tx.rentRental.update({
      where: { id: rentalId },
      data: { caucao_status: 'CANCELADA' },
    });
  });

  await audit(ctx, 'deposit_cancel', 'locacao', rentalId, `Caução pendente cancelada (${rental.codigo})`);
  return getRental(ctx, rentalId);
}

module.exports = {
  listClients,
  getClientDossier,
  upsertClient,
  addDriver,
  removeDriver,
  getAvailability,
  listReservations,
  createReservation,
  updateReservationStatus,
  listRentals,
  getRental,
  createRental,
  updateRental,
  signRentalDemo,
  createAddendum,
  moveFunnelStage,
  deliverRental,
  returnRental,
  confirmReturnCharges,
  summarizeRentalDeposits,
  receiveRentalDeposit,
  refundRentalDeposit,
  applyRentalDeposit,
  cancelRentalDeposit,
  listInspections,
  createInspection,
  compareRentalInspections,
};
