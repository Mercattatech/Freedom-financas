import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { FileText, Send, Lock, LogOut, Printer, ClipboardCheck } from 'lucide-react';
import { toast, Toaster } from 'sonner';
import { portalFetch, tStatus, VehicleStatusBadge } from '../rentApi';
import '../../biz.css';
import { Panel, Button, Field, Input, Select, Textarea, Loading, StatusPill, Modal } from '../../components/ui';
import { money, date } from '../../format';

const storageKey = (tok) => `rent_portal_jwt:${tok}`;

export default function ClientPortal() {
  const { token } = useParams();
  const [portalJwt, setPortalJwt] = useState(() => {
    try { return sessionStorage.getItem(storageKey(token)) || ''; } catch { return ''; }
  });
  const [cred, setCred] = useState({ documento: '', email: '' });
  const [reqForm, setReqForm] = useState({ tipo: 'RENOVACAO', rental_id: '', descricao: '', km_novo: '' });
  const [docModal, setDocModal] = useState(null);

  const infoQ = useQuery({
    queryKey: ['rent-portal-info', token],
    queryFn: () => portalFetch(token, '/info'),
    retry: false,
  });

  const portalQ = useQuery({
    queryKey: ['rent-portal', token, portalJwt],
    queryFn: () => portalFetch(token, '', { portalJwt }),
    enabled: !!portalJwt,
    retry: false,
    onError: (e) => {
      if (e.status === 401) {
        try { sessionStorage.removeItem(storageKey(token)); } catch { /* ignore */ }
        setPortalJwt('');
      }
    },
  });

  const loginM = useMutation({
    mutationFn: () => portalFetch(token, '/auth', { method: 'POST', body: cred }),
    onSuccess: (res) => {
      try { sessionStorage.setItem(storageKey(token), res.access_token); } catch { /* ignore */ }
      setPortalJwt(res.access_token);
      toast.success(`Bem-vindo(a), ${res.cliente_nome}!`);
    },
    onError: (e) => toast.error(e.message || 'Falha na autenticação do portal'),
  });

  const sendReq = useMutation({
    mutationFn: () => portalFetch(token, '/requests', {
      method: 'POST',
      portalJwt,
      body: {
        tipo: reqForm.tipo,
        rental_id: reqForm.rental_id || null,
        descricao: reqForm.descricao,
        dados: reqForm.km_novo ? { km_novo: Number(reqForm.km_novo) } : undefined,
      },
    }),
    onSuccess: () => {
      toast.success('Solicitação registrada com sucesso!');
      setReqForm({ tipo: 'RENOVACAO', rental_id: '', descricao: '', km_novo: '' });
      portalQ.refetch();
    },
    onError: (e) => toast.error(e.message),
  });

  const openContractDoc = async (rentalId) => {
    try {
      const data = await portalFetch(token, `/contracts/${rentalId}/document`, { portalJwt });
      setDocModal(data);
    } catch (e) {
      toast.error(e.message || 'Não foi possível carregar o contrato');
    }
  };

  const openInspectionDoc = async (inspId) => {
    try {
      const data = await portalFetch(token, `/inspections/${inspId}/document`, { portalJwt });
      setDocModal(data);
    } catch (e) {
      toast.error(e.message || 'Não foi possível carregar o laudo');
    }
  };

  const logoutPortal = () => {
    try { sessionStorage.removeItem(storageKey(token)); } catch { /* ignore */ }
    setPortalJwt('');
  };

  if (infoQ.isLoading) return <div className="biz min-h-screen"><Loading label="Verificando acesso ao portal…" /></div>;
  if (infoQ.error) return <div className="biz min-h-screen p-8 text-center text-[var(--bad)] font-bold">{infoQ.error.message}</div>;

  const info = infoQ.data || {};
  const emp = info.empresa || {};

  // Tela de verificação de acesso (não expõe dados antes de validar CPF/CNPJ ou e-mail)
  if (!portalJwt || portalQ.error?.status === 401) {
    return (
      <div className="biz min-h-screen flex flex-col">
        <header className="bg-[var(--side)] text-white px-4 sm:px-6 py-5">
          <div className="max-w-4xl mx-auto">
            <span className="text-xs uppercase tracking-wider text-emerald-300 font-bold">Portal Seguro do Cliente · Freedom Rent</span>
            <h1 className="text-xl font-extrabold">{emp.nome_fantasia || emp.razao_social}</h1>
          </div>
        </header>
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2.5 text-[var(--result)]">
              <Lock className="w-5 h-5" />
              <h2 className="text-lg font-extrabold text-[var(--ink)]">Confirme sua identidade</h2>
            </div>
            <p className="text-xs text-[var(--ink-2)] leading-relaxed">
              Para proteger contratos, documentos e faturas de <b>{info.cliente_resumo?.nome_mascarado}</b>, informe o CPF/CNPJ (ou e-mail) cadastrado{info.cliente_resumo?.documento_dica ? ` (final ${info.cliente_resumo.documento_dica})` : ''}.
            </p>
            <form onSubmit={(e) => { e.preventDefault(); loginM.mutate(); }} className="space-y-3">
              <Field label="CPF ou CNPJ do titular">
                <Input
                  value={cred.documento}
                  onChange={(e) => setCred({ ...cred, documento: e.target.value })}
                  placeholder="Somente números ou com máscara"
                />
              </Field>
              <Field label="Ou e-mail cadastrado">
                <Input
                  type="email"
                  value={cred.email}
                  onChange={(e) => setCred({ ...cred, email: e.target.value })}
                  placeholder="titular@exemplo.com"
                />
              </Field>
              <Button type="submit" loading={loginM.isPending} className="w-full">Acessar minha locação</Button>
            </form>
            {info.is_local_demo && (
              <p className="text-[11px] text-[var(--muted)] border-t border-[var(--line)] pt-2">
                Ambiente de demonstração local: utilize o CPF/CNPJ ou e-mail do cliente demo para validar a sessão JWT.
              </p>
            )}
          </div>
        </main>
        <Toaster richColors position="top-right" />
      </div>
    );
  }

  if (portalQ.isLoading) return <div className="biz min-h-screen"><Loading label="Carregando dados da locação…" /></div>;
  if (portalQ.error) return <div className="biz min-h-screen p-8 text-center text-[var(--bad)] font-bold">{portalQ.error.message}</div>;

  const { empresa, cliente, locacoes = [], frota_corporativa = [], cobrancas = [], multas = [], solicitacoes = [] } = portalQ.data || {};

  return (
    <div className="biz min-h-screen overflow-x-clip">
      <header className="bg-[var(--side)] text-white px-4 sm:px-6 py-5">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-xs uppercase tracking-wider text-emerald-300 font-bold">Portal Autenticado · Freedom Rent</span>
            <h1 className="text-xl font-extrabold">{empresa?.nome_fantasia || empresa?.razao_social}</h1>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-left sm:text-right text-sm">
              <p className="font-bold">{cliente?.nome}</p>
              <p className="text-xs text-[var(--side-ink)]">{cliente?.corporativo ? 'Frota Corporativa (PJ)' : 'Cliente Pessoa Física'}</p>
            </div>
            <Button size="sm" variant="secondary" icon={LogOut} onClick={logoutPortal}>Sair</Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 min-w-0">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Panel><span className="text-xs text-[var(--muted)]">Contratos</span><p className="num text-2xl font-extrabold">{locacoes.length}</p></Panel>
          <Panel><span className="text-xs text-[var(--muted)]">Cobranças</span><p className="num text-2xl font-extrabold">{cobrancas.length}</p></Panel>
          <Panel><span className="text-xs text-[var(--muted)]">Multas vinculadas</span><p className="num text-2xl font-extrabold">{multas.length}</p></Panel>
          <Panel><span className="text-xs text-[var(--muted)]">Solicitações</span><p className="num text-2xl font-extrabold">{solicitacoes.length}</p></Panel>
        </div>

        {/* Visão consolidada da frota corporativa para clientes PJ */}
        {cliente?.corporativo && frota_corporativa.length > 0 && (
          <Panel title={`Frota Corporativa Alocada (${frota_corporativa.length} veículos)`} pad={false}>
            <div className="md:hidden divide-y divide-[var(--line-2)]">
              {frota_corporativa.map((fv) => (
                <div key={fv.vehicle_id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <b className="num text-sm">{fv.placa} · {fv.veiculo}</b>
                    <VehicleStatusBadge status={fv.status_veiculo} />
                  </div>
                  <p className="text-xs text-[var(--muted)]">{fv.categoria} · Contrato {fv.contrato_codigo} · {Number(fv.km_atual || 0).toLocaleString('pt-BR')} km</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Veículo</th><th>Categoria</th><th>Contrato</th><th className="r">KM Atual</th><th>Prev. Retorno</th><th>Status Veículo</th></tr></thead>
                <tbody>
                  {frota_corporativa.map((fv) => (
                    <tr key={fv.vehicle_id}>
                      <td><b className="num">{fv.placa}</b> · {fv.veiculo}</td>
                      <td>{fv.categoria}</td>
                      <td className="num font-semibold">{fv.contrato_codigo}</td>
                      <td className="r num">{Number(fv.km_atual || 0).toLocaleString('pt-BR')} km</td>
                      <td className="num">{date(fv.data_fim_prevista)}</td>
                      <td><VehicleStatusBadge status={fv.status_veiculo} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        <Panel title={cliente?.corporativo ? 'Contratos & Laudos de Vistoria' : 'Minhas Locações & Documentos'} pad={false}>
          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[var(--line-2)]">
            {locacoes.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <b className="num text-[var(--result)]">{r.codigo}</b>
                  <StatusPill status={r.status} />
                </div>
                <p className="text-sm font-bold">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.marca} ${r.vehicle.modelo}` : '—'}</p>
                <p className="text-xs text-[var(--muted)]">{tStatus(r.modalidade)} · {date(r.data_inicio)} → {date(r.data_fim_prevista)}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" variant="secondary" icon={FileText} onClick={() => openContractDoc(r.id)}>Contrato PDF</Button>
                  {r.inspections?.[0] && (
                    <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={() => openInspectionDoc(r.inspections[0].id)}>Laudo Vistoria</Button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Contrato</th><th>Veículo</th><th>Modalidade</th><th>Vigência</th><th className="r">KM Atual</th><th>Status</th><th className="r">Documentos PDF</th></tr></thead>
              <tbody>
                {locacoes.map((r) => (
                  <tr key={r.id}>
                    <td className="num font-bold">{r.codigo}</td>
                    <td>{r.vehicle ? <><b className="num">{r.vehicle.placa}</b> · {r.vehicle.marca} {r.vehicle.modelo}</> : '—'}</td>
                    <td>{tStatus(r.modalidade)}</td>
                    <td className="num text-xs whitespace-nowrap">{date(r.data_inicio)} → {date(r.data_fim_prevista)}</td>
                    <td className="r num">{r.vehicle?.km_atual?.toLocaleString('pt-BR') || '—'} km</td>
                    <td><StatusPill status={r.status} /></td>
                    <td className="r whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" variant="secondary" icon={FileText} onClick={() => openContractDoc(r.id)}>Contrato PDF</Button>
                        {r.inspections?.[0] && (
                          <Button size="sm" variant="secondary" icon={ClipboardCheck} onClick={() => openInspectionDoc(r.inspections[0].id)}>Laudo PDF</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <div className="grid lg:grid-cols-2 gap-5 min-w-0">
          <Panel title="Solicitações de Atendimento (Renovação, Manutenção, KM, Sinistro)">
            <div className="space-y-3">
              <Field label="Tipo de solicitação">
                <Select value={reqForm.tipo} onChange={(e) => setReqForm({ ...reqForm, tipo: e.target.value })}>
                  <option value="RENOVACAO">Solicitar renovação</option>
                  <option value="MANUTENCAO">Solicitar manutenção</option>
                  <option value="ASSISTENCIA">Solicitar assistência 24h</option>
                  <option value="SINISTRO">Comunicar sinistro</option>
                  <option value="ATUALIZACAO_KM">Atualizar quilometragem</option>
                  <option value="AGENDAR_DEVOLUCAO">Agendar devolução</option>
                </Select>
              </Field>
              <Field label="Contrato / Veículo">
                <Select value={reqForm.rental_id} onChange={(e) => setReqForm({ ...reqForm, rental_id: e.target.value })}>
                  <option value="">Geral</option>
                  {locacoes.map((r) => <option key={r.id} value={r.id}>{r.codigo} — {r.vehicle?.placa || 'Sem placa'}</option>)}
                </Select>
              </Field>
              {reqForm.tipo === 'ATUALIZACAO_KM' && (
                <Field label="Quilometragem atual"><Input type="number" value={reqForm.km_novo} onChange={(e) => setReqForm({ ...reqForm, km_novo: e.target.value })} /></Field>
              )}
              <Field label="Observações"><Textarea rows={2} value={reqForm.descricao} onChange={(e) => setReqForm({ ...reqForm, descricao: e.target.value })} /></Field>
              <Button icon={Send} loading={sendReq.isPending} onClick={() => sendReq.mutate()}>Enviar solicitação</Button>
            </div>
          </Panel>

          <Panel title="Cobranças & Multas" pad={false}>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-[var(--line-2)]">
              {cobrancas.map((c) => (
                <div key={c.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="num text-xs text-[var(--muted)]">{date(c.vencimento)}</span>
                    <StatusPill status={c.status === 'PENDENTE' ? 'A_VENCER' : c.status} />
                  </div>
                  <p className="text-xs font-semibold">{c.descricao}</p>
                  <p className="num text-sm font-bold">{money(c.valor)}</p>
                </div>
              ))}
              {multas.map((m) => (
                <div key={m.id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="num text-xs text-[var(--muted)]">{date(m.data_infracao)}</span>
                    <StatusPill status={m.status} />
                  </div>
                  <p className="text-xs font-semibold">Multa {m.auto_infracao} ({m.vehicle?.placa})</p>
                  <p className="num text-sm font-bold">{money(m.valor)}</p>
                </div>
              ))}
            </div>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Vencimento</th><th>Descrição</th><th className="r">Valor</th><th>Status</th></tr></thead>
                <tbody>
                  {cobrancas.map((c) => (
                    <tr key={c.id}><td className="num whitespace-nowrap">{date(c.vencimento)}</td><td className="text-xs">{c.descricao}</td><td className="r num font-bold whitespace-nowrap">{money(c.valor)}</td><td><StatusPill status={c.status === 'PENDENTE' ? 'A_VENCER' : c.status} /></td></tr>
                  ))}
                  {multas.map((m) => (
                    <tr key={m.id}><td className="num whitespace-nowrap">{date(m.data_infracao)}</td><td className="text-xs">Multa {m.auto_infracao} ({m.vehicle?.placa})</td><td className="r num font-bold whitespace-nowrap">{money(m.valor)}</td><td><StatusPill status={m.status} /></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </main>

      {docModal && (
        <Modal
          open
          onClose={() => setDocModal(null)}
          width={760}
          title={docModal.tipo === 'CONTRATO' ? `Contrato ${docModal.codigo} (v${docModal.versao})` : `Laudo de Vistoria (${tStatus(docModal.inspection?.tipo)})`}
          footer={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>Imprimir / Baixar PDF</Button><Button onClick={() => setDocModal(null)}>Fechar</Button></>}
        >
          {docModal.tipo === 'CONTRATO' ? (
            <div className="space-y-3 text-sm">
              <pre className="bg-[var(--paper)] p-4 rounded-xl border border-[var(--line)] whitespace-pre-wrap font-sans">{docModal.contrato_texto}</pre>
              <p className="text-xs text-[var(--muted)]">
                Status assinatura: {docModal.contrato_assinado ? `Assinado por ${docModal.assinado_por} em ${new Date(docModal.assinado_em).toLocaleString('pt-BR')}` : 'Pendente'}
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <p><b>Veículo:</b> {docModal.inspection?.vehicle?.placa} — {docModal.inspection?.vehicle?.marca} {docModal.inspection?.vehicle?.modelo}</p>
              <p><b>Data:</b> {new Date(docModal.inspection?.data_vistoria).toLocaleString('pt-BR')} · <b>KM:</b> {docModal.inspection?.km} · <b>Combustível:</b> {docModal.inspection?.nivel_combustivel}</p>
              <p><b>Avarias:</b> {(docModal.inspection?.avarias || []).length === 0 ? 'Nenhuma' : docModal.inspection.avarias.map((a) => `${a.regiao}: ${a.descricao}`).join(' | ')}</p>
              {docModal.inspection?.assinatura_cliente_url && (
                <div>
                  <b className="block text-xs mb-1">Assinatura na vistoria:</b>
                  <img src={docModal.inspection.assinatura_cliente_url} alt="Assinatura" className="max-h-24 border rounded bg-white p-1" />
                </div>
              )}
            </div>
          )}
        </Modal>
      )}
      <Toaster richColors position="top-right" />
    </div>
  );
}
