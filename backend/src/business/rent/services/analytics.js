// Analytics Freedom Rent: Dashboard Executivo (23 KPIs + 6 taxas de ocupação + drilldowns), Financeiro da Frota, Rentabilidade por Veículo (centralizada), Central de Alertas e Camada IA
const prisma = require('../../db');
const { badRequest, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { num, round2, pct } = require('../../lib/money');
const { startOfMonth, today } = require('../../lib/dates');
const { assertDemoAllowed } = require('../lib/demoGuard');
const { getMaintenanceDue } = require('./maintenance');
const { parsePageParams, buildPaginationMeta } = require('./pagination');
const {
  FORMULAS_META,
  isOperationalRev,
  isOperationalExp,
  resolvePeriodBounds,
  computePeriodKm,
  computeOccupancyMetrics,
  countDeduplicatedScheduledDeliveries,
  computeVehicleMetrics,
} = require('./metricsEngine');

async function getDashboard(ctx, q = {}) {
  const { from, to, ref } = resolvePeriodBounds(q);
  const nowRef = new Date();
  const branchId = ctx.branchId || q.branch_id || null;
  const categoryId = q.category_id || null;
  const modalidade = q.modalidade || null;

  const vehWhere = {
    company_id: ctx.companyId,
    status: { notIn: ['VENDIDO', 'INATIVO'] },
    ...(branchId && { branch_id: branchId }),
    ...(categoryId && { category_id: categoryId }),
  };

  const vehicles = await prisma.rentVehicle.findMany({
    where: vehWhere,
    include: {
      branch: { select: { id: true, nome: true } },
      category: { select: { id: true, nome: true } },
    },
  });
  const vehIds = vehicles.map((v) => v.id);

  const rentalWhere = {
    company_id: ctx.companyId,
    ...(branchId && { pickup_branch_id: branchId }),
    ...(categoryId && { category_id: categoryId }),
    ...(modalidade && { modalidade }),
  };

  const [rentals, reservations, workOrders, fines, docs, txns, mileageLogs, alerts] = await Promise.all([
    prisma.rentRental.findMany({
      where: rentalWhere,
      include: { client: { select: { id: true, nome: true } }, vehicle: { select: { id: true, placa: true, marca: true, modelo: true } } },
    }),
    prisma.rentReservation.findMany({
      where: {
        company_id: ctx.companyId,
        status: { in: ['PRE_RESERVA', 'CONFIRMADA'] },
        ...(branchId && { pickup_branch_id: branchId }),
        ...(categoryId && { category_id: categoryId }),
        ...(modalidade && { modalidade }),
      },
      include: { client: { select: { id: true, nome: true } }, category: { select: { id: true, nome: true } } },
    }),
    prisma.rentWorkOrder.findMany({
      where: { company_id: ctx.companyId, status: { not: 'CANCELADA' }, ...(vehIds.length && (branchId || categoryId) ? { vehicle_id: { in: vehIds } } : {}) },
    }),
    prisma.rentFine.findMany({
      where: { company_id: ctx.companyId, status: { notIn: ['ENCERRADA', 'PAGA'] }, ...(vehIds.length && (branchId || categoryId) ? { vehicle_id: { in: vehIds } } : {}) },
    }),
    prisma.rentVehicleDocument.findMany({
      where: { company_id: ctx.companyId, ...(vehIds.length && (branchId || categoryId) ? { vehicle_id: { in: vehIds } } : {}) },
    }),
    prisma.bizTransaction.findMany({
      where: {
        company_id: ctx.companyId,
        status: { not: 'CANCELADO' },
        OR: [{ vehicle_id: { not: null } }, { rental_id: { not: null } }, { origem: 'LOCADORA' }],
        ...(branchId && { branch_id: branchId }),
        ...(vehIds.length && categoryId ? { vehicle_id: { in: vehIds } } : {}),
      },
    }),
    prisma.rentMileageLog.findMany({
      where: {
        company_id: ctx.companyId,
        ...(vehIds.length ? { vehicle_id: { in: vehIds } } : {}),
      },
      orderBy: { data_registro: 'asc' },
    }),
    prisma.rentAlert.findMany({ where: { company_id: ctx.companyId, status: { not: 'RESOLVIDO' } }, orderBy: { created_date: 'desc' }, take: 20 }),
  ]);

  const occupancy = computeOccupancyMetrics(vehicles, rentals, from, to, nowRef);
  const {
    frota_total: frotaTotal,
    disponiveis,
    reservados,
    locados,
    em_manutencao: emManutencao,
    indisponiveis_total: indisponiveis,
    bloqueados_sinistrados: bloqueadosSinistrados,
  } = occupancy.contagens;

  const inNext7Days = new Date(nowRef.getTime() + 7 * 86400000);
  const entregasDedup = countDeduplicatedScheduledDeliveries(rentals, reservations, inNext7Days);
  const devolucoesPrevistas = rentals.filter((r) => ['ATIVA', 'PENDENTE_DEVOLUCAO'].includes(r.status) && new Date(r.data_fim_prevista) <= inNext7Days).length;
  const contratosAtivos = rentals.filter((r) => ['ATIVA', 'CONFIRMADA', 'PENDENTE_DEVOLUCAO'].includes(r.status)).length;
  const contratosVencendo = rentals.filter((r) => ['ATIVA'].includes(r.status) && new Date(r.data_fim_prevista) <= inNext7Days).length;
  const reservasFuturas = reservations.filter((r) => new Date(r.data_retirada) >= ref).length;

  const txPeriodoComp = txns.filter((t) => {
    const dt = new Date(t.competencia || t.vencimento);
    return dt >= startOfMonth(from) && dt <= to;
  });
  const txPeriodoCaixa = txns.filter((t) => t.data_pagamento && num(t.valor_pago) > 0 && new Date(t.data_pagamento) >= from && new Date(t.data_pagamento) <= to);

  const faturamento = round2(txPeriodoComp.filter(isOperationalRev).reduce((s, t) => s + num(t.valor), 0));
  const faturamentoCaixa = round2(txPeriodoCaixa.filter(isOperationalRev).reduce((s, t) => s + num(t.valor_pago), 0));
  const despesasOp = round2(txPeriodoComp.filter(isOperationalExp).reduce((s, t) => s + num(t.valor), 0));
  const despesasCaixa = round2(txPeriodoCaixa.filter(isOperationalExp).reduce((s, t) => s + num(t.valor_pago), 0));
  const contasReceber = round2(txns.filter((t) => isOperationalRev(t) && !['PAGO', 'CANCELADO'].includes(t.status)).reduce((s, t) => s + Math.max(0, num(t.valor) - num(t.valor_pago)), 0));
  const inadimplencia = round2(txns.filter((t) => isOperationalRev(t) && !['PAGO', 'CANCELADO'].includes(t.status) && new Date(t.vencimento) < ref).reduce((s, t) => s + Math.max(0, num(t.valor) - num(t.valor_pago)), 0));

  // Custos de manutenção estritamente na mesma janela [from, to] sem duplicidade entre OS e lançamento financeiro
  const woPeriodo = workOrders.filter((w) => {
    const d = new Date(w.data_conclusao || w.data_entrada);
    return d >= from && d <= to;
  });
  const manutTxPeriodo = round2(txPeriodoComp.filter((t) => isOperationalExp(t) && t.rent_categoria === 'MANUTENCAO').reduce((s, t) => s + num(t.valor), 0));
  const manutWoSemTxPeriodo = round2(woPeriodo.filter((w) => !w.transaction_id).reduce((s, w) => s + num(w.custo_total), 0));
  const custosManutencao = round2(manutTxPeriodo + manutWoSemTxPeriodo);

  const veiculosParados = emManutencao + bloqueadosSinistrados;
  const multasPendentes = fines.length;
  const inNext30Days = new Date(ref.getTime() + 30 * 86400000);
  const docsVencendo = docs.filter((d) => d.status !== 'PAGO' && d.vencimento && new Date(d.vencimento) <= inNext30Days).length;

  const receitaPorVeiculo = frotaTotal > 0 ? round2(faturamento / frotaTotal) : 0;
  const resultadoOperacional = round2(faturamento - despesasOp);
  const rentabilidadeFrota = faturamento > 0 ? pct(resultadoOperacional, faturamento) : 0;

  // Quilometragem pertencente exclusivamente à mesma janela [from, to]
  let kmPeriodoTotal = 0;
  let veiculosComKmReal = 0;
  for (const v of vehicles) {
    const kmInfo = computePeriodKm(v, mileageLogs, rentals, from, to);
    if (kmInfo.km && kmInfo.km > 0) {
      kmPeriodoTotal += kmInfo.km;
      veiculosComKmReal += 1;
    }
  }
  const kmStatus = kmPeriodoTotal > 0 ? (veiculosComKmReal === vehicles.length ? 'REAL' : 'PARCIAL') : 'INDISPONIVEL';
  const custoPorKm = kmPeriodoTotal > 0 ? round2(despesasOp / kmPeriodoTotal) : null;
  const receitaPorKm = kmPeriodoTotal > 0 ? round2(faturamento / kmPeriodoTotal) : null;

  // Séries para gráficos
  const statusMap = {};
  for (const v of vehicles) statusMap[v.status] = (statusMap[v.status] || 0) + 1;
  const porStatus = Object.entries(statusMap).map(([status, total]) => ({ status, total }));

  const modMap = {};
  for (const r of rentals.filter((x) => x.status !== 'CANCELADA')) {
    modMap[r.modalidade] ||= { modalidade: r.modalidade, contratos: 0, valor: 0 };
    modMap[r.modalidade].contratos += 1;
    modMap[r.modalidade].valor = round2(modMap[r.modalidade].valor + num(r.valor_total_previsto));
  }

  const branchMap = {};
  for (const v of vehicles) {
    const bName = v.branch?.nome || 'Sem filial';
    branchMap[bName] ||= { filial: bName, total: 0, locados: 0, disponiveis: 0 };
    branchMap[bName].total += 1;
    if (v.status === 'LOCADO') branchMap[bName].locados += 1;
    if (v.status === 'DISPONIVEL') branchMap[bName].disponiveis += 1;
  }

  return {
    periodo: { from, to },
    kpis: {
      frota_total: frotaTotal,
      disponiveis,
      reservados,
      locados,
      em_manutencao: emManutencao,
      indisponiveis,
      taxa_ocupacao: occupancy.taxas.ocupacao_frota_operacional,
      entregas_previstas: entregasDedup.total,
      devolucoes_previstas: devolucoesPrevistas,
      contratos_ativos: contratosAtivos,
      contratos_vencendo: contratosVencendo,
      reservas_futuras: reservasFuturas,
      faturamento,
      faturamento_caixa: faturamentoCaixa,
      despesas_operacionais: despesasOp,
      despesas_caixa: despesasCaixa,
      contas_a_receber: contasReceber,
      inadimplencia,
      custos_manutencao: custosManutencao,
      veiculos_parados: veiculosParados,
      multas_pendentes: multasPendentes,
      documentos_vencendo: docsVencendo,
      receita_por_veiculo: receitaPorVeiculo,
      rentabilidade_frota: rentabilidadeFrota,
      custo_por_km: custoPorKm,
      receita_por_km: receitaPorKm,
      km_periodo_total: kmPeriodoTotal,
      km_periodo_status: kmStatus,
      resultado_operacional: resultadoOperacional,
    },
    ocupacao: occupancy,
    entregas_detalhe: entregasDedup,
    formulas: FORMULAS_META,
    graficos: {
      por_status: porStatus,
      por_modalidade: Object.values(modMap),
      por_filial: Object.values(branchMap),
    },
    alertas_recentes: alerts,
    proximas_devolucoes: rentals
      .filter((r) => ['ATIVA', 'PENDENTE_DEVOLUCAO'].includes(r.status))
      .sort((a, b) => new Date(a.data_fim_prevista) - new Date(b.data_fim_prevista))
      .slice(0, 8),
  };
}

// ── Financeiro da Frota (integrado ao BizTransaction sem duplicidade e separando cauções) ──
async function getFleetFinance(ctx, q = {}) {
  const branchId = ctx.branchId || q.branch_id || null;
  const where = {
    company_id: ctx.companyId,
    status: { not: 'CANCELADO' },
    OR: [{ vehicle_id: { not: null } }, { rental_id: { not: null } }, { origem: 'LOCADORA' }],
  };
  if (branchId) where.branch_id = branchId;
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.rental_id) where.rental_id = q.rental_id;
  if (q.rent_categoria) where.rent_categoria = q.rent_categoria;
  if (q.status) where.status = q.status;
  if (q.tipo) where.tipo = q.tipo;
  if (q.from || q.to) {
    const { from, to } = resolvePeriodBounds(q);
    where.vencimento = { gte: from, lte: to };
  }
  if (q.q) {
    where.AND = [
      {
        OR: [
          { descricao: { contains: String(q.q), mode: 'insensitive' } },
          { client: { nome: { contains: String(q.q), mode: 'insensitive' } } },
          { supplier: { nome: { contains: String(q.q), mode: 'insensitive' } } },
        ],
      },
    ];
  }

  const allItems = await prisma.bizTransaction.findMany({
    where,
    include: {
      client: { select: { id: true, nome: true } },
      supplier: { select: { id: true, nome: true } },
    },
    orderBy: [{ vencimento: 'desc' }],
  });

  const receitasPrevistas = round2(allItems.filter(isOperationalRev).reduce((s, t) => s + num(t.valor), 0));
  const receitasRealizadas = round2(allItems.filter(isOperationalRev).reduce((s, t) => s + num(t.valor_pago), 0));
  const despesasPrevistas = round2(allItems.filter(isOperationalExp).reduce((s, t) => s + num(t.valor), 0));
  const despesasRealizadas = round2(allItems.filter(isOperationalExp).reduce((s, t) => s + num(t.valor_pago), 0));

  const caucoesRecebidas = round2(allItems.filter((t) => t.rent_categoria === 'CAUCAO').reduce((s, t) => s + num(t.valor_pago), 0));
  const caucoesPendentes = round2(allItems.filter((t) => t.rent_categoria === 'CAUCAO').reduce((s, t) => s + Math.max(0, num(t.valor) - num(t.valor_pago)), 0));
  const devRows = allItems.filter((t) => t.rent_categoria === 'DEVOLUCAO_CAUCAO');
  const caucoesUtilizadas = round2(devRows.filter((t) => String(t.observacoes || '').includes('[CAUCAO_UTILIZADA]')).reduce((s, t) => s + num(t.valor_pago || t.valor), 0));
  const caucoesDevolvidas = round2(devRows.filter((t) => !String(t.observacoes || '').includes('[CAUCAO_UTILIZADA]')).reduce((s, t) => s + num(t.valor_pago || t.valor), 0));
  const caucoesRetidas = round2(Math.max(0, caucoesRecebidas - caucoesDevolvidas - caucoesUtilizadas));

  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'vencimento',
    allowedSorts: ['vencimento', 'valor', 'status', 'descricao'],
  });
  if (sort) {
    allItems.sort((a, b) => {
      const av = a[sort] ?? '';
      const bv = b[sort] ?? '';
      const cmp = av > bv ? 1 : av < bv ? -1 : 0;
      return dir === 'asc' ? cmp : -cmp;
    });
  }
  const pagedItems = paginated ? allItems.slice(skip, skip + limit) : allItems.slice(0, 500);

  return {
    resumo: {
      receitas_previstas: receitasPrevistas,
      receitas_realizadas: receitasRealizadas,
      despesas_previstas: despesasPrevistas,
      despesas_realizadas: despesasRealizadas,
      caucoes_recebidas: caucoesRecebidas,
      caucoes_pendentes: caucoesPendentes,
      caucoes_devolvidas: caucoesDevolvidas,
      caucoes_utilizadas: caucoesUtilizadas,
      caucoes_retidas: caucoesRetidas,
      classificacao_contabil_caucao: 'PASSIVO_CIRCULANTE_DEPOSITO_TERCEIROS',
      resultado_previsto: round2(receitasPrevistas - despesasPrevistas),
      resultado_realizado: round2(receitasRealizadas - despesasRealizadas),
    },
    items: pagedItems,
    ...(paginated && { pagination: buildPaginationMeta(allItems.length, page, limit) }),
  };
}

async function payTransactionDemo(ctx, id, { valor_pago, forma_pagamento = 'PIX' } = {}) {
  assertDemoAllowed('Baixa demonstrativa de lançamento');
  const tx = await prisma.bizTransaction.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!tx) throw notFound('Lançamento');
  if (tx.status === 'CANCELADO') throw badRequest('Lançamento cancelado');

  const val = valor_pago != null ? round2(valor_pago) : num(tx.valor);
  const defaultBank = tx.bank_account_id || (await prisma.bizBankAccount.findFirst({ where: { company_id: ctx.companyId, ativo: true }, orderBy: { nome: 'asc' } }))?.id || null;
  const upd = await prisma.bizTransaction.update({
    where: { id },
    data: {
      valor_pago: val,
      status: val >= num(tx.valor) ? 'PAGO' : 'PARCIAL',
      data_pagamento: new Date(),
      forma_pagamento,
      bank_account_id: defaultBank,
      observacoes: [tx.observacoes, '[PAGAMENTO DEMONSTRATIVO LOCAL]'].filter(Boolean).join(' | '),
    },
  });
  await audit(ctx, 'pay_demo', 'lancamento', id, `Baixa demonstrativa R$ ${val.toFixed(2)} em ${tx.descricao}`);
  return upd;
}

async function consolidateCorporateBilling(ctx, { client_id, competencia } = {}) {
  if (!client_id) throw badRequest('Informe o cliente corporativo');
  const openItems = await prisma.bizTransaction.findMany({
    where: {
      company_id: ctx.companyId,
      client_id,
      tipo: 'RECEITA',
      status: 'PENDENTE',
      rent_categoria: { in: ['LOCACAO', 'KM_EXCEDENTE', 'MULTA', 'COMBUSTIVEL', 'PEDAGIO'] },
    },
  });
  if (!openItems.length) throw badRequest('Não há lançamentos pendentes deste cliente para faturamento consolidado');
  const total = round2(openItems.reduce((s, t) => s + num(t.valor), 0));
  const comp = competencia ? startOfMonth(competencia) : startOfMonth(today());

  const consolidated = await prisma.$transaction(async (tx) => {
    const f = await tx.bizTransaction.create({
      data: {
        company_id: ctx.companyId,
        tipo: 'RECEITA',
        descricao: `Fatura Corporativa Consolidada (${openItems.length} itens)`,
        valor: total,
        vencimento: new Date(Date.now() + 10 * 86400000),
        competencia: comp,
        status: 'PENDENTE',
        client_id,
        rent_categoria: 'LOCACAO',
        origem: 'LOCADORA',
        observacoes: `Consolidação de ${openItems.length} títulos: ${openItems.map((i) => i.id.slice(0, 8)).join(', ')}`,
        created_by: ctx.userId || null,
      },
    });
    await tx.bizTransaction.updateMany({
      where: { id: { in: openItems.map((i) => i.id) } },
      data: { status: 'CANCELADO', observacoes: `Consolidado na fatura ${f.id}` },
    });
    return f;
  });
  await audit(ctx, 'consolidate', 'faturamento_corporativo', consolidated.id, `Fatura consolidada R$ ${total.toFixed(2)}`);
  return consolidated;
}

// ── Rentabilidade por Veículo (fórmulas centralizadas, mesma janela, sem dupla contagem) ──
async function getProfitability(ctx, q = {}) {
  const { from, to } = q.from || q.to ? resolvePeriodBounds(q) : { from: null, to: null };
  const refNow = new Date();
  const branchId = ctx.branchId || q.branch_id || null;
  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { aliquota_imposto: true } });
  const taxRate = num(company?.aliquota_imposto ?? 6) / 100;

  const vehWhere = {
    company_id: ctx.companyId,
    ...(branchId && { branch_id: branchId }),
    ...(q.category_id && { category_id: q.category_id }),
    ...(q.status && { status: q.status }),
    ...(q.q && {
      OR: [
        { placa: { contains: String(q.q), mode: 'insensitive' } },
        { marca: { contains: String(q.q), mode: 'insensitive' } },
        { modelo: { contains: String(q.q), mode: 'insensitive' } },
      ],
    }),
  };

  const [vehicles, rentals, txns, workOrders, mileageLogs] = await Promise.all([
    prisma.rentVehicle.findMany({
      where: vehWhere,
      include: { category: { select: { id: true, nome: true } }, branch: { select: { id: true, nome: true } } },
    }),
    prisma.rentRental.findMany({ where: { company_id: ctx.companyId, status: { not: 'CANCELADA' } } }),
    prisma.bizTransaction.findMany({
      where: { company_id: ctx.companyId, status: { not: 'CANCELADO' }, vehicle_id: { not: null } },
    }),
    prisma.rentWorkOrder.findMany({ where: { company_id: ctx.companyId, status: { not: 'CANCELADA' } } }),
    prisma.rentMileageLog.findMany({ where: { company_id: ctx.companyId }, orderBy: { data_registro: 'asc' } }),
  ]);

  let rows = vehicles.map((v) => computeVehicleMetrics(v, {
    txns,
    workOrders,
    rentals,
    mileageLogs,
    taxRate,
    from,
    to,
    refNow,
  }));

  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'resultado_operacional',
    allowedSorts: ['resultado_operacional', 'resultado_patrimonial', 'receita_bruta', 'taxa_ocupacao', 'roi_capital_percent', 'placa'],
  });
  rows.sort((a, b) => {
    const k = sort || 'resultado_operacional';
    const cmp = (a[k] ?? 0) > (b[k] ?? 0) ? 1 : (a[k] ?? 0) < (b[k] ?? 0) ? -1 : 0;
    return dir === 'asc' ? cmp : -cmp;
  });

  const paginatedRows = paginated ? rows.slice(skip, skip + limit) : rows;
  return {
    periodo: from && to ? { from, to } : null,
    formulas: FORMULAS_META,
    veiculos: paginatedRows,
    ...(paginated && { pagination: buildPaginationMeta(rows.length, page, limit) }),
  };
}

// ── Central de Alertas Operacionais (16 categorias) ──
async function refreshAlerts(ctx) {
  const now = new Date();
  const in15 = new Date(now.getTime() + 15 * 86400000);
  const in30 = new Date(now.getTime() + 30 * 86400000);

  const [docs, clients, fines, rentals, reservations, txns, vehicles, dueMaint] = await Promise.all([
    prisma.rentVehicleDocument.findMany({ where: { company_id: ctx.companyId, status: { not: 'PAGO' } }, include: { vehicle: true } }),
    prisma.bizClient.findMany({ where: { company_id: ctx.companyId, cnh_validade: { not: null } } }),
    prisma.rentFine.findMany({ where: { company_id: ctx.companyId, status: { not: 'ENCERRADA' } }, include: { vehicle: true } }),
    prisma.rentRental.findMany({ where: { company_id: ctx.companyId, status: { in: ['ATIVA', 'PENDENTE_DEVOLUCAO'] } }, include: { vehicle: true, client: true } }),
    prisma.rentReservation.findMany({ where: { company_id: ctx.companyId, status: 'CONFIRMADA', vehicle_id: null } }),
    prisma.bizTransaction.findMany({
      where: {
        company_id: ctx.companyId,
        tipo: 'RECEITA',
        status: { in: ['PENDENTE', 'PARCIAL'] },
        vencimento: { lt: now },
        AND: [
          { OR: [{ rental_id: { not: null } }, { origem: 'LOCADORA' }] },
          { OR: [{ rent_categoria: null }, { rent_categoria: { notIn: ['CAUCAO', 'DEVOLUCAO_CAUCAO'] } }] },
        ],
      },
    }),
    prisma.rentVehicle.findMany({ where: { company_id: ctx.companyId, status: { in: ['SINISTRADO', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_OFICINA'] } } }),
    getMaintenanceDue(ctx),
  ]);

  const candidates = [];
  for (const d of docs) {
    if (d.vencimento && new Date(d.vencimento) <= in30) {
      const cat = ['IPVA', 'LICENCIAMENTO', 'SEGURO'].includes(d.tipo) ? d.tipo : 'LICENCIAMENTO';
      candidates.push({
        categoria: cat,
        prioridade: new Date(d.vencimento) < now ? 'CRITICA' : 'ALTA',
        titulo: `${d.tipo} ${new Date(d.vencimento) < now ? 'vencido' : 'vencendo'} — ${d.vehicle.placa}`,
        descricao: `Vencimento em ${new Date(d.vencimento).toLocaleDateString('pt-BR')} (${d.status})`,
        entidade_tipo: 'DOCUMENTO',
        entidade_id: d.id,
        chave_unica: `${ctx.companyId}:DOC:${d.id}`,
      });
    }
  }
  for (const c of clients) {
    if (c.cnh_validade && new Date(c.cnh_validade) <= in30) {
      candidates.push({
        categoria: 'CNH',
        prioridade: new Date(c.cnh_validade) < now ? 'CRITICA' : 'MEDIA',
        titulo: `CNH ${new Date(c.cnh_validade) < now ? 'vencida' : 'próxima do vencimento'} — ${c.nome}`,
        descricao: `Validade: ${new Date(c.cnh_validade).toLocaleDateString('pt-BR')}`,
        entidade_tipo: 'CLIENTE',
        entidade_id: c.id,
        chave_unica: `${ctx.companyId}:CNH:${c.id}`,
      });
    }
  }
  for (const f of fines) {
    if (f.requer_conferencia_humana) {
      candidates.push({
        categoria: 'INDICACAO_CONDUTOR',
        prioridade: 'ALTA',
        titulo: `Indicação/Conferência de condutor pendente — ${f.auto_infracao} (${f.vehicle.placa})`,
        descricao: f.prazo_indicacao_condutor ? `Prazo até ${new Date(f.prazo_indicacao_condutor).toLocaleDateString('pt-BR')}` : 'Conferência manual necessária',
        entidade_tipo: 'MULTA',
        entidade_id: f.id,
        chave_unica: `${ctx.companyId}:MULTA:${f.id}`,
      });
    }
  }
  for (const r of rentals) {
    if (new Date(r.data_fim_prevista) < now) {
      candidates.push({
        categoria: 'ATRASO',
        prioridade: 'CRITICA',
        titulo: `Atraso na devolução — ${r.codigo} (${r.vehicle?.placa || 'sem placa'})`,
        descricao: `Cliente ${r.client?.nome}. Previsto para ${new Date(r.data_fim_prevista).toLocaleDateString('pt-BR')}`,
        entidade_tipo: 'LOCACAO',
        entidade_id: r.id,
        chave_unica: `${ctx.companyId}:ATRASO:${r.id}`,
      });
    } else if (new Date(r.data_fim_prevista) <= in15) {
      candidates.push({
        categoria: 'DEVOLUCAO',
        prioridade: 'MEDIA',
        titulo: `Devolução/Vencimento próximo — ${r.codigo}`,
        descricao: `Previsto para ${new Date(r.data_fim_prevista).toLocaleDateString('pt-BR')}`,
        entidade_tipo: 'LOCACAO',
        entidade_id: r.id,
        chave_unica: `${ctx.companyId}:DEV:${r.id}`,
      });
    }
  }
  for (const res of reservations) {
    candidates.push({
      categoria: 'RESERVA_SEM_VEICULO',
      prioridade: 'ALTA',
      titulo: `Reserva confirmada sem veículo alocado — ${res.codigo}`,
      descricao: `Retirada em ${new Date(res.data_retirada).toLocaleDateString('pt-BR')}`,
      entidade_tipo: 'RESERVA',
      entidade_id: res.id,
      chave_unica: `${ctx.companyId}:RES_SV:${res.id}`,
    });
  }
  for (const t of txns) {
    candidates.push({
      categoria: 'PAGAMENTO',
      prioridade: 'ALTA',
      titulo: `Recebível vencido — ${t.descricao}`,
      descricao: `Valor R$ ${num(t.valor).toFixed(2)} vencido em ${new Date(t.vencimento).toLocaleDateString('pt-BR')}`,
      entidade_tipo: 'LANCAMENTO',
      entidade_id: t.id,
      chave_unica: `${ctx.companyId}:PAG:${t.id}`,
    });
  }
  for (const v of vehicles) {
    candidates.push({
      categoria: v.status === 'EM_OFICINA' ? 'OFICINA' : 'VEICULO_INDISPONIVEL',
      prioridade: v.status === 'SINISTRADO' ? 'CRITICA' : 'MEDIA',
      titulo: `Veículo indisponível (${v.status}) — ${v.placa}`,
      descricao: `${v.marca} ${v.modelo} parado`,
      entidade_tipo: 'VEICULO',
      entidade_id: v.id,
      chave_unica: `${ctx.companyId}:VEH_IND:${v.id}:${v.status}`,
    });
  }
  for (const m of dueMaint) {
    candidates.push({
      categoria: m.criterio_acionado === 'QUILOMETRAGEM' ? 'QUILOMETRAGEM' : 'MANUTENCAO',
      prioridade: m.situacao === 'VENCIDA' ? 'ALTA' : 'MEDIA',
      titulo: `Manutenção ${m.situacao.toLowerCase()} (${m.plano}) — ${m.placa}`,
      descricao: `${m.km_restante != null ? `${m.km_restante} km restantes` : ''} ${m.dias_restantes != null ? `${m.dias_restantes} dias restantes` : ''}`.trim(),
      entidade_tipo: 'VEICULO',
      entidade_id: m.vehicle_id,
      chave_unica: `${ctx.companyId}:MAINT:${m.vehicle_id}:${m.plan_id}`,
    });
  }

  for (const a of candidates) {
    await prisma.rentAlert.upsert({
      where: { chave_unica: a.chave_unica },
      create: { company_id: ctx.companyId, ...a },
      update: { prioridade: a.prioridade, titulo: a.titulo, descricao: a.descricao },
    });
  }
  return listAlerts(ctx);
}

async function listAlerts(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.categoria) where.categoria = q.categoria;
  return prisma.rentAlert.findMany({
    where,
    orderBy: [{ status: 'asc' }, { created_date: 'desc' }],
    take: 200,
  });
}

async function resolveAlert(ctx, id, { status = 'RESOLVIDO', responsavel } = {}) {
  const cur = await prisma.rentAlert.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Alerta');
  return prisma.rentAlert.update({
    where: { id },
    data: {
      status,
      ...(responsavel !== undefined && { responsavel }),
      ...(status === 'RESOLVIDO' && { resolvido_em: new Date(), resolvido_por: ctx.email || 'sistema' }),
    },
  });
}

// ── Camada de Inteligência Artificial (transparente sobre disponibilidade real vs diagnósticos determinísticos) ──
async function getAiInsights(ctx) {
  let hasCompanyOpenAi = false;
  try {
    const rows = await prisma.$queryRawUnsafe('SELECT openai_api_key FROM biz_company WHERE id = $1', ctx.companyId);
    hasCompanyOpenAi = !!rows?.[0]?.openai_api_key;
  } catch { /* coluna opcional */ }
  const aiRealConfigurada = !!(hasCompanyOpenAi || process.env.OPENAI_API_KEY);

  const [prof, dash] = await Promise.all([getProfitability(ctx), getDashboard(ctx)]);
  const baixaRentabilidade = prof.veiculos.filter((v) => v.margem_operacional < 15 && v.receita_bruta > 0).slice(0, 5);
  const ociosos = prof.veiculos.filter((v) => v.status === 'DISPONIVEL' && v.taxa_ocupacao < 30).slice(0, 5);

  return {
    ai_real_configurada: aiRealConfigurada,
    aviso_transparencia: aiRealConfigurada
      ? 'Provedor de IA configurado nesta empresa. Análises preditivas podem ser executadas sob demanda.'
      : 'Nenhum provedor de IA generativa real (OpenAI/LLM) está configurado nesta empresa no ambiente local. Os diagnósticos abaixo são cálculos determinísticos baseados exclusivamente nos registros reais do banco local — sem predições inventadas.',
    capacidades_planejadas: [
      'Previsão de demanda e ocupação por filial/categoria',
      'Previsão de manutenção preventiva por padrão de telemetria',
      'Sugestões dinâmicas de tarifas por sazonalidade',
      'Detecção automática de inconsistências de hodômetro e custos de oficina',
      'Relatórios gerenciais executivos em linguagem natural',
    ],
    diagnosticos_deterministicos: {
      origem: 'CALCULO_DETERMINISTICO',
      ocupacao_atual_percent: dash.kpis.taxa_ocupacao,
      veiculos_baixa_rentabilidade: baixaRentabilidade,
      veiculos_baixa_ocupacao: ociosos,
    },
  };
}

module.exports = {
  getDashboard,
  getFleetFinance,
  payTransactionDemo,
  consolidateCorporateBilling,
  getProfitability,
  refreshAlerts,
  listAlerts,
  resolveAlert,
  getAiInsights,
};
