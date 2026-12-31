// Oficina, manutenção preventiva, custo do veículo parado, pneus, documentação, multas e sinistros
const prisma = require('../../db');
const { badRequest, notFound } = require('../../lib/errors');
const { audit } = require('../../lib/audit');
const { num, round2 } = require('../../lib/money');
const { toDate } = require('../../lib/dates');
const { DEFAULT_RENT_CONFIG, WORK_ORDER_STAGES, FINE_STAGES } = require('../constants');
const { recordMileage } = require('./fleet');
const { parsePageParams, buildPaginationMeta } = require('./pagination');

// ── Planos de Manutenção Preventiva ──
async function listMaintenancePlans(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.ativo !== undefined && q.ativo !== '') where.ativo = q.ativo === 'true' || q.ativo === true;
  if (q.category_id) where.category_id = q.category_id;
  if (q.q) {
    where.OR = [
      { nome: { contains: String(q.q), mode: 'insensitive' } },
      { item_manutencao: { contains: String(q.q), mode: 'insensitive' } },
      { marca: { contains: String(q.q), mode: 'insensitive' } },
      { modelo: { contains: String(q.q), mode: 'insensitive' } },
    ];
  }
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const orderBy = [{ item_manutencao: 'asc' }, { nome: 'asc' }];
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentMaintenancePlan.count({ where }),
      prisma.rentMaintenancePlan.findMany({ where, include: { category: { select: { id: true, nome: true } } }, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentMaintenancePlan.findMany({
    where,
    include: { category: { select: { id: true, nome: true } } },
    orderBy,
  });
}

async function createMaintenancePlan(ctx, data) {
  if (!data.nome || !data.item_manutencao) throw badRequest('Nome e item de manutenção são obrigatórios');
  return prisma.rentMaintenancePlan.create({
    data: {
      company_id: ctx.companyId,
      category_id: data.category_id || null,
      nome: data.nome,
      marca: data.marca || null,
      modelo: data.modelo || null,
      versao: data.versao || null,
      tipo_utilizacao: data.tipo_utilizacao || null,
      item_manutencao: data.item_manutencao,
      intervalo_km: data.intervalo_km ? Number(data.intervalo_km) : null,
      intervalo_dias: data.intervalo_dias ? Number(data.intervalo_dias) : null,
      antecedencia_alerta_km: Number(data.antecedencia_alerta_km ?? 1000),
      antecedencia_alerta_dias: Number(data.antecedencia_alerta_dias ?? 15),
      bloquear_se_vencida: !!data.bloquear_se_vencida,
      custo_estimado: round2(data.custo_estimado || 0),
    },
  });
}

async function updateMaintenancePlan(ctx, id, data = {}) {
  const cur = await prisma.rentMaintenancePlan.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Plano de manutenção');
  const patch = {};
  for (const f of ['category_id', 'nome', 'marca', 'modelo', 'versao', 'tipo_utilizacao', 'item_manutencao']) {
    if (data[f] !== undefined) patch[f] = data[f] === '' ? null : data[f];
  }
  for (const f of ['intervalo_km', 'intervalo_dias', 'antecedencia_alerta_km', 'antecedencia_alerta_dias']) {
    if (data[f] !== undefined) patch[f] = data[f] === '' || data[f] === null ? null : Number(data[f]);
  }
  if (data.bloquear_se_vencida !== undefined) patch.bloquear_se_vencida = !!data.bloquear_se_vencida;
  if (data.ativo !== undefined) patch.ativo = !!data.ativo;
  if (data.custo_estimado !== undefined) patch.custo_estimado = round2(data.custo_estimado || 0);
  return prisma.rentMaintenancePlan.update({ where: { id }, data: patch, include: { category: { select: { id: true, nome: true } } } });
}

async function removeMaintenancePlan(ctx, id) {
  const cur = await prisma.rentMaintenancePlan.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Plano de manutenção');
  await prisma.rentMaintenancePlan.update({ where: { id }, data: { ativo: false } });
  return { success: true, inativado: true };
}

async function getMaintenanceDue(ctx, q = {}) {
  const vehWhere = { company_id: ctx.companyId, status: { notIn: ['VENDIDO', 'INATIVO'] } };
  if (ctx.branchId || q.branch_id) vehWhere.branch_id = ctx.branchId || q.branch_id;
  const [plans, vehicles, lastOrders] = await Promise.all([
    prisma.rentMaintenancePlan.findMany({ where: { company_id: ctx.companyId, ativo: true } }),
    prisma.rentVehicle.findMany({ where: vehWhere }),
    prisma.rentWorkOrder.findMany({
      where: { company_id: ctx.companyId, tipo: 'PREVENTIVA', status: { in: ['CONCLUIDA', 'LIBERADO'] } },
      orderBy: { data_conclusao: 'desc' },
    }),
  ]);

  const now = new Date();
  const alerts = [];
  for (const v of vehicles) {
    const matching = plans.filter((p) => {
      if (p.category_id && p.category_id !== v.category_id) return false;
      if (p.marca && p.marca.toLowerCase() !== v.marca.toLowerCase()) return false;
      if (p.modelo && !v.modelo.toLowerCase().includes(p.modelo.toLowerCase())) return false;
      return true;
    });
    const lastWo = lastOrders.find((w) => w.vehicle_id === v.id);
    const baseKm = lastWo?.km_entrada || 0;
    const baseDate = lastWo?.data_conclusao || v.data_entrada_frota || v.created_date;

    for (const p of matching) {
      const kmRestante = p.intervalo_km ? (baseKm + p.intervalo_km) - v.km_atual : null;
      const diasPassados = Math.floor((now - new Date(baseDate)) / 86400000);
      const diasRestantes = p.intervalo_dias ? p.intervalo_dias - diasPassados : null;

      const vencidaKm = kmRestante !== null && kmRestante <= 0;
      const vencidaDias = diasRestantes !== null && diasRestantes <= 0;
      const alertaKm = kmRestante !== null && kmRestante <= p.antecedencia_alerta_km;
      const alertaDias = diasRestantes !== null && diasRestantes <= p.antecedencia_alerta_dias;

      if (vencidaKm || vencidaDias || alertaKm || alertaDias) {
        alerts.push({
          vehicle_id: v.id,
          placa: v.placa,
          veiculo: `${v.marca} ${v.modelo}`,
          km_atual: v.km_atual,
          plan_id: p.id,
          plano: p.nome,
          item: p.item_manutencao,
          km_restante: kmRestante,
          dias_restantes: diasRestantes,
          situacao: (vencidaKm || vencidaDias) ? 'VENCIDA' : 'PROXIMA',
          criterio_acionado: (vencidaKm || alertaKm) ? 'QUILOMETRAGEM' : 'TEMPO',
          bloquear_se_vencida: p.bloquear_se_vencida,
          custo_estimado: num(p.custo_estimado),
        });
      }
    }
  }
  return alerts.sort((a, b) => (a.situacao === 'VENCIDA' ? -1 : 1));
}

// ── Ordens de Serviço & Oficina (12 etapas + múltiplos orçamentos + alçadas) ──
const WO_INCLUDE = {
  vehicle: { select: { id: true, placa: true, marca: true, modelo: true, status: true, branch_id: true } },
  supplier: { select: { id: true, nome: true, tipo_fornecedor: true } },
};

async function listWorkOrders(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.tipo) where.tipo = q.tipo;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { descricao_problema: { contains: String(q.q), mode: 'insensitive' } },
      { diagnostico: { contains: String(q.q), mode: 'insensitive' } },
      { nota_fiscal: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'created_date',
    allowedSorts: ['numero', 'data_entrada', 'custo_total', 'status', 'created_date'],
  });
  const orderBy = sort ? [{ [sort]: dir }] : [{ created_date: 'desc' }];
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentWorkOrder.count({ where }),
      prisma.rentWorkOrder.findMany({ where, include: WO_INCLUDE, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentWorkOrder.findMany({
    where,
    include: WO_INCLUDE,
    orderBy,
    take: 300,
  });
}

async function createWorkOrder(ctx, data) {
  if (!data.vehicle_id || !data.descricao_problema) throw badRequest('Veículo e descrição do problema são obrigatórios');
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId } });
  if (!v) throw notFound('Veículo');

  const maxNum = await prisma.rentWorkOrder.aggregate({ where: { company_id: ctx.companyId }, _max: { numero: true } });
  const numero = (maxNum._max.numero || 0) + 1;
  const kmEntrada = data.km_entrada != null ? Number(data.km_entrada) : v.km_atual;
  if (kmEntrada > v.km_atual) {
    await recordMileage(ctx, v.id, { km_novo: kmEntrada, origem: 'OFICINA_ENTRADA' });
  }

  const pecas = round2(data.custo_pecas || 0);
  const mao = round2(data.custo_mao_obra || 0);
  const guincho = round2(data.custo_guincho || 0);
  const subst = round2(data.custo_substituto || 0);
  const total = round2(data.custo_total || (pecas + mao + guincho + subst));

  const wo = await prisma.$transaction(async (tx) => {
    const created = await tx.rentWorkOrder.create({
      data: {
        company_id: ctx.companyId,
        numero,
        vehicle_id: v.id,
        supplier_id: data.supplier_id || null,
        tipo: data.tipo || 'CORRETIVA',
        etapa: Number(data.etapa || 2),
        status: data.status || 'ABERTA',
        descricao_problema: data.descricao_problema,
        diagnostico: data.diagnostico || null,
        km_entrada: kmEntrada,
        data_entrada: toDate(data.data_entrada) || new Date(),
        previsao_saida: toDate(data.previsao_saida),
        responsavel: data.responsavel || ctx.email || null,
        fotografias: data.fotografias || [],
        pecas: data.pecas || [],
        orcamentos: data.orcamentos || [],
        custo_pecas: pecas,
        custo_mao_obra: mao,
        custo_guincho: guincho,
        custo_substituto: subst,
        custo_total: total,
        nota_fiscal: data.nota_fiscal || null,
        garantia_ate: toDate(data.garantia_ate),
        horas_imobilizacao: round2(data.horas_imobilizacao || 0),
      },
      include: WO_INCLUDE,
    });

    if (data.mover_veiculo_oficina !== false && v.status !== 'LOCADO') {
      const targetVehStatus = data.tipo === 'PREVENTIVA' ? 'EM_MANUTENCAO_PREVENTIVA' : 'EM_OFICINA';
      await tx.rentVehicle.update({ where: { id: v.id }, data: { status: targetVehStatus, disponivel_para_locacao: false } });
      await tx.rentVehicleStatusLog.create({
        data: {
          company_id: ctx.companyId,
          vehicle_id: v.id,
          status_anterior: v.status,
          status_novo: targetVehStatus,
          motivo: `OS #${numero}: ${data.descricao_problema}`,
          user_id: ctx.userId || null,
          user_email: ctx.email || null,
        },
      });
    }
    return created;
  });

  await audit(ctx, 'create', 'ordem_servico', wo.id, `OS #${numero} aberta para ${v.placa}`);
  return wo;
}

async function addWorkOrderQuote(ctx, id, quote) {
  const wo = await prisma.rentWorkOrder.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!wo) throw notFound('Ordem de serviço');
  if (!quote.fornecedor_nome && !quote.supplier_id) throw badRequest('Informe o fornecedor/oficina do orçamento');

  let fornecedorNome = quote.fornecedor_nome;
  if (quote.supplier_id && !fornecedorNome) {
    const sup = await prisma.bizSupplier.findFirst({ where: { id: quote.supplier_id, company_id: ctx.companyId } });
    fornecedorNome = sup?.nome || 'Fornecedor';
  }
  const orcamentos = Array.isArray(wo.orcamentos) ? [...wo.orcamentos] : [];
  const vp = round2(quote.valor_pecas || 0);
  const vm = round2(quote.valor_mao_obra || 0);
  orcamentos.push({
    id: `ORC-${orcamentos.length + 1}`,
    supplier_id: quote.supplier_id || null,
    fornecedor_nome: fornecedorNome,
    valor_pecas: vp,
    valor_mao_obra: vm,
    valor_total: round2(quote.valor_total || (vp + vm)),
    prazo_dias: Number(quote.prazo_dias || 1),
    garantia_dias: Number(quote.garantia_dias || 90),
    observacoes: quote.observacoes || null,
    status: 'PENDENTE',
    criado_em: new Date().toISOString(),
  });
  return prisma.rentWorkOrder.update({
    where: { id },
    data: { orcamentos, etapa: Math.max(wo.etapa, 4), status: wo.status === 'ABERTA' || wo.status === 'AGUARDANDO_ORCAMENTO' ? 'EM_ANALISE' : wo.status },
    include: WO_INCLUDE,
  });
}

async function decideWorkOrderQuote(ctx, id, quoteIdx, { decisao, motivo } = {}) {
  if (!['APROVADO', 'REPROVADO'].includes(decisao)) throw badRequest('Decisão deve ser APROVADO ou REPROVADO');
  const wo = await prisma.rentWorkOrder.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!wo) throw notFound('Ordem de serviço');

  const orcamentos = Array.isArray(wo.orcamentos) ? [...wo.orcamentos] : [];
  const idx = Number(quoteIdx);
  if (!orcamentos[idx]) throw notFound('Orçamento');

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };
  const valTotal = num(orcamentos[idx].valor_total);

  if (decisao === 'APROVADO' && valTotal > num(cfg.alcada_aprovacao_os || 1500) && !['OWNER', 'ADMIN', 'FINANCEIRO', 'GERENTE_FILIAL'].includes(ctx.papel)) {
    throw badRequest(`Orçamento (R$ ${valTotal.toFixed(2)}) excede sua alçada operacional (R$ ${num(cfg.alcada_aprovacao_os).toFixed(2)}). Requer aprovação de Gerência/Financeiro/Admin.`);
  }

  const updatedQuotes = orcamentos.map((q, i) => {
    if (i === idx) return { ...q, status: decisao, motivo_decisao: motivo || null, decidido_por: ctx.email || 'sistema', decidido_em: new Date().toISOString() };
    if (decisao === 'APROVADO' && q.status === 'PENDENTE') return { ...q, status: 'REPROVADO', motivo_decisao: 'Outro orçamento selecionado' };
    return q;
  });

  const patch = { orcamentos: updatedQuotes };
  if (decisao === 'APROVADO') {
    const sel = updatedQuotes[idx];
    patch.supplier_id = sel.supplier_id || wo.supplier_id;
    patch.custo_pecas = round2(sel.valor_pecas);
    patch.custo_mao_obra = round2(sel.valor_mao_obra);
    patch.custo_total = round2(sel.valor_total + num(wo.custo_guincho) + num(wo.custo_substituto));
    patch.etapa = 6;
    patch.status = 'APROVADA';
    patch.aprovado_por = ctx.email || null;
    patch.aprovado_em = new Date();
  } else if (updatedQuotes.every((q) => q.status === 'REPROVADO')) {
    patch.etapa = 6;
    patch.status = 'REPROVADA';
  }

  const upd = await prisma.rentWorkOrder.update({ where: { id }, data: patch, include: WO_INCLUDE });
  await audit(ctx, 'quote_decision', 'ordem_servico', id, `OS #${wo.numero} orçamento ${idx + 1} ${decisao}`);
  return upd;
}

async function advanceWorkOrder(ctx, id, { etapa, status, diagnostico, custo_pecas, custo_mao_obra, custo_guincho, custo_substituto, nota_fiscal, horas_imobilizacao, km_saida, liberar_veiculo = true, lancar_financeiro = true } = {}) {
  const wo = await prisma.rentWorkOrder.findFirst({ where: { id, company_id: ctx.companyId }, include: { vehicle: true } });
  if (!wo) throw notFound('Ordem de serviço');

  const stageDef = etapa ? WORK_ORDER_STAGES.find((s) => s.etapa === Number(etapa)) : null;
  const nextStatus = status || stageDef?.status || wo.status;
  const nextEtapa = etapa ? Number(etapa) : (WORK_ORDER_STAGES.find((s) => s.status === nextStatus)?.etapa || wo.etapa);

  const pecas = custo_pecas !== undefined ? round2(custo_pecas) : num(wo.custo_pecas);
  const mao = custo_mao_obra !== undefined ? round2(custo_mao_obra) : num(wo.custo_mao_obra);
  const guincho = custo_guincho !== undefined ? round2(custo_guincho) : num(wo.custo_guincho);
  const subst = custo_substituto !== undefined ? round2(custo_substituto) : num(wo.custo_substituto);
  const total = round2(pecas + mao + guincho + subst);

  const isDone = ['CONCLUIDA', 'LIBERADO'].includes(nextStatus) || nextEtapa >= 11;
  const hrs = horas_imobilizacao !== undefined
    ? round2(horas_imobilizacao)
    : (isDone && num(wo.horas_imobilizacao) === 0 ? round2(Math.max(1, (Date.now() - new Date(wo.data_entrada).getTime()) / 3600000)) : num(wo.horas_imobilizacao));

  if (km_saida && Number(km_saida) > wo.vehicle.km_atual) {
    await recordMileage(ctx, wo.vehicle_id, { km_novo: Number(km_saida), origem: 'OFICINA_SAIDA' });
  }

  const upd = await prisma.$transaction(async (tx) => {
    let txId = wo.transaction_id;
    if (isDone && lancar_financeiro && !txId && total > 0) {
      const now = new Date();
      const fin = await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'DESPESA',
          descricao: `OS #${wo.numero} (${wo.tipo}) — ${wo.vehicle.placa}`,
          valor: total,
          vencimento: now,
          competencia: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
          status: 'PENDENTE',
          supplier_id: wo.supplier_id,
          vehicle_id: wo.vehicle_id,
          branch_id: wo.vehicle.branch_id,
          documento: nota_fiscal || wo.nota_fiscal || null,
          rent_categoria: 'MANUTENCAO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
      txId = fin.id;
    }

    const updated = await tx.rentWorkOrder.update({
      where: { id },
      data: {
        etapa: nextEtapa,
        status: nextStatus,
        ...(diagnostico !== undefined && { diagnostico }),
        custo_pecas: pecas,
        custo_mao_obra: mao,
        custo_guincho: guincho,
        custo_substituto: subst,
        custo_total: total,
        ...(nota_fiscal !== undefined && { nota_fiscal }),
        horas_imobilizacao: hrs,
        ...(isDone && !wo.data_conclusao && { data_conclusao: new Date() }),
        ...(txId && { transaction_id: txId }),
      },
      include: WO_INCLUDE,
    });

    if (isDone && liberar_veiculo && ['EM_OFICINA', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA'].includes(wo.vehicle.status)) {
      await tx.rentVehicle.update({ where: { id: wo.vehicle_id }, data: { status: 'DISPONIVEL', disponivel_para_locacao: true } });
      await tx.rentVehicleStatusLog.create({
        data: {
          company_id: ctx.companyId,
          vehicle_id: wo.vehicle_id,
          status_anterior: wo.vehicle.status,
          status_novo: 'DISPONIVEL',
          motivo: `OS #${wo.numero} concluída — veículo liberado`,
          user_id: ctx.userId || null,
          user_email: ctx.email || null,
        },
      });
    }
    return updated;
  });

  await audit(ctx, 'update', 'ordem_servico', id, `OS #${wo.numero} → etapa ${nextEtapa} (${nextStatus})`);
  return upd;
}

async function updateWorkOrder(ctx, id, data = {}) {
  const wo = await prisma.rentWorkOrder.findFirst({ where: { id, company_id: ctx.companyId }, include: { vehicle: true } });
  if (!wo) throw notFound('Ordem de serviço');

  const pecas = data.custo_pecas !== undefined ? round2(data.custo_pecas) : num(wo.custo_pecas);
  const mao = data.custo_mao_obra !== undefined ? round2(data.custo_mao_obra) : num(wo.custo_mao_obra);
  const guincho = data.custo_guincho !== undefined ? round2(data.custo_guincho) : num(wo.custo_guincho);
  const subst = data.custo_substituto !== undefined ? round2(data.custo_substituto) : num(wo.custo_substituto);
  const total = data.custo_total !== undefined ? round2(data.custo_total) : round2(pecas + mao + guincho + subst);

  const patch = {
    ...(data.supplier_id !== undefined && { supplier_id: data.supplier_id || null }),
    ...(data.tipo !== undefined && { tipo: data.tipo }),
    ...(data.descricao_problema !== undefined && { descricao_problema: data.descricao_problema }),
    ...(data.diagnostico !== undefined && { diagnostico: data.diagnostico }),
    ...(data.responsavel !== undefined && { responsavel: data.responsavel }),
    ...(data.previsao_saida !== undefined && { previsao_saida: toDate(data.previsao_saida) }),
    ...(data.pecas !== undefined && { pecas: Array.isArray(data.pecas) ? data.pecas : wo.pecas }),
    ...(data.fotografias !== undefined && { fotografias: Array.isArray(data.fotografias) ? data.fotografias : wo.fotografias }),
    ...(data.nota_fiscal !== undefined && { nota_fiscal: data.nota_fiscal || null }),
    ...(data.garantia_ate !== undefined && { garantia_ate: toDate(data.garantia_ate) }),
    ...(data.horas_imobilizacao !== undefined && { horas_imobilizacao: round2(data.horas_imobilizacao) }),
    custo_pecas: pecas,
    custo_mao_obra: mao,
    custo_guincho: guincho,
    custo_substituto: subst,
    custo_total: total,
  };

  const upd = await prisma.rentWorkOrder.update({ where: { id }, data: patch, include: WO_INCLUDE });
  await audit(ctx, 'update', 'ordem_servico', id, `OS #${wo.numero} editada (diagnóstico/peças/NF)`, Object.keys(patch));
  return upd;
}

async function getDowntimeAnalytics(ctx) {
  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };
  const diariaOportunidade = num(cfg.custo_diario_veiculo_parado_padrao || 140);

  const orders = await prisma.rentWorkOrder.findMany({
    where: { company_id: ctx.companyId, status: { not: 'CANCELADA' } },
    include: {
      vehicle: { select: { id: true, placa: true, marca: true, modelo: true, category_id: true, seguro_info: true } },
      supplier: { select: { id: true, nome: true } },
    },
  });

  const porVeiculo = {};
  const porOficina = {};
  let totalHoras = 0;
  let totalEfetivo = 0;
  let totalOportunidade = 0;

  for (const w of orders) {
    const hrs = num(w.horas_imobilizacao) || (w.data_conclusao ? Math.max(2, (new Date(w.data_conclusao) - new Date(w.data_entrada)) / 3600000) : Math.max(2, (Date.now() - new Date(w.data_entrada).getTime()) / 3600000));
    const dias = round2(hrs / 24);
    const efetivo = round2(num(w.custo_total));
    const oportunidade = round2(dias * diariaOportunidade);

    totalHoras += hrs;
    totalEfetivo += efetivo;
    totalOportunidade += oportunidade;

    const vk = w.vehicle_id;
    porVeiculo[vk] ||= { vehicle_id: vk, placa: w.vehicle?.placa, veiculo: `${w.vehicle?.marca} ${w.vehicle?.modelo}`, os_count: 0, horas: 0, dias: 0, custo_efetivo: 0, custo_oportunidade: 0 };
    porVeiculo[vk].os_count += 1;
    porVeiculo[vk].horas = round2(porVeiculo[vk].horas + hrs);
    porVeiculo[vk].dias = round2(porVeiculo[vk].horas / 24);
    porVeiculo[vk].custo_efetivo = round2(porVeiculo[vk].custo_efetivo + efetivo);
    porVeiculo[vk].custo_oportunidade = round2(porVeiculo[vk].custo_oportunidade + oportunidade);

    const sk = w.supplier_id || 'INTERNA';
    const sNome = w.supplier?.nome || 'Oficina própria / Sem fornecedor';
    porOficina[sk] ||= { supplier_id: w.supplier_id, oficina: sNome, os_count: 0, horas: 0, custo_total: 0, atrasos: 0 };
    porOficina[sk].os_count += 1;
    porOficina[sk].horas = round2(porOficina[sk].horas + hrs);
    porOficina[sk].custo_total = round2(porOficina[sk].custo_total + efetivo);
    if (w.previsao_saida && (w.data_conclusao || new Date()) > new Date(w.previsao_saida)) {
      porOficina[sk].atrasos += 1;
    }
  }

  return {
    resumo: {
      total_os: orders.length,
      total_horas_paradas: round2(totalHoras),
      total_dias_parados: round2(totalHoras / 24),
      despesa_efetiva_manutencao: round2(totalEfetivo),
      custo_oportunidade_estimado: round2(totalOportunidade),
      impacto_economico_total: round2(totalEfetivo + totalOportunidade),
      diaria_oportunidade_referencia: diariaOportunidade,
    },
    por_veiculo: Object.values(porVeiculo).sort((a, b) => (b.custo_efetivo + b.custo_oportunidade) - (a.custo_efetivo + a.custo_oportunidade)),
    por_oficina: Object.values(porOficina).sort((a, b) => b.custo_total - a.custo_total),
  };
}

// ── Gestão de Pneus ──
async function listTires(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.status) where.status = q.status;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { codigo: { contains: String(q.q), mode: 'insensitive' } },
      { marca: { contains: String(q.q), mode: 'insensitive' } },
      { medida: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const orderBy = [{ status: 'asc' }, { codigo: 'asc' }];
  const mapRow = (t) => {
    const kmAtual = t.vehicle?.km_atual ?? t.km_atual_veiculo ?? t.km_instalacao ?? 0;
    const kmRodado = t.km_instalacao != null ? Math.max(0, kmAtual - t.km_instalacao) : 0;
    return { ...t, km_rodado: kmRodado, custo_por_km: kmRodado > 0 ? round2(num(t.valor) / kmRodado) : 0 };
  };
  if (paginated) {
    const [total, rows] = await Promise.all([
      prisma.rentTire.count({ where }),
      prisma.rentTire.findMany({ where, include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true, km_atual: true } } }, orderBy, skip, take: limit }),
    ]);
    return { items: rows.map(mapRow), pagination: buildPaginationMeta(total, page, limit) };
  }
  const rows = await prisma.rentTire.findMany({
    where,
    include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true, km_atual: true } } },
    orderBy,
  });
  return rows.map(mapRow);
}

async function createTire(ctx, data) {
  if (!data.codigo || !data.marca || !data.medida) throw badRequest('Código, marca e medida do pneu são obrigatórios');
  return prisma.rentTire.create({
    data: {
      company_id: ctx.companyId,
      codigo: data.codigo,
      marca: data.marca,
      modelo: data.modelo || null,
      medida: data.medida,
      data_aquisicao: toDate(data.data_aquisicao) || new Date(),
      valor: round2(data.valor || 0),
      vehicle_id: data.vehicle_id || null,
      posicao: data.posicao || (data.vehicle_id ? 'DE' : 'ESTOQUE'),
      data_instalacao: data.vehicle_id ? (toDate(data.data_instalacao) || new Date()) : null,
      km_instalacao: data.km_instalacao != null ? Number(data.km_instalacao) : null,
      sulco_mm: data.sulco_mm != null ? Number(data.sulco_mm) : 8,
      status: data.vehicle_id ? 'INSTALADO' : (data.status || 'ESTOQUE'),
      garantia_km: data.garantia_km ? Number(data.garantia_km) : 50000,
      historico_movimentos: [{ data: new Date().toISOString(), acao: 'CADASTRO', posicao: data.posicao || 'ESTOQUE', autor: ctx.email || 'sistema' }],
    },
  });
}

async function moveTire(ctx, id, { vehicle_id, posicao, sulco_mm, status, observacao } = {}) {
  const cur = await prisma.rentTire.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Pneu');
  const hist = Array.isArray(cur.historico_movimentos) ? [...cur.historico_movimentos] : [];
  let kmInst = cur.km_instalacao;
  if (vehicle_id && vehicle_id !== cur.vehicle_id) {
    const v = await prisma.rentVehicle.findFirst({ where: { id: vehicle_id, company_id: ctx.companyId } });
    if (!v) throw notFound('Veículo');
    kmInst = v.km_atual;
  }
  hist.push({ data: new Date().toISOString(), acao: status === 'DESCARTADO' ? 'DESCARTE' : 'MOVIMENTACAO', vehicle_id: vehicle_id ?? cur.vehicle_id, posicao: posicao ?? cur.posicao, sulco_mm: sulco_mm ?? cur.sulco_mm, observacao: observacao || null, autor: ctx.email || 'sistema' });
  return prisma.rentTire.update({
    where: { id },
    data: {
      ...(vehicle_id !== undefined && { vehicle_id: vehicle_id || null }),
      ...(posicao !== undefined && { posicao }),
      ...(sulco_mm !== undefined && { sulco_mm: Number(sulco_mm) }),
      ...(status !== undefined && { status }),
      km_instalacao: kmInst,
      ...(vehicle_id && !cur.data_instalacao && { data_instalacao: new Date() }),
      historico_movimentos: hist,
    },
  });
}

// ── Documentação Veicular ──
async function listDocuments(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (q.tipo) where.tipo = q.tipo;
  if (q.status) where.status = q.status;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { numero: { contains: String(q.q), mode: 'insensitive' } },
      { orgao_seguradora: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const include = { vehicle: { select: { id: true, placa: true, marca: true, modelo: true, status: true, branch_id: true } } };
  const orderBy = { vencimento: 'asc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentVehicleDocument.count({ where }),
      prisma.rentVehicleDocument.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentVehicleDocument.findMany({ where, include, orderBy });
}

async function createDocument(ctx, data) {
  if (!data.vehicle_id || !data.tipo) throw badRequest('Veículo e tipo de documento são obrigatórios');
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId } });
  if (!v) throw notFound('Veículo');

  const doc = await prisma.rentVehicleDocument.create({
    data: {
      company_id: ctx.companyId,
      vehicle_id: v.id,
      tipo: data.tipo,
      numero: data.numero || null,
      orgao_seguradora: data.orgao_seguradora || null,
      vencimento: toDate(data.vencimento),
      valor: round2(data.valor || 0),
      status: data.status || 'REGULAR',
      bloqueia_operacao: !!data.bloqueia_operacao,
      arquivo_url: data.arquivo_url || null,
      comprovante_url: data.comprovante_url || null,
      observacoes: data.observacoes || null,
    },
    include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true } } },
  });

  if (doc.bloqueia_operacao && ['VENCIDO', 'IRREGULAR'].includes(doc.status) && v.status === 'DISPONIVEL') {
    await prisma.rentVehicle.update({ where: { id: v.id }, data: { status: 'BLOQUEADO_DOCUMENTACAO', disponivel_para_locacao: false } });
    await prisma.rentVehicleStatusLog.create({
      data: {
        company_id: ctx.companyId,
        vehicle_id: v.id,
        status_anterior: v.status,
        status_novo: 'BLOQUEADO_DOCUMENTACAO',
        motivo: `Documento ${doc.tipo} ${doc.status}`,
        user_id: ctx.userId || null,
        user_email: ctx.email || null,
      },
    });
  }
  return doc;
}

async function payDocument(ctx, id) {
  const doc = await prisma.rentVehicleDocument.findFirst({ where: { id, company_id: ctx.companyId }, include: { vehicle: true } });
  if (!doc) throw notFound('Documento');

  return prisma.$transaction(async (tx) => {
    let txId = doc.transaction_id;
    if (!txId && num(doc.valor) > 0) {
      const now = new Date();
      const fin = await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'DESPESA',
          descricao: `${doc.tipo} ${doc.numero || ''} — ${doc.vehicle.placa}`.trim(),
          valor: num(doc.valor),
          valor_pago: num(doc.valor),
          data_pagamento: now,
          vencimento: doc.vencimento || now,
          competencia: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
          status: 'PAGO',
          vehicle_id: doc.vehicle_id,
          branch_id: doc.vehicle.branch_id,
          rent_categoria: doc.tipo === 'SEGURO' || doc.tipo === 'APOLICE' ? 'SEGURO' : 'DOCUMENTACAO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
      txId = fin.id;
    }
    const upd = await tx.rentVehicleDocument.update({
      where: { id },
      data: { status: 'PAGO', ...(txId && { transaction_id: txId }) },
    });
    if (doc.vehicle.status === 'BLOQUEADO_DOCUMENTACAO') {
      await tx.rentVehicle.update({ where: { id: doc.vehicle_id }, data: { status: 'DISPONIVEL', disponivel_para_locacao: true } });
    }
    return upd;
  });
}

// ── Multas (cruzamento automático por data/hora + fluxo 11 etapas) ──
async function listFines(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { auto_infracao: { contains: String(q.q), mode: 'insensitive' } },
      { descricao: { contains: String(q.q), mode: 'insensitive' } },
      { orgao_autuador: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
      { client: { nome: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, sort, dir, paginated } = parsePageParams(q, {
    defaultLimit: 25,
    defaultSort: 'data_infracao',
    allowedSorts: ['data_infracao', 'valor', 'status', 'auto_infracao'],
  });
  const include = {
    vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
    client: { select: { id: true, nome: true, documento: true, cnh_numero: true } },
    rental: { select: { id: true, codigo: true, data_inicio: true, data_fim_prevista: true } },
  };
  const orderBy = sort ? { [sort]: dir } : { data_infracao: 'desc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentFine.count({ where }),
      prisma.rentFine.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentFine.findMany({ where, include, orderBy });
}

async function createFine(ctx, data) {
  if (!data.vehicle_id || !data.auto_infracao || !data.orgao_autuador || !data.descricao || !data.data_infracao) {
    throw badRequest('Veículo, auto de infração, órgão, descrição e data/hora são obrigatórios');
  }
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId } });
  if (!v) throw notFound('Veículo');

  const dt = toDate(data.data_infracao);
  // Cruzamento automático com locações vigentes no horário da infração
  const matches = await prisma.rentRental.findMany({
    where: {
      company_id: ctx.companyId,
      vehicle_id: v.id,
      status: { not: 'CANCELADA' },
      data_inicio: { lte: dt },
      OR: [{ data_devolucao_real: { gte: dt } }, { data_devolucao_real: null, data_fim_prevista: { gte: dt } }],
    },
    include: { client: true },
  });

  let rentalId = data.rental_id || (matches.length === 1 ? matches[0].id : null);
  let clientId = data.client_id || (matches.length === 1 ? matches[0].client_id : null);
  let condutorNome = data.condutor_nome || (matches.length === 1 ? matches[0].client?.nome : null);
  const requerConferencia = data.requer_conferencia_humana !== undefined
    ? !!data.requer_conferencia_humana
    : matches.length !== 1;

  const company = await prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { rent_config: true } });
  const cfg = { ...DEFAULT_RENT_CONFIG, ...(company?.rent_config || {}) };
  const valor = round2(data.valor || 0);
  const taxaAdmin = data.taxa_administrativa !== undefined
    ? round2(data.taxa_administrativa)
    : round2(Math.max(num(cfg.taxa_administrativa_multa_fixa || 0), valor * (num(cfg.taxa_administrativa_multa_percent || 0) / 100)));

  const fine = await prisma.rentFine.create({
    data: {
      company_id: ctx.companyId,
      vehicle_id: v.id,
      rental_id: rentalId,
      client_id: clientId,
      auto_infracao: data.auto_infracao,
      orgao_autuador: data.orgao_autuador,
      codigo_infracao: data.codigo_infracao || null,
      descricao: data.descricao,
      data_infracao: dt,
      local: data.local || null,
      valor,
      taxa_administrativa: taxaAdmin,
      prazo_indicacao_condutor: toDate(data.prazo_indicacao_condutor),
      prazo_defesa: toDate(data.prazo_defesa),
      vencimento: toDate(data.vencimento),
      etapa: rentalId ? 2 : 1,
      status: rentalId ? (requerConferencia ? 'CONFERENCIA_CONDUTOR' : 'CONTRATO_IDENTIFICADO') : 'RECEBIDA',
      requer_conferencia_humana: requerConferencia,
      condutor_confirmado: !requerConferencia && !!clientId,
      condutor_nome: condutorNome,
      documento_url: data.documento_url || null,
      observacoes: data.observacoes || null,
    },
    include: {
      vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      client: { select: { id: true, nome: true } },
      rental: { select: { id: true, codigo: true } },
    },
  });
  await audit(ctx, 'create', 'multa', fine.id, `Multa ${fine.auto_infracao} (${v.placa}) cadastrada${rentalId ? ' e vinculada automaticamente' : ' (aguardando conferência)'}`);
  return fine;
}

async function advanceFine(ctx, id, { etapa, status, rental_id, client_id, condutor_nome, condutor_confirmado, lancar_financeiro } = {}) {
  const cur = await prisma.rentFine.findFirst({ where: { id, company_id: ctx.companyId }, include: { vehicle: true } });
  if (!cur) throw notFound('Multa');

  const stageDef = etapa ? FINE_STAGES.find((s) => s.etapa === Number(etapa)) : null;
  const nextStatus = status || stageDef?.status || cur.status;
  const nextEtapa = etapa ? Number(etapa) : (FINE_STAGES.find((s) => s.status === nextStatus)?.etapa || cur.etapa);

  return prisma.$transaction(async (tx) => {
    let txPagar = cur.transaction_pagar_id;
    let txReceber = cur.transaction_receber_id;
    const now = new Date();
    const comp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const targetClient = client_id !== undefined ? client_id : cur.client_id;
    const targetRental = rental_id !== undefined ? rental_id : cur.rental_id;

    if (lancar_financeiro) {
      if (!txPagar && num(cur.valor) > 0) {
        const p = await tx.bizTransaction.create({
          data: {
            company_id: ctx.companyId,
            tipo: 'DESPESA',
            descricao: `Multa ${cur.auto_infracao} (${cur.orgao_autuador}) — ${cur.vehicle.placa}`,
            valor: num(cur.valor),
            vencimento: cur.vencimento || now,
            competencia: comp,
            status: nextStatus === 'PAGA' ? 'PAGO' : 'PENDENTE',
            valor_pago: nextStatus === 'PAGA' ? num(cur.valor) : 0,
            data_pagamento: nextStatus === 'PAGA' ? now : null,
            vehicle_id: cur.vehicle_id,
            rental_id: targetRental,
            rent_categoria: 'MULTA',
            origem: 'LOCADORA',
            created_by: ctx.userId || null,
          },
        });
        txPagar = p.id;
      }
      if (!txReceber && targetClient && (num(cur.valor) + num(cur.taxa_administrativa)) > 0) {
        const totalCob = round2(num(cur.valor) + num(cur.taxa_administrativa));
        const r = await tx.bizTransaction.create({
          data: {
            company_id: ctx.companyId,
            tipo: 'RECEITA',
            descricao: `Ressarcimento Multa ${cur.auto_infracao} + Taxa Adm — ${cur.vehicle.placa}`,
            valor: totalCob,
            vencimento: cur.vencimento || now,
            competencia: comp,
            status: 'PENDENTE',
            client_id: targetClient,
            vehicle_id: cur.vehicle_id,
            rental_id: targetRental,
            rent_categoria: 'MULTA',
            origem: 'LOCADORA',
            created_by: ctx.userId || null,
          },
        });
        txReceber = r.id;
      }
    }

    return tx.rentFine.update({
      where: { id },
      data: {
        etapa: nextEtapa,
        status: nextStatus,
        ...(rental_id !== undefined && { rental_id: rental_id || null }),
        ...(client_id !== undefined && { client_id: client_id || null }),
        ...(condutor_nome !== undefined && { condutor_nome }),
        ...(condutor_confirmado !== undefined && { condutor_confirmado: !!condutor_confirmado, requer_conferencia_humana: !condutor_confirmado }),
        ...(txPagar && { transaction_pagar_id: txPagar }),
        ...(txReceber && { transaction_receber_id: txReceber }),
      },
      include: {
        vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
        client: { select: { id: true, nome: true } },
        rental: { select: { id: true, codigo: true } },
      },
    });
  });
}

// ── Gestão de Sinistros ──
async function listClaims(ctx, q = {}) {
  const where = { company_id: ctx.companyId };
  if (q.status) where.status = q.status;
  if (q.vehicle_id) where.vehicle_id = q.vehicle_id;
  if (ctx.branchId) where.vehicle = { branch_id: ctx.branchId };
  if (q.q) {
    where.OR = [
      { codigo: { contains: String(q.q), mode: 'insensitive' } },
      { boletim_ocorrencia: { contains: String(q.q), mode: 'insensitive' } },
      { seguradora: { contains: String(q.q), mode: 'insensitive' } },
      { vehicle: { placa: { contains: String(q.q), mode: 'insensitive' } } },
    ];
  }
  const { page, limit, skip, paginated } = parsePageParams(q, { defaultLimit: 25 });
  const include = {
    vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
    substituteVehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
    client: { select: { id: true, nome: true } },
    rental: { select: { id: true, codigo: true } },
  };
  const orderBy = { data_ocorrencia: 'desc' };
  if (paginated) {
    const [total, items] = await Promise.all([
      prisma.rentClaim.count({ where }),
      prisma.rentClaim.findMany({ where, include, orderBy, skip, take: limit }),
    ]);
    return { items, pagination: buildPaginationMeta(total, page, limit) };
  }
  return prisma.rentClaim.findMany({ where, include, orderBy });
}

async function updateClaim(ctx, id, data = {}) {
  const cur = await prisma.rentClaim.findFirst({ where: { id, company_id: ctx.companyId } });
  if (!cur) throw notFound('Sinistro');

  if (data.substitute_vehicle_id) {
    const sub = await prisma.rentVehicle.findFirst({ where: { id: data.substitute_vehicle_id, company_id: ctx.companyId } });
    if (!sub) throw notFound('Veículo substituto');
  }

  const patch = {};
  for (const f of ['status', 'tipo', 'local', 'boletim_ocorrencia', 'seguradora', 'apolice', 'descricao', 'substitute_vehicle_id']) {
    if (data[f] !== undefined) patch[f] = data[f] === '' ? null : data[f];
  }
  for (const f of ['valor_franquia', 'valor_prejuizo', 'valor_indenizacao', 'valor_ressarcimento']) {
    if (data[f] !== undefined) patch[f] = round2(data[f] || 0);
  }
  if (data.prazo_regulacao !== undefined) patch.prazo_regulacao = toDate(data.prazo_regulacao);
  if (data.documentos !== undefined) patch.documentos = data.documentos;

  const upd = await prisma.rentClaim.update({
    where: { id },
    data: patch,
    include: {
      vehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      substituteVehicle: { select: { id: true, placa: true, marca: true, modelo: true } },
      client: { select: { id: true, nome: true } },
      rental: { select: { id: true, codigo: true } },
    },
  });
  await audit(ctx, 'update', 'sinistro', id, `Sinistro ${cur.codigo} atualizado (${upd.status})`, Object.keys(patch));
  return upd;
}

async function createClaim(ctx, data) {
  if (!data.vehicle_id || !data.tipo || !data.data_ocorrencia) throw badRequest('Veículo, tipo e data da ocorrência são obrigatórios');
  const v = await prisma.rentVehicle.findFirst({ where: { id: data.vehicle_id, company_id: ctx.companyId } });
  if (!v) throw notFound('Veículo');
  const count = await prisma.rentClaim.count({ where: { company_id: ctx.companyId } });
  const codigo = data.codigo || `SIN-${String(count + 1).padStart(4, '0')}`;

  const claim = await prisma.$transaction(async (tx) => {
    const c = await tx.rentClaim.create({
      data: {
        company_id: ctx.companyId,
        codigo,
        vehicle_id: v.id,
        rental_id: data.rental_id || null,
        client_id: data.client_id || null,
        substitute_vehicle_id: data.substitute_vehicle_id || null,
        tipo: data.tipo,
        data_ocorrencia: toDate(data.data_ocorrencia),
        local: data.local || null,
        boletim_ocorrencia: data.boletim_ocorrencia || null,
        seguradora: data.seguradora || null,
        apolice: data.apolice || null,
        valor_franquia: round2(data.valor_franquia || 0),
        valor_prejuizo: round2(data.valor_prejuizo || 0),
        valor_indenizacao: round2(data.valor_indenizacao || 0),
        valor_ressarcimento: round2(data.valor_ressarcimento || 0),
        status: data.status || 'ABERTO',
        documentos: data.documentos || [],
        prazo_regulacao: toDate(data.prazo_regulacao),
        descricao: data.descricao || null,
      },
      include: { vehicle: { select: { id: true, placa: true, marca: true, modelo: true } }, client: { select: { id: true, nome: true } } },
    });
    if (data.marcar_sinistrado !== false && !['VENDIDO', 'INATIVO'].includes(v.status)) {
      await tx.rentVehicle.update({ where: { id: v.id }, data: { status: 'SINISTRADO', disponivel_para_locacao: false } });
      await tx.rentVehicleStatusLog.create({
        data: {
          company_id: ctx.companyId,
          vehicle_id: v.id,
          status_anterior: v.status,
          status_novo: 'SINISTRADO',
          motivo: `Sinistro ${codigo} (${data.tipo})`,
          user_id: ctx.userId || null,
          user_email: ctx.email || null,
        },
      });
    }
    return c;
  });
  await audit(ctx, 'create', 'sinistro', claim.id, `Sinistro ${claim.codigo} registrado para ${v.placa}`);
  return claim;
}

async function postClaimFinance(ctx, id) {
  const c = await prisma.rentClaim.findFirst({ where: { id, company_id: ctx.companyId }, include: { vehicle: true } });
  if (!c) throw notFound('Sinistro');

  return prisma.$transaction(async (tx) => {
    let txCusto = c.transaction_custo_id;
    let txRessarc = c.transaction_ressarc_id;
    const now = new Date();
    const comp = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const custo = num(c.valor_franquia) > 0 ? num(c.valor_franquia) : num(c.valor_prejuizo);
    if (!txCusto && custo > 0) {
      const d = await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'DESPESA',
          descricao: `Sinistro ${c.codigo} (Franquia/Prejuízo) — ${c.vehicle.placa}`,
          valor: custo,
          vencimento: now,
          competencia: comp,
          status: 'PENDENTE',
          vehicle_id: c.vehicle_id,
          rental_id: c.rental_id,
          rent_categoria: 'SINISTRO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
      txCusto = d.id;
    }

    const ressarc = round2(num(c.valor_indenizacao) + num(c.valor_ressarcimento));
    if (!txRessarc && ressarc > 0) {
      const r = await tx.bizTransaction.create({
        data: {
          company_id: ctx.companyId,
          tipo: 'RECEITA',
          descricao: `Indenização/Ressarcimento Sinistro ${c.codigo} — ${c.vehicle.placa}`,
          valor: ressarc,
          vencimento: now,
          competencia: comp,
          status: 'PENDENTE',
          client_id: c.client_id,
          vehicle_id: c.vehicle_id,
          rental_id: c.rental_id,
          rent_categoria: 'SINISTRO',
          origem: 'LOCADORA',
          created_by: ctx.userId || null,
        },
      });
      txRessarc = r.id;
    }

    return tx.rentClaim.update({
      where: { id },
      data: { ...(txCusto && { transaction_custo_id: txCusto }), ...(txRessarc && { transaction_ressarc_id: txRessarc }) },
    });
  });
}

module.exports = {
  listMaintenancePlans,
  createMaintenancePlan,
  updateMaintenancePlan,
  removeMaintenancePlan,
  getMaintenanceDue,
  listWorkOrders,
  createWorkOrder,
  updateWorkOrder,
  addWorkOrderQuote,
  decideWorkOrderQuote,
  advanceWorkOrder,
  getDowntimeAnalytics,
  listTires,
  createTire,
  moveTire,
  listDocuments,
  createDocument,
  payDocument,
  listFines,
  createFine,
  advanceFine,
  listClaims,
  createClaim,
  updateClaim,
  postClaimFinance,
};
