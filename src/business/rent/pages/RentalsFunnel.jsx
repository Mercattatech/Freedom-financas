import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Columns3, List, Calendar, ArrowRight, FileCheck, Eye, EyeOff, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, FUNNEL_STAGES, MODALIDADES, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Modal, SearchInput, Loading, StatusPill, useDebounced, cx } from '../../components/ui';
import { money, date } from '../../format';

export default function RentalsFunnel() {
  const [sp, setSp] = useSearchParams();
  const [view, setView] = useState('kanban');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [mod, setMod] = useState('');
  const [branchId, setBranchId] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [hideEmpty, setHideEmpty] = useState(true);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [newOpen, setNewOpen] = useState(sp.get('novo') === '1');
  const boardRef = useRef(null);

  useEffect(() => {
    if (sp.get('novo') === '1') {
      setNewOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);

  const rentalsQ = useBizQuery('/rent/rentals', {
    q: dq,
    modalidade: mod,
    branch_id: branchId,
    responsavel,
    from,
    to,
    ...(view === 'lista' ? { page, limit, paginated: '1' } : { limit: 300 }),
  });
  const clientsQ = useBizQuery('/rent/clients');
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const branchesQ = useBizQuery('/rent/branches');
  const catsQ = useBizQuery('/rent/categories');

  const moveStage = useBizMutation(
    ({ id, etapa_funil }) => rentApi(`/rentals/${id}/stage`, { method: 'POST', body: { etapa_funil } }),
    { success: 'Etapa do funil atualizada', onSuccess: () => rentalsQ.refetch() },
  );

  const signDemo = useBizMutation(
    (id) => rentApi(`/rentals/${id}/sign`, { method: 'POST', body: {} }),
    { success: 'Contrato assinado (modo demonstrativo local)', onSuccess: () => rentalsQ.refetch() },
  );

  const rentals = rentalsQ.data?.items || (Array.isArray(rentalsQ.data) ? rentalsQ.data : []);
  const pagination = rentalsQ.data?.pagination;
  const branches = branchesQ.data || [];

  const stageCounts = FUNNEL_STAGES.map((st) => ({
    ...st,
    cards: rentals.filter((r) => r.etapa_funil === st.etapa),
  }));
  const visibleStages = hideEmpty ? stageCounts.filter((s) => s.cards.length > 0) : stageCounts;

  const scrollToStage = (etapa) => {
    const el = document.getElementById(`funnel-col-${etapa}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const scrollBoard = (dx) => {
    boardRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  const isOverdue = (r) => {
    if (r.status === 'ENCERRADA' || r.status === 'CANCELADA') return false;
    const deadline = r.prazo_etapa || r.data_fim_prevista;
    return deadline && new Date(deadline) < new Date();
  };

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Locações & Funil Operacional (17 Etapas)"
        subtitle="Acompanhe cotações, assinaturas, preparação, entregas, locações ativas, devoluções e conferência financeira."
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant={view === 'kanban' ? 'primary' : 'secondary'} icon={Columns3} onClick={() => setView('kanban')}>Kanban</Button>
            <Button size="sm" variant={view === 'lista' ? 'primary' : 'secondary'} icon={List} onClick={() => setView('lista')}>Lista</Button>
            <Button size="sm" variant={view === 'calendario' ? 'primary' : 'secondary'} icon={Calendar} onClick={() => setView('calendario')}>Calendário</Button>
            <Button icon={Plus} onClick={() => setNewOpen(true)}>Nova locação</Button>
          </div>
        )}
      />

      <Panel>
        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Cliente, placa, veículo ou contrato…" />
          <Select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }}>
            <option value="">Todas as filiais</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </Select>
          <Select value={mod} onChange={(e) => { setMod(e.target.value); setPage(1); }}>
            <option value="">Todas as modalidades</option>
            {MODALIDADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Input value={responsavel} onChange={(e) => { setResponsavel(e.target.value); setPage(1); }} placeholder="Responsável (e-mail)…" />
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="Início" />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="Fim" />
        </div>

        {view === 'kanban' && (
          <div className="mt-3 pt-3 border-t border-[var(--line-2)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={hideEmpty ? 'primary' : 'secondary'}
                  icon={hideEmpty ? Eye : EyeOff}
                  onClick={() => setHideEmpty((v) => !v)}
                >
                  {hideEmpty ? 'Mostrar todas as 17 etapas' : 'Ocultar etapas vazias'}
                </Button>
                <span className="text-xs text-[var(--muted)]">
                  Exibindo <b className="num">{visibleStages.length}</b> de <b>17</b> etapas · <b className="num">{rentals.length}</b> locações
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="secondary" icon={ChevronLeft} onClick={() => scrollBoard(-320)} aria-label="Rolar para esquerda" />
                <Button size="sm" variant="secondary" icon={ChevronRight} onClick={() => scrollBoard(320)} aria-label="Rolar para direita" />
              </div>
            </div>

            {/* Navegação rápida pelas 17 etapas */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {stageCounts.map((st) => (
                <button
                  key={st.etapa}
                  type="button"
                  onClick={() => {
                    if (st.cards.length === 0 && hideEmpty) setHideEmpty(false);
                    setTimeout(() => scrollToStage(st.etapa), 40);
                  }}
                  className={cx(
                    'shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition inline-flex items-center gap-1.5',
                    st.cards.length > 0
                      ? 'border-[var(--result)]/40 bg-[var(--result-soft)]/40 text-[var(--ink)] hover:border-[var(--result)]'
                      : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]',
                  )}
                >
                  <span>{st.etapa}. {st.nome}</span>
                  <span className="num font-extrabold px-1.5 py-0.2 rounded-full bg-[var(--surface)]">{st.cards.length}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </Panel>

      {rentalsQ.isLoading ? <Loading /> : view === 'kanban' ? (
        visibleStages.length === 0 ? (
          <Panel>
            <p className="text-center py-8 text-sm text-[var(--muted)]">Nenhuma locação encontrada neste filtro. Clique em "Mostrar todas as 17 etapas" ou crie uma nova locação.</p>
          </Panel>
        ) : (
          <div ref={boardRef} className="flex gap-3 overflow-x-auto pb-4 scroll-smooth">
            {visibleStages.map((st) => (
              <div key={st.etapa} id={`funnel-col-${st.etapa}`} className="w-[280px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--surface)] flex flex-col max-h-[640px]">
                <div className="px-3 py-2.5 border-b border-[var(--line)] flex items-center justify-between gap-2 bg-[var(--paper)] rounded-t-xl">
                  <span className="text-xs font-extrabold truncate">{st.etapa}. {st.nome}</span>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--line-2)] num">{st.cards.length}</span>
                </div>
                <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                  {st.cards.length === 0 ? (
                    <p className="text-xs text-[var(--muted)] text-center py-6">Sem contratos nesta etapa</p>
                  ) : st.cards.map((r) => {
                    const atraso = isOverdue(r);
                    return (
                      <div key={r.id} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2 shadow-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="num text-xs font-extrabold text-[var(--result)]">{r.codigo}</span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--line-2)]">{tStatus(r.modalidade)}</span>
                        </div>
                        <p className="text-sm font-bold leading-snug truncate">{r.client?.nome}</p>
                        <p className="text-xs text-[var(--muted)]">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : 'Veículo não alocado'}</p>
                        <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                          <span>{r.pickupBranch?.nome || '—'}</span>
                          <span className={cx('inline-flex items-center gap-1 font-semibold', atraso ? 'text-[var(--bad)]' : 'text-[var(--in)]')}>
                            <Clock className="w-3 h-3" /> {atraso ? 'Prazo vencido' : 'No prazo'}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs pt-1 border-t border-[var(--line-2)]">
                          <span className="num">{date(r.data_fim_prevista)}</span>
                          <b className="num">{money(r.valor_total_previsto)}</b>
                        </div>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {!r.contrato_assinado && (
                            <Button size="sm" variant="secondary" icon={FileCheck} className="h-7 px-2 text-xs" onClick={() => signDemo.mutate(r.id)}>Assinar</Button>
                          )}
                          {st.etapa < 17 && (
                            <Button size="sm" variant="primary" icon={ArrowRight} className="h-7 px-2 text-xs ml-auto" onClick={() => moveStage.mutate({ id: r.id, etapa_funil: st.etapa + 1 })}>
                              Avançar
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )
      ) : view === 'lista' ? (
        <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[var(--line-2)]">
            {rentals.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <b className="num text-[var(--result)]">{r.codigo}</b>
                  <StatusPill status={r.status} />
                </div>
                <p className="text-sm font-bold">{r.client?.nome}</p>
                <p className="text-xs text-[var(--muted)]">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : 'Sem veículo'} · {tStatus(r.modalidade)}</p>
                <div className="flex justify-between text-xs">
                  <span className="num">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</span>
                  <b className="num">{money(r.valor_total_previsto)}</b>
                </div>
                <Select
                  value={r.etapa_funil}
                  onChange={(e) => moveStage.mutate({ id: r.id, etapa_funil: Number(e.target.value) })}
                  className="h-9 text-xs"
                >
                  {FUNNEL_STAGES.map((s) => <option key={s.etapa} value={s.etapa}>{s.etapa}. {s.nome}</option>)}
                </Select>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr><th>Contrato</th><th>Cliente</th><th>Veículo</th><th>Modalidade</th><th>Etapa Funil</th><th>Período</th><th className="r">Total</th><th className="r">Ação</th></tr>
              </thead>
              <tbody>
                {rentals.map((r) => (
                  <tr key={r.id}>
                    <td className="num font-bold">{r.codigo}</td>
                    <td>{r.client?.nome}</td>
                    <td>{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'}</td>
                    <td>{tStatus(r.modalidade)}</td>
                    <td>
                      <Select
                        value={r.etapa_funil}
                        onChange={(e) => moveStage.mutate({ id: r.id, etapa_funil: Number(e.target.value) })}
                        className="h-8 text-xs w-[210px]"
                      >
                        {FUNNEL_STAGES.map((s) => <option key={s.etapa} value={s.etapa}>{s.etapa}. {s.nome}</option>)}
                      </Select>
                    </td>
                    <td className="num text-xs whitespace-nowrap">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</td>
                    <td className="r num font-bold">{money(r.valor_total_previsto)}</td>
                    <td className="r">
                      {!r.contrato_assinado ? (
                        <Button size="sm" variant="secondary" onClick={() => signDemo.mutate(r.id)}>Assinar demo</Button>
                      ) : <StatusPill status="ATIVO" label="Assinado" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
        </section>
      ) : (
        <Panel title="Visão de Calendário (Início e Vencimento das Locações)" pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Data Início</th><th>Data Prev. Devolução</th><th>Contrato</th><th>Cliente</th><th>Veículo</th><th>Etapa</th></tr></thead>
              <tbody>
                {[...rentals].sort((a, b) => new Date(a.data_fim_prevista) - new Date(b.data_fim_prevista)).map((r) => (
                  <tr key={r.id}>
                    <td className="num">{date(r.data_inicio)}</td>
                    <td className="num font-bold">{date(r.data_fim_prevista)}</td>
                    <td className="num font-bold">{r.codigo}</td>
                    <td>{r.client?.nome}</td>
                    <td>{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'}</td>
                    <td>{r.etapa_funil}. {FUNNEL_STAGES.find((s) => s.etapa === r.etapa_funil)?.nome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {newOpen && (
        <NewRentalModal
          clients={clientsQ.data || []}
          vehicles={vehiclesQ.data || []}
          branches={branches}
          categories={catsQ.data || []}
          onClose={() => { setNewOpen(false); rentalsQ.refetch(); }}
        />
      )}
    </div>
  );
}

function NewRentalModal({ clients, vehicles, branches, categories, onClose }) {
  const [f, setF] = useState({
    client_id: clients[0]?.id || '',
    vehicle_id: vehicles.find((v) => v.status === 'DISPONIVEL')?.id || '',
    category_id: categories[0]?.id || '',
    pickup_branch_id: branches[0]?.id || '',
    modalidade: 'DIARIA',
    data_inicio: new Date().toISOString().slice(0, 10),
    data_fim_prevista: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    valor_tarifa: 900,
    valor_protecao: 180,
    valor_taxas: 50,
    valor_caucao: 1000,
    km_franquia: 2000,
    valor_km_excedente: 1.1,
  });
  const save = useBizMutation(() => rentApi('/rentals', { method: 'POST', body: f }), {
    success: 'Locação e contrato criados no funil!',
    onSuccess: onClose,
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open onClose={onClose} width={720} title="Nova Locação / Contrato" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Criar locação</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Cliente *"><Select value={f.client_id} onChange={set('client_id')}>{clients.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.restricao_ativa ? ' [RESTRIÇÃO]' : ''}</option>)}</Select></Field>
        <Field label="Veículo disponível">
          <Select value={f.vehicle_id} onChange={set('vehicle_id')}>
            <option value="">Selecionar depois</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.marca} {v.modelo} ({tStatus(v.status)})</option>)}
          </Select>
        </Field>
        <Field label="Modalidade"><Select value={f.modalidade} onChange={set('modalidade')}>{MODALIDADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Filial de retirada"><Select value={f.pickup_branch_id} onChange={set('pickup_branch_id')}>{branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</Select></Field>
        <Field label="Data início"><Input type="date" value={f.data_inicio} onChange={set('data_inicio')} /></Field>
        <Field label="Data fim prevista"><Input type="date" value={f.data_fim_prevista} onChange={set('data_fim_prevista')} /></Field>
        <Field label="Valor tarifa (R$)"><Input type="number" value={f.valor_tarifa} onChange={set('valor_tarifa')} /></Field>
        <Field label="Proteção (R$)"><Input type="number" value={f.valor_protecao} onChange={set('valor_protecao')} /></Field>
        <Field label="Caução (R$)"><Input type="number" value={f.valor_caucao} onChange={set('valor_caucao')} /></Field>
        <Field label="Franquia KM"><Input type="number" value={f.km_franquia} onChange={set('km_franquia')} /></Field>
      </div>
    </Modal>
  );
}
