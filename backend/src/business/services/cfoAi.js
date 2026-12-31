// Consultor CFO IA — Agente especialista em finanças empresariais conectado aos dados reais do Freedom Empresas
const prisma = require('../db');
const reports = require('./reports');
const cashGoals = require('./cashGoals');
const transactions = require('./transactions');
const proposalAi = require('./proposalAi');
const { audit } = require('../lib/audit');
const { num, round2, sum, pct, serialize } = require('../lib/money');
const { today, addMonths, addDays, ym, ymd } = require('../lib/dates');
const { badRequest } = require('../lib/errors');

function calcPillars({ mesesFolego, margemLiquida, inadimplenciaPct, mrr, receitaMes, pctClassificados }) {
  // 1. Liquidez & Fôlego (0-20)
  let liquidezPts = 2;
  let liquidezDetalhe = 'Fôlego ainda sem histórico de despesas';
  if (mesesFolego === null) {
    liquidezPts = 10;
    liquidezDetalhe = 'Sem despesa média suficiente para estimar runway';
  } else if (mesesFolego >= 6) {
    liquidezPts = 20;
    liquidezDetalhe = `${mesesFolego} meses de caixa + reservas`;
  } else if (mesesFolego >= 3) {
    liquidezPts = 15;
    liquidezDetalhe = `${mesesFolego} meses de fôlego (meta ideal: 6m+)`;
  } else if (mesesFolego >= 1.5) {
    liquidezPts = 10;
    liquidezDetalhe = `${mesesFolego} meses de fôlego (recomendado ampliar reservas)`;
  } else if (mesesFolego >= 0.5) {
    liquidezPts = 5;
    liquidezDetalhe = `${mesesFolego} mês de fôlego (atenção ao capital de giro)`;
  } else {
    liquidezPts = 2;
    liquidezDetalhe = `${mesesFolego} mês de fôlego (nível crítico)`;
  }

  // 2. Rentabilidade / Margem Líquida (0-20)
  let rentPts = 2;
  if (margemLiquida >= 20) rentPts = 20;
  else if (margemLiquida >= 12) rentPts = 15;
  else if (margemLiquida >= 5) rentPts = 10;
  else if (margemLiquida > 0) rentPts = 6;
  else rentPts = 2;
  const rentDetalhe = `Margem líquida atual: ${margemLiquida}%`;

  // 3. Inadimplência (0-20)
  let inadPts = 2;
  if (inadimplenciaPct <= 2) inadPts = 20;
  else if (inadimplenciaPct <= 5) inadPts = 15;
  else if (inadimplenciaPct <= 10) inadPts = 10;
  else if (inadimplenciaPct <= 20) inadPts = 5;
  else inadPts = 2;
  const inadDetalhe = `Inadimplência sobre faturado 90d: ${inadimplenciaPct}%`;

  // 4. Previsibilidade / Recorrência (0-20)
  const shareRecorrente = receitaMes > 0 ? pct(mrr, receitaMes) : (mrr > 0 ? 100 : 0);
  let prevPts = 4;
  if (shareRecorrente >= 70) prevPts = 20;
  else if (shareRecorrente >= 45) prevPts = 15;
  else if (shareRecorrente >= 25) prevPts = 10;
  else if (mrr > 0) prevPts = 7;
  else prevPts = 4;
  const prevDetalhe = mrr > 0
    ? `MRR cobre ${Math.min(999, shareRecorrente)}% da receita mensal`
    : 'Sem contratos recorrentes ativos (100% receita pontual)';

  // 5. Governança & Classificação (0-20)
  let govPts = 2;
  if (pctClassificados >= 95) govPts = 20;
  else if (pctClassificados >= 80) govPts = 15;
  else if (pctClassificados >= 60) govPts = 10;
  else if (pctClassificados >= 35) govPts = 6;
  else govPts = 2;
  const govDetalhe = `${pctClassificados}% dos lançamentos (90d) classificados`;

  const pilares = [
    { key: 'liquidez', nome: 'Liquidez & Fôlego', pontos: liquidezPts, max: 20, detalhe: liquidezDetalhe },
    { key: 'rentabilidade', nome: 'Rentabilidade', pontos: rentPts, max: 20, detalhe: rentDetalhe },
    { key: 'inadimplencia', nome: 'Inadimplência', pontos: inadPts, max: 20, detalhe: inadDetalhe },
    { key: 'previsibilidade', nome: 'Previsibilidade (MRR)', pontos: prevPts, max: 20, detalhe: prevDetalhe },
    { key: 'governanca', nome: 'Governança & Plano de Contas', pontos: govPts, max: 20, detalhe: govDetalhe },
  ];

  const score = pilares.reduce((s, p) => s + p.pontos, 0);
  let nivel = 'CRITICO';
  if (score >= 80) nivel = 'EXCELENTE';
  else if (score >= 60) nivel = 'SAUDAVEL';
  else if (score >= 40) nivel = 'ATENCAO';

  return { score, nivel, pilares };
}

async function buildFinancialSnapshot(ctx) {
  const hoje = today();
  const refAtual = ym(hoje);
  const de6m = ym(addMonths(hoje, -5));
  const de90d = addDays(hoje, -90);

  const [
    company,
    dash,
    dre6m,
    agencyM,
    cashflow90,
    agingRec,
    agingPag,
    ranking,
    goals,
    tx90,
    openaiStatus,
  ] = await Promise.all([
    prisma.bizCompany.findUnique({
      where: { id: ctx.companyId },
      select: {
        razao_social: true,
        nome_fantasia: true,
        regime_tributario: true,
        aliquota_imposto: true,
        meta_margem_contrato: true,
      },
    }).catch(() => null),
    reports.dashboard(ctx).catch(() => null),
    reports.dre(ctx, { from: de6m, to: refAtual, regime: 'competencia' }).catch(() => null),
    reports.agencyMargin(ctx, { from: refAtual, to: refAtual }).catch(() => null),
    reports.cashflow(ctx, { days: 90, incluir_vencidos: true, granularidade: 'mes' }).catch(() => null),
    reports.aging(ctx, { tipo: 'RECEITA' }).catch(() => null),
    reports.aging(ctx, { tipo: 'DESPESA' }).catch(() => null),
    reports.clientsRanking(ctx, { limit: 10 }).catch(() => null),
    cashGoals.list(ctx).catch(() => null),
    prisma.bizTransaction.findMany({
      where: {
        company_id: ctx.companyId,
        status: { not: 'CANCELADO' },
        vencimento: { gte: de90d },
      },
      select: {
        tipo: true,
        valor: true,
        status: true,
        account_id: true,
        account: { select: { id: true, codigo: true, nome: true, grupo_dre: true } },
      },
    }).catch(() => []),
    proposalAi.getOpenAIStatus(ctx).catch(() => ({ configurado: false })),
  ]);

  const txList = Array.isArray(tx90) ? tx90 : [];
  const despTx = txList.filter((t) => t.tipo === 'DESPESA');
  const recTx = txList.filter((t) => t.tipo === 'RECEITA');

  const semClassDesp = despTx.filter((t) => !t.account_id);
  const semClassRec = recTx.filter((t) => !t.account_id);
  const totalTx90 = txList.length;
  const classificados90 = totalTx90 - semClassDesp.length - semClassRec.length;
  const pctClassificados = totalTx90 > 0 ? round2((classificados90 / totalTx90) * 100) : 100;

  const despMap = new Map();
  for (const t of despTx) {
    const key = t.account_id || '__NONE__';
    const label = t.account ? `${t.account.codigo ? `${t.account.codigo} — ` : ''}${t.account.nome}` : 'Sem classificação';
    const prev = despMap.get(key) || { account_id: key, nome: label, grupo_dre: t.account?.grupo_dre || null, total: 0, qtd: 0 };
    prev.total = round2(prev.total + num(t.valor));
    prev.qtd += 1;
    despMap.set(key, prev);
  }
  const totalDesp90 = sum(despTx, (t) => t.valor);
  const topDespesas = Array.from(despMap.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .map((d) => ({ ...d, percent: pct(d.total, totalDesp90) }));

  const caixaAtual = round2(num(dash?.caixa?.saldo_atual));
  const saldoAsaas = dash?.caixa?.saldo_asaas != null ? round2(num(dash.caixa.saldo_asaas)) : null;
  const totalReservas = round2(num(goals?.resumo?.total_acumulado));
  const despesaMediaMensal = round2(num(goals?.resumo?.despesa_mensal_media)) || round2(totalDesp90 / 3);
  const caixaTotalDisponivel = round2(caixaAtual + totalReservas);
  const mesesFolego = despesaMediaMensal > 0 ? round2(caixaTotalDisponivel / despesaMediaMensal) : null;

  const mrr = round2(num(dash?.assinaturas?.mrr));
  const arr = round2(num(dash?.assinaturas?.arr));
  const receitaMes = round2(num(dash?.resultado_mes?.receita_bruta));
  const lucroMes = round2(num(dash?.resultado_mes?.lucro_liquido));
  const margemLiquida = round2(num(dash?.resultado_mes?.margem_liquida));
  const inadimplenciaPct = round2(num(dash?.caixa?.inadimplencia_percent));

  const { score, nivel, pilares } = calcPillars({
    mesesFolego,
    margemLiquida,
    inadimplenciaPct,
    mrr,
    receitaMes,
    pctClassificados,
  });

  const alertas = [];
  if (semClassDesp.length > 0) {
    alertas.push({
      tipo: 'governanca',
      severidade: semClassDesp.length >= 10 ? 'alta' : 'media',
      titulo: `${semClassDesp.length} despesas sem classificação (90d)`,
      detalhe: `Total de R$ ${sum(semClassDesp, (t) => t.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} sem conta do plano de contas.`,
      link: '/empresas/pagar?account_id=__NONE__',
    });
  }
  if (semClassRec.length > 0) {
    alertas.push({
      tipo: 'governanca',
      severidade: semClassRec.length >= 10 ? 'alta' : 'media',
      titulo: `${semClassRec.length} receitas sem classificação (90d)`,
      detalhe: `Total de R$ ${sum(semClassRec, (t) => t.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} sem conta do plano de contas.`,
      link: '/empresas/receber?account_id=__NONE__',
    });
  }
  if (num(dash?.caixa?.vencido_receber) > 0) {
    alertas.push({
      tipo: 'inadimplencia',
      severidade: inadimplenciaPct > 10 ? 'alta' : 'media',
      titulo: `Recebíveis vencidos: R$ ${round2(num(dash.caixa.vencido_receber)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
      detalhe: `Inadimplência em ${inadimplenciaPct}% sobre os últimos 90 dias.`,
      link: '/empresas/receber?situacao=VENCIDO',
    });
  }
  if (num(dash?.caixa?.vencido_pagar) > 0) {
    alertas.push({
      tipo: 'caixa',
      severidade: 'alta',
      titulo: `Contas a pagar vencidas: R$ ${round2(num(dash.caixa.vencido_pagar)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
      detalhe: 'Priorize a regularização para evitar juros e multas.',
      link: '/empresas/pagar?situacao=VENCIDO',
    });
  }
  if (mesesFolego !== null && mesesFolego < 3) {
    alertas.push({
      tipo: 'liquidez',
      severidade: mesesFolego < 1.5 ? 'alta' : 'media',
      titulo: `Fôlego de caixa abaixo de 3 meses (${mesesFolego}m)`,
      detalhe: 'Monte ou reforce sua reserva de emergência para atingir 6 meses de operação.',
      link: '/empresas/reservas',
    });
  }
  const contratosAbaixo = dash?.alertas?.contratos_abaixo_meta || [];
  if (contratosAbaixo.length > 0) {
    alertas.push({
      tipo: 'margem',
      severidade: 'media',
      titulo: `${contratosAbaixo.length} contrato(s) abaixo da margem-alvo`,
      detalhe: `Exemplos: ${contratosAbaixo.slice(0, 3).map((c) => `#${c.numero} (${c.margem}%)`).join(', ')}.`,
      link: '/empresas/contratos',
    });
  }

  return serialize({
    empresa: {
      nome: company?.nome_fantasia || company?.razao_social || ctx.companyName || 'Empresa',
      regime_tributario: company?.regime_tributario || 'SIMPLES',
      aliquota_imposto: num(company?.aliquota_imposto),
      meta_margem_contrato: num(company?.meta_margem_contrato),
    },
    referencia: refAtual,
    openai_configurado: Boolean(openaiStatus?.configurado),
    score,
    nivel,
    pilares,
    indicadores: {
      caixa_atual: caixaAtual,
      saldo_asaas: saldoAsaas,
      total_reservas: totalReservas,
      caixa_total_disponivel: caixaTotalDisponivel,
      despesa_mensal_media: despesaMediaMensal,
      meses_folego: mesesFolego,
      mrr,
      arr,
      receita_mes: receitaMes,
      lucro_mes: lucroMes,
      margem_liquida: margemLiquida,
      margem_bruta: round2(num(dash?.resultado_mes?.margem_bruta)),
      margem_ebitda: round2(num(dash?.resultado_mes?.margem_ebitda)),
      inadimplencia_percent: inadimplenciaPct,
      a_receber_30d: round2(num(dash?.caixa?.a_receber_30d)),
      a_pagar_30d: round2(num(dash?.caixa?.a_pagar_30d)),
      vencido_receber: round2(num(dash?.caixa?.vencido_receber)),
      vencido_pagar: round2(num(dash?.caixa?.vencido_pagar)),
      sem_classificacao_despesas_qtd: semClassDesp.length,
      sem_classificacao_despesas_valor: sum(semClassDesp, (t) => t.valor),
      sem_classificacao_receitas_qtd: semClassRec.length,
      sem_classificacao_receitas_valor: sum(semClassRec, (t) => t.valor),
      pct_classificados_90d: pctClassificados,
    },
    top_despesas_classificacao: topDespesas,
    alertas,
    _raw: {
      dash,
      dre6m,
      agencyM,
      cashflow90,
      agingRec,
      agingPag,
      ranking,
      goals,
    },
  });
}

async function getSummary(ctx) {
  const snap = await buildFinancialSnapshot(ctx);
  const { _raw, ...publicSummary } = snap;
  return publicSummary;
}

const CFO_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'consultar_lancamentos',
      description: 'Consulta contas a pagar ou receber reais da empresa com filtros por tipo, situação, período, busca textual ou apenas sem classificação.',
      parameters: {
        type: 'object',
        properties: {
          tipo: { type: 'string', enum: ['RECEITA', 'DESPESA'] },
          situacao: { type: 'string', enum: ['ABERTO', 'VENCIDO', 'A_VENCER', 'PAGO', 'CANCELADO'] },
          de: { type: 'string', description: 'AAAA-MM-DD ou AAAA-MM' },
          ate: { type: 'string', description: 'AAAA-MM-DD ou AAAA-MM' },
          busca: { type: 'string' },
          sem_classificacao: { type: 'boolean', description: 'Se true, retorna apenas lançamentos sem conta do plano de contas.' },
          limite: { type: 'integer', description: 'Máximo de itens retornados (padrão 30, máx 60).' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_dre',
      description: 'Consulta a DRE gerencial detalhada de um período (competência ou caixa).',
      parameters: {
        type: 'object',
        properties: {
          de: { type: 'string', description: 'AAAA-MM' },
          ate: { type: 'string', description: 'AAAA-MM' },
          regime: { type: 'string', enum: ['competencia', 'caixa'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_margem_contratos',
      description: 'Consulta a rentabilidade e margem de contribuição por contrato no período.',
      parameters: {
        type: 'object',
        properties: {
          de: { type: 'string', description: 'AAAA-MM' },
          ate: { type: 'string', description: 'AAAA-MM' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_inadimplencia',
      description: 'Consulta aging de atrasos e maiores devedores/credores.',
      parameters: {
        type: 'object',
        properties: {
          tipo: { type: 'string', enum: ['RECEITA', 'DESPESA'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_fluxo_caixa',
      description: 'Consulta projeção de fluxo de caixa futuro com menor saldo projetado.',
      parameters: {
        type: 'object',
        properties: {
          dias: { type: 'integer', description: 'Horizonte em dias (padrão 90)' },
          incluir_vencidos: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_clientes_ranking',
      description: 'Consulta os melhores clientes por LTV, faturamento e pontualidade.',
      parameters: {
        type: 'object',
        properties: {
          limite: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'consultar_metas_caixa',
      description: 'Consulta as metas de caixa/reservas cadastradas, aportes, saldo acumulado e fôlego.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },
];

async function runTool(ctx, name, args = {}) {
  switch (name) {
    case 'consultar_lancamentos': {
      const lim = Math.min(Math.max(1, parseInt(args.limite || 30, 10) || 30), 60);
      const r = await transactions.list(ctx, {
        tipo: args.tipo,
        situacao: args.situacao,
        from: args.de,
        to: args.ate,
        q: args.busca,
        account_id: args.sem_classificacao ? '__NONE__' : undefined,
        limit: lim,
      });
      return {
        resumo: r.resumo,
        itens: r.items.slice(0, lim).map((t) => ({
          id: t.id,
          tipo: t.tipo,
          descricao: t.descricao,
          valor: t.valor,
          saldo: t.saldo,
          vencimento: ymd(t.vencimento),
          situacao: t.situacao,
          classificacao: t.account ? `${t.account.codigo} ${t.account.nome}` : 'Sem classificação',
          centro_custo: t.costCenter?.nome || null,
          cliente: t.client?.nome || null,
          fornecedor: t.supplier?.nome || null,
        })),
      };
    }
    case 'consultar_dre': {
      const d = await reports.dre(ctx, { from: args.de, to: args.ate || args.de, regime: args.regime || 'competencia' });
      return {
        meses: d.meses,
        indicadores: d.indicadores,
        linhas: d.linhas.filter((l) => l.tipo !== 'conta').map((l) => ({
          label: l.label,
          tipo: l.tipo,
          total: l.total,
          av_percent: l.av,
          valores: l.valores,
        })),
      };
    }
    case 'consultar_margem_contratos': {
      const cm = await reports.contractsMargin(ctx, { from: args.de, to: args.ate || args.de });
      return {
        totais: cm.totais,
        contratos: (cm.contratos || []).slice(0, 25).map((c) => ({
          numero: c.numero,
          titulo: c.titulo,
          cliente: c.cliente,
          receita: c.receita,
          margem_contribuicao: c.margem_contribuicao,
          margem_contribuicao_percent: c.margem_contribuicao_percent,
          margem_liquida_percent: c.margem_liquida_percent,
          abaixo_da_meta: c.abaixo_da_meta,
        })),
      };
    }
    case 'consultar_inadimplencia':
      return reports.aging(ctx, { tipo: args.tipo || 'RECEITA' });
    case 'consultar_fluxo_caixa':
      return reports.cashflow(ctx, {
        days: Math.min(365, Math.max(7, parseInt(args.dias || 90, 10) || 90)),
        incluir_vencidos: args.incluir_vencidos !== false,
        granularidade: 'mes',
      });
    case 'consultar_clientes_ranking':
      return reports.clientsRanking(ctx, { limit: Math.min(30, parseInt(args.limite || 10, 10) || 10) });
    case 'consultar_metas_caixa':
      return cashGoals.list(ctx);
    default:
      return { erro: `Ferramenta desconhecida: ${name}` };
  }
}

function buildCompactContext(snap) {
  const { _raw, ...pub } = snap;
  const dreResumo = _raw?.dre6m
    ? {
        meses: _raw.dre6m.meses,
        indicadores_acumulados: _raw.dre6m.indicadores,
        principais_linhas: (_raw.dre6m.linhas || [])
          .filter((l) => l.tipo === 'subtotal' || l.tipo === 'grupo')
          .slice(0, 18)
          .map((l) => ({ label: l.label, total: l.total, av_percent: l.av })),
      }
    : null;

  const rankingTop = (_raw?.ranking?.ranking || []).slice(0, 5).map((c) => ({
    nome: c.nome,
    ltv: c.ltv,
    pontualidade_percent: c.pontualidade_percent,
    vencidos_aberto: c.vencidos_aberto,
  }));

  return {
    ...pub,
    dre_6_meses: dreResumo,
    top_contratos_margem: (_raw?.dash?.margens?.top_contratos || []).slice(0, 5),
    piores_contratos_margem: (_raw?.dash?.margens?.piores_contratos || []).slice(0, 5),
    fluxo_caixa_90d_resumo: _raw?.cashflow90
      ? {
          saldo_inicial: _raw.cashflow90.saldo_inicial,
          menor_saldo_projetado: _raw.cashflow90.menor_saldo,
          series: (_raw.cashflow90.series || []).slice(0, 6),
        }
      : null,
    aging_receber: _raw?.agingRec?.faixas || null,
    aging_pagar: _raw?.agingPag?.faixas || null,
    top_clientes_ltv: rankingTop,
    reservas_metas: (_raw?.goals?.items || []).map((g) => ({
      nome: g.nome,
      saldo: g.saldo,
      valor_meta: g.valor_meta,
      progresso_percent: g.progresso_percent,
      aporte_mensal: g.aporte_mensal,
      taxa_mensal_percent: g.taxa_mensal_percent,
    })),
  };
}

async function chat(ctx, { messages, mode = 'fast' } = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw badRequest('Envie ao menos uma mensagem.');
  }
  const cleanMessages = messages
    .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string' && m.content.trim())
    .slice(-16)
    .map((m) => ({ role: m.role, content: m.content.trim() }));

  if (!cleanMessages.length) {
    throw badRequest('Envie uma pergunta válida.');
  }

  const openai = await proposalAi.getOpenAIClient(ctx.companyId);
  const snap = await buildFinancialSnapshot(ctx);
  const compactCtx = buildCompactContext(snap);

  const systemPrompt = `Você é o **Consultor CFO IA** do Freedom Empresas — um diretor financeiro sênior (CFO) e especialista em finanças empresariais brasileiras (gestão de caixa, DRE gerencial, regime de competência vs caixa, capital de giro, margem de contribuição, EBITDA, ponto de equilíbrio, precificação, LTV/churn, concentração de carteira, reserva de emergência/runway, juros compostos e governança de plano de contas).

Regras obrigatórias de atuação:
1. Responda sempre em **português do Brasil**, com postura consultiva, direta, prática e orientada à ação.
2. **Use exclusivamente os números reais fornecidos abaixo ou obtidos pelas ferramentas.** Nunca invente valores, clientes, contratos ou percentuais. Se faltar um dado (ex.: lançamentos sem classificação ou ausência de histórico), diga exatamente isso e recomende como corrigir.
3. Ao dar recomendações, priorize ações concretas com **impacto financeiro estimado**, **prazo sugerido** (curto: 7-30d, médio: 30-90d, longo: 90d+) e **como executar dentro do Freedom Empresas** (Contas a Pagar/Receber, filtro por Classificação, Meta de Caixa/Reservas, Contratos, DRE e Margens).
4. Destaque riscos críticos de caixa, inadimplência, concentração de receita, margens abaixo da meta e despesas sem classificação.
5. Estruture respostas longas com títulos curtos em Markdown, tópicos objetivos e números formatados em reais (R$ 1.234,56).
6. Sempre que precisar aprofundar em um período, lançamento específico, inadimplência, DRE, contratos, ranking de clientes ou metas de caixa, **chame as ferramentas disponíveis**.

=== DADOS FINANCEIROS REAIS DA EMPRESA (${snap.empresa.nome}) ===
Data de referência: ${ymd(today())}
${JSON.stringify(compactCtx)}`;

  const requestedModel = mode === 'deep' ? 'gpt-4o' : 'gpt-4o-mini';
  let activeModel = requestedModel;
  const apiMessages = [{ role: 'system', content: systemPrompt }, ...cleanMessages];
  const toolsUsed = [];

  async function callCompletion() {
    try {
      return await openai.chat.completions.create({
        model: activeModel,
        messages: apiMessages,
        tools: CFO_TOOLS,
        tool_choice: 'auto',
        temperature: 0.3,
      });
    } catch (e) {
      if (activeModel === 'gpt-4o' && /model|access|permission|not found/i.test(String(e?.message || ''))) {
        activeModel = 'gpt-4o-mini';
        return openai.chat.completions.create({
          model: activeModel,
          messages: apiMessages,
          tools: CFO_TOOLS,
          tool_choice: 'auto',
          temperature: 0.3,
        });
      }
      throw e;
    }
  }

  let reply = '';
  for (let round = 0; round < 3; round += 1) {
    const completion = await callCompletion();
    const msg = completion.choices?.[0]?.message;
    if (!msg) break;

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      apiMessages.push(msg);
      for (const tc of msg.tool_calls) {
        const fnName = tc.function?.name;
        let parsedArgs = {};
        try {
          parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        let result;
        try {
          result = serialize(await runTool(ctx, fnName, parsedArgs));
        } catch (err) {
          result = { erro: err.message || 'Falha ao consultar ferramenta' };
        }
        if (!toolsUsed.includes(fnName)) toolsUsed.push(fnName);
        apiMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(result).slice(0, 14000),
        });
      }
      continue;
    }

    reply = String(msg.content || '').trim();
    break;
  }

  if (!reply) {
    const final = await openai.chat.completions.create({
      model: activeModel,
      messages: apiMessages,
      temperature: 0.3,
    });
    reply = String(final.choices?.[0]?.message?.content || '').trim();
  }

  const lastUserMsg = cleanMessages[cleanMessages.length - 1]?.content || '';
  await audit(ctx, 'ai_cfo_chat', 'cfo_ia', ctx.companyId, `Consulta ao Consultor CFO IA (${activeModel}): "${lastUserMsg.slice(0, 80)}"`, {
    model: activeModel,
    tools_used: toolsUsed,
  }).catch(() => {});

  return {
    reply,
    tools_used: toolsUsed,
    model: activeModel,
    generated_at: new Date().toISOString(),
  };
}

module.exports = { getSummary, chat };
