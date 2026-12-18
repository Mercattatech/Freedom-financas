import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, CalendarCheck, ArrowRightLeft } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, MODALIDADES, VehicleStatusBadge, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Modal, Loading, StatusPill, SearchInput, useDebounced } from '../../components/ui';
import { money, date } from '../../format';

export function AvailabilityPage() {
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const [days, setDays] = useState(7);
  const [branchId, setBranchId] = useState('');
  const [catId, setCatId] = useState('');

  const toDate = new Date(new Date(from).getTime() + days * 86400000).toISOString().slice(0, 10);
  const availQ = useBizQuery('/rent/availability', { from, to: toDate, branch_id: branchId, category_id: catId });
  const branchesQ = useBizQuery('/rent/branches');
  const catsQ = useBizQuery('/rent/categories');

  const data = availQ.data || { vehicles: [], reservas_sem_veiculo: [] };
  const dateCols = Array.from({ length: Math.min(days, 14) }, (_, i) => {
    const d = new Date(new Date(from).getTime() + i * 86400000);
    return d.toISOString().slice(0, 10);
  });

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Mapa de Disponibilidade"
        subtitle="Calendário operacional diário, semanal e mensal com detecção automática de bloqueios e conflitos de agenda."
        actions={(
          <div className="flex flex-wrap gap-2">
            {[1, 7, 14, 30].map((d) => (
              <Button key={d} size="sm" variant={days === d ? 'primary' : 'secondary'} onClick={() => setDays(d)}>
                {d === 1 ? 'Diário' : d === 7 ? 'Semanal' : d === 14 ? 'Quinzenal' : 'Mensal'}
              </Button>
            ))}
          </div>
        )}
      />

      <Panel>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
          <Field label="Data inicial"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Filial">
            <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
              <option value="">Todas</option>
              {(branchesQ.data || []).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
            </Select>
          </Field>
          <Field label="Categoria">
            <Select value={catId} onChange={(e) => setCatId(e.target.value)}>
              <option value="">Todas</option>
              {(catsQ.data || []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </Field>
          <div className="text-sm pt-2 sm:pt-4">
            <b>{data.disponiveis_no_periodo ?? 0}</b> de <b>{data.total_veiculos ?? 0}</b> veículos livres no período
          </div>
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-x-auto">
        {availQ.isLoading ? <Loading /> : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Veículo</th>
                <th>Status</th>
                {dateCols.map((col) => <th key={col} className="text-center text-xs num">{col.slice(5)}</th>)}
              </tr>
            </thead>
            <tbody>
              {(data.vehicles || []).map((v) => (
                <tr key={v.id}>
                  <td className="whitespace-nowrap">
                    <b className="num">{v.placa}</b> · {v.marca} {v.modelo}
                    <div className="text-xs text-[var(--muted)]">{v.category?.nome}</div>
                  </td>
                  <td><VehicleStatusBadge status={v.status} /></td>
                  {dateCols.map((col) => {
                    const dayStart = new Date(`${col}T00:00:00.000Z`);
                    const dayEnd = new Date(`${col}T23:59:59.999Z`);
                    const loc = (v.locacoes || []).find((l) => new Date(l.data_inicio) <= dayEnd && new Date(l.data_fim_prevista) >= dayStart);
                    const res = (v.reservas || []).find((r) => new Date(r.data_retirada) <= dayEnd && new Date(r.data_devolucao) >= dayStart);
                    return (
                      <td key={col} className="text-center p-1">
                        {loc ? (
                          <span title={`Locação ${loc.codigo} (${loc.client?.nome})`} className="inline-block w-full rounded px-1 py-1 text-[10px] font-bold bg-[var(--in-soft)] text-[var(--in)]">LOC</span>
                        ) : res ? (
                          <span title={`Reserva ${res.codigo} (${res.client?.nome})`} className="inline-block w-full rounded px-1 py-1 text-[10px] font-bold bg-[var(--result-soft)] text-[var(--result)]">RES</span>
                        ) : v.livre_no_periodo ? (
                          <span className="inline-block w-full rounded px-1 py-1 text-[10px] bg-emerald-500/10 text-emerald-600">OK</span>
                        ) : (
                          <span className="inline-block w-full rounded px-1 py-1 text-[10px] bg-slate-200/70 dark:bg-slate-800 text-[var(--muted)]">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

export function ReservationsPage() {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [open, setOpen] = useState(sp.get('novo') === '1');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  useEffect(() => {
    if (sp.get('novo') === '1') {
      setOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);

  const resQ = useBizQuery('/rent/reservations', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const clientsQ = useBizQuery('/rent/clients');
  const catsQ = useBizQuery('/rent/categories');
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const branchesQ = useBizQuery('/rent/branches');

  const changeStatus = useBizMutation(({ id, status }) => rentApi(`/reservations/${id}/status`, { method: 'POST', body: { status } }), {
    success: 'Reserva atualizada',
    onSuccess: () => resQ.refetch(),
  });
  const convertToRental = useBizMutation((r) => rentApi('/rentals', {
    method: 'POST',
    body: {
      reservation_id: r.id,
      client_id: r.client_id,
      vehicle_id: r.vehicle_id,
      category_id: r.category_id,
      pickup_branch_id: r.pickup_branch_id,
      return_branch_id: r.return_branch_id,
      modalidade: r.modalidade,
      data_inicio: r.data_retirada,
      data_fim_prevista: r.data_devolucao,
      valor_tarifa: r.valor_previsto,
      valor_caucao: r.valor_caucao,
    },
  }), {
    success: 'Reserva convertida em locação/contrato!',
    onSuccess: () => nav('/empresas/locadora/locacoes'),
  });

  const list = resQ.data?.items || (Array.isArray(resQ.data) ? resQ.data : []);
  const pagination = resQ.data?.pagination;
  const clients = clientsQ.data?.items || (Array.isArray(clientsQ.data) ? clientsQ.data : []);
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Central de Reservas"
        subtitle="Cotações, pré-reservas, lista de espera, bloqueio automático contra conflito simultâneo e conversão para contrato."
        actions={<Button icon={Plus} onClick={() => setOpen(true)}>Nova reserva</Button>}
      />

      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar código, cliente ou placa…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            {['COTACAO', 'PRE_RESERVA', 'CONFIRMADA', 'LISTA_ESPERA', 'CONVERTIDA', 'CANCELADA', 'NO_SHOW'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
          </Select>
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {resQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr><th>Código</th><th>Cliente</th><th>Categoria / Veículo</th><th>Modalidade</th><th>Retirada → Devolução</th><th className="r">Previsto</th><th>Status</th><th className="r">Ações</th></tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td className="num font-bold">{r.codigo}<div className="text-[11px] text-[var(--muted)]">{r.origem}</div></td>
                      <td>{r.client?.nome || 'Prospect'}</td>
                      <td>
                        <span>{r.category?.nome || '—'}</span>
                        <div className="text-xs text-[var(--muted)]">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : 'Por categoria'}</div>
                      </td>
                      <td>{tStatus(r.modalidade)}</td>
                      <td className="num text-xs whitespace-nowrap">{date(r.data_retirada)} → {date(r.data_devolucao)}</td>
                      <td className="r num font-semibold">{money(r.valor_previsto)}</td>
                      <td><StatusPill status={r.status} /></td>
                      <td className="r whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          {['PRE_RESERVA', 'CONFIRMADA'].includes(r.status) && r.client_id && (
                            <Button size="sm" icon={ArrowRightLeft} onClick={() => convertToRental.mutate(r)}>Gerar locação</Button>
                          )}
                          {['PRE_RESERVA', 'CONFIRMADA', 'LISTA_ESPERA'].includes(r.status) && (
                            <Button size="sm" variant="danger" onClick={() => changeStatus.mutate({ id: r.id, status: 'CANCELADA' })}>Cancelar</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
          </>
        )}
      </section>

      {open && (
        <NewReservationModal
          clients={clients}
          categories={catsQ.data || []}
          vehicles={vehicles}
          branches={branchesQ.data || []}
          onClose={() => { setOpen(false); resQ.refetch(); }}
        />
      )}
    </div>
  );
}

function NewReservationModal({ clients, categories, vehicles, branches, onClose }) {
  const [f, setF] = useState({
    client_id: clients[0]?.id || '',
    category_id: categories[0]?.id || '',
    vehicle_id: '',
    pickup_branch_id: branches[0]?.id || '',
    modalidade: 'DIARIA',
    status: 'CONFIRMADA',
    data_retirada: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    data_devolucao: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    valor_previsto: 645,
    valor_caucao: 1000,
    origem: 'BALCAO',
  });
  const save = useBizMutation(() => rentApi('/reservations', { method: 'POST', body: f }), {
    success: 'Reserva registrada com verificação anti-conflito',
    onSuccess: onClose,
  });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open onClose={onClose} width={660} title="Nova Reserva / Cotação" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={CalendarCheck} loading={save.isPending} onClick={() => save.mutate()}>Salvar reserva</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Cliente"><Select value={f.client_id} onChange={set('client_id')}>{clients.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select></Field>
        <Field label="Categoria"><Select value={f.category_id} onChange={set('category_id')}>{categories.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select></Field>
        <Field label="Veículo específico (opcional)">
          <Select value={f.vehicle_id} onChange={set('vehicle_id')}>
            <option value="">Alocar na entrega (por categoria)</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.marca} {v.modelo} ({tStatus(v.status)})</option>)}
          </Select>
        </Field>
        <Field label="Filial de retirada"><Select value={f.pickup_branch_id} onChange={set('pickup_branch_id')}>{branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</Select></Field>
        <Field label="Modalidade"><Select value={f.modalidade} onChange={set('modalidade')}>{MODALIDADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        <Field label="Tipo / Status">
          <Select value={f.status} onChange={set('status')}>
            <option value="COTACAO">Cotação</option>
            <option value="PRE_RESERVA">Pré-reserva</option>
            <option value="CONFIRMADA">Confirmada</option>
            <option value="LISTA_ESPERA">Lista de espera</option>
          </Select>
        </Field>
        <Field label="Data retirada"><Input type="date" value={f.data_retirada} onChange={set('data_retirada')} /></Field>
        <Field label="Data devolução"><Input type="date" value={f.data_devolucao} onChange={set('data_devolucao')} /></Field>
        <Field label="Valor previsto (R$)"><Input type="number" value={f.valor_previsto} onChange={set('valor_previsto')} /></Field>
        <Field label="Caução (R$)"><Input type="number" value={f.valor_caucao} onChange={set('valor_caucao')} /></Field>
      </div>
    </Modal>
  );
}
