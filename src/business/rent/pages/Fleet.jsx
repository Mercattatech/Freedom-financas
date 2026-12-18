import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Upload, Gauge, RefreshCw, Fuel, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, VEHICLE_STATUS_LABELS, VehicleStatusBadge, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, SearchInput, Tabs, Loading, StatusPill, useDebounced } from '../../components/ui';
import { money, date } from '../../format';

export default function Fleet() {
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState(sp.get('status') || '');
  const [branchFilter, setBranchFilter] = useState(sp.get('branch_id') || '');
  const [categoryFilter, setCategoryFilter] = useState(sp.get('category_id') || '');
  const [sort, setSort] = useState('modelo');
  const [dir, setDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [editing, setEditing] = useState(sp.get('novo') === '1' ? {} : null);
  const [dossierId, setDossierId] = useState(null);
  const [kmModal, setKmModal] = useState(null);
  const [statusModal, setStatusModal] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const next = {};
    if (statusFilter) next.status = statusFilter;
    if (branchFilter) next.branch_id = branchFilter;
    if (categoryFilter) next.category_id = categoryFilter;
    if (dq) next.q = dq;
    setSp(next, { replace: true });
  }, [statusFilter, branchFilter, categoryFilter, dq, setSp]);

  const vehiclesQ = useBizQuery('/rent/vehicles', {
    q: dq,
    status: statusFilter,
    branch_id: branchFilter,
    category_id: categoryFilter,
    sort,
    dir,
    page,
    limit,
    paginated: '1',
  });
  const branchesQ = useBizQuery('/rent/branches');
  const catsQ = useBizQuery('/rent/categories');

  const branches = branchesQ.data || [];
  const cats = catsQ.data || [];
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);
  const pagination = vehiclesQ.data?.pagination;

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Gestão da Frota"
        subtitle="Cadastro completo de identificação, operação, patrimônio, status com transições auditadas e controle rigoroso de quilometragem."
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Upload} onClick={() => setImportOpen(true)}>Importar planilha (CSV)</Button>
            <Button icon={Plus} onClick={() => setEditing({})}>Novo veículo</Button>
          </div>
        )}
      />

      <Panel>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SearchInput value={q} onChange={(val) => { setQ(val); setPage(1); }} placeholder="Buscar placa, modelo, chassi, RENAVAM…" />
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todos os status (17 estados)</option>
            {Object.entries(VEHICLE_STATUS_LABELS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </Select>
          <Select value={branchFilter} onChange={(e) => { setBranchFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as filiais</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </Select>
          <Select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as categorias</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
          <Select value={`${sort}:${dir}`} onChange={(e) => { const [s, d] = e.target.value.split(':'); setSort(s); setDir(d); setPage(1); }}>
            <option value="modelo:asc">Ordenar: Modelo (A–Z)</option>
            <option value="placa:asc">Ordenar: Placa (A–Z)</option>
            <option value="km_atual:desc">Ordenar: Maior KM</option>
            <option value="valor_aquisicao:desc">Ordenar: Maior Valor</option>
            <option value="status:asc">Ordenar: Status</option>
          </Select>
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {vehiclesQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Cód. / Placa</th>
                    <th>Veículo</th>
                    <th>Categoria / Filial</th>
                    <th>Aquisição</th>
                    <th className="r">KM Atual</th>
                    <th>Status</th>
                    <th className="r">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {vehicles.length === 0 ? (
                    <tr><td colSpan={7} className="text-center text-sm text-[var(--muted)] py-10">Nenhum veículo encontrado com os filtros atuais.</td></tr>
                  ) : vehicles.map((v) => (
                    <tr key={v.id}>
                      <td>
                        <button type="button" onClick={() => setDossierId(v.id)} className="text-left hover:underline">
                          <b className="num text-[var(--result)]">{v.placa}</b>
                          <div className="text-xs text-[var(--muted)]">{v.codigo_interno || '—'}</div>
                        </button>
                      </td>
                      <td>
                        <b>{v.marca} {v.modelo}</b> {v.versao || ''}
                        <div className="text-xs text-[var(--muted)]">{v.ano_modelo || '—'} · {v.cor || '—'} · {v.combustivel}</div>
                      </td>
                      <td>
                        <span>{v.category?.nome || '—'}</span>
                        <div className="text-xs text-[var(--muted)]">{v.branch?.nome || '—'}</div>
                      </td>
                      <td>
                        <span className="text-xs font-semibold">{tStatus(v.modalidade_aquisicao)}</span>
                        <div className="text-xs text-[var(--muted)] num">{money(v.valor_aquisicao)}</div>
                      </td>
                      <td className="r num font-bold whitespace-nowrap">{Number(v.km_atual).toLocaleString('pt-BR')} km</td>
                      <td><VehicleStatusBadge status={v.status} /></td>
                      <td className="r">
                        <div className="inline-flex gap-1.5">
                          <Button size="sm" variant="secondary" icon={Gauge} onClick={() => setKmModal(v)}>KM</Button>
                          <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => setStatusModal(v)}>Status</Button>
                          <Button size="sm" variant="secondary" onClick={() => setDossierId(v.id)}>Ficha</Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              pagination={pagination}
              onPageChange={setPage}
              onLimitChange={(n) => { setLimit(n); setPage(1); }}
            />
          </>
        )}
      </section>

      {editing && <VehicleFormModal initial={editing} branches={branches} cats={cats} onClose={() => setEditing(null)} />}
      {dossierId && <VehicleDossierModal vehicleId={dossierId} onClose={() => setDossierId(null)} onEdit={(v) => { setDossierId(null); setEditing(v); }} />}
      {kmModal && <MileageModal vehicle={kmModal} onClose={() => setKmModal(null)} />}
      {statusModal && <StatusModal vehicle={statusModal} branches={branches} onClose={() => setStatusModal(null)} />}
      {importOpen && <ImportModal onClose={() => { setImportOpen(false); vehiclesQ.refetch(); }} />}
    </div>
  );
}

function VehicleFormModal({ initial, branches, cats, onClose }) {
  const isNew = !initial.id;
  const [f, setF] = useState({
    codigo_interno: initial.codigo_interno || '',
    placa: initial.placa || '',
    renavam: initial.renavam || '',
    chassi: initial.chassi || '',
    marca: initial.marca || '',
    modelo: initial.modelo || '',
    versao: initial.versao || '',
    ano_fabricacao: initial.ano_fabricacao || 2025,
    ano_modelo: initial.ano_modelo || 2025,
    cor: initial.cor || '',
    combustivel: initial.combustivel || 'FLEX',
    cambio: initial.cambio || 'AUTOMATICO',
    capacidade_passageiros: initial.capacidade_passageiros || 5,
    km_atual: initial.km_atual || 0,
    branch_id: initial.branch_id || branches[0]?.id || '',
    category_id: initial.category_id || cats[0]?.id || '',
    patio: initial.patio || '',
    modalidade_aquisicao: initial.modalidade_aquisicao || 'PROPRIO',
    proprietario_nome: initial.proprietario_nome || '',
    valor_aquisicao: initial.valor_aquisicao || '',
    valor_residual: initial.valor_residual || '',
    valor_mercado: initial.valor_mercado || '',
    fipe_codigo: initial.fipe_codigo || '',
    fipe_valor: initial.fipe_valor || '',
    depreciacao_mensal: initial.depreciacao_mensal || '',
  });
  const save = useBizMutation(
    (body) => (isNew ? rentApi('/vehicles', { method: 'POST', body }) : rentApi(`/vehicles/${initial.id}`, { method: 'PUT', body })),
    { success: isNew ? 'Veículo cadastrado na frota' : 'Veículo atualizado', onSuccess: onClose },
  );
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal
      open
      onClose={onClose}
      width={760}
      title={isNew ? 'Cadastrar Veículo' : `Editar ${initial.placa}`}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button loading={save.isPending} onClick={() => save.mutate(f)}>Salvar veículo</Button>
        </>
      )}
    >
      <div className="grid sm:grid-cols-3 gap-3">
        <Field label="Código interno"><Input value={f.codigo_interno} onChange={set('codigo_interno')} placeholder="MD-031" /></Field>
        <Field label="Placa *"><Input required value={f.placa} onChange={set('placa')} placeholder="ABC1D23" /></Field>
        <Field label="RENAVAM"><Input value={f.renavam} onChange={set('renavam')} /></Field>
        <Field label="Chassi"><Input value={f.chassi} onChange={set('chassi')} /></Field>
        <Field label="Marca *"><Input required value={f.marca} onChange={set('marca')} /></Field>
        <Field label="Modelo *"><Input required value={f.modelo} onChange={set('modelo')} /></Field>
        <Field label="Versão"><Input value={f.versao} onChange={set('versao')} /></Field>
        <Field label="Ano fab."><Input type="number" value={f.ano_fabricacao} onChange={set('ano_fabricacao')} /></Field>
        <Field label="Ano modelo"><Input type="number" value={f.ano_modelo} onChange={set('ano_modelo')} /></Field>
        <Field label="Cor"><Input value={f.cor} onChange={set('cor')} /></Field>
        <Field label="Combustível">
          <Select value={f.combustivel} onChange={set('combustivel')}>
            {['FLEX', 'GASOLINA', 'ETANOL', 'DIESEL', 'ELETRICO', 'HIBRIDO'].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="Câmbio">
          <Select value={f.cambio} onChange={set('cambio')}>
            {['AUTOMATICO', 'MANUAL', 'CVT'].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <Field label="Filial">
          <Select value={f.branch_id} onChange={set('branch_id')}>
            <option value="">Sem filial</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </Select>
        </Field>
        <Field label="Categoria">
          <Select value={f.category_id} onChange={set('category_id')}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
        </Field>
        <Field label="KM inicial"><Input type="number" value={f.km_atual} onChange={set('km_atual')} disabled={!isNew} /></Field>
        <Field label="Aquisição">
          <Select value={f.modalidade_aquisicao} onChange={set('modalidade_aquisicao')}>
            <option value="PROPRIO">Próprio</option>
            <option value="FINANCIADO">Financiado</option>
            <option value="ARRENDADO">Arrendado</option>
            <option value="TERCEIRO">Terceiros</option>
          </Select>
        </Field>
        <Field label="Valor aquisição (R$)"><Input type="number" value={f.valor_aquisicao} onChange={set('valor_aquisicao')} /></Field>
        <Field label="Valor FIPE (R$)"><Input type="number" value={f.fipe_valor} onChange={set('fipe_valor')} /></Field>
        <Field label="Valor residual (R$)"><Input type="number" value={f.valor_residual} onChange={set('valor_residual')} /></Field>
        <Field label="Depreciação mensal (R$)"><Input type="number" value={f.depreciacao_mensal} onChange={set('depreciacao_mensal')} /></Field>
        <Field label="Proprietário"><Input value={f.proprietario_nome} onChange={set('proprietario_nome')} /></Field>
      </div>
    </Modal>
  );
}

function VehicleDossierModal({ vehicleId, onClose, onEdit }) {
  const [tab, setTab] = useState('geral');
  const q = useBizQuery(`/rent/vehicles/${vehicleId}`);
  const [fuelForm, setFuelForm] = useState({ tipo: 'ABASTECIMENTO', km: '', litros_kwh: '', valor: '', fornecedor: '' });
  const addFuel = useBizMutation((body) => rentApi('/fuel-tolls', { method: 'POST', body: { ...body, vehicle_id: vehicleId, lancar_financeiro: true } }), {
    success: 'Abastecimento/pedágio registrado',
    onSuccess: () => { setFuelForm({ tipo: 'ABASTECIMENTO', km: '', litros_kwh: '', valor: '', fornecedor: '' }); q.refetch(); },
  });

  if (q.isLoading) return <Modal open onClose={onClose} width={860} title="Carregando ficha…"><Loading /></Modal>;
  const v = q.data;
  const rf = v.resumo_financeiro || {};
  return (
    <Modal
      open
      onClose={onClose}
      width={920}
      title={`${v.placa} — ${v.marca} ${v.modelo} ${v.versao || ''}`}
      description={`Código ${v.codigo_interno || '—'} · Filial ${v.branch?.nome || '—'} · ${Number(v.km_atual).toLocaleString('pt-BR')} km`}
      footer={(
        <>
          <Button variant="secondary" onClick={() => onEdit(v)}>Editar cadastro</Button>
          <Button onClick={onClose}>Fechar</Button>
        </>
      )}
    >
      <Tabs
        tabs={[
          ['geral', 'Identificação & Patrimônio'],
          ['km', `Quilometragem (${v.mileage_logs?.length || 0})`],
          ['status', `Movimentações (${v.status_logs?.length || 0})`],
          ['locacoes', `Locações (${v.rentals?.length || 0})`],
          ['manutencao', `Oficina & Docs (${(v.work_orders?.length || 0) + (v.documents?.length || 0)})`],
          ['abastecimento', `Combustível & Pedágios (${v.fuel_tolls?.length || 0})`],
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'geral' && (
        <div className="grid sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl border border-[var(--line)] p-4 space-y-1.5">
            <h4 className="font-bold mb-2">Identificação & Operação</h4>
            <p><b>Status:</b> <VehicleStatusBadge status={v.status} /></p>
            <p><b>RENAVAM:</b> {v.renavam || '—'} · <b>Chassi:</b> {v.chassi || '—'}</p>
            <p><b>Ano Fab/Mod:</b> {v.ano_fabricacao}/{v.ano_modelo} · <b>Cor:</b> {v.cor}</p>
            <p><b>Combustível / Câmbio:</b> {v.combustivel} / {v.cambio}</p>
            <p><b>Pátio / Localização:</b> {v.patio || v.localizacao || '—'}</p>
            <p><b>Dias produtivos realizados:</b> {rf.dias_produtivos ?? 0}d · <b>Ocupação:</b> {Number(rf.taxa_ocupacao || 0).toFixed(1)}%</p>
          </div>
          <div className="rounded-xl border border-[var(--line)] p-4 space-y-1.5">
            <h4 className="font-bold mb-2">Patrimônio & Resumo Financeiro</h4>
            <p><b>Modalidade:</b> {tStatus(v.modalidade_aquisicao)} ({v.proprietario_nome || 'Próprio'})</p>
            <p><b>Aquisição:</b> {money(v.valor_aquisicao)} · <b>FIPE:</b> {money(v.fipe_valor)} ({v.fipe_codigo || '—'})</p>
            <p><b>Receita operacional:</b> <span className="text-[var(--in)] font-bold">{money(rf.receita_total)}</span></p>
            <p><b>Despesas efetivas:</b> <span className="text-[var(--out)] font-bold">{money(rf.despesa_total)}</span></p>
            <p><b>Resultado operacional:</b> <b>{money(rf.resultado)}</b></p>
            <p><b>Depreciação mensal / acumulada:</b> {money(rf.depreciacao_mensal)} / {money(rf.depreciacao_acumulada)}</p>
            <p><b>Resultado patrimonial acumulado:</b> <b>{money(rf.resultado_patrimonial)}</b></p>
            <p><b>Custo/km na janela:</b> {rf.custo_por_km != null ? money(rf.custo_por_km) : 'Indisponível'} <span className="text-xs text-[var(--muted)]">({tStatus(rf.km_periodo_status)})</span></p>
          </div>
        </div>
      )}

      {tab === 'km' && (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Data</th><th>Origem</th><th className="r">KM Anterior</th><th className="r">KM Novo</th><th>Responsável</th><th>Obs.</th></tr></thead>
            <tbody>
              {(v.mileage_logs || []).map((l) => (
                <tr key={l.id}>
                  <td className="num">{new Date(l.data_registro).toLocaleString('pt-BR')}</td>
                  <td>{tStatus(l.origem)}{l.correcao_autorizada && <span className="ml-1 text-xs text-[var(--warn)] font-bold">(Correção)</span>}</td>
                  <td className="r num">{l.km_anterior.toLocaleString('pt-BR')}</td>
                  <td className="r num font-bold">{l.km_novo.toLocaleString('pt-BR')}</td>
                  <td className="text-xs">{l.user_email || '—'}</td>
                  <td className="text-xs">{l.justificativa || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'status' && (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Data</th><th>De</th><th>Para</th><th>Motivo</th><th>Responsável</th></tr></thead>
            <tbody>
              {(v.status_logs || []).map((l) => (
                <tr key={l.id}>
                  <td className="num">{new Date(l.created_date).toLocaleString('pt-BR')}</td>
                  <td>{l.status_anterior ? tStatus(l.status_anterior) : '—'}</td>
                  <td><VehicleStatusBadge status={l.status_novo} /></td>
                  <td className="text-xs">{l.motivo}</td>
                  <td className="text-xs">{l.user_email || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'locacoes' && (
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Contrato</th><th>Cliente</th><th>Modalidade</th><th>Período</th><th className="r">Valor</th><th>Status</th></tr></thead>
            <tbody>
              {(v.rentals || []).map((r) => (
                <tr key={r.id}>
                  <td className="font-bold num">{r.codigo}</td>
                  <td>{r.client?.nome}</td>
                  <td>{tStatus(r.modalidade)}</td>
                  <td className="num">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</td>
                  <td className="r num">{money(r.valor_total_previsto)}</td>
                  <td><StatusPill status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'manutencao' && (
        <div className="space-y-4">
          <h4 className="font-bold text-sm">Ordens de Serviço</h4>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>OS</th><th>Tipo</th><th>Problema</th><th>Status</th><th className="r">Total</th></tr></thead>
              <tbody>
                {(v.work_orders || []).map((w) => (
                  <tr key={w.id}><td className="num font-bold">#{w.numero}</td><td>{w.tipo}</td><td>{w.descricao_problema}</td><td><StatusPill status={w.status} /></td><td className="r num">{money(w.custo_total)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h4 className="font-bold text-sm">Documentos Veiculares</h4>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Tipo</th><th>Número</th><th>Vencimento</th><th>Status</th><th className="r">Valor</th></tr></thead>
              <tbody>
                {(v.documents || []).map((doc) => (
                  <tr key={doc.id}><td>{doc.tipo}</td><td className="num">{doc.numero || '—'}</td><td className="num">{date(doc.vencimento)}</td><td><StatusPill status={doc.status} /></td><td className="r num">{money(doc.valor)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'abastecimento' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-5 gap-2 items-end bg-[var(--paper)] p-3 rounded-xl">
            <Field label="Tipo">
              <Select value={fuelForm.tipo} onChange={(e) => setFuelForm({ ...fuelForm, tipo: e.target.value })}>
                <option value="ABASTECIMENTO">Abastecimento</option>
                <option value="RECARGA_ELETRICA">Recarga Elétrica</option>
                <option value="PEDAGIO">Pedágio / Tag</option>
                <option value="ESTACIONAMENTO">Estacionamento</option>
              </Select>
            </Field>
            <Field label="KM"><Input type="number" value={fuelForm.km} onChange={(e) => setFuelForm({ ...fuelForm, km: e.target.value })} /></Field>
            <Field label="Litros / kWh"><Input type="number" step="0.1" value={fuelForm.litros_kwh} onChange={(e) => setFuelForm({ ...fuelForm, litros_kwh: e.target.value })} /></Field>
            <Field label="Valor (R$)"><Input type="number" step="0.01" value={fuelForm.valor} onChange={(e) => setFuelForm({ ...fuelForm, valor: e.target.value })} /></Field>
            <Button icon={Fuel} loading={addFuel.isPending} onClick={() => addFuel.mutate(fuelForm)}>Lançar</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Data</th><th>Tipo</th><th className="r">KM</th><th className="r">Qtd</th><th className="r">Valor</th><th>Local/Fornecedor</th></tr></thead>
              <tbody>
                {(v.fuel_tolls || []).map((ft) => (
                  <tr key={ft.id}><td className="num">{date(ft.data)}</td><td>{tStatus(ft.tipo)}</td><td className="r num">{ft.km || '—'}</td><td className="r num">{ft.litros_kwh || '—'}</td><td className="r num">{money(ft.valor)}</td><td>{ft.fornecedor || ft.local || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

function MileageModal({ vehicle, onClose }) {
  const [km, setKm] = useState(vehicle.km_atual);
  const [origem, setOrigem] = useState('MANUAL');
  const [corr, setCorr] = useState(false);
  const [just, setJust] = useState('');
  const save = useBizMutation(
    () => rentApi(`/vehicles/${vehicle.id}/mileage`, {
      method: 'POST',
      body: { km_novo: Number(km), origem, correcao_autorizada: corr, justificativa: just },
    }),
    { success: 'Quilometragem registrada e auditada', onSuccess: onClose },
  );
  return (
    <Modal open onClose={onClose} title={`Atualizar KM — ${vehicle.placa}`} description={`Hodômetro atual: ${vehicle.km_atual.toLocaleString('pt-BR')} km`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Registrar KM</Button></>}>
      <div className="space-y-3">
        <Field label="Nova quilometragem"><Input type="number" value={km} onChange={(e) => setKm(e.target.value)} /></Field>
        <Field label="Origem da informação">
          <Select value={origem} onChange={(e) => setOrigem(e.target.value)}>
            {['MANUAL', 'ENTREGA', 'DEVOLUCAO', 'LOCACAO', 'ABASTECIMENTO', 'OFICINA_ENTRADA', 'OFICINA_SAIDA', 'VISTORIA', 'TRANSFERENCIA', 'MANUTENCAO', 'TELEMETRIA', 'CORRECAO'].map((o) => <option key={o} value={o}>{tStatus(o)}</option>)}
          </Select>
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={corr} onChange={(e) => setCorr(e.target.checked)} />
          Correção regressiva autorizada (auditada)
        </label>
        {corr && <Field label="Justificativa obrigatória"><Textarea value={just} onChange={(e) => setJust(e.target.value)} rows={2} /></Field>}
      </div>
    </Modal>
  );
}

function StatusModal({ vehicle, branches, onClose }) {
  const [statusNovo, setStatusNovo] = useState(vehicle.status);
  const [motivo, setMotivo] = useState('');
  const [branchId, setBranchId] = useState(vehicle.branch_id || '');
  const save = useBizMutation(
    () => rentApi(`/vehicles/${vehicle.id}/status`, { method: 'POST', body: { status_novo: statusNovo, motivo, branch_id: branchId || null } }),
    { success: 'Status operacional atualizado', onSuccess: onClose },
  );
  return (
    <Modal open onClose={onClose} title={`Status operacional — ${vehicle.placa}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Confirmar transição</Button></>}>
      <div className="space-y-3">
        <Field label="Novo status">
          <Select value={statusNovo} onChange={(e) => setStatusNovo(e.target.value)}>
            {Object.entries(VEHICLE_STATUS_LABELS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </Select>
        </Field>
        <Field label="Filial / Unidade">
          <Select value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
          </Select>
        </Field>
        <Field label="Motivo da movimentação"><Input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: Liberado após higienização" /></Field>
      </div>
    </Modal>
  );
}

const CSV_TEMPLATE = 'placa,marca,modelo,versao,ano_modelo,km_atual,chassi,renavam,filial,categoria,valor_aquisicao\nFRD1A23,Fiat,Mobi,Like 1.0,2025,1200,9BD341A8XSY100001,01234567891,Matriz São Paulo — Paulista,Econômico Hatch,69900';

function ImportModal({ onClose }) {
  const [csv, setCsv] = useState(CSV_TEMPLATE);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);

  const runPreview = useBizMutation(
    () => rentApi('/vehicles/import/preview', { method: 'POST', body: { csv } }),
    { onSuccess: (res) => { setPreview(res); setResult(null); } },
  );

  const confirmImport = useBizMutation(
    () => {
      const validRows = (preview?.linhas || []).filter((l) => l.status === 'VALIDO').map((l) => l.dados);
      return rentApi('/vehicles/import', { method: 'POST', body: { rows: validRows } });
    },
    {
      onSuccess: (res) => {
        setResult(res);
        toast.success(`Importados: ${res.importados} · Rejeitados/duplicados: ${(res.duplicados_ignorados || 0) + (res.erros || 0)}`);
      },
    },
  );

  const downloadTemplate = () => {
    const blob = new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modelo-frota-freedom-rent.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsv(String(reader.result || ''));
      setPreview(null);
      setResult(null);
    };
    reader.readAsText(file, 'UTF-8');
  };

  return (
    <Modal
      open
      onClose={onClose}
      width={820}
      title="Importar Frota por Planilha (CSV)"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{result ? 'Concluir' : 'Cancelar'}</Button>
          {!preview ? (
            <Button loading={runPreview.isPending} onClick={() => runPreview.mutate()}>Validar prévia</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setPreview(null)}>Editar planilha</Button>
              <Button
                disabled={!preview.resumo?.validos || !!result}
                loading={confirmImport.isPending}
                onClick={() => confirmImport.mutate()}
              >
                Confirmar importação ({preview.resumo?.validos || 0} válidos)
              </Button>
            </>
          )}
        </>
      )}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--paper)] p-3 rounded-xl border border-[var(--line)]">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" icon={Download} onClick={downloadTemplate}>Baixar modelo CSV</Button>
            <label className="inline-flex items-center gap-2 px-3 h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold cursor-pointer hover:bg-[var(--paper)]">
              <Upload className="w-3.5 h-3.5" /> Selecionar arquivo .csv
              <input type="file" accept=".csv,text/csv" className="hidden" onChange={handleFile} />
            </label>
          </div>
          <span className="text-xs text-[var(--muted)]">Valida placa, chassi e RENAVAM antes de gravar</span>
        </div>

        {!preview ? (
          <div>
            <p className="text-xs text-[var(--muted)] mb-1.5">Você pode selecionar um arquivo `.csv` ou colar os dados abaixo separados por vírgula ou ponto e vírgula:</p>
            <Textarea rows={7} value={csv} onChange={(e) => setCsv(e.target.value)} className="font-mono text-xs" />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-lg border border-[var(--line)] p-2.5"><span>Total linhas</span><b className="block text-base num">{preview.resumo.total}</b></div>
              <div className="rounded-lg border border-emerald-500/30 bg-[var(--in-soft)]/30 p-2.5"><span>Válidos</span><b className="block text-base num text-[var(--in)]">{preview.resumo.validos}</b></div>
              <div className="rounded-lg border border-amber-500/30 bg-[var(--warn-soft)]/30 p-2.5"><span>Duplicados</span><b className="block text-base num text-[var(--warn)]">{preview.resumo.duplicados}</b></div>
              <div className="rounded-lg border border-rose-500/30 bg-[var(--bad-soft)]/30 p-2.5"><span>Com erro</span><b className="block text-base num text-[var(--bad)]">{preview.resumo.erros}</b></div>
            </div>

            <div className="overflow-x-auto max-h-64 rounded-xl border border-[var(--line)]">
              <table className="tbl">
                <thead><tr><th>Linha</th><th>Placa</th><th>Veículo</th><th>Filial / Categoria</th><th>Situação</th><th>Diagnóstico</th></tr></thead>
                <tbody>
                  {preview.linhas.map((l) => (
                    <tr key={l.linha}>
                      <td className="num">#{l.linha}</td>
                      <td className="num font-bold">{l.dados.placa || '—'}</td>
                      <td>{l.dados.marca} {l.dados.modelo}</td>
                      <td className="text-xs">{l.dados.filial_resolvida} · {l.dados.categoria_resolvida}</td>
                      <td>
                        <StatusPill
                          status={l.status === 'VALIDO' ? 'ATIVO' : l.status === 'DUPLICADO' ? 'PARCIAL' : 'CANCELADO'}
                          label={l.status === 'VALIDO' ? 'Pronto' : l.status === 'DUPLICADO' ? 'Duplicado' : 'Erro'}
                        />
                      </td>
                      <td className="text-xs text-[var(--bad)]">{l.erros.length ? l.erros.join('; ') : 'OK'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {result && (
          <div className="rounded-xl border border-[var(--in)]/40 bg-[var(--in-soft)]/30 p-3 text-xs space-y-1">
            <p className="font-bold flex items-center gap-1.5 text-[var(--in)]"><CheckCircle2 className="w-4 h-4" /> Importação finalizada</p>
            <p>Importados com sucesso: <b className="num">{result.importados}</b> · Duplicados ignorados: <b className="num">{result.duplicados_ignorados}</b> · Rejeitados por erro: <b className="num">{result.erros}</b></p>
            {(result.detalhes_duplicados?.length > 0 || result.detalhes_erros?.length > 0) && (
              <p className="text-[var(--muted)] flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> Apenas os registros válidos foram adicionados à frota desta empresa.</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
