import React, { useState } from 'react';
import { Plus, Wrench, CheckCircle2, XCircle, Edit2 } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, WORK_ORDER_STAGES, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, Tabs, Loading, StatusPill, SearchInput, useDebounced } from '../../components/ui';
import { money, date } from '../../format';

export function WorkshopPage() {
  const [tab, setTab] = useState('os');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);

  const [newOpen, setNewOpen] = useState(false);
  const [editingWo, setEditingWo] = useState(null);
  const [quoteFor, setQuoteFor] = useState(null);

  const woQ = useBizQuery('/rent/work-orders', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const suppliersQ = useBizQuery('/suppliers');

  const decideQuote = useBizMutation(
    ({ id, quoteIdx, decisao }) => rentApi(`/work-orders/${id}/quotes/${quoteIdx}/decide`, { method: 'POST', body: { decisao } }),
    { success: 'Decisão de orçamento registrada!', onSuccess: () => woQ.refetch() },
  );
  const advanceWo = useBizMutation(
    ({ id, etapa }) => rentApi(`/work-orders/${id}/stage`, { method: 'POST', body: { etapa } }),
    { success: 'Ordem de serviço atualizada!', onSuccess: () => woQ.refetch() },
  );

  const orders = woQ.data?.items || (Array.isArray(woQ.data) ? woQ.data : []);
  const pagination = woQ.data?.pagination;
  const suppliers = suppliersQ.data || [];
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Oficina e Ordens de Serviço (12 Etapas)"
        subtitle="Fluxo completo com múltiplos orçamentos, edição de diagnóstico/peças/NF, aprovação por alçada financeira e integração automática ao contas a pagar."
        actions={<Button icon={Plus} onClick={() => setNewOpen(true)}>Abrir Ordem de Serviço</Button>}
      />

      <Tabs tabs={[['os', `Ordens de Serviço (${pagination?.total ?? orders.length})`], ['oficinas', `Fornecedores & Oficinas (${suppliers.length})`]]} value={tab} onChange={setTab} />

      {tab === 'os' ? (
        <div className="space-y-4 min-w-0">
          <Panel>
            <div className="grid sm:grid-cols-2 gap-3">
              <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar OS por placa, problema, diagnóstico ou NF…" />
              <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                <option value="">Todas as etapas</option>
                {WORK_ORDER_STAGES.map((s) => <option key={s.status} value={s.status}>{s.nome}</option>)}
              </Select>
            </div>
          </Panel>

          {woQ.isLoading ? <Loading /> : (
            <>
              {orders.map((w) => (
                <Panel key={w.id} title={`OS #${w.numero} — ${w.vehicle?.placa} (${w.vehicle?.marca} ${w.vehicle?.modelo})`}>
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 mb-3">
                    <div className="text-sm space-y-1 min-w-0">
                      <p className="font-semibold break-words">{w.descricao_problema}</p>
                      {w.diagnostico && <p className="text-xs text-[var(--ink-2)]"><b>Diagnóstico:</b> {w.diagnostico}</p>}
                      <p className="text-xs text-[var(--muted)]">
                        Tipo: <b>{tStatus(w.tipo)}</b> · Entrada: {date(w.data_entrada)} ({w.km_entrada} km) · Previsão: {date(w.previsao_saida)} · Imobilização: <b>{w.horas_imobilizacao}h</b>
                        {w.nota_fiscal ? ` · NF ${w.nota_fiscal}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="num font-extrabold text-base">{money(w.custo_total)}</span>
                      <Select
                        value={w.etapa}
                        onChange={(e) => advanceWo.mutate({ id: w.id, etapa: Number(e.target.value) })}
                        className="h-8 text-xs w-full sm:w-[210px]"
                      >
                        {WORK_ORDER_STAGES.map((s) => <option key={s.etapa} value={s.etapa}>{s.nome}</option>)}
                      </Select>
                      <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditingWo(w)}>Editar OS</Button>
                      <Button size="sm" variant="secondary" onClick={() => setQuoteFor(w)}>+ Orçamento</Button>
                    </div>
                  </div>

                  {Array.isArray(w.orcamentos) && w.orcamentos.length > 0 && (
                    <div className="rounded-xl border border-[var(--line)] overflow-x-auto mt-2">
                      <table className="tbl">
                        <thead><tr><th>Fornecedor / Oficina</th><th className="r">Peças</th><th className="r">Mão de obra</th><th className="r">Total</th><th>Prazo / Garantia</th><th>Status</th><th className="r">Decisão</th></tr></thead>
                        <tbody>
                          {w.orcamentos.map((qItem, idx) => (
                            <tr key={idx}>
                              <td className="font-semibold">{qItem.fornecedor_nome}</td>
                              <td className="r num">{money(qItem.valor_pecas)}</td>
                              <td className="r num">{money(qItem.valor_mao_obra)}</td>
                              <td className="r num font-bold">{money(qItem.valor_total)}</td>
                              <td className="text-xs whitespace-nowrap">{qItem.prazo_dias}d · gar. {qItem.garantia_dias}d</td>
                              <td><StatusPill status={qItem.status} /></td>
                              <td className="r whitespace-nowrap">
                                {qItem.status === 'PENDENTE' && (
                                  <div className="inline-flex gap-1.5">
                                    <Button size="sm" variant="success" icon={CheckCircle2} onClick={() => decideQuote.mutate({ id: w.id, quoteIdx: idx, decisao: 'APROVADO' })}>Aprovar</Button>
                                    <Button size="sm" variant="danger" icon={XCircle} onClick={() => decideQuote.mutate({ id: w.id, quoteIdx: idx, decisao: 'REPROVADO' })}>Reprovar</Button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Panel>
              ))}
              {pagination && (
                <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
                  <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
                </section>
              )}
            </>
          )}
        </div>
      ) : (
        <Panel pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Fornecedor</th><th>Especialidade</th><th>Categoria</th><th>Contato</th></tr></thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}><td className="font-semibold">{s.nome}</td><td>{s.tipo_fornecedor || 'Geral'}</td><td>{s.categoria || '—'}</td><td className="text-xs">{s.telefone || s.email || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {newOpen && <NewWorkOrderModal vehicles={vehicles} suppliers={suppliers} onClose={() => { setNewOpen(false); woQ.refetch(); }} />}
      {editingWo && <EditWorkOrderModal wo={editingWo} suppliers={suppliers} onClose={() => { setEditingWo(null); woQ.refetch(); }} />}
      {quoteFor && <AddQuoteModal wo={quoteFor} suppliers={suppliers} onClose={() => { setQuoteFor(null); woQ.refetch(); }} />}
    </div>
  );
}

function NewWorkOrderModal({ vehicles, suppliers, onClose }) {
  const [f, setF] = useState({ vehicle_id: vehicles[0]?.id || '', supplier_id: suppliers[0]?.id || '', tipo: 'CORRETIVA', descricao_problema: '', custo_pecas: 0, custo_mao_obra: 0, horas_imobilizacao: 12 });
  const save = useBizMutation(() => rentApi('/work-orders', { method: 'POST', body: f }), { success: 'Ordem de serviço aberta!', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Abrir Ordem de Serviço" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={Wrench} loading={save.isPending} onClick={() => save.mutate()}>Abrir OS</Button></>}>
      <div className="space-y-3">
        <Field label="Veículo"><Select value={f.vehicle_id} onChange={(e) => setF({ ...f, vehicle_id: e.target.value })}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.marca} {v.modelo}</option>)}</Select></Field>
        <Field label="Oficina / Fornecedor"><Select value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}><option value="">Definir por orçamento</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</Select></Field>
        <Field label="Tipo"><Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}><option value="PREVENTIVA">Preventiva</option><option value="CORRETIVA">Corretiva</option><option value="SINISTRO">Sinistro</option><option value="PREPARACAO">Preparação</option></Select></Field>
        <Field label="Descrição do problema *"><Textarea rows={3} value={f.descricao_problema} onChange={(e) => setF({ ...f, descricao_problema: e.target.value })} /></Field>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Field label="Peças (R$)"><Input type="number" value={f.custo_pecas} onChange={(e) => setF({ ...f, custo_pecas: Number(e.target.value) })} /></Field>
          <Field label="Mão de obra (R$)"><Input type="number" value={f.custo_mao_obra} onChange={(e) => setF({ ...f, custo_mao_obra: Number(e.target.value) })} /></Field>
          <Field label="Horas paradas"><Input type="number" value={f.horas_imobilizacao} onChange={(e) => setF({ ...f, horas_imobilizacao: Number(e.target.value) })} /></Field>
        </div>
      </div>
    </Modal>
  );
}

function EditWorkOrderModal({ wo, suppliers, onClose }) {
  const [f, setF] = useState({
    supplier_id: wo.supplier_id || '',
    tipo: wo.tipo || 'CORRETIVA',
    descricao_problema: wo.descricao_problema || '',
    diagnostico: wo.diagnostico || '',
    previsao_saida: wo.previsao_saida ? String(wo.previsao_saida).slice(0, 10) : '',
    nota_fiscal: wo.nota_fiscal || '',
    garantia_ate: wo.garantia_ate ? String(wo.garantia_ate).slice(0, 10) : '',
    custo_pecas: Number(wo.custo_pecas || 0),
    custo_mao_obra: Number(wo.custo_mao_obra || 0),
    custo_guincho: Number(wo.custo_guincho || 0),
    custo_substituto: Number(wo.custo_substituto || 0),
    horas_imobilizacao: Number(wo.horas_imobilizacao || 0),
    pecas_texto: Array.isArray(wo.pecas) ? wo.pecas.map((p) => (typeof p === 'string' ? p : p.nome || JSON.stringify(p))).join(', ') : '',
  });

  const save = useBizMutation(
    () => {
      const pecas = f.pecas_texto
        ? f.pecas_texto.split(',').map((s) => s.trim()).filter(Boolean).map((nome) => ({ nome }))
        : [];
      return rentApi(`/work-orders/${wo.id}`, {
        method: 'PUT',
        body: { ...f, pecas },
      });
    },
    { success: `OS #${wo.numero} atualizada!`, onSuccess: onClose },
  );

  return (
    <Modal open onClose={onClose} width={720} title={`Editar OS #${wo.numero} — ${wo.vehicle?.placa}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar alterações</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Oficina / Fornecedor">
          <Select value={f.supplier_id} onChange={(e) => setF({ ...f, supplier_id: e.target.value })}>
            <option value="">Sem fornecedor</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
          </Select>
        </Field>
        <Field label="Tipo">
          <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
            <option value="PREVENTIVA">Preventiva</option>
            <option value="CORRETIVA">Corretiva</option>
            <option value="SINISTRO">Sinistro</option>
            <option value="PREPARACAO">Preparação</option>
          </Select>
        </Field>
        <Field label="Descrição do problema" className="sm:col-span-2"><Textarea rows={2} value={f.descricao_problema} onChange={(e) => setF({ ...f, descricao_problema: e.target.value })} /></Field>
        <Field label="Diagnóstico técnico" className="sm:col-span-2"><Textarea rows={2} value={f.diagnostico} onChange={(e) => setF({ ...f, diagnostico: e.target.value })} placeholder="Laudo do mecânico / diagnóstico detalhado…" /></Field>
        <Field label="Peças utilizadas (separadas por vírgula)" className="sm:col-span-2"><Input value={f.pecas_texto} onChange={(e) => setF({ ...f, pecas_texto: e.target.value })} placeholder="Pastilha de freio, Filtro de óleo" /></Field>
        <Field label="Peças (R$)"><Input type="number" value={f.custo_pecas} onChange={(e) => setF({ ...f, custo_pecas: Number(e.target.value) })} /></Field>
        <Field label="Mão de obra (R$)"><Input type="number" value={f.custo_mao_obra} onChange={(e) => setF({ ...f, custo_mao_obra: Number(e.target.value) })} /></Field>
        <Field label="Guincho (R$)"><Input type="number" value={f.custo_guincho} onChange={(e) => setF({ ...f, custo_guincho: Number(e.target.value) })} /></Field>
        <Field label="Veículo substituto (R$)"><Input type="number" value={f.custo_substituto} onChange={(e) => setF({ ...f, custo_substituto: Number(e.target.value) })} /></Field>
        <Field label="Nota Fiscal"><Input value={f.nota_fiscal} onChange={(e) => setF({ ...f, nota_fiscal: e.target.value })} placeholder="NF-12345" /></Field>
        <Field label="Previsão de saída"><Input type="date" value={f.previsao_saida} onChange={(e) => setF({ ...f, previsao_saida: e.target.value })} /></Field>
        <Field label="Garantia até"><Input type="date" value={f.garantia_ate} onChange={(e) => setF({ ...f, garantia_ate: e.target.value })} /></Field>
        <Field label="Horas de imobilização"><Input type="number" value={f.horas_imobilizacao} onChange={(e) => setF({ ...f, horas_imobilizacao: Number(e.target.value) })} /></Field>
      </div>
    </Modal>
  );
}

function AddQuoteModal({ wo, suppliers, onClose }) {
  const [f, setF] = useState({ supplier_id: suppliers[0]?.id || '', fornecedor_nome: suppliers[0]?.nome || '', valor_pecas: 450, valor_mao_obra: 300, prazo_dias: 2, garantia_dias: 90 });
  const save = useBizMutation(() => rentApi(`/work-orders/${wo.id}/quotes`, { method: 'POST', body: f }), { success: 'Orçamento adicionado à OS!', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title={`Novo Orçamento — OS #${wo.numero}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Adicionar</Button></>}>
      <div className="space-y-3">
        <Field label="Fornecedor"><Select value={f.supplier_id} onChange={(e) => { const s = suppliers.find((x) => x.id === e.target.value); setF({ ...f, supplier_id: e.target.value, fornecedor_nome: s?.nome || f.fornecedor_nome }); }}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Peças (R$)"><Input type="number" value={f.valor_pecas} onChange={(e) => setF({ ...f, valor_pecas: Number(e.target.value) })} /></Field>
          <Field label="Mão de obra (R$)"><Input type="number" value={f.valor_mao_obra} onChange={(e) => setF({ ...f, valor_mao_obra: Number(e.target.value) })} /></Field>
          <Field label="Prazo (dias)"><Input type="number" value={f.prazo_dias} onChange={(e) => setF({ ...f, prazo_dias: Number(e.target.value) })} /></Field>
          <Field label="Garantia (dias)"><Input type="number" value={f.garantia_dias} onChange={(e) => setF({ ...f, garantia_dias: Number(e.target.value) })} /></Field>
        </div>
      </div>
    </Modal>
  );
}

export function MaintenancePage() {
  const [tab, setTab] = useState('due');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const dueQ = useBizQuery('/rent/maintenance/due');
  const plansQ = useBizQuery('/rent/maintenance/plans', { q: dq, page, limit, paginated: '1' });
  const downQ = useBizQuery('/rent/maintenance/downtime');

  const due = dueQ.data || [];
  const plans = plansQ.data?.items || (Array.isArray(plansQ.data) ? plansQ.data : []);
  const plansPagination = plansQ.data?.pagination;
  const down = downQ.data || { resumo: {}, por_veiculo: [], por_oficina: [] };

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Manutenção Preventiva & Custo do Veículo Parado"
        subtitle="Controle por quilometragem e tempo (o que vencer primeiro) e impacto econômico real (efetivo × oportunidade) das imobilizações."
        actions={<Button icon={Plus} onClick={() => setOpen(true)}>Novo plano preventivo</Button>}
      />

      <Tabs tabs={[['due', `Vencimentos & Alertas (${due.length})`], ['downtime', 'Custo do Veículo Parado'], ['planos', `Planos Configurados (${plansPagination?.total ?? plans.length})`]]} value={tab} onChange={setTab} />

      {tab === 'due' && (
        <Panel pad={false}>
          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[var(--line-2)]">
            {due.map((m, idx) => (
              <div key={idx} className="p-4 space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <b className="num text-sm min-w-0 break-words">{m.placa} · {m.veiculo}</b>
                  <StatusPill status={m.situacao} />
                </div>
                <p className="text-xs font-semibold">{m.plano} ({m.item})</p>
                <p className="text-xs text-[var(--muted)]">
                  Critério: {tStatus(m.criterio_acionado)} · KM: {m.km_restante != null ? `${m.km_restante} km` : '—'} · Dias: {m.dias_restantes != null ? `${m.dias_restantes} d` : '—'}
                </p>
              </div>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Veículo</th><th>Plano / Item</th><th>Critério</th><th className="r">KM Restante</th><th className="r">Dias Restantes</th><th>Situação</th></tr></thead>
              <tbody>
                {due.map((m, idx) => (
                  <tr key={idx}>
                    <td><b className="num">{m.placa}</b> · {m.veiculo}</td>
                    <td>{m.plano} <span className="text-xs text-[var(--muted)]">({m.item})</span></td>
                    <td>{tStatus(m.criterio_acionado)}</td>
                    <td className="r num">{m.km_restante != null ? `${m.km_restante} km` : '—'}</td>
                    <td className="r num">{m.dias_restantes != null ? `${m.dias_restantes} d` : '—'}</td>
                    <td><StatusPill status={m.situacao} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {tab === 'downtime' && (
        <div className="space-y-5 min-w-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Panel><span className="text-xs text-[var(--muted)]">Horas imobilizadas</span><p className="num text-xl sm:text-2xl font-extrabold">{down.resumo.total_horas_paradas || 0}h</p></Panel>
            <Panel><span className="text-xs text-[var(--muted)]">Despesa efetiva (OS)</span><p className="num text-lg sm:text-2xl font-extrabold text-[var(--out)]">{money(down.resumo.despesa_efetiva_manutencao)}</p></Panel>
            <Panel><span className="text-xs text-[var(--muted)]">Custo de oportunidade (estimado)</span><p className="num text-lg sm:text-2xl font-extrabold text-[var(--warn)]">{money(down.resumo.custo_oportunidade_estimado)}</p></Panel>
            <Panel><span className="text-xs text-[var(--muted)]">Impacto econômico combinado</span><p className="num text-lg sm:text-2xl font-extrabold text-[var(--bad)]">{money(down.resumo.impacto_economico_total)}</p></Panel>
          </div>
          <div className="grid lg:grid-cols-2 gap-5 min-w-0">
            <Panel title="Impacto por veículo" pad={false}>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Veículo</th><th className="r">OS</th><th className="r">Horas</th><th className="r">Efetivo</th><th className="r">Oportunidade</th></tr></thead>
                  <tbody>
                    {(down.por_veiculo || []).map((v) => (
                      <tr key={v.vehicle_id}><td className="whitespace-nowrap"><b className="num">{v.placa}</b> · {v.veiculo}</td><td className="r num">{v.os_count}</td><td className="r num">{v.horas}h</td><td className="r num">{money(v.custo_efetivo)}</td><td className="r num">{money(v.custo_oportunidade)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel title="Oficinas (custos e atrasos)" pad={false}>
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead><tr><th>Oficina</th><th className="r">OS</th><th className="r">Horas</th><th className="r">Atrasos</th><th className="r">Custo Total</th></tr></thead>
                  <tbody>
                    {(down.por_oficina || []).map((o, i) => (
                      <tr key={i}><td className="font-semibold">{o.oficina}</td><td className="r num">{o.os_count}</td><td className="r num">{o.horas}h</td><td className="r num">{o.atrasos}</td><td className="r num font-bold">{money(o.custo_total)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === 'planos' && (
        <div className="space-y-3 min-w-0">
          <Panel><SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar plano preventivo…" /></Panel>
          <Panel pad={false}>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Plano</th><th>Item</th><th className="r">Intervalo KM</th><th className="r">Intervalo Dias</th><th className="r">Custo Est.</th><th>Bloqueio</th></tr></thead>
                <tbody>
                  {plans.map((p) => (
                    <tr key={p.id}><td className="font-semibold">{p.nome}</td><td>{p.item_manutencao}</td><td className="r num">{p.intervalo_km || '—'}</td><td className="r num">{p.intervalo_dias || '—'}</td><td className="r num">{money(p.custo_estimado)}</td><td>{p.bloquear_se_vencida ? 'Sim' : 'Não'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={plansPagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
          </Panel>
        </div>
      )}

      {open && <NewPlanModal onClose={() => { setOpen(false); plansQ.refetch(); dueQ.refetch(); }} />}
    </div>
  );
}

function NewPlanModal({ onClose }) {
  const [f, setF] = useState({ nome: '', item_manutencao: 'OLEO', intervalo_km: 10000, intervalo_dias: 180, custo_estimado: 650, bloquear_se_vencida: false });
  const save = useBizMutation(() => rentApi('/maintenance/plans', { method: 'POST', body: f }), { success: 'Plano preventivo cadastrado', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title="Novo Plano de Manutenção Preventiva" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Salvar plano</Button></>}>
      <div className="space-y-3">
        <Field label="Nome do plano"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
        <Field label="Item controlado">
          <Select value={f.item_manutencao} onChange={(e) => setF({ ...f, item_manutencao: e.target.value })}>
            {['OLEO', 'FILTROS', 'FREIOS', 'PNEUS', 'CORREIAS', 'SUSPENSAO', 'BATERIA', 'FLUIDOS', 'REVISAO'].map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Intervalo KM"><Input type="number" value={f.intervalo_km} onChange={(e) => setF({ ...f, intervalo_km: Number(e.target.value) })} /></Field>
          <Field label="Intervalo Dias"><Input type="number" value={f.intervalo_dias} onChange={(e) => setF({ ...f, intervalo_dias: Number(e.target.value) })} /></Field>
          <Field label="Custo est."><Input type="number" value={f.custo_estimado} onChange={(e) => setF({ ...f, custo_estimado: Number(e.target.value) })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.bloquear_se_vencida} onChange={(e) => setF({ ...f, bloquear_se_vencida: e.target.checked })} />Bloquear disponibilidade do veículo se vencer</label>
      </div>
    </Modal>
  );
}
