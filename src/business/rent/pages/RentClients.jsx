import React, { useState } from 'react';
import { Plus, ExternalLink, UserPlus, Trash2, KeyRound, Ban } from 'lucide-react';
import { toast } from 'sonner';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Modal, SearchInput, Loading, StatusPill, useDebounced } from '../../components/ui';
import { docMask, money, date } from '../../format';

export default function RentClients() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [tipoFilter, setTipoFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [editing, setEditing] = useState(null);
  const [dossierId, setDossierId] = useState(null);

  const clientsQ = useBizQuery('/rent/clients', { q: dq, tipo_pessoa: tipoFilter, page, limit, paginated: '1' });
  const clients = clientsQ.data?.items || (Array.isArray(clientsQ.data) ? clientsQ.data : []);
  const pagination = clientsQ.data?.pagination;

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Clientes e Condutores"
        subtitle="Cadastro unificado do Mercatta Freedom (PF/PJ) com CNH, condutores adicionais, limite de crédito, restrições e portal seguro do cliente."
        actions={<Button icon={Plus} onClick={() => setEditing({})}>Novo cliente</Button>}
      />

      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar nome, CPF/CNPJ, CNH ou e-mail…" />
          <Select value={tipoFilter} onChange={(e) => { setTipoFilter(e.target.value); setPage(1); }}>
            <option value="">Todos (PF e PJ)</option>
            <option value="PF">Pessoa Física</option>
            <option value="PJ">Pessoa Jurídica / Corporativo</option>
          </Select>
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {clientsQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr><th>Cliente / Tipo</th><th>CPF/CNPJ & CNH</th><th>Condutores</th><th className="r">Limite Crédito</th><th>Situação</th><th className="r">Ações</th></tr>
                </thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <button type="button" onClick={() => setDossierId(c.id)} className="text-left hover:underline">
                          <b>{c.nome_fantasia || c.nome}</b>
                        </button>
                        <div className="text-xs text-[var(--muted)]">{c.tipo_pessoa} · {c.email || c.telefone || '—'}</div>
                      </td>
                      <td>
                        <span className="num">{docMask(c.documento) || '—'}</span>
                        <div className="text-xs text-[var(--muted)]">CNH: {c.cnh_numero || '—'} {c.cnh_validade ? `(val. ${date(c.cnh_validade)})` : ''}</div>
                      </td>
                      <td className="num">{c.additionalDrivers?.length || 0} adicional(is)</td>
                      <td className="r num">{c.limite_credito != null ? money(c.limite_credito) : '—'}</td>
                      <td>
                        {c.restricao_ativa
                          ? <StatusPill status="VENCIDO" label="Com restrição" />
                          : <StatusPill status={c.status} />}
                      </td>
                      <td className="r whitespace-nowrap">
                        <div className="inline-flex gap-1.5">
                          {c.portal_token && !c.portal_token_revoked_at && (
                            <a href={`/portal-locacao/${c.portal_token}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold border border-[var(--line)] hover:bg-[var(--paper)]">
                              <ExternalLink className="w-3.5 h-3.5" />Portal
                            </a>
                          )}
                          <Button size="sm" variant="secondary" onClick={() => setDossierId(c.id)}>Ficha</Button>
                          <Button size="sm" variant="secondary" onClick={() => setEditing(c)}>Editar</Button>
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

      {editing && <ClientModal initial={editing} onClose={() => { setEditing(null); clientsQ.refetch(); }} />}
      {dossierId && <ClientDossierModal clientId={dossierId} onClose={() => { setDossierId(null); clientsQ.refetch(); }} />}
    </div>
  );
}

function ClientModal({ initial, onClose }) {
  const isNew = !initial.id;
  const [f, setF] = useState({
    tipo_pessoa: initial.tipo_pessoa || 'PF',
    nome: initial.nome || '',
    nome_fantasia: initial.nome_fantasia || '',
    documento: initial.documento || '',
    email: initial.email || '',
    telefone: initial.telefone || '',
    whatsapp: initial.whatsapp || '',
    cnh_numero: initial.cnh_numero || '',
    cnh_categoria: initial.cnh_categoria || 'B',
    cnh_validade: initial.cnh_validade ? String(initial.cnh_validade).slice(0, 10) : '',
    responsavel_financeiro: initial.responsavel_financeiro || '',
    responsavel_frota: initial.responsavel_frota || '',
    limite_credito: initial.limite_credito ?? '',
    restricao_ativa: !!initial.restricao_ativa,
    restricao_motivo: initial.restricao_motivo || '',
  });
  const save = useBizMutation(
    (body) => (isNew ? rentApi('/clients', { method: 'POST', body }) : rentApi(`/clients/${initial.id}`, { method: 'PUT', body })),
    { success: isNew ? 'Cliente cadastrado' : 'Cliente atualizado', onSuccess: onClose },
  );
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal open onClose={onClose} width={720} title={isNew ? 'Novo Cliente / Condutor' : `Editar ${initial.nome}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate(f)}>Salvar</Button></>}>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Tipo"><Select value={f.tipo_pessoa} onChange={set('tipo_pessoa')}><option value="PF">Pessoa Física</option><option value="PJ">Pessoa Jurídica</option></Select></Field>
        <Field label="CPF / CNPJ"><Input value={f.documento} onChange={set('documento')} /></Field>
        <Field label="Nome / Razão Social *" className="sm:col-span-2"><Input required value={f.nome} onChange={set('nome')} /></Field>
        <Field label="E-mail"><Input type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Telefone / WhatsApp"><Input value={f.telefone} onChange={set('telefone')} /></Field>
        <Field label="Nº CNH"><Input value={f.cnh_numero} onChange={set('cnh_numero')} /></Field>
        <Field label="Categoria / Validade CNH">
          <div className="flex gap-2">
            <Input value={f.cnh_categoria} onChange={set('cnh_categoria')} className="w-20" />
            <Input type="date" value={f.cnh_validade} onChange={set('cnh_validade')} />
          </div>
        </Field>
        <Field label="Responsável financeiro (PJ)"><Input value={f.responsavel_financeiro} onChange={set('responsavel_financeiro')} /></Field>
        <Field label="Responsável pela frota (PJ)"><Input value={f.responsavel_frota} onChange={set('responsavel_frota')} /></Field>
        <Field label="Limite de crédito (R$)"><Input type="number" value={f.limite_credito} onChange={set('limite_credito')} /></Field>
        <div className="flex flex-col justify-center">
          <label className="flex items-center gap-2 text-sm font-semibold text-[var(--bad)]">
            <input type="checkbox" checked={f.restricao_ativa} onChange={(e) => setF({ ...f, restricao_ativa: e.target.checked })} />
            Restrição cadastral ativa
          </label>
          {f.restricao_ativa && <Input value={f.restricao_motivo} onChange={set('restricao_motivo')} placeholder="Justificativa obrigatória" className="mt-1.5" />}
        </div>
      </div>
    </Modal>
  );
}

function ClientDossierModal({ clientId, onClose }) {
  const q = useBizQuery(`/rent/clients/${clientId}`);
  const [drv, setDrv] = useState({ nome: '', cpf: '', cnh_numero: '', cnh_validade: '' });
  const addDrv = useBizMutation(() => rentApi(`/clients/${clientId}/drivers`, { method: 'POST', body: drv }), {
    success: 'Condutor adicional vinculado',
    onSuccess: () => { setDrv({ nome: '', cpf: '', cnh_numero: '', cnh_validade: '' }); q.refetch(); },
  });
  const delDrv = useBizMutation((driverId) => rentApi(`/clients/${clientId}/drivers/${driverId}`, { method: 'DELETE' }), {
    success: 'Condutor adicional inativado (histórico contratual preservado)',
    onSuccess: () => q.refetch(),
  });
  const genToken = useBizMutation((regenerate) => rentApi(`/clients/${clientId}/portal-token`, { method: 'POST', body: { regenerate: !!regenerate, expires_in_days: 30 } }), {
    onSuccess: (d) => { toast.success(`Link do portal atualizado: /portal-locacao/${d.token}`); q.refetch(); },
  });
  const revokeToken = useBizMutation(() => rentApi(`/clients/${clientId}/portal-token`, { method: 'DELETE' }), {
    success: 'Acesso ao portal revogado!',
    onSuccess: () => q.refetch(),
  });

  if (q.isLoading) return <Modal open onClose={onClose} width={780} title="Carregando…"><Loading /></Modal>;
  const c = q.data;
  const activeDrivers = (c.additionalDrivers || []).filter((d) => d.ativo !== false);
  const portalRevoked = !!c.portal_token_revoked_at;

  return (
    <Modal open onClose={onClose} width={840} title={c.nome} description={`${c.tipo_pessoa} · ${docMask(c.documento) || 'Sem doc'} · Validação externa: ${c.validacao_externa_status || 'Aguardando integração oficial'}`} footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="space-y-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[var(--paper)] p-3 border border-[var(--line)]">
          <div className="min-w-0">
            <span className="block font-semibold">Portal do Cliente (autenticação por CPF/CNPJ ou e-mail)</span>
            {c.portal_token && !portalRevoked ? (
              <div className="text-xs space-y-0.5 mt-0.5">
                <a href={`/portal-locacao/${c.portal_token}`} target="_blank" rel="noreferrer" className="text-[var(--result)] font-bold underline break-all">
                  /portal-locacao/{c.portal_token}
                </a>
                {c.portal_token_expires_at && (
                  <p className="text-[var(--muted)]">Expira em {date(c.portal_token_expires_at)}</p>
                )}
              </div>
            ) : (
              <span className="text-xs text-[var(--bad)]">{portalRevoked ? 'Link revogado — gere um novo link para reativar' : 'Não gerado'}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" icon={KeyRound} loading={genToken.isPending} onClick={() => genToken.mutate(true)}>
              {c.portal_token ? 'Renovar Link' : 'Gerar Link'}
            </Button>
            {c.portal_token && !portalRevoked && (
              <Button size="sm" variant="danger" icon={Ban} loading={revokeToken.isPending} onClick={() => { if (window.confirm('Revogar acesso atual deste cliente ao portal?')) revokeToken.mutate(); }}>
                Revogar
              </Button>
            )}
          </div>
        </div>

        <div>
          <h4 className="font-bold mb-2">Condutores Adicionais ({activeDrivers.length})</h4>
          <div className="grid sm:grid-cols-5 gap-2 mb-3">
            <Input placeholder="Nome" value={drv.nome} onChange={(e) => setDrv({ ...drv, nome: e.target.value })} />
            <Input placeholder="CPF" value={drv.cpf} onChange={(e) => setDrv({ ...drv, cpf: e.target.value })} />
            <Input placeholder="CNH" value={drv.cnh_numero} onChange={(e) => setDrv({ ...drv, cnh_numero: e.target.value })} />
            <Input type="date" value={drv.cnh_validade} onChange={(e) => setDrv({ ...drv, cnh_validade: e.target.value })} />
            <Button size="sm" icon={UserPlus} loading={addDrv.isPending} onClick={() => addDrv.mutate()}>Adicionar</Button>
          </div>
          <ul className="space-y-1.5 text-xs">
            {activeDrivers.map((d) => (
              <li key={d.id} className="px-3 py-2 rounded-lg bg-[var(--paper)] flex flex-wrap items-center justify-between gap-2">
                <span><b>{d.nome}</b> · CPF {docMask(d.cpf) || '—'} · CNH {d.cnh_numero || '—'} · Val. {date(d.cnh_validade)}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={Trash2}
                  className="text-[var(--bad)] h-7 px-2"
                  onClick={() => { if (window.confirm(`Remover condutor "${d.nome}"? O histórico contratual será preservado.`)) delDrv.mutate(d.id); }}
                >
                  Remover
                </Button>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4 className="font-bold mb-2">Histórico de Locações ({c.rentRentals?.length || 0})</h4>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Contrato</th><th>Veículo</th><th>Modalidade</th><th>Período</th><th className="r">Valor</th><th>Status</th></tr></thead>
              <tbody>
                {(c.rentRentals || []).map((r) => (
                  <tr key={r.id}><td className="num font-bold">{r.codigo}</td><td>{r.vehicle?.placa || '—'}</td><td>{tStatus(r.modalidade)}</td><td className="num">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</td><td className="r num">{money(r.valor_total_previsto)}</td><td><StatusPill status={r.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}
