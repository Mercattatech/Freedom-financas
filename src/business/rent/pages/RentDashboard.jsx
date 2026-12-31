import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Car, RefreshCw, Bell, ArrowRight, Plus, CalendarPlus, KeyRound, LogIn, LogOut as LogOutIcon,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, MODALIDADES, tStatus } from '../rentApi';
import { PageHeader, Panel, Select, Input, Button, Loading, ErrorBox, StatusPill, Modal, InfoTip, cx } from '../../components/ui';
import { money, pct, date } from '../../format';

function isoDate(d) {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function getPresetBounds(preset) {
  const now = new Date();
  if (preset === 'HOJE') {
    const s = isoDate(now);
    return { from: s, to: s };
  }
  if (preset === '30D') {
    const start = new Date(now.getTime() - 29 * 86400000);
    return { from: isoDate(start), to: isoDate(now) };
  }
  // MES (este mês)
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: isoDate(first), to: isoDate(last) };
}

function StatCard({ label, value, sub, to, tone = 'neutral', helpTitle, helpFormula, compactMoney = false }) {
  const border = {
    in: 'border-emerald-500/25',
    warn: 'border-amber-500/30',
    bad: 'border-rose-500/30',
    result: 'border-indigo-500/25',
    neutral: 'border-[var(--line)]',
  }[tone];
  const content = (
    <div className={cx('rounded-xl border bg-[var(--surface)] p-3.5 sm:p-4 hover:border-[var(--result)] transition h-full flex flex-col justify-between min-w-0', border)}>
      <div className="flex items-start justify-between gap-1.5">
        <span className="text-xs font-semibold text-[var(--muted)] leading-snug">{label}</span>
        {helpFormula && <InfoTip title={helpTitle || label} text={sub} formula={helpFormula} />}
      </div>
      <span className={cx('num font-extrabold text-[var(--ink)] mt-1.5 leading-tight break-words', compactMoney ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl')}>
        {value}
      </span>
      {sub && <span className="text-[11px] text-[var(--muted)] mt-1 leading-snug">{sub}</span>}
    </div>
  );
  return to ? <Link to={to} className="block min-w-0">{content}</Link> : content;
}

export default function RentDashboard() {
  const nav = useNavigate();
  const initialRange = useMemo(() => getPresetBounds('MES'), []);
  const [preset, setPreset] = useState('MES');
  const [filters, setFilters] = useState({ branch_id: '', category_id: '', modalidade: '', ...initialRange });
  const [drill, setDrill] = useState(null);

  const dashQ = useBizQuery('/rent/dashboard', filters);
  const branchesQ = useBizQuery('/rent/branches');
  const catsQ = useBizQuery('/rent/categories');
  const alertsQ = useBizQuery('/rent/alerts', { status: 'ABERTO' });

  const refreshAlerts = useBizMutation(() => rentApi('/alerts/refresh', { method: 'POST' }), {
    success: 'Alertas operacionais atualizados',
    onSuccess: () => alertsQ.refetch(),
  });
  const resolveAlert = useBizMutation((id) => rentApi(`/alerts/${id}/resolve`, { method: 'POST', body: { status: 'RESOLVIDO' } }), {
    success: 'Alerta marcado como resolvido',
    onSuccess: () => alertsQ.refetch(),
  });

  const applyPreset = (key) => {
    setPreset(key);
    if (key !== 'CUSTOM') {
      setFilters((p) => ({ ...p, ...getPresetBounds(key) }));
    }
  };

  if (dashQ.isLoading) return <Loading label="Calculando indicadores da locadora…" />;
  if (dashQ.error) return <ErrorBox error={dashQ.error} />;

  const d = dashQ.data || {};
  const k = d.kpis || {};
  const oc = d.ocupacao?.taxas || {};
  const f = d.formulas || {};
  const branches = branchesQ.data || [];
  const cats = catsQ.data || [];
  const alerts = alertsQ.data || d.alertas_recentes || [];
  const alertasCriticosAltos = alerts.filter((a) => ['CRITICA', 'ALTA'].includes(a.prioridade)).length;

  const chartModalidades = (d.graficos?.por_modalidade || []).map((m) => ({
    ...m,
    label: tStatus(m.modalidade),
  }));
  const chartFiliais = (d.graficos?.por_filial || []).map((b) => ({
    ...b,
    label: String(b.filial || '').replace(/^Matriz São Paulo — /i, 'Matriz ').replace(/^Filial /i, ''),
  }));

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader
        title="Dashboard da Locadora"
        subtitle={`Painel executivo em tempo real · Período apurado: ${date(d.periodo?.from || filters.from)} até ${date(d.periodo?.to || filters.to)}`}
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={KeyRound} onClick={() => nav('/empresas/locadora/locacoes?novo=1')}>Nova locação</Button>
            <Button size="sm" variant="secondary" icon={CalendarPlus} onClick={() => nav('/empresas/locadora/reservas?novo=1')}>Nova reserva</Button>
            <Button size="sm" variant="secondary" icon={Plus} onClick={() => nav('/empresas/locadora/frota?novo=1')}>Novo veículo</Button>
            <Button size="sm" variant="secondary" icon={LogOutIcon} onClick={() => nav('/empresas/locadora/entregas')}>Registrar entrega</Button>
            <Button size="sm" variant="secondary" icon={LogIn} onClick={() => nav('/empresas/locadora/entregas?tab=devolucoes')}>Registrar devolução</Button>
            <Button size="sm" variant="ghost" icon={RefreshCw} loading={refreshAlerts.isPending} onClick={() => refreshAlerts.mutate()}>Atualizar alertas</Button>
          </div>
        )}
      />

      {/* Filtros executivos & atalhos de período */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              ['HOJE', 'Hoje'],
              ['MES', 'Este mês'],
              ['30D', 'Últimos 30 dias'],
              ['CUSTOM', 'Personalizado'],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyPreset(key)}
                className={cx(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold border transition',
                  preset === key
                    ? 'bg-[var(--result)] text-white border-[var(--result)]'
                    : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--paper)]',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--paper)] border border-[var(--line)] text-[var(--ink-2)]">
            Janela: {date(filters.from)} a {date(filters.to)}
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <Select value={filters.branch_id} onChange={(e) => setFilters({ ...filters, branch_id: e.target.value })}>
            <option value="">Todas as filiais</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </Select>
          <Select value={filters.category_id} onChange={(e) => setFilters({ ...filters, category_id: e.target.value })}>
            <option value="">Todas as categorias</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
          <Select value={filters.modalidade} onChange={(e) => setFilters({ ...filters, modalidade: e.target.value })}>
            <option value="">Todas as modalidades</option>
            {MODALIDADES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
          <Input
            type="date"
            value={filters.from}
            onChange={(e) => { setPreset('CUSTOM'); setFilters({ ...filters, from: e.target.value }); }}
            aria-label="Início do período"
          />
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => { setPreset('CUSTOM'); setFilters({ ...filters, to: e.target.value }); }}
            aria-label="Fim do período"
          />
        </div>
      </Panel>

      {/* Grupo 1: Operação da frota + 6 Taxas de Ocupação */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--ink-2)] flex items-center gap-2">
            <Car className="w-4 h-4 text-[var(--result)]" /> 1. Operação da frota
          </h2>
          <span className="text-xs text-[var(--muted)]">Situação em tempo real da frota ativa</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
          <StatCard label="Frota total" value={k.frota_total ?? 0} sub="Veículos ativos na operação" to="/empresas/locadora/frota" />
          <StatCard label="Disponíveis" value={k.disponiveis ?? 0} sub="Prontos no pátio" to="/empresas/locadora/frota?status=DISPONIVEL" tone="in" />
          <StatCard label="Reservados" value={k.reservados ?? 0} sub="Reservados / aguardando entrega" to="/empresas/locadora/reservas" tone="result" />
          <StatCard label="Locados" value={k.locados ?? 0} sub="Em circulação / aguardando retorno" to="/empresas/locadora/locacoes" tone="in" />
          <StatCard label="Em manutenção" value={k.em_manutencao ?? 0} sub="Oficina / preventiva / corretiva" to="/empresas/locadora/oficina" tone="warn" />
          <StatCard label="Indisponíveis" value={k.indisponiveis ?? 0} sub="Manutenção + preparo + bloqueios" to="/empresas/locadora/frota" tone="bad" />
          <StatCard
            label="Taxa de ocupação"
            value={pct(k.taxa_ocupacao)}
            sub="Locados ÷ frota operacional"
            to="/empresas/locadora/disponibilidade"
            tone="result"
            helpFormula="Veículos locados ÷ (Frota total − Em manutenção − Sinistrados/Bloqueados)."
          />
        </div>

        {/* Detalhamento das 6 métricas de ocupação e disponibilidade */}
        <Panel>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
            <div>
              <span className="text-[var(--muted)] inline-flex items-center gap-1">Ocupação frota total <InfoTip title="Ocupação da frota total" text="Locados sobre todos os veículos ativos." formula="Locados ÷ Frota total." /></span>
              <p className="num text-base font-extrabold mt-0.5">{pct(oc.ocupacao_frota_total)}</p>
            </div>
            <div>
              <span className="text-[var(--muted)] inline-flex items-center gap-1">Ocupação operacional <InfoTip title="Ocupação da frota operacional" text="Exclui veículos em oficina, sinistrados e bloqueados." formula="Locados ÷ Frota operacional." /></span>
              <p className="num text-base font-extrabold mt-0.5 text-[var(--result)]">{pct(oc.ocupacao_frota_operacional)}</p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Disponibilidade imediata</span>
              <p className="num text-base font-extrabold mt-0.5 text-[var(--in)]">{pct(oc.taxa_disponibilidade)}</p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Indisponibilidade total</span>
              <p className="num text-base font-extrabold mt-0.5 text-[var(--bad)]">{pct(oc.taxa_indisponibilidade)}</p>
            </div>
            <div>
              <span className="text-[var(--muted)]">Imobilização manutenção</span>
              <p className="num text-base font-extrabold mt-0.5 text-[var(--warn)]">{pct(oc.taxa_imobilizacao_manutencao)}</p>
            </div>
            <div>
              <span className="text-[var(--muted)] inline-flex items-center gap-1">Ocupação veículos-dia <InfoTip title="Ocupação histórica no período" text="Dias realizados dentro da janela ÷ capacidade veículos-dia." formula="Diárias produtivas realizadas ÷ Veículos-dia ativos na janela." /></span>
              <p className="num text-base font-extrabold mt-0.5">{pct(oc.ocupacao_historica_veiculos_dia)}</p>
            </div>
          </div>
        </Panel>
      </section>

      {/* Grupo 2: Agenda operacional */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--ink-2)]">2. Agenda operacional</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          <StatCard
            label="Entregas previstas"
            value={k.entregas_previstas ?? 0}
            sub="Próximos 7 dias (sem duplicidade)"
            to="/empresas/locadora/entregas"
            helpFormula="Locações confirmadas + reservas ainda não convertidas em contrato."
          />
          <StatCard label="Devoluções previstas" value={k.devolucoes_previstas ?? 0} sub="Retornos previstos em até 7 dias" to="/empresas/locadora/entregas" tone="warn" />
          <StatCard label="Contratos ativos" value={k.contratos_ativos ?? 0} sub="Em andamento ou aguardando retorno" to="/empresas/locadora/contratos" />
          <StatCard label="Contratos vencendo" value={k.contratos_vencendo ?? 0} sub="Vencimento nos próximos 7 dias" to="/empresas/locadora/contratos" tone="warn" />
          <StatCard label="Reservas futuras" value={k.reservas_futuras ?? 0} sub="Pré-reservas e reservas confirmadas" to="/empresas/locadora/reservas" />
        </div>
      </section>

      {/* Grupo 3: Desempenho financeiro */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--ink-2)]">3. Desempenho financeiro</h2>
          <span className="text-xs text-[var(--muted)]">Cauções restituíveis não compõem receita operacional</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <StatCard label="Faturamento (competência)" value={money(k.faturamento)} sub={`Caixa recebido: ${money(k.faturamento_caixa)}`} to="/empresas/locadora/financeiro" tone="in" compactMoney helpFormula={f.receita_bruta} />
          <StatCard label="Contas a receber" value={money(k.contas_a_receber)} sub="Recebíveis operacionais em aberto" to="/empresas/locadora/financeiro" compactMoney />
          <StatCard label="Inadimplência" value={money(k.inadimplencia)} sub="Títulos operacionais vencidos" to="/empresas/locadora/financeiro" tone="bad" compactMoney />
          <StatCard label="Custos de manutenção" value={money(k.custos_manutencao)} sub="OS e despesas na janela" to="/empresas/locadora/oficina" tone="warn" compactMoney helpFormula={f.custos_manutencao} />
          <StatCard label="Receita por veículo" value={money(k.receita_por_veiculo)} sub="Faturamento no período ÷ frota ativa" to="/empresas/locadora/rentabilidade" compactMoney helpFormula={f.receita_por_veiculo} />
          <StatCard label="Rentabilidade da frota" value={pct(k.rentabilidade_frota)} sub="Margem operacional do período" to="/empresas/locadora/rentabilidade" tone={k.rentabilidade_frota >= 20 ? 'in' : 'warn'} helpFormula={f.rentabilidade_frota} />
          <StatCard
            label="Custo por quilômetro"
            value={k.custo_por_km != null ? money(k.custo_por_km) : 'Indisponível'}
            sub={k.km_periodo_total > 0 ? `${k.km_periodo_total.toLocaleString('pt-BR')} km apurados na janela` : 'Sem registros suficientes de km na janela'}
            to="/empresas/locadora/rentabilidade"
            compactMoney
            helpFormula={f.custo_por_km}
          />
          <StatCard label="Resultado operacional" value={money(k.resultado_operacional)} sub="Competência · sem depreciação" to="/empresas/locadora/rentabilidade" tone={k.resultado_operacional >= 0 ? 'in' : 'bad'} compactMoney helpFormula={f.resultado_operacional} />
        </div>
      </section>

      {/* Grupo 4: Pendências e riscos */}
      <section className="space-y-3">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--ink-2)]">4. Pendências e riscos</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatCard label="Veículos parados" value={k.veiculos_parados ?? 0} sub="Oficina, sinistro ou bloqueios" to="/empresas/locadora/manutencoes" tone="bad" />
          <StatCard label="Multas pendentes" value={k.multas_pendentes ?? 0} sub="Infrações aguardando tratamento" to="/empresas/locadora/multas" tone="warn" />
          <StatCard label="Documentos vencendo" value={k.documentos_vencendo ?? 0} sub="IPVA, licenciamento e seguros (30d)" to="/empresas/locadora/documentacao" tone="warn" />
          <StatCard label="Alertas prioritários" value={alertasCriticosAltos} sub={`${alerts.length} alertas abertos no total`} tone={alertasCriticosAltos > 0 ? 'bad' : 'in'} />
        </div>
      </section>

      {/* Gráficos */}
      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Receita prevista por modalidade">
          <div className="h-[280px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartModalidades} margin={{ top: 10, right: 12, left: 4, bottom: 28 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={55} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => money(v)} />
                <Bar dataKey="valor" name="Valor previsto" fill="#5161D6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Distribuição da frota por filial">
          <div className="h-[280px] min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartFiliais} margin={{ top: 10, right: 12, left: 4, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--line)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="locados" name="Locados" stackId="a" fill="#008F73" />
                <Bar dataKey="disponiveis" name="Disponíveis" stackId="a" fill="#5161D6" />
                <Bar dataKey="total" name="Total" fill="#CBD5E1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      {/* Próximas devoluções & Central de alertas */}
      <div className="grid xl:grid-cols-2 gap-5">
        <Panel title="Próximas devoluções e vencimentos" action={<Link to="/empresas/locadora/entregas" className="text-xs font-semibold text-[var(--result)] inline-flex items-center gap-1">Central de entregas <ArrowRight className="w-3.5 h-3.5" /></Link>} pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Contrato</th><th>Cliente</th><th>Veículo</th><th>Previsto</th><th>Status</th></tr></thead>
              <tbody>
                {(d.proximas_devolucoes || []).map((r) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => setDrill(r)}>
                    <td className="font-bold num whitespace-nowrap">{r.codigo}</td>
                    <td>{r.client?.nome}</td>
                    <td className="whitespace-nowrap">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'}</td>
                    <td className="num whitespace-nowrap">{date(r.data_fim_prevista)}</td>
                    <td><StatusPill status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`Central de Alertas (${alerts.length} abertos)`} action={<span className="text-xs text-[var(--muted)] inline-flex items-center gap-1"><Bell className="w-3.5 h-3.5" />16 categorias monitoradas</span>} pad={false}>
          <div className="divide-y divide-[var(--line-2)] max-h-[360px] overflow-y-auto">
            {alerts.length === 0 ? (
              <p className="p-6 text-sm text-[var(--muted)] text-center">Nenhum alerta aberto no momento.</p>
            ) : alerts.map((a) => (
              <div key={a.id} className="px-5 py-3 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill status={a.prioridade} />
                    <span className="text-[11px] font-semibold text-[var(--muted)]">{tStatus(a.categoria)}</span>
                  </div>
                  <p className="text-sm font-semibold mt-1">{a.titulo}</p>
                  {a.descricao && <p className="text-xs text-[var(--muted)]">{a.descricao}</p>}
                </div>
                <Button size="sm" variant="secondary" onClick={() => resolveAlert.mutate(a.id)}>Resolver</Button>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      {drill && (
        <Modal open onClose={() => setDrill(null)} title={`Contrato ${drill.codigo}`} footer={<Button onClick={() => nav('/empresas/locadora/locacoes')}>Abrir no Funil</Button>}>
          <div className="space-y-2 text-sm">
            <p><b>Cliente:</b> {drill.client?.nome}</p>
            <p><b>Veículo:</b> {drill.vehicle ? `${drill.vehicle.placa} — ${drill.vehicle.marca} ${drill.vehicle.modelo}` : 'Sem veículo'}</p>
            <p><b>Modalidade:</b> {tStatus(drill.modalidade)}</p>
            <p><b>Período:</b> {date(drill.data_inicio)} até {date(drill.data_fim_prevista)}</p>
            <p><b>Valor previsto:</b> {money(drill.valor_total_previsto)}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}
