import React from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles, RefreshCw, AlertTriangle, TrendingUp, ShieldCheck, Wallet, Clock, Tag, ArrowRight,
} from 'lucide-react';
import { useBizQuery } from '../BizContext';
import { PageHeader, Button, Loading, ErrorBox, cx } from '../components/ui';
import CfoChatPanel from '../components/CfoChatPanel';
import { money, pct } from '../format';

const NIVEL_STYLE = {
  EXCELENTE: { label: 'Excelente', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30', bar: 'bg-emerald-500' },
  SAUDAVEL: { label: 'Saudável', cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30', bar: 'bg-blue-500' },
  ATENCAO: { label: 'Atenção', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30', bar: 'bg-amber-500' },
  CRITICO: { label: 'Crítico', cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30', bar: 'bg-red-500' },
};

export default function CfoAdvisor() {
  const summary = useBizQuery('/ai/cfo/summary');
  const d = summary.data;
  const nivel = NIVEL_STYLE[d?.nivel] || NIVEL_STYLE.ATENCAO;
  const ind = d?.indicadores || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Consultor CFO IA"
        subtitle="Especialista em finanças empresariais conectado em tempo real à sua DRE, fluxo de caixa, contratos, metas e plano de contas."
        actions={
          <Button
            variant="secondary"
            icon={RefreshCw}
            loading={summary.isFetching}
            onClick={() => summary.refetch()}
          >
            Atualizar diagnóstico
          </Button>
        }
      />

      {summary.isLoading ? (
        <Loading label="Calculando diagnóstico financeiro da empresa…" />
      ) : summary.error ? (
        <ErrorBox error={summary.error} />
      ) : d ? (
        <>
          {/* Painel de Saúde Financeira */}
          <div className="grid xl:grid-cols-[360px_1fr] gap-5">
            {/* Score Geral + 5 Pilares */}
            <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-500" /> Score de Saúde Financeira
                  </p>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-4xl font-extrabold num text-[var(--ink)]">{d.score}</span>
                    <span className="text-sm font-semibold text-[var(--muted)]">/ 100</span>
                  </div>
                </div>
                <span className={cx('px-2.5 py-1 rounded-full text-xs font-bold border', nivel.cls)}>
                  {nivel.label}
                </span>
              </div>

              <div className="h-2.5 w-full rounded-full bg-[var(--line-2)] overflow-hidden">
                <div className={cx('h-full rounded-full transition-all', nivel.bar)} style={{ width: `${Math.min(100, Math.max(0, d.score))}%` }} />
              </div>

              <div className="space-y-3 pt-1">
                {(d.pilares || []).map((p) => {
                  const ratio = p.max > 0 ? Math.round((p.pontos / p.max) * 100) : 0;
                  const pBar = ratio >= 75 ? 'bg-emerald-500' : ratio >= 50 ? 'bg-blue-500' : ratio >= 30 ? 'bg-amber-500' : 'bg-red-500';
                  return (
                    <div key={p.key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[var(--ink)]">{p.nome}</span>
                        <span className="num font-bold text-[var(--ink-2)]">{p.pontos}/{p.max}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--line-2)] overflow-hidden">
                        <div className={cx('h-full rounded-full', pBar)} style={{ width: `${ratio}%` }} />
                      </div>
                      <p className="text-[11px] text-[var(--muted)]">{p.detalhe}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* KPIs + Top Despesas + Alertas */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5 text-emerald-500" /> Caixa disponível</p>
                  <p className="text-lg font-extrabold num text-[var(--ink)] mt-1">{money(ind.caixa_total_disponivel)}</p>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">
                    Contas: {money(ind.caixa_atual)} · Reservas: {money(ind.total_reservas)}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-indigo-500" /> Fôlego (Runway)</p>
                  <p className="text-lg font-extrabold num text-[var(--ink)] mt-1">
                    {ind.meses_folego !== null ? `${ind.meses_folego} meses` : '—'}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">
                    Desp. média: {money(ind.despesa_mensal_media)}/mês
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><TrendingUp className="w-3.5 h-3.5 text-blue-500" /> Margem líquida</p>
                  <p className={cx('text-lg font-extrabold num mt-1', ind.margem_liquida < 0 ? 'text-[var(--bad)]' : 'text-[var(--ink)]')}>
                    {pct(ind.margem_liquida)}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">
                    Lucro mês: {money(ind.lucro_mes)}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-amber-500" /> Inadimplência</p>
                  <p className={cx('text-lg font-extrabold num mt-1', ind.inadimplencia_percent > 10 ? 'text-[var(--bad)]' : 'text-[var(--ink)]')}>
                    {pct(ind.inadimplencia_percent)}
                  </p>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">
                    Vencido: {money(ind.vencido_receber)}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-emerald-500" /> MRR / ARR</p>
                  <p className="text-lg font-extrabold num text-[var(--ink)] mt-1">{money(ind.mrr)}</p>
                  <p className="text-[11px] text-[var(--muted)] mt-0.5">
                    ARR: {money(ind.arr)}
                  </p>
                </div>

                <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
                  <p className="text-xs text-[var(--muted)] flex items-center gap-1.5"><Tag className="w-3.5 h-3.5 text-rose-500" /> Sem classificação (90d)</p>
                  <p className="text-lg font-extrabold num text-[var(--ink)] mt-1">
                    {(ind.sem_classificacao_despesas_qtd || 0) + (ind.sem_classificacao_receitas_qtd || 0)}
                  </p>
                  <div className="flex flex-wrap gap-2 text-[11px] mt-0.5">
                    <Link to="/empresas/pagar?account_id=__NONE__" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                      {ind.sem_classificacao_despesas_qtd || 0} pagar
                    </Link>
                    <span className="text-[var(--muted)]">·</span>
                    <Link to="/empresas/receber?account_id=__NONE__" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                      {ind.sem_classificacao_receitas_qtd || 0} receber
                    </Link>
                  </div>
                </div>
              </div>

              {d.ciclo_financeiro && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
                    <p className="text-[11px] text-[var(--muted)]">PMR (Recebimento)</p>
                    <p className="text-base font-extrabold num text-[var(--ink)] mt-0.5">{d.ciclo_financeiro.pmr?.dias} dias</p>
                    <p className="text-[10.5px] text-[var(--muted)]">Entrada média: dia {d.ciclo_financeiro.pmr?.dia_medio_recebimento}</p>
                  </div>
                  <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5">
                    <p className="text-[11px] text-[var(--muted)]">PMP (Pagamento)</p>
                    <p className="text-base font-extrabold num text-[var(--ink)] mt-0.5">{d.ciclo_financeiro.pmp?.dias} dias</p>
                    <p className="text-[10.5px] text-[var(--muted)]">Ciclo: {d.ciclo_financeiro.ciclo_financeiro_dias > 0 ? `+${d.ciclo_financeiro.ciclo_financeiro_dias}d` : `${d.ciclo_financeiro.ciclo_financeiro_dias}d`}</p>
                  </div>
                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5">
                    <p className="text-[11px] text-indigo-800 dark:text-indigo-300 font-semibold">Melhor dia p/ pagar</p>
                    <p className="text-base font-extrabold num text-indigo-700 dark:text-indigo-300 mt-0.5">Dia {d.ciclo_financeiro.melhor_dia_pagar}</p>
                    <p className="text-[10.5px] text-[var(--muted)]">Cobrar até dia {d.ciclo_financeiro.melhor_dia_receber}</p>
                  </div>
                  <div className={cx(
                    'rounded-xl border p-3.5',
                    d.ciclo_financeiro.prolabore?.pode_retirar_total
                      ? 'border-emerald-500/30 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/20',
                  )}>
                    <p className="text-[11px] text-[var(--ink-2)] font-semibold">Pró-labore (fim do mês)</p>
                    <p className="text-base font-extrabold num text-[var(--ink)] mt-0.5">Dia {d.ciclo_financeiro.prolabore?.melhor_janela}</p>
                    <p className="text-[10.5px] text-[var(--muted)]">
                      {d.ciclo_financeiro.prolabore?.pode_retirar_total ? '100% coberto' : `${pct(d.ciclo_financeiro.prolabore?.cobertura_percent)} coberto`} · {money(d.ciclo_financeiro.prolabore?.valor_mensal_medio)}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid lg:grid-cols-2 gap-4">
                {/* Maiores despesas por classificação */}
                <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Maiores despesas por classificação (90d)</h3>
                    <Link to="/empresas/pagar" className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline">
                      Filtrar
                    </Link>
                  </div>
                  {(d.top_despesas_classificacao || []).length ? (
                    <div className="space-y-2">
                      {d.top_despesas_classificacao.slice(0, 6).map((item) => (
                        <div key={item.account_id} className="space-y-1">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <Link
                              to={`/empresas/pagar?account_id=${encodeURIComponent(item.account_id)}`}
                              className="truncate font-medium text-[var(--ink)] hover:text-indigo-600 dark:hover:text-indigo-400"
                            >
                              {item.nome}
                            </Link>
                            <span className="num font-semibold text-[var(--ink-2)] shrink-0">
                              {money(item.total)} <span className="text-[var(--muted)]">({pct(item.percent)})</span>
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[var(--line-2)] overflow-hidden">
                            <div
                              className={cx('h-full rounded-full', item.account_id === '__NONE__' ? 'bg-amber-500' : 'bg-indigo-500')}
                              style={{ width: `${Math.min(100, Math.max(2, Number(item.percent) || 0))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--muted)]">Sem despesas nos últimos 90 dias.</p>
                  )}
                </section>

                {/* Alertas Prioritários */}
                <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">Alertas prioritários do CFO</h3>
                  {(d.alertas || []).length ? (
                    <div className="space-y-2">
                      {d.alertas.slice(0, 5).map((a, i) => (
                        <Link
                          key={i}
                          to={a.link || '/empresas'}
                          className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-[var(--line)] bg-[var(--paper)] hover:border-indigo-400 transition"
                        >
                          <div className="min-w-0">
                            <p className={cx('text-xs font-bold', a.severidade === 'alta' ? 'text-[var(--bad)]' : 'text-amber-700 dark:text-amber-400')}>
                              {a.titulo}
                            </p>
                            <p className="text-[11px] text-[var(--muted)] mt-0.5">{a.detalhe}</p>
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)] shrink-0 mt-0.5" />
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                      Nenhum alerta crítico identificado no momento. Excelente disciplina financeira!
                    </p>
                  )}
                </section>
              </div>
            </div>
          </div>

          {/* Chat interativo do Consultor CFO IA */}
          <CfoChatPanel variant="full" openaiConfigurado={d.ai_configurado ?? d.openai_configurado} aiStatus={d.ai_status} />
        </>
      ) : null}
    </div>
  );
}
