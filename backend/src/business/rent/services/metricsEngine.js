// Motor centralizado de indicadores e fórmulas do Freedom Rent
// Fonte única de verdade para Dashboard, Financeiro da Frota, Rentabilidade e Ficha do Veículo.
const { num, round2, pct } = require('../../lib/money');
const { startOfMonth, endOfMonth, today } = require('../../lib/dates');

const STATUS_DISPONIVEIS = ['DISPONIVEL'];
const STATUS_RESERVADOS = ['RESERVADO', 'AGUARDANDO_ENTREGA'];
const STATUS_LOCADOS = ['LOCADO', 'AGUARDANDO_DEVOLUCAO'];
const STATUS_MANUTENCAO = ['EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA'];
const STATUS_TRANSITO_PREPARO = ['EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_TRANSFERENCIA'];
const STATUS_BLOQUEADOS_INATIVOS_OP = ['SINISTRADO', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO'];
const STATUS_INDISPONIVEIS_TOTAL = [...STATUS_MANUTENCAO, ...STATUS_TRANSITO_PREPARO, ...STATUS_BLOQUEADOS_INATIVOS_OP];

const OCUPACAO_DEFINICOES = {
  ocupacao_frota_total: {
    titulo: 'Ocupação da frota total',
    formula: 'Veículos locados (LOCADO + AGUARDANDO_DEVOLUCAO) ÷ Frota ativa total',
    status_numerador: STATUS_LOCADOS,
    status_denominador: 'Toda frota ativa (exclui apenas VENDIDO e INATIVO)',
  },
  ocupacao_frota_operacional: {
    titulo: 'Ocupação da frota operacional',
    formula: 'Veículos locados ÷ (Frota total − Em manutenção − Sinistrados/Bloqueados/Desmobilização)',
    status_numerador: STATUS_LOCADOS,
    status_denominador: [...STATUS_DISPONIVEIS, ...STATUS_RESERVADOS, ...STATUS_LOCADOS, ...STATUS_TRANSITO_PREPARO],
  },
  taxa_disponibilidade: {
    titulo: 'Taxa de disponibilidade imediata',
    formula: 'Veículos disponíveis (DISPONIVEL) ÷ Frota ativa total',
    status_numerador: STATUS_DISPONIVEIS,
  },
  taxa_indisponibilidade: {
    titulo: 'Taxa de indisponibilidade total',
    formula: '(Em manutenção + Preparo/Higienização/Transferência + Sinistrados/Bloqueados) ÷ Frota ativa total',
    status_numerador: STATUS_INDISPONIVEIS_TOTAL,
  },
  taxa_imobilizacao_manutencao: {
    titulo: 'Taxa de imobilização em manutenção',
    formula: '(Manutenção preventiva + corretiva + oficina) ÷ Frota ativa total',
    status_numerador: STATUS_MANUTENCAO,
  },
  ocupacao_historica_veiculos_dia: {
    titulo: 'Ocupação histórica (veículos-dia)',
    formula: 'Total de diárias produtivas realizadas no período ÷ Capacidade veículos-dia ativa no mesmo período',
  },
};

const FORMULAS_META = {
  receita_bruta: 'Somatório das receitas operacionais na janela (exclui cauções restituíveis e venda de ativo).',
  receita_liquida: 'Receita Bruta − Impostos estimados conforme alíquota da empresa.',
  despesas_operacionais: 'Custos diretos + custos fixos alocados na janela (exclui devoluções/baixas de caução).',
  custos_manutencao: 'Despesas de manutenção lançadas + OS abertas/concluídas na mesma janela sem lançamento financeiro duplicado.',
  resultado_operacional: 'Regime de competência: Receita Bruta − Despesas Operacionais no período (sem depreciação patrimonial).',
  resultado_patrimonial: 'Resultado Líquido Operacional − Depreciação gerencial atribuída ao período.',
  fluxo_caixa_operacional: 'Regime de caixa: Receitas operacionais efetivamente pagas − Despesas operacionais efetivamente pagas no período.',
  depreciacao_mensal: 'Valor de depreciação gerencial mensal cadastrado no veículo.',
  depreciacao_acumulada: 'Meses desde aquisição/entrada na frota × Depreciação mensal, limitado a (Valor aquisição − Valor residual).',
  dias_produtivos: 'Soma de dias efetivamente locados dentro da janela [início, min(fim, hoje)], nunca contando dias futuros.',
  dias_improdutivos: 'Dias de idade do veículo na janela − Dias produtivos realizados.',
  receita_por_diaria: 'Receita Bruta no período ÷ Dias produtivos realizados no período.',
  receita_por_veiculo: 'Receita Bruta no período ÷ Frota ativa na seleção.',
  receita_por_km: 'Receita Bruta no período ÷ Quilometragem apurada no mesmo período (Indisponível se não houver medição na janela).',
  custo_por_km: 'Despesas operacionais no período ÷ Quilometragem apurada no mesmo período (Indisponível se não houver medição na janela).',
  rentabilidade_frota: '(Resultado Operacional no período ÷ Receita Bruta no período) × 100.',
  roi_capital_percent: '(Resultado Patrimonial Acumulado ÷ Valor de Aquisição do Veículo) × 100.',
};

const isOperationalRev = (t) => t.tipo === 'RECEITA' && !['CAUCAO', 'DEVOLUCAO_CAUCAO', 'VENDA_VEICULO'].includes(t.rent_categoria);
const isOperationalExp = (t) => t.tipo === 'DESPESA' && !['DEVOLUCAO_CAUCAO', 'CAUCAO'].includes(t.rent_categoria);

function resolvePeriodBounds(q = {}) {
  const ref = today();
  let from = q.from ? new Date(q.from) : startOfMonth(ref);
  let to = q.to ? new Date(q.to) : endOfMonth(ref);
  if (Number.isNaN(from.getTime())) from = startOfMonth(ref);
  if (Number.isNaN(to.getTime())) to = endOfMonth(ref);
  from = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 0, 0, 0, 0));
  to = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate(), 23, 59, 59, 999));
  return { from, to, ref };
}

function getVehicleActiveDaysInWindow(vehicle, from, to, refNow = new Date()) {
  const capEnd = to < refNow ? to : refNow;
  const entry = new Date(vehicle.data_entrada_frota || vehicle.created_date || from);
  const start = entry > from ? entry : from;
  if (capEnd <= start) return 0;
  return Math.max(1, Math.ceil((capEnd.getTime() - start.getTime()) / 86400000));
}

function computeProductiveDays(rentals = [], from, to, refNow = new Date()) {
  const capEnd = to < refNow ? to : refNow;
  let realizados = 0;
  let futuros = 0;

  for (const r of rentals) {
    if (r.status === 'CANCELADA') continue;
    const rawStart = new Date(r.data_entrega_real || r.data_inicio);
    const rawEnd = new Date(r.data_devolucao_real || r.data_fim_prevista);
    if (Number.isNaN(rawStart.getTime()) || Number.isNaN(rawEnd.getTime())) continue;

    // Dias realizados dentro da janela [from, min(to, refNow)]
    const sReal = rawStart > from ? rawStart : from;
    const eReal = rawEnd < capEnd ? rawEnd : capEnd;
    if (eReal > sReal) {
      realizados += Math.max(1, Math.floor((eReal.getTime() - sReal.getTime()) / 86400000) || 1);
    }

    // Dias contratados futuros além de refNow (nunca misturar com dias produtivos realizados)
    if (rawEnd > refNow && to > refNow) {
      const sFut = rawStart > refNow ? rawStart : refNow;
      const eFut = rawEnd < to ? rawEnd : to;
      if (eFut > sFut) {
        futuros += Math.ceil((eFut.getTime() - sFut.getTime()) / 86400000);
      }
    }
  }
  return { realizados, futuros };
}

function computePeriodKm(vehicle, mileageLogs = [], rentals = [], from, to) {
  const sorted = [...mileageLogs]
    .filter((m) => m.vehicle_id === vehicle.id && !m.correcao_autorizada)
    .sort((a, b) => new Date(a.data_registro) - new Date(b.data_registro));

  const beforeOrAtStart = sorted.filter((m) => new Date(m.data_registro) <= from);
  const inWindow = sorted.filter((m) => {
    const d = new Date(m.data_registro);
    return d >= from && d <= to;
  });

  if (inWindow.length >= 1) {
    const endKm = Number(inWindow[inWindow.length - 1].km_novo);
    const startKm = beforeOrAtStart.length
      ? Number(beforeOrAtStart[beforeOrAtStart.length - 1].km_novo)
      : Number(inWindow[0].km_anterior || inWindow[0].km_novo);
    const delta = Math.max(0, endKm - startKm);
    if (delta > 0) {
      return { km: delta, status: 'REAL', base: 'Registros de hodômetro na janela selecionada' };
    }
  }

  // Fallback para diferença saída/retorno de locações dentro da janela
  const rentalDelta = rentals
    .filter((r) => r.vehicle_id === vehicle.id && r.km_saida != null && r.km_retorno != null && new Date(r.data_devolucao_real || r.data_fim_prevista) >= from && new Date(r.data_devolucao_real || r.data_fim_prevista) <= to)
    .reduce((s, r) => s + Math.max(0, Number(r.km_retorno) - Number(r.km_saida)), 0);
  if (rentalDelta > 0) {
    return { km: rentalDelta, status: 'REAL', base: 'Apurado por entregas/devoluções no período' };
  }

  return {
    km: null,
    status: 'INDISPONIVEL',
    base: 'Sem registros suficientes de quilometragem nesta janela de apuração',
  };
}

function computeDepreciation(vehicle, from, to, refNow = new Date()) {
  const mensal = round2(num(vehicle.depreciacao_mensal || 0));
  if (mensal <= 0) return { mensal: 0, periodo: 0, acumulada: 0 };

  const daysWindow = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000));
  const periodo = round2((mensal / 30.4375) * daysWindow);

  const refStart = new Date(vehicle.data_aquisicao || vehicle.data_entrada_frota || vehicle.created_date || refNow);
  const monthsOwned = Math.max(0, (refNow.getTime() - refStart.getTime()) / (30.4375 * 86400000));
  const cap = Math.max(0, num(vehicle.valor_aquisicao) - num(vehicle.valor_residual || 0));
  const rawAcc = round2(mensal * Math.max(1, monthsOwned));
  const acumulada = cap > 0 ? Math.min(cap, rawAcc) : rawAcc;

  return { mensal, periodo, acumulada };
}

function computeOccupancyMetrics(vehicles = [], rentals = [], from, to, refNow = new Date()) {
  const total = vehicles.length;
  const disponiveis = vehicles.filter((v) => STATUS_DISPONIVEIS.includes(v.status)).length;
  const reservados = vehicles.filter((v) => STATUS_RESERVADOS.includes(v.status)).length;
  const locados = vehicles.filter((v) => STATUS_LOCADOS.includes(v.status)).length;
  const emManutencao = vehicles.filter((v) => STATUS_MANUTENCAO.includes(v.status)).length;
  const emPreparoTransito = vehicles.filter((v) => STATUS_TRANSITO_PREPARO.includes(v.status)).length;
  const bloqueadosSinistrados = vehicles.filter((v) => STATUS_BLOQUEADOS_INATIVOS_OP.includes(v.status)).length;
  const indisponiveisTotal = emManutencao + emPreparoTransito + bloqueadosSinistrados;
  const frotaOperacional = Math.max(0, total - emManutencao - bloqueadosSinistrados);

  let totalDiasProdutivos = 0;
  let totalVeiculosDia = 0;
  for (const v of vehicles) {
    const vRentals = rentals.filter((r) => r.vehicle_id === v.id);
    totalDiasProdutivos += computeProductiveDays(vRentals, from, to, refNow).realizados;
    totalVeiculosDia += getVehicleActiveDaysInWindow(v, from, to, refNow);
  }

  return {
    contagens: {
      frota_total: total,
      frota_operacional: frotaOperacional,
      disponiveis,
      reservados,
      locados,
      em_manutencao: emManutencao,
      em_preparo_transito: emPreparoTransito,
      bloqueados_sinistrados: bloqueadosSinistrados,
      indisponiveis_total: indisponiveisTotal,
      veiculos_dia_capacidade: totalVeiculosDia,
      dias_produtivos_realizados: totalDiasProdutivos,
    },
    taxas: {
      ocupacao_frota_total: total > 0 ? pct(locados, total) : 0,
      ocupacao_frota_operacional: frotaOperacional > 0 ? pct(locados, frotaOperacional) : 0,
      taxa_disponibilidade: total > 0 ? pct(disponiveis, total) : 0,
      taxa_indisponibilidade: total > 0 ? pct(indisponiveisTotal, total) : 0,
      taxa_imobilizacao_manutencao: total > 0 ? pct(emManutencao, total) : 0,
      ocupacao_historica_veiculos_dia: totalVeiculosDia > 0 ? Math.min(100, pct(totalDiasProdutivos, totalVeiculosDia)) : 0,
    },
    definicoes: OCUPACAO_DEFINICOES,
  };
}

function countDeduplicatedScheduledDeliveries(rentals = [], reservations = [], untilDate) {
  const linkedResIds = new Set(rentals.map((r) => r.reservation_id).filter(Boolean));
  const fromRentals = rentals.filter(
    (r) => r.status === 'CONFIRMADA' && new Date(r.data_inicio) <= untilDate,
  );
  const fromReservations = reservations.filter(
    (res) => ['PRE_RESERVA', 'CONFIRMADA'].includes(res.status) && !linkedResIds.has(res.id) && new Date(res.data_retirada) <= untilDate,
  );
  return {
    total: fromRentals.length + fromReservations.length,
    locacoes_confirmadas: fromRentals.length,
    reservas_pendentes_conversao: fromReservations.length,
  };
}

function computeVehicleMetrics(vehicle, {
  txns = [],
  workOrders = [],
  rentals = [],
  mileageLogs = [],
  taxRate = 0.06,
  from,
  to,
  refNow = new Date(),
} = {}) {
  // Filtra lançamentos pertencentes à janela de competência e janela de caixa
  const txComp = txns.filter((t) => {
    if (t.vehicle_id !== vehicle.id) return false;
    if (!from || !to) return true;
    const d = new Date(t.competencia || t.vencimento);
    return d >= startOfMonth(from) && d <= to;
  });
  const txCaixa = txns.filter((t) => {
    if (t.vehicle_id !== vehicle.id || !t.data_pagamento || num(t.valor_pago) <= 0) return false;
    if (!from || !to) return true;
    const d = new Date(t.data_pagamento);
    return d >= from && d <= to;
  });
  const woPeriod = workOrders.filter((w) => {
    if (w.vehicle_id !== vehicle.id || w.status === 'CANCELADA') return false;
    if (!from || !to) return true;
    const d = new Date(w.data_conclusao || w.data_entrada);
    return d >= from && d <= to;
  });

  const receitaBruta = round2(txComp.filter(isOperationalRev).reduce((s, t) => s + num(t.valor), 0));
  const impostos = round2(receitaBruta * taxRate);
  const receitaLiquida = round2(receitaBruta - impostos);

  const manutTx = round2(txComp.filter((t) => isOperationalExp(t) && t.rent_categoria === 'MANUTENCAO').reduce((s, t) => s + num(t.valor), 0));
  const manutWo = round2(woPeriod.filter((w) => !w.transaction_id).reduce((s, w) => s + num(w.custo_total), 0));
  const manutencoes = round2(manutTx + manutWo);

  const seguros = round2(txComp.filter((t) => isOperationalExp(t) && t.rent_categoria === 'SEGURO').reduce((s, t) => s + num(t.valor), 0));
  const financiamento = round2(txComp.filter((t) => isOperationalExp(t) && t.rent_categoria === 'FINANCIAMENTO').reduce((s, t) => s + num(t.valor), 0));
  const outrosCustosDiretos = round2(
    txComp.filter((t) => isOperationalExp(t) && !['MANUTENCAO', 'SEGURO', 'FINANCIAMENTO'].includes(t.rent_categoria)).reduce((s, t) => s + num(t.valor), 0),
  );
  const custosDiretos = round2(manutencoes + outrosCustosDiretos);
  const custosFixosAlocados = round2(seguros + financiamento);
  const dep = computeDepreciation(vehicle, from || new Date(Date.now() - 30 * 86400000), to || refNow, refNow);

  const vRentals = rentals.filter((r) => r.vehicle_id === vehicle.id);
  const { realizados: diasProdutivos, futuros: diasFuturos } = computeProductiveDays(
    vRentals,
    from || new Date(vehicle.data_entrada_frota || vehicle.created_date || 0),
    to || refNow,
    refNow,
  );
  const diasAtivosJanela = getVehicleActiveDaysInWindow(
    vehicle,
    from || new Date(vehicle.data_entrada_frota || vehicle.created_date || 0),
    to || refNow,
    refNow,
  );
  const diasImprodutivos = Math.max(0, diasAtivosJanela - diasProdutivos);
  const ocupacao = diasAtivosJanela > 0 ? Math.min(100, pct(diasProdutivos, diasAtivosJanela)) : 0;

  const kmPeriodo = computePeriodKm(
    vehicle,
    mileageLogs,
    vRentals,
    from || new Date(0),
    to || refNow,
  );

  // Regime de caixa na janela
  const receitaCaixa = round2(txCaixa.filter(isOperationalRev).reduce((s, t) => s + num(t.valor_pago), 0));
  const despesaCaixa = round2(txCaixa.filter(isOperationalExp).reduce((s, t) => s + num(t.valor_pago), 0));
  const fluxoCaixa = round2(receitaCaixa - despesaCaixa);

  const resultadoOperacional = round2(receitaLiquida - custosDiretos - custosFixosAlocados);
  const resultadoPatrimonial = round2(resultadoOperacional - dep.periodo);
  const capital = num(vehicle.valor_aquisicao);

  // Acumulado desde a entrada do veículo (para ROI patrimonial acumulado consistente)
  const txAll = txns.filter((t) => t.vehicle_id === vehicle.id);
  const recAcumLiq = round2(txAll.filter(isOperationalRev).reduce((s, t) => s + num(t.valor), 0) * (1 - taxRate));
  const despAcum = round2(
    txAll.filter(isOperationalExp).reduce((s, t) => s + num(t.valor), 0)
    + workOrders.filter((w) => w.vehicle_id === vehicle.id && w.status !== 'CANCELADA' && !w.transaction_id).reduce((s, w) => s + num(w.custo_total), 0),
  );
  const resultadoAcumuladoPatrimonial = round2(recAcumLiq - despAcum - dep.acumulada);
  const roi = capital > 0 ? pct(resultadoAcumuladoPatrimonial, capital) : 0;

  return {
    vehicle_id: vehicle.id,
    placa: vehicle.placa,
    veiculo: `${vehicle.marca} ${vehicle.modelo}`,
    categoria: vehicle.category?.nome || '—',
    filial: vehicle.branch?.nome || '—',
    status: vehicle.status,
    km_atual: vehicle.km_atual,
    km_periodo: kmPeriodo.km,
    km_periodo_status: kmPeriodo.status,
    km_periodo_base: kmPeriodo.base,
    valor_aquisicao: capital,
    receita_bruta: receitaBruta,
    receita_realizada_caixa: receitaCaixa,
    impostos,
    receita_liquida: receitaLiquida,
    custos_diretos: custosDiretos,
    custos_fixos_alocados: custosFixosAlocados,
    manutencoes,
    seguros,
    financiamento,
    despesas_totais_efetivas: round2(custosDiretos + custosFixosAlocados),
    depreciacao_mensal: dep.mensal,
    depreciacao_periodo: dep.periodo,
    depreciacao_acumulada: dep.acumulada,
    depreciacao_gerencial: dep.periodo,
    receita_por_diaria: diasProdutivos > 0 ? round2(receitaBruta / diasProdutivos) : null,
    receita_por_km: kmPeriodo.km && kmPeriodo.km > 0 ? round2(receitaBruta / kmPeriodo.km) : null,
    custo_por_km: kmPeriodo.km && kmPeriodo.km > 0 ? round2((custosDiretos + custosFixosAlocados) / kmPeriodo.km) : null,
    taxa_ocupacao: ocupacao,
    dias_produtivos: diasProdutivos,
    dias_futuros_contratados: diasFuturos,
    dias_improdutivos: diasImprodutivos,
    dias_ativos_janela: diasAtivosJanela,
    margem_operacional: receitaLiquida > 0 ? pct(resultadoOperacional, receitaLiquida) : 0,
    resultado_operacional: resultadoOperacional,
    resultado_patrimonial: resultadoPatrimonial,
    resultado_acumulado: resultadoOperacional,
    resultado_acumulado_patrimonial: resultadoAcumuladoPatrimonial,
    fluxo_caixa: fluxoCaixa,
    roi_capital_percent: roi,
  };
}

module.exports = {
  STATUS_DISPONIVEIS,
  STATUS_RESERVADOS,
  STATUS_LOCADOS,
  STATUS_MANUTENCAO,
  STATUS_TRANSITO_PREPARO,
  STATUS_BLOQUEADOS_INATIVOS_OP,
  STATUS_INDISPONIVEIS_TOTAL,
  OCUPACAO_DEFINICOES,
  FORMULAS_META,
  isOperationalRev,
  isOperationalExp,
  resolvePeriodBounds,
  computeProductiveDays,
  computePeriodKm,
  computeDepreciation,
  computeOccupancyMetrics,
  countDeduplicatedScheduledDeliveries,
  computeVehicleMetrics,
};
