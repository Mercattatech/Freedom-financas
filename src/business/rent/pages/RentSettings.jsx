import React, { useState } from 'react';
import { Plus, Send, RefreshCw, ShieldCheck, Building, Edit2, PowerOff } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, tStatus } from '../rentApi';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, Tabs, Loading, StatusPill } from '../../components/ui';
import { money } from '../../format';

const TABS = [
  ['filiais', 'Filiais e Pátios'],
  ['tarifas', 'Categorias e Tarifas'],
  ['politicas', 'Políticas e Alçadas'],
  ['automacoes', 'Automações (21 Eventos)'],
  ['outbox', 'Caixa de Saída Demo'],
  ['integracoes', 'Serpro, Senatran e APIs'],
];

export default function RentSettings() {
  const [tab, setTab] = useState('filiais');
  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Configurações da Locadora" subtitle="Filiais, pontos de retirada/devolução, tabelas por modalidade, alçadas, automações e conectores governamentais/ecossistema." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'filiais' && <BranchesTab />}
      {tab === 'tarifas' && <CategoriesTab />}
      {tab === 'politicas' && <PoliciesTab />}
      {tab === 'automacoes' && <AutomationsTab />}
      {tab === 'outbox' && <OutboxTab />}
      {tab === 'integracoes' && <IntegrationsTab />}
    </div>
  );
}

function BranchesTab() {
  const q = useBizQuery('/rent/branches');
  const [editing, setEditing] = useState(null);
  const save = useBizMutation(
    (body) => (editing?.id ? rentApi(`/branches/${editing.id}`, { method: 'PUT', body }) : rentApi('/branches', { method: 'POST', body })),
    {
      success: () => (editing?.id ? 'Filial atualizada!' : 'Filial/unidade criada!'),
      onSuccess: () => { setEditing(null); q.refetch(); },
    },
  );
  const inactivate = useBizMutation(
    (id) => rentApi(`/branches/${id}`, { method: 'DELETE' }),
    {
      success: 'Status da filial atualizado!',
      onSuccess: () => q.refetch(),
    },
  );

  if (q.isLoading) return <Loading />;
  const items = q.data || [];
  return (
    <div className="space-y-4 min-w-0">
      <div className="flex justify-end">
        <Button icon={Plus} onClick={() => setEditing({ codigo: '', nome: '', tipo: 'FILIAL', cnpj: '', telefone: '', responsavel: '', ponto_retirada: true, ponto_devolucao: true, ativa: true })}>
          Nova filial / pátio
        </Button>
      </div>
      <Panel pad={false}>
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-[var(--line-2)]">
          {items.map((b) => (
            <div key={b.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="text-sm">{b.nome}</b>
                  <p className="text-xs text-[var(--muted)] num">{b.codigo || '—'} · {b.tipo}</p>
                </div>
                <StatusPill status={b.ativa !== false ? 'ATIVO' : 'INATIVO'} />
              </div>
              <p className="text-xs text-[var(--ink-2)]">{b.responsavel || '—'} · {b.telefone || '—'} · {b._count?.vehicles || 0} veículos</p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditing({ ...b })}>Editar</Button>
                <Button size="sm" variant="danger" icon={PowerOff} onClick={() => { if (window.confirm(`Inativar/remover "${b.nome}"?`)) inactivate.mutate(b.id); }}>
                  {b._count?.vehicles > 0 ? 'Inativar' : 'Excluir'}
                </Button>
              </div>
            </div>
          ))}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Código / Unidade</th><th>Tipo</th><th>Responsável / Contato</th><th>Retirada / Devolução</th><th>Situação</th><th className="r">Veículos</th><th className="r">Ações</th></tr></thead>
            <tbody>
              {items.map((b) => (
                <tr key={b.id}>
                  <td><b>{b.nome}</b><div className="text-xs text-[var(--muted)] num">{b.codigo || '—'} · {b.cnpj || 'CNPJ matriz'}</div></td>
                  <td>{b.tipo}</td>
                  <td className="text-xs">{b.responsavel || '—'}<div>{b.telefone || ''}</div></td>
                  <td className="text-xs">{b.ponto_retirada ? 'Retirada' : ''} {b.ponto_devolucao ? '· Devolução' : ''}</td>
                  <td><StatusPill status={b.ativa !== false ? 'ATIVO' : 'INATIVO'} /></td>
                  <td className="r num font-bold">{b._count?.vehicles || 0}</td>
                  <td className="r whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditing({ ...b })}>Editar</Button>
                      <Button size="sm" variant="danger" onClick={() => { if (window.confirm(`Inativar/remover "${b.nome}"?`)) inactivate.mutate(b.id); }}>
                        {b._count?.vehicles > 0 ? 'Inativar' : 'Excluir'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {editing && (
        <Modal open onClose={() => setEditing(null)} title={editing.id ? `Editar ${editing.nome}` : 'Nova Filial / Loja / Pátio'} footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button><Button icon={Building} loading={save.isPending} onClick={() => save.mutate(editing)}>Salvar</Button></>}>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Código"><Input value={editing.codigo || ''} onChange={(e) => setEditing({ ...editing, codigo: e.target.value })} placeholder="RJ-BOT" /></Field>
            <Field label="Tipo"><Select value={editing.tipo || 'FILIAL'} onChange={(e) => setEditing({ ...editing, tipo: e.target.value })}><option value="MATRIZ">Matriz</option><option value="FILIAL">Filial</option><option value="LOJA">Loja</option><option value="PATIO">Pátio</option></Select></Field>
            <Field label="Nome *" className="sm:col-span-2"><Input value={editing.nome || ''} onChange={(e) => setEditing({ ...editing, nome: e.target.value })} /></Field>
            <Field label="CNPJ"><Input value={editing.cnpj || ''} onChange={(e) => setEditing({ ...editing, cnpj: e.target.value })} /></Field>
            <Field label="Telefone"><Input value={editing.telefone || ''} onChange={(e) => setEditing({ ...editing, telefone: e.target.value })} /></Field>
            <Field label="Responsável operacional" className="sm:col-span-2"><Input value={editing.responsavel || ''} onChange={(e) => setEditing({ ...editing, responsavel: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={editing.ponto_retirada !== false} onChange={(e) => setEditing({ ...editing, ponto_retirada: e.target.checked })} /> Ponto de retirada</label>
            <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" checked={editing.ponto_devolucao !== false} onChange={(e) => setEditing({ ...editing, ponto_devolucao: e.target.checked })} /> Ponto de devolução</label>
            {editing.id && (
              <label className="flex items-center gap-2 text-xs font-semibold sm:col-span-2"><input type="checkbox" checked={editing.ativa !== false} onChange={(e) => setEditing({ ...editing, ativa: e.target.checked })} /> Filial ativa na operação</label>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}

function CategoriesTab() {
  const q = useBizQuery('/rent/categories');
  const [editing, setEditing] = useState(null);
  const save = useBizMutation(
    (body) => (editing?.id ? rentApi(`/categories/${editing.id}`, { method: 'PUT', body }) : rentApi('/categories', { method: 'POST', body })),
    {
      success: () => (editing?.id ? 'Categoria e tarifas atualizadas!' : 'Categoria criada!'),
      onSuccess: () => { setEditing(null); q.refetch(); },
    },
  );
  const remove = useBizMutation(
    (id) => rentApi(`/categories/${id}`, { method: 'DELETE' }),
    { success: 'Categoria inativada/removida!', onSuccess: () => q.refetch() },
  );

  if (q.isLoading) return <Loading />;
  const items = q.data || [];
  return (
    <div className="space-y-4 min-w-0">
      <div className="flex justify-end">
        <Button icon={Plus} onClick={() => setEditing({ codigo: '', nome: '', tarifa_diaria: 149, tarifa_semanal: 850, tarifa_quinzenal: 1600, tarifa_mensal: 2890, tarifa_app_semanal: 720, tarifa_corporativa: 2650, tarifa_assinatura: 2990, km_franquia_dia: 200, km_franquia_mes: 4000, valor_km_excedente: 1.1, valor_hora_extra: 25, caucao_padrao: 1200, ativo: true })}>
          Nova categoria / tabela
        </Button>
      </div>
      <Panel pad={false}>
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-[var(--line-2)]">
          {items.map((c) => (
            <div key={c.id} className="p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <b className="text-sm">{c.nome}</b>
                  <p className="text-xs text-[var(--muted)]">{c._count?.vehicles || 0} veículo(s)</p>
                </div>
                <StatusPill status={c.ativo !== false ? 'ATIVO' : 'INATIVO'} />
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                <span>Diária: <b className="num">{money(c.tarifa_diaria)}</b></span>
                <span>Semanal: <b className="num">{money(c.tarifa_semanal)}</b></span>
                <span>Mensal: <b className="num">{money(c.tarifa_mensal)}</b></span>
                <span>App Sem.: <b className="num">{money(c.tarifa_app_semanal)}</b></span>
                <span>Corporativa: <b className="num">{money(c.tarifa_corporativa)}</b></span>
                <span>Caução: <b className="num">{money(c.caucao_padrao)}</b></span>
              </div>
              <div className="flex gap-2 pt-1">
                <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditing({ ...c })}>Editar tarifas</Button>
                <Button size="sm" variant="danger" onClick={() => { if (window.confirm(`Inativar/remover "${c.nome}"?`)) remove.mutate(c.id); }}>
                  {c._count?.vehicles > 0 ? 'Inativar' : 'Excluir'}
                </Button>
              </div>
            </div>
          ))}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Categoria</th><th className="r">Diária</th><th className="r">Semanal</th><th className="r">App Sem.</th><th className="r">Mensal</th><th className="r">Corporativa</th><th className="r">Assinatura</th><th className="r">Caução</th><th>Situação</th><th className="r">Ações</th></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td><b>{c.nome}</b><div className="text-xs text-[var(--muted)]">{c._count?.vehicles || 0} veículo(s)</div></td>
                  <td className="r num">{money(c.tarifa_diaria)}</td>
                  <td className="r num">{money(c.tarifa_semanal)}</td>
                  <td className="r num">{money(c.tarifa_app_semanal)}</td>
                  <td className="r num">{money(c.tarifa_mensal)}</td>
                  <td className="r num">{money(c.tarifa_corporativa)}</td>
                  <td className="r num">{money(c.tarifa_assinatura)}</td>
                  <td className="r num">{money(c.caucao_padrao)}</td>
                  <td><StatusPill status={c.ativo !== false ? 'ATIVO' : 'INATIVO'} /></td>
                  <td className="r whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setEditing({ ...c })}>Editar</Button>
                      <Button size="sm" variant="danger" onClick={() => { if (window.confirm(`Inativar/remover "${c.nome}"?`)) remove.mutate(c.id); }}>
                        {c._count?.vehicles > 0 ? 'Inativar' : 'Excluir'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {editing && (
        <Modal
          open
          onClose={() => setEditing(null)}
          width={720}
          title={editing.id ? `Editar Categoria — ${editing.nome}` : 'Nova Categoria e Tabela de Tarifas'}
          footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate(editing)}>Salvar tabela</Button></>}
        >
          <div className="grid sm:grid-cols-3 gap-3">
            <Field label="Código"><Input value={editing.codigo || ''} onChange={(e) => setEditing({ ...editing, codigo: e.target.value })} placeholder="CAT-SUV" /></Field>
            <Field label="Nome *" className="sm:col-span-2"><Input value={editing.nome || ''} onChange={(e) => setEditing({ ...editing, nome: e.target.value })} /></Field>
            <Field label="Diária (R$)"><Input type="number" value={editing.tarifa_diaria ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_diaria: e.target.value })} /></Field>
            <Field label="Semanal (R$)"><Input type="number" value={editing.tarifa_semanal ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_semanal: e.target.value })} /></Field>
            <Field label="Quinzenal (R$)"><Input type="number" value={editing.tarifa_quinzenal ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_quinzenal: e.target.value })} /></Field>
            <Field label="Mensal (R$)"><Input type="number" value={editing.tarifa_mensal ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_mensal: e.target.value })} /></Field>
            <Field label="App Semanal (R$)"><Input type="number" value={editing.tarifa_app_semanal ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_app_semanal: e.target.value })} /></Field>
            <Field label="Corporativa (R$)"><Input type="number" value={editing.tarifa_corporativa ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_corporativa: e.target.value })} /></Field>
            <Field label="Assinatura (R$)"><Input type="number" value={editing.tarifa_assinatura ?? 0} onChange={(e) => setEditing({ ...editing, tarifa_assinatura: e.target.value })} /></Field>
            <Field label="Caução padrão (R$)"><Input type="number" value={editing.caucao_padrao ?? 0} onChange={(e) => setEditing({ ...editing, caucao_padrao: e.target.value })} /></Field>
            <Field label="KM excedente (R$/km)"><Input type="number" step="0.01" value={editing.valor_km_excedente ?? 0} onChange={(e) => setEditing({ ...editing, valor_km_excedente: e.target.value })} /></Field>
            <Field label="Franquia KM/dia"><Input type="number" value={editing.km_franquia_dia ?? ''} onChange={(e) => setEditing({ ...editing, km_franquia_dia: e.target.value })} /></Field>
            <Field label="Franquia KM/mês"><Input type="number" value={editing.km_franquia_mes ?? ''} onChange={(e) => setEditing({ ...editing, km_franquia_mes: e.target.value })} /></Field>
            <Field label="Hora extra (R$)"><Input type="number" value={editing.valor_hora_extra ?? 0} onChange={(e) => setEditing({ ...editing, valor_hora_extra: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PoliciesTab() {
  const q = useBizQuery('/rent/config');
  const [f, setF] = useState(null);
  const save = useBizMutation((body) => rentApi('/config', { method: 'PUT', body }), {
    success: 'Políticas e alçadas salvas!',
    onSuccess: () => q.refetch(),
  });
  if (q.isLoading) return <Loading />;
  const c = f || q.data?.config || {};
  const set = (k) => (e) => setF({ ...c, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <Panel title="Políticas Comerciais, Operacionais e Alçadas Financeiras">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
        <Field label="Alçada aprovação OS (R$)"><Input type="number" value={c.alcada_aprovacao_os ?? 1500} onChange={set('alcada_aprovacao_os')} /></Field>
        <Field label="Taxa adm. multa (%)"><Input type="number" value={c.taxa_administrativa_multa_percent ?? 15} onChange={set('taxa_administrativa_multa_percent')} /></Field>
        <Field label="Taxa adm. multa mínima (R$)"><Input type="number" value={c.taxa_administrativa_multa_fixa ?? 45} onChange={set('taxa_administrativa_multa_fixa')} /></Field>
        <Field label="Litro combustível dif. (R$)"><Input type="number" step="0.01" value={c.valor_litro_combustivel_diferenca ?? 6.49} onChange={set('valor_litro_combustivel_diferenca')} /></Field>
        <Field label="Custo diário veículo parado (R$)"><Input type="number" value={c.custo_diario_veiculo_parado_padrao ?? 140} onChange={set('custo_diario_veiculo_parado_padrao')} /></Field>
        <Field label="Tolerância atraso (min)"><Input type="number" value={c.tolerancia_atraso_minutos ?? 60} onChange={set('tolerancia_atraso_minutos')} /></Field>
      </div>
      <div className="grid sm:grid-cols-2 gap-3 mb-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.exigir_cnh_valida_entrega} onChange={set('exigir_cnh_valida_entrega')} />Exigir CNH válida na entrega</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!c.exigir_contrato_assinado_entrega} onChange={set('exigir_contrato_assinado_entrega')} />Exigir contrato assinado na entrega</label>
      </div>
      <div className="space-y-3 mb-4">
        <Field label="Políticas comerciais"><Textarea rows={2} value={c.politicas_comerciais || ''} onChange={set('politicas_comerciais')} /></Field>
        <Field label="Políticas de locação"><Textarea rows={2} value={c.politicas_locacao || ''} onChange={set('politicas_locacao')} /></Field>
      </div>
      <Button loading={save.isPending} onClick={() => save.mutate(c)}>Salvar políticas</Button>
    </Panel>
  );
}

function AutomationsTab() {
  const q = useBizQuery('/rent/automations');
  const upd = useBizMutation(({ evento, body }) => rentApi(`/automations/${evento}`, { method: 'PUT', body }), {
    success: 'Regra de automação atualizada!',
    onSuccess: () => q.refetch(),
  });
  const test = useBizMutation((evento) => rentApi(`/automations/${evento}/test`, { method: 'POST', body: {} }), {
    success: 'Mensagem gravada na Caixa de Saída Demonstrativa!',
  });

  if (q.isLoading) return <Loading />;
  const items = q.data || [];
  return (
    <div className="space-y-3 min-w-0">
      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
        Ambiente local: disparos de automação são registrados exclusivamente na <b>Caixa de Saída Demonstrativa</b>, sem enviar mensagens reais a clientes.
      </div>
      <Panel pad={false}>
        {/* Mobile cards */}
        <div className="md:hidden divide-y divide-[var(--line-2)]">
          {items.map((a) => (
            <div key={a.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <b className="text-sm block">{a.nome}</b>
                  <span className="text-[11px] text-[var(--muted)]">{tStatus(a.evento)} · {a.destinatario}</span>
                </div>
                <button type="button" onClick={() => upd.mutate({ evento: a.evento, body: { ativo: !a.ativo } })}><StatusPill status={a.ativo ? 'ATIVO' : 'INATIVO'} /></button>
              </div>
              <p className="text-xs text-[var(--ink-2)] break-words">{a.template}</p>
              <div className="flex items-center justify-between gap-2">
                <Select value={a.canal} onChange={(e) => upd.mutate({ evento: a.evento, body: { canal: e.target.value } })} className="h-8 text-xs flex-1">
                  <option value="WHATSAPP">WhatsApp</option>
                  <option value="EMAIL">E-mail</option>
                  <option value="N8N">n8n</option>
                  <option value="GM_LEAD">GM Lead</option>
                </Select>
                <Button size="sm" variant="secondary" icon={Send} onClick={() => test.mutate(a.evento)}>Simular</Button>
              </div>
            </div>
          ))}
        </div>
        {/* Desktop table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Evento</th><th>Canal</th><th>Template</th><th>Ativo</th><th className="r">Simular</th></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.nome}</b><div className="text-[11px] text-[var(--muted)]">{tStatus(a.evento)} · {a.destinatario}</div></td>
                  <td>
                    <Select value={a.canal} onChange={(e) => upd.mutate({ evento: a.evento, body: { canal: e.target.value } })} className="h-8 text-xs w-[130px]">
                      <option value="WHATSAPP">WhatsApp</option>
                      <option value="EMAIL">E-mail</option>
                      <option value="N8N">n8n</option>
                      <option value="GM_LEAD">GM Lead</option>
                    </Select>
                  </td>
                  <td className="text-xs max-w-md truncate">{a.template}</td>
                  <td><button type="button" onClick={() => upd.mutate({ evento: a.evento, body: { ativo: !a.ativo } })}><StatusPill status={a.ativo ? 'ATIVO' : 'INATIVO'} /></button></td>
                  <td className="r"><Button size="sm" variant="secondary" icon={Send} onClick={() => test.mutate(a.evento)}>Simular</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

function OutboxTab() {
  const q = useBizQuery('/rent/outbox');
  if (q.isLoading) return <Loading />;
  const items = q.data || [];
  return (
    <Panel title="Caixa de Saída Demonstrativa (Mensagens que seriam disparadas)" pad={false}>
      {/* Mobile cards */}
      <div className="md:hidden divide-y divide-[var(--line-2)]">
        {items.map((m) => (
          <div key={m.id} className="p-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <b className="text-xs">{tStatus(m.evento)} ({m.canal})</b>
              <StatusPill status={m.status} />
            </div>
            <p className="text-xs text-[var(--muted)]">{m.destinatario} · {new Date(m.created_date).toLocaleString('pt-BR')}</p>
            <p className="text-xs text-[var(--ink-2)] break-words">{m.conteudo}</p>
          </div>
        ))}
      </div>
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Data</th><th>Evento / Canal</th><th>Destinatário</th><th>Conteúdo</th><th>Modo</th></tr></thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.id}>
                <td className="num whitespace-nowrap">{new Date(m.created_date).toLocaleString('pt-BR')}</td>
                <td><b>{tStatus(m.evento)}</b><div className="text-xs text-[var(--muted)]">{m.canal}</div></td>
                <td className="text-xs">{m.destinatario}</td>
                <td className="text-xs max-w-md">{m.conteudo}</td>
                <td><StatusPill status={m.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function IntegrationsTab() {
  const q = useBizQuery('/rent/integrations');
  const logsQ = useBizQuery('/rent/integrations/logs');
  const syncDemo = useBizMutation((prov) => rentApi(`/integrations/${prov}/sync-demo`, { method: 'POST', body: {} }), {
    success: 'Consulta demonstrativa registrada no log!',
    onSuccess: () => { q.refetch(); logsQ.refetch(); },
  });
  const saveCfg = useBizMutation(({ prov, body }) => rentApi(`/integrations/${prov}`, { method: 'PUT', body }), {
    success: 'Conector atualizado!',
    onSuccess: () => q.refetch(),
  });

  if (q.isLoading) return <Loading />;
  return (
    <div className="space-y-5 min-w-0">
      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
        Conectores governamentais (Serpro/Senatran) e externos dependem de contratação oficial, certificado digital e credenciais reais. No ambiente local nenhuma consulta externa real é feita.
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        {(q.data || []).map((i) => (
          <Panel key={i.provedor} title={i.nome}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-3">
              <span className="text-[var(--muted)]">Categoria: <b>{i.categoria}</b> · Ambiente: <b>{i.ambiente}</b></span>
              <StatusPill status={i.modo_execucao} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={RefreshCw} onClick={() => syncDemo.mutate(i.provedor)}>Testar fluxo demo</Button>
              <Button size="sm" variant="secondary" icon={ShieldCheck} onClick={() => saveCfg.mutate({ prov: i.provedor, body: { ambiente: i.ambiente === 'HOMOLOGACAO' ? 'PRODUCAO' : 'HOMOLOGACAO' } })}>
                Alternar ambiente
              </Button>
            </div>
          </Panel>
        ))}
      </div>
      <Panel title="Logs de Integração (últimos registros)" pad={false}>
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Data</th><th>Provedor</th><th>Ação</th><th>Status</th><th>Detalhes</th></tr></thead>
            <tbody>
              {(logsQ.data || []).map((l) => (
                <tr key={l.id}><td className="num whitespace-nowrap">{new Date(l.created_date).toLocaleString('pt-BR')}</td><td className="font-bold">{l.provedor}</td><td>{l.acao}</td><td><StatusPill status={l.status} /></td><td className="text-xs">{l.detalhes?.aviso || JSON.stringify(l.detalhes)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
