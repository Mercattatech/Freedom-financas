import React, { useState } from 'react';
import { Plus, CheckCircle2, ShieldAlert, FileWarning, CircleDot, ArrowRightLeft, Edit2 } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, FINE_STAGES, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, Loading, StatusPill, SearchInput, useDebounced } from '../../components/ui';
import { money, date } from '../../format';

export function TiresPage() {
  const [open, setOpen] = useState(false);
  const [moveFor, setMoveFor] = useState(null);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const tiresQ = useBizQuery('/rent/tires', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const tires = tiresQ.data?.items || (Array.isArray(tiresQ.data) ? tiresQ.data : []);
  const pagination = tiresQ.data?.pagination;
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Gestão de Pneus" subtitle="Rastreamento individual por código, posição, transferência entre veículos, rodízio, inspeção de sulco, descarte e custo por km." actions={<Button icon={Plus} onClick={() => setOpen(true)}>Novo pneu</Button>} />
      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar código, marca, medida ou placa…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            {['ESTOQUE', 'INSTALADO', 'RODIZIO', 'RECAPAGEM', 'DESCARTADO'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
          </Select>
        </div>
      </Panel>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {tiresQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Código</th><th>Marca / Medida</th><th>Veículo / Posição</th><th className="r">KM Rodado</th><th className="r">Sulco (mm)</th><th className="r">Custo/KM</th><th>Status</th><th className="r">Ações</th></tr></thead>
                <tbody>
                  {tires.map((t) => (
                    <tr key={t.id}>
                      <td className="num font-bold">{t.codigo}</td>
                      <td>{t.marca} {t.modelo || ''} <div className="text-xs text-[var(--muted)]">{t.medida}</div></td>
                      <td>{t.vehicle ? `${t.vehicle.placa} (${t.posicao})` : 'Estoque'}</td>
                      <td className="r num">{Number(t.km_rodado || 0).toLocaleString('pt-BR')} km</td>
                      <td className="r num">{t.sulco_mm ?? '—'}</td>
                      <td className="r num">{money(t.custo_por_km)}</td>
                      <td><StatusPill status={t.status} /></td>
                      <td className="r whitespace-nowrap">
                        <Button size="sm" variant="secondary" icon={ArrowRightLeft} onClick={() => setMoveFor(t)}>Movimentar / Inspecionar</Button>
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
      {open && <NewTireModal vehicles={vehicles} onClose={() => { setOpen(false); tiresQ.refetch(); }} />}
      {moveFor && <MoveTireModal tire={moveFor} vehicles={vehicles} onClose={() => { setMoveFor(null); tiresQ.refetch(); }} />}
    </div>
  );
}

function NewTireModal({ vehicles, onClose }) {
  const [f, setF] = useState({ codigo: '', marca: 'Michelin', modelo: 'Primacy 4', medida: '205/55 R16', valor: 590, vehicle_id: '', posicao: 'ESTOQUE' });
  const save = useBizMutation(() => rentApi('/tires', { method: 'POST', body: f }), { success: 'Pneu cadastrado', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Cadastrar Pneu" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={CircleDot} loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Código *"><Input value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value })} placeholder="PN-0017" /></Field>
        <Field label="Marca"><Input value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} /></Field>
        <Field label="Medida"><Input value={f.medida} onChange={(e) => setF({ ...f, medida: e.target.value })} /></Field>
        <Field label="Valor (R$)"><Input type="number" value={f.valor} onChange={(e) => setF({ ...f, valor: Number(e.target.value) })} /></Field>
        <Field label="Veículo (opcional)"><Select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value, posicao: e.target.value ? 'DE' : 'ESTOQUE' })}><option value="">Estoque</option>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa}</option>)}</Select></Field>
        <Field label="Posição"><Select value={f.posicao} onChange={(e) => setF({ ...f, posicao: e.target.value })}>{['ESTOQUE', 'DE', 'DD', 'TE', 'TD', 'ESTEPE'].map((p) => <option key={p} value={p}>{p}</option>)}</Select></Field>
      </div>
    </Modal>
  );
}

function MoveTireModal({ tire, vehicles, onClose }) {
  const [f, setF] = useState({
    vehicle_id: tire.vehicle_id || '',
    posicao: tire.posicao || 'ESTOQUE',
    sulco_mm: tire.sulco_mm ?? 7,
    status: tire.status || 'INSTALADO',
    observacao: '',
  });
  const save = useBizMutation(() => rentApi(`/tires/${tire.id}/move`, { method: 'POST', body: f }), {
    success: 'Movimentação / inspeção do pneu registrada!',
    onSuccess: onClose,
  });

  return (
    <Modal open onClose={onClose} title={`Movimentar Pneu — ${tire.codigo}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Registrar movimentação</Button></>}>
      <div className="space-y-3">
        <Field label="Veículo (transferência ou estoque)">
          <Select value={f.vehicle_id} onChange={(e) => {
            const vid = e.target.value;
            setF({ ...f, vehicle_id: vid, posicao: vid ? (f.posicao === 'ESTOQUE' ? 'DE' : f.posicao) : 'ESTOQUE', status: vid ? 'INSTALADO' : 'ESTOQUE' });
          }}>
            <option value="">Estoque (sem veículo)</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.marca} {v.modelo}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Posição">
            <Select value={f.posicao} onChange={(e) => setF({ ...f, posicao: e.target.value })}>
              {['ESTOQUE', 'DE', 'DD', 'TE', 'TD', 'ESTEPE'].map((p) => <option key={p} value={p}>{p}</option>)}
            </Select>
          </Field>
          <Field label="Sulco (mm)">
            <Input type="number" step="0.5" value={f.sulco_mm} onChange={(e) => setF({ ...f, sulco_mm: Number(e.target.value) })} />
          </Field>
          <Field label="Situação">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {['ESTOQUE', 'INSTALADO', 'RODIZIO', 'RECAPAGEM', 'DESCARTADO'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Motivo / Inspeção (ex.: Rodízio 10.000 km, Descarte por desgaste)">
          <Textarea rows={2} value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

export function DocumentsPage() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const docsQ = useBizQuery('/rent/documents', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const payDoc = useBizMutation((id) => rentApi(`/documents/${id}/pay`, { method: 'POST' }), { success: 'Documento quitado e lançado no financeiro!', onSuccess: () => docsQ.refetch() });

  const docs = docsQ.data?.items || (Array.isArray(docsQ.data) ? docsQ.data : []);
  const pagination = docsQ.data?.pagination;
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Documentação Veicular" subtitle="IPVA, Licenciamento, CRLV, Seguros, Gravames e Recalls com bloqueio operacional e alertas de vencimento." actions={<Button icon={Plus} onClick={() => setOpen(true)}>Novo documento</Button>} />
      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar por placa, número ou órgão…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as situações</option>
            {['REGULAR', 'VENCENDO', 'VENCIDO', 'PAGO', 'IRREGULAR'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
          </Select>
        </div>
      </Panel>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {docsQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Veículo</th><th>Tipo / Número</th><th>Órgão / Seguradora</th><th>Vencimento</th><th className="r">Valor</th><th>Status</th><th className="r">Ação</th></tr></thead>
                <tbody>
                  {docs.map((d) => (
                    <tr key={d.id}>
                      <td><b className="num">{d.vehicle?.placa}</b> · {d.vehicle?.modelo}</td>
                      <td><b>{d.tipo}</b> <span className="text-xs text-[var(--muted)]">{d.numero || ''}</span></td>
                      <td>{d.orgao_seguradora || '—'}</td>
                      <td className="num">{date(d.vencimento)}</td>
                      <td className="r num">{money(d.valor)}</td>
                      <td><StatusPill status={d.status} /></td>
                      <td className="r">{d.status !== 'PAGO' && <Button size="sm" icon={CheckCircle2} onClick={() => payDoc.mutate(d.id)}>Quitar</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
          </>
        )}
      </section>
      {open && <NewDocModal vehicles={vehicles} onClose={() => { setOpen(false); docsQ.refetch(); }} />}
    </div>
  );
}

function NewDocModal({ vehicles, onClose }) {
  const [f, setF] = useState({ vehicle_id: vehicles[0]?.id || '', tipo: 'IPVA', numero: '', orgao_seguradora: 'DETRAN-SP', vencimento: new Date().toISOString().slice(0, 10), valor: 1800, status: 'REGULAR', bloqueia_operacao: false });
  const save = useBizMutation(() => rentApi('/documents', { method: 'POST', body: f }), { success: 'Documento registrado', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Cadastrar Documento Veicular" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={FileWarning} loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Veículo"><Select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.modelo}</option>)}</Select></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{['IPVA', 'LICENCIAMENTO', 'CRLV', 'SEGURO', 'APOLICE', 'RESTRICAO', 'GRAVAME', 'RECALL', 'AQUISICAO', 'VENDA'].map((t) => <option key={t} value={t}>{t}</option>)}</Select></Field>
        <Field label="Número"><Input value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} /></Field>
        <Field label="Órgão / Seguradora"><Input value={f.orgao_seguradora} onChange={(e) => setF({ ...f, orgao_seguradora: e.target.value })} /></Field>
        <Field label="Vencimento"><Input type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></Field>
        <Field label="Valor (R$)"><Input type="number" value={f.valor} onChange={(e) => setF({ ...f, valor: Number(e.target.value) })} /></Field>
        <Field label="Status"><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{['REGULAR', 'VENCENDO', 'VENCIDO', 'PAGO', 'IRREGULAR'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}</Select></Field>
        <label className="flex items-center gap-2 text-sm pt-5"><input type="checkbox" checked={f.bloqueia_operacao} onChange={(e) => setF({ ...f, bloqueia_operacao: e.target.checked })} />Bloquear operação se irregular</label>
      </div>
    </Modal>
  );
}

export function FinesPage() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const finesQ = useBizQuery('/rent/fines', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const vehiclesQ = useBizQuery('/rent/vehicles');

  const advance = useBizMutation(({ id, ...body }) => rentApi(`/fines/${id}/stage`, { method: 'POST', body }), {
    success: 'Multa atualizada!',
    onSuccess: () => finesQ.refetch(),
  });

  const fines = finesQ.data?.items || (Array.isArray(finesQ.data) ? finesQ.data : []);
  const pagination = finesQ.data?.pagination;
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Gestão de Multas (11 Etapas)" subtitle="Cruzamento automático com locações vigentes por data/hora, conferência humana e repasse financeiro sem duplicidade." actions={<Button icon={Plus} onClick={() => setOpen(true)}>Lançar multa</Button>} />
      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar auto de infração, placa, órgão ou cliente…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as etapas</option>
            {FINE_STAGES.map((s) => <option key={s.status} value={s.status}>{s.nome}</option>)}
          </Select>
        </div>
      </Panel>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {finesQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Auto / Órgão</th><th>Veículo</th><th>Data / Infração</th><th>Contrato / Condutor</th><th className="r">Valor + Taxa</th><th>Etapa (11 passos)</th><th className="r">Ações</th></tr></thead>
                <tbody>
                  {fines.map((f) => (
                    <tr key={f.id}>
                      <td><b className="num">{f.auto_infracao}</b><div className="text-xs text-[var(--muted)]">{f.orgao_autuador}</div></td>
                      <td><b className="num">{f.vehicle?.placa}</b></td>
                      <td><span className="num text-xs">{new Date(f.data_infracao).toLocaleString('pt-BR')}</span><div className="text-xs">{f.descricao}</div></td>
                      <td>
                        <span className="text-xs font-semibold">{f.rental?.codigo || 'Sem vínculo'} · {f.condutor_nome || f.client?.nome || 'Não identificado'}</span>
                        {f.requer_conferencia_humana && <div className="text-[11px] font-bold text-[var(--warn)]">Requer conferência humana</div>}
                      </td>
                      <td className="r num">{money(f.valor)}<div className="text-xs text-[var(--muted)]">+{money(f.taxa_administrativa)}</div></td>
                      <td>
                        <Select value={f.etapa} onChange={(e) => advance.mutate({ id: f.id, etapa: Number(e.target.value) })} className="h-8 text-xs w-[195px]">
                          {FINE_STAGES.map((s) => <option key={s.etapa} value={s.etapa}>{s.nome}</option>)}
                        </Select>
                      </td>
                      <td className="r whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          {f.requer_conferencia_humana && <Button size="sm" variant="secondary" onClick={() => advance.mutate({ id: f.id, condutor_confirmado: true, etapa: 4 })}>Confirmar</Button>}
                          {!f.transaction_pagar_id && <Button size="sm" onClick={() => advance.mutate({ id: f.id, lancar_financeiro: true, etapa: 10 })}>Lançar Fin.</Button>}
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
      {open && <NewFineModal vehicles={vehicles} onClose={() => { setOpen(false); finesQ.refetch(); }} />}
    </div>
  );
}

function NewFineModal({ vehicles, onClose }) {
  const [f, setF] = useState({ vehicle_id: vehicles[0]?.id || '', auto_infracao: '', orgao_autuador: 'CET-SP', descricao: 'Excesso de velocidade até 20%', data_infracao: new Date().toISOString().slice(0, 16), valor: 130.16, local: '' });
  const save = useBizMutation(() => rentApi('/fines', { method: 'POST', body: f }), { success: 'Multa cadastrada com cruzamento automático!', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Registrar Auto de Infração" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar multa</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Veículo"><Select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.modelo}</option>)}</Select></Field>
        <Field label="Auto de infração *"><Input value={f.auto_infracao} onChange={(e) => setF({ ...f, auto_infracao: e.target.value })} placeholder="AIT-2026-999" /></Field>
        <Field label="Órgão autuador"><Input value={f.orgao_autuador} onChange={(e) => setF({ ...f, orgao_autuador: e.target.value })} /></Field>
        <Field label="Data e hora da infração"><Input type="datetime-local" value={f.data_infracao} onChange={(e) => setF({ ...f, data_infracao: e.target.value })} /></Field>
        <Field label="Valor (R$)"><Input type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: Number(e.target.value) })} /></Field>
        <Field label="Local"><Input value={f.local} onChange={(e) => setF({ ...f, local: e.target.value })} /></Field>
        <Field label="Descrição *" className="sm:col-span-2"><Textarea rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function ClaimsPage() {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const claimsQ = useBizQuery('/rent/claims', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const postFin = useBizMutation((id) => rentApi(`/claims/${id}/post-finance`, { method: 'POST' }), { success: 'Custos/indenizações integrados ao financeiro!', onSuccess: () => claimsQ.refetch() });

  const claims = claimsQ.data?.items || (Array.isArray(claimsQ.data) ? claimsQ.data : []);
  const pagination = claimsQ.data?.pagination;
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Gestão de Sinistros" subtitle="Acidentes, colisões, roubo/furto, seguradoras, franquias, alocação de veículos substitutos e ressarcimentos." actions={<Button icon={Plus} onClick={() => setOpen(true)}>Registrar sinistro</Button>} />
      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar código, placa, BO ou seguradora…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            {['ABERTO', 'EM_ANALISE', 'EM_REGULACAO', 'EM_REPARO', 'INDENIZADO', 'ENCERRADO'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
          </Select>
        </div>
      </Panel>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {claimsQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Código / Tipo</th><th>Veículo / Substituto</th><th>Data / BO</th><th className="r">Franquia</th><th className="r">Prejuízo</th><th className="r">Ressarcimento</th><th>Status</th><th className="r">Ações</th></tr></thead>
                <tbody>
                  {claims.map((c) => (
                    <tr key={c.id}>
                      <td><b className="num">{c.codigo}</b><div className="text-xs text-[var(--muted)]">{tStatus(c.tipo)}</div></td>
                      <td><b className="num">{c.vehicle?.placa}</b>{c.substituteVehicle && <div className="text-xs text-[var(--in)]">Subst.: {c.substituteVehicle.placa}</div>}</td>
                      <td><span className="num text-xs">{date(c.data_ocorrencia)}</span><div className="text-xs text-[var(--muted)]">{c.boletim_ocorrencia || 'Sem BO'}</div></td>
                      <td className="r num">{money(c.valor_franquia)}</td>
                      <td className="r num">{money(c.valor_prejuizo)}</td>
                      <td className="r num">{money(Number(c.valor_indenizacao) + Number(c.valor_ressarcimento))}</td>
                      <td><StatusPill status={c.status} /></td>
                      <td className="r whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditing(c)}>Atualizar</Button>
                          {!c.transaction_custo_id && <Button size="sm" variant="secondary" onClick={() => postFin.mutate(c.id)}>Lançar Fin.</Button>}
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
      {open && <NewClaimModal vehicles={vehicles} onClose={() => { setOpen(false); claimsQ.refetch(); }} />}
      {editing && <EditClaimModal claim={editing} vehicles={vehicles} onClose={() => { setEditing(null); claimsQ.refetch(); }} />}
    </div>
  );
}

function NewClaimModal({ vehicles, onClose }) {
  const [f, setF] = useState({ vehicle_id: vehicles[0]?.id || '', tipo: 'COLISAO', data_ocorrencia: new Date().toISOString().slice(0, 10), boletim_ocorrencia: '', valor_franquia: 2500, valor_prejuizo: 4000, descricao: '' });
  const save = useBizMutation(() => rentApi('/claims', { method: 'POST', body: f }), { success: 'Sinistro registrado!', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Registrar Sinistro" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={ShieldAlert} loading={save.isPending} onClick={() => save.mutate()}>Registrar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Veículo"><Select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.modelo}</option>)}</Select></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>{['ACIDENTE', 'COLISAO', 'ROUBO', 'FURTO', 'DANOS_TERCEIROS', 'OUTRO'].map((t) => <option key={t} value={t}>{tStatus(t)}</option>)}</Select></Field>
        <Field label="Data"><Input type="date" value={f.data_ocorrencia} onChange={(e) => setF({ ...f, data_ocorrencia: e.target.value })} /></Field>
        <Field label="Boletim de ocorrência"><Input value={f.boletim_ocorrencia} onChange={(e) => setF({ ...f, boletim_ocorrencia: e.target.value })} /></Field>
        <Field label="Franquia (R$)"><Input type="number" value={f.valor_franquia} onChange={(e) => setF({ ...f, valor_franquia: Number(e.target.value) })} /></Field>
        <Field label="Prejuízo estimado (R$)"><Input type="number" value={f.valor_prejuizo} onChange={(e) => setF({ ...f, valor_prejuizo: Number(e.target.value) })} /></Field>
        <Field label="Descrição" className="sm:col-span-2"><Textarea rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function EditClaimModal({ claim, vehicles, onClose }) {
  const [f, setF] = useState({
    status: claim.status || 'ABERTO',
    boletim_ocorrencia: claim.boletim_ocorrencia || '',
    seguradora: claim.seguradora || '',
    apolice: claim.apolice || '',
    substitute_vehicle_id: claim.substitute_vehicle_id || '',
    valor_franquia: Number(claim.valor_franquia || 0),
    valor_prejuizo: Number(claim.valor_prejuizo || 0),
    valor_indenizacao: Number(claim.valor_indenizacao || 0),
    valor_ressarcimento: Number(claim.valor_ressarcimento || 0),
    descricao: claim.descricao || '',
  });
  const save = useBizMutation(() => rentApi(`/claims/${claim.id}`, { method: 'PUT', body: f }), {
    success: `Sinistro ${claim.codigo} atualizado!`,
    onSuccess: onClose,
  });

  return (
    <Modal open onClose={onClose} width={720} title={`Atualizar Sinistro — ${claim.codigo}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar alterações</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Status do sinistro">
          <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            {['ABERTO', 'EM_ANALISE', 'EM_REGULACAO', 'EM_REPARO', 'INDENIZADO', 'ENCERRADO'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
          </Select>
        </Field>
        <Field label="Veículo substituto alocado">
          <Select value={f.substitute_vehicle_id} onChange={(e) => setF({ ...f, substitute_vehicle_id: e.target.value })}>
            <option value="">Sem veículo substituto</option>
            {vehicles.filter((v) => v.id !== claim.vehicle_id).map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.modelo} ({tStatus(v.status)})</option>)}
          </Select>
        </Field>
        <Field label="Boletim de Ocorrência"><Input value={f.boletim_ocorrencia} onChange={(e) => setF({ ...f, boletim_ocorrencia: e.target.value })} /></Field>
        <Field label="Seguradora / Apólice"><Input value={f.seguradora} onChange={(e) => setF({ ...f, seguradora: e.target.value })} /></Field>
        <Field label="Franquia (R$)"><Input type="number" value={f.valor_franquia} onChange={(e) => setF({ ...f, valor_franquia: Number(e.target.value) })} /></Field>
        <Field label="Prejuízo (R$)"><Input type="number" value={f.valor_prejuizo} onChange={(e) => setF({ ...f, valor_prejuizo: Number(e.target.value) })} /></Field>
        <Field label="Indenização seguradora (R$)"><Input type="number" value={f.valor_indenizacao} onChange={(e) => setF({ ...f, valor_indenizacao: Number(e.target.value) })} /></Field>
        <Field label="Ressarcimento de terceiro/cliente (R$)"><Input type="number" value={f.valor_ressarcimento} onChange={(e) => setF({ ...f, valor_ressarcimento: Number(e.target.value) })} /></Field>
        <Field label="Observações / descrição" className="sm:col-span-2"><Textarea rows={2} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
