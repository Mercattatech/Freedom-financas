import React, { useState } from 'react';
import { FileSignature, Plus, Printer, ShieldCheck, GitBranch, Edit2 } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, MODALIDADES, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, Tabs, Loading, StatusPill, SearchInput, useDebounced } from '../../components/ui';
import { money, date } from '../../format';

export default function RentContracts() {
  const [tab, setTab] = useState('contratos');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const [selected, setSelected] = useState(null);
  const [addendumFor, setAddendumFor] = useState(null);
  const [tplEditing, setTplEditing] = useState(null);

  const rentalsQ = useBizQuery('/rent/rentals', { q: dq, status: statusFilter, page, limit, paginated: '1' });
  const templatesQ = useBizQuery('/rent/templates');

  const signDemo = useBizMutation((id) => rentApi(`/rentals/${id}/sign`, { method: 'POST', body: {} }), {
    success: 'Assinatura demonstrativa registrada e contrato travado contra sobrescrita',
    onSuccess: () => rentalsQ.refetch(),
  });

  const inactivateTpl = useBizMutation((id) => rentApi(`/templates/${id}`, { method: 'DELETE' }), {
    success: 'Modelo inativado/removido!',
    onSuccess: () => templatesQ.refetch(),
  });

  const rentals = rentalsQ.data?.items || (Array.isArray(rentalsQ.data) ? rentalsQ.data : []);
  const pagination = rentalsQ.data?.pagination;
  const templates = templatesQ.data || [];

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Gestão de Contratos"
        subtitle="Versionamento, modelos personalizáveis, aditivos contratuais, bloqueio pós-assinatura e geração de PDF demonstrativo."
        actions={<Button icon={Plus} onClick={() => setTplEditing({ nome: '', modalidade: 'GERAL', conteudo: 'CONTRATO {{codigo}} — {{cliente_nome}} — {{veiculo_placa}}', padrao: false })}>Novo modelo de contrato</Button>}
      />

      <Tabs tabs={[['contratos', `Contratos (${pagination?.total ?? rentals.length})`], ['modelos', `Modelos configuráveis (${templates.length})`]]} value={tab} onChange={setTab} />

      {tab === 'contratos' ? (
        <div className="space-y-4 min-w-0">
          <Panel>
            <div className="grid sm:grid-cols-2 gap-3">
              <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar código, cliente ou placa…" />
              <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
                <option value="">Todos os status</option>
                {['CONFIRMADA', 'ATIVA', 'PENDENTE_DEVOLUCAO', 'ENCERRADA', 'CANCELADA'].map((s) => <option key={s} value={s}>{tStatus(s)}</option>)}
              </Select>
            </div>
          </Panel>
          <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
            {rentalsQ.isLoading ? <Loading /> : (
              <>
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr><th>Contrato</th><th>Versão</th><th>Cliente</th><th>Veículo</th><th>Vigência</th><th className="r">Valor</th><th>Assinatura</th><th className="r">Ações</th></tr>
                    </thead>
                    <tbody>
                      {rentals.map((r) => (
                        <tr key={r.id}>
                          <td className="num font-bold">{r.codigo}<div className="text-[11px] text-[var(--muted)]">{tStatus(r.modalidade)}</div></td>
                          <td className="num">v{r.versao} {(r.aditivos?.length || 0) > 0 && <span className="text-xs text-[var(--result)]">({r.aditivos.length} adit.)</span>}</td>
                          <td>{r.client?.nome}</td>
                          <td>{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'}</td>
                          <td className="num text-xs whitespace-nowrap">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</td>
                          <td className="r num font-bold">{money(r.valor_total_previsto)}</td>
                          <td>
                            {r.contrato_assinado
                              ? <StatusPill status="ATIVO" label="Assinado (Demo)" />
                              : <StatusPill status="RASCUNHO" label="Pendente" />}
                          </td>
                          <td className="r whitespace-nowrap">
                            <div className="inline-flex gap-1.5">
                              <Button size="sm" variant="secondary" icon={Printer} onClick={() => setSelected(r)}>Ver / PDF</Button>
                              {!r.contrato_assinado && <Button size="sm" icon={ShieldCheck} onClick={() => signDemo.mutate(r.id)}>Assinar demo</Button>}
                              <Button size="sm" variant="secondary" icon={GitBranch} onClick={() => setAddendumFor(r)}>Aditivo</Button>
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
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {templates.map((t) => (
            <Panel
              key={t.id}
              title={`${t.nome} (v${t.versao})`}
              action={(
                <div className="flex gap-1.5">
                  <Button size="sm" variant="secondary" icon={Edit2} onClick={() => setTplEditing({ ...t })}>Editar</Button>
                  {t.ativo !== false && (
                    <Button size="sm" variant="danger" onClick={() => { if (window.confirm(`Inativar modelo "${t.nome}"?`)) inactivateTpl.mutate(t.id); }}>
                      Inativar
                    </Button>
                  )}
                </div>
              )}
            >
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)] mb-2">
                <span>Modalidade: <b>{t.modalidade === 'GERAL' ? 'Geral' : tStatus(t.modalidade)}</b> {t.padrao && '· Padrão da locadora'}</span>
                <StatusPill status={t.ativo !== false ? 'ATIVO' : 'INATIVO'} />
              </div>
              <pre className="text-xs bg-[var(--paper)] p-3 rounded-lg whitespace-pre-wrap font-sans max-h-48 overflow-y-auto">{t.conteudo}</pre>
            </Panel>
          ))}
        </div>
      )}

      {selected && (
        <Modal
          open
          onClose={() => setSelected(null)}
          width={760}
          title={`Contrato ${selected.codigo} — v${selected.versao}`}
          description={selected.contrato_assinado ? 'Contrato assinado (imutável; alterações apenas via aditivo)' : 'Minuta demonstrativa'}
          footer={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>Imprimir / Salvar PDF</Button><Button onClick={() => setSelected(null)}>Fechar</Button></>}
        >
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
              Documento demonstrativo em ambiente local — assinatura eletrônica real depende de contratação/credenciais de provedor (Clicksign/ZapSign/Gov.br).
            </div>
            <pre className="text-sm bg-[var(--paper)] p-4 rounded-xl whitespace-pre-wrap font-sans border border-[var(--line)]">{selected.contrato_texto}</pre>
            {selected.assinatura_evidencias && (
              <div className="text-xs bg-[var(--in-soft)] text-[var(--in)] p-3 rounded-lg">
                <b>Evidências de assinatura:</b> {selected.assinado_por} · {new Date(selected.assinado_em).toLocaleString('pt-BR')} · Hash: <span className="font-mono">{selected.assinatura_evidencias.hash_documento?.slice(0, 24) || 'demo'}…</span>
              </div>
            )}
            {Array.isArray(selected.aditivos) && selected.aditivos.length > 0 && (
              <div>
                <h4 className="font-bold text-sm mb-2">Histórico de Aditivos</h4>
                <div className="space-y-2">
                  {selected.aditivos.map((a, idx) => (
                    <div key={idx} className="text-xs p-2.5 rounded-lg border border-[var(--line)]">
                      <b>v{a.versao} ({a.tipo})</b> — {a.descricao} · {new Date(a.data).toLocaleString('pt-BR')}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {addendumFor && <AddendumModal rental={addendumFor} onClose={() => { setAddendumFor(null); rentalsQ.refetch(); }} />}
      {tplEditing && <TemplateModal initial={tplEditing} onClose={() => { setTplEditing(null); templatesQ.refetch(); }} />}
    </div>
  );
}

function AddendumModal({ rental, onClose }) {
  const [f, setF] = useState({ tipo: 'PRORROGACAO', descricao: '', novo_valor_tarifa: rental.valor_total_previsto, nova_data_fim: String(rental.data_fim_prevista).slice(0, 10) });
  const save = useBizMutation(() => rentApi(`/rentals/${rental.id}/addendums`, { method: 'POST', body: f }), {
    success: 'Aditivo contratual registrado (nova versão gerada)',
    onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} title={`Novo Aditivo — ${rental.codigo}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Gerar aditivo</Button></>}>
      <div className="space-y-3">
        <Field label="Tipo">
          <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
            <option value="ADITIVO">Aditivo geral</option>
            <option value="PRORROGACAO">Prorrogação de prazo</option>
            <option value="REAJUSTE">Reajuste contratual</option>
            <option value="RENOVACAO">Renovação</option>
            <option value="RESCISAO">Rescisão</option>
          </Select>
        </Field>
        <Field label="Nova data fim"><Input type="date" value={f.nova_data_fim} onChange={(e) => setF({ ...f, nova_data_fim: e.target.value })} /></Field>
        <Field label="Novo valor total (R$)"><Input type="number" value={f.novo_valor_tarifa} onChange={(e) => setF({ ...f, novo_valor_tarifa: e.target.value })} /></Field>
        <Field label="Descrição do aditivo *"><Textarea rows={3} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function TemplateModal({ initial, onClose }) {
  const isNew = !initial?.id;
  const [f, setF] = useState({
    nome: initial?.nome || '',
    modalidade: initial?.modalidade || 'GERAL',
    conteudo: initial?.conteudo || 'CONTRATO {{codigo}} — {{cliente_nome}} — {{veiculo_placa}}',
    padrao: !!initial?.padrao,
    ativo: initial?.ativo !== false,
  });
  const save = useBizMutation(
    () => (isNew ? rentApi('/templates', { method: 'POST', body: f }) : rentApi(`/templates/${initial.id}`, { method: 'PUT', body: f })),
    { success: isNew ? 'Modelo criado!' : 'Modelo atualizado (nova versão)!', onSuccess: onClose },
  );
  return (
    <Modal open onClose={onClose} width={680} title={isNew ? 'Novo Modelo de Contrato' : `Editar Modelo — ${initial.nome}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={FileSignature} loading={save.isPending} onClick={() => save.mutate()}>Salvar modelo</Button></>}>
      <div className="space-y-3">
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="Nome do modelo *"><Input value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} /></Field>
          <Field label="Modalidade">
            <Select value={f.modalidade} onChange={(e) => setF({ ...f, modalidade: e.target.value })}>
              <option value="GERAL">Geral (Todas)</option>
              {MODALIDADES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
        </div>
        <Field label="Conteúdo (variáveis: {{codigo}}, {{cliente_nome}}, {{veiculo_placa}}, {{valor_total}}, {{valor_caucao}})"><Textarea rows={8} value={f.conteudo} onChange={(e) => setF({ ...f, conteudo: e.target.value })} /></Field>
        <div className="flex flex-wrap gap-4 text-xs font-semibold">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.padrao} onChange={(e) => setF({ ...f, padrao: e.target.checked })} /> Definir como padrão da locadora</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.ativo} onChange={(e) => setF({ ...f, ativo: e.target.checked })} /> Modelo ativo</label>
        </div>
      </div>
    </Modal>
  );
}
