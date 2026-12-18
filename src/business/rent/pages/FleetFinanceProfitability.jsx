import React, { useState } from 'react';
import { CheckCircle2, Sparkles, LogOut, Printer, Building2, ShieldCheck, ArrowDownLeft, ArrowUpRight, Repeat } from 'lucide-react';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, VehicleStatusBadge, tStatus } from '../rentApi';
import PaginationBar from '../components/PaginationBar';
import { PageHeader, Panel, Button, Field, Input, Select, Modal, Loading, StatusPill, SearchInput, InfoTip, useDebounced } from '../../components/ui';
import { money, pct, date } from '../../format';

export function FleetFinancePage() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [catFilter, setCatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [corpClientId, setCorpClientId] = useState('');
  const [depositAction, setDepositAction] = useState(null); // { mode: 'receive' | 'refund' | 'apply', rentalId, ... }

  const finQ = useBizQuery('/rent/finance', {
    q: dq,
    rent_categoria: catFilter,
    status: statusFilter,
    from,
    to,
    page,
    limit,
    paginated: '1',
  });
  const clientsQ = useBizQuery('/rent/clients');
  const rentalsQ = useBizQuery('/rent/rentals');

  const payDemo = useBizMutation((id) => rentApi(`/finance/transactions/${id}/pay-demo`, { method: 'POST', body: {} }), {
    success: 'Pagamento demonstrativo registrado no ambiente local!',
    onSuccess: () => finQ.refetch(),
  });
  const consolidate = useBizMutation(() => rentApi('/finance/consolidate-corporate', { method: 'POST', body: { client_id: corpClientId } }), {
    success: 'Fatura corporativa consolidada gerada!',
    onSuccess: () => finQ.refetch(),
  });

  if (finQ.isLoading) return <Loading />;
  const { resumo = {}, items = [], pagination } = finQ.data || {};
  const clients = clientsQ.data?.items || (Array.isArray(clientsQ.data) ? clientsQ.data : []);
  const pjClients = clients.filter((c) => c.tipo_pessoa === 'PJ');
  const rentals = rentalsQ.data?.items || (Array.isArray(rentalsQ.data) ? rentalsQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Financeiro da Frota (Integrado ao Freedom)"
        subtitle="Receitas e despesas operacionais separadas claramente de cauções restituíveis (Passivo Circulante), preservando DRE e saldo de caixa."
        actions={(
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={ArrowDownLeft} onClick={() => setDepositAction({ mode: 'receive', rentalId: rentals[0]?.id || '', valor: 1000 })}>Receber caução</Button>
            <Button size="sm" variant="secondary" icon={ArrowUpRight} onClick={() => setDepositAction({ mode: 'refund', rentalId: rentals.find((r) => r.caucao_status === 'RETIDA')?.id || rentals[0]?.id || '', tipo: 'INTEGRAL', valor: '' })}>Devolver caução</Button>
            <Button size="sm" variant="secondary" icon={Repeat} onClick={() => setDepositAction({ mode: 'apply', rentalId: rentals.find((r) => r.caucao_status === 'RETIDA')?.id || rentals[0]?.id || '', categoria_destino: 'AVARIA', valor: 350 })}>Aplicar caução</Button>
          </div>
        )}
      />

      <div className="rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 space-y-1">
        <p><b>Ambiente local demonstrativo:</b> baixas realizadas aqui são marcadas como pagamento demonstrativo e não disparam cobranças reais via Stripe/Asaas.</p>
        <p><b>Tratamento contábil das cauções ({resumo.classificacao_contabil_caucao || 'PASSIVO_CIRCULANTE_DEPOSITO_TERCEIROS'}):</b> cauções recebidas e devolvidas não compõem receita/despesa na DRE — apenas valores compensados para quitar obrigações convertem-se em receita operacional (sujeito à validação contábil).</p>
      </div>

      {/* Cards separados: Operacional x Passivo de Cauções */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Panel><span className="text-xs text-[var(--muted)]">Receitas operacionais (prev.)</span><p className="num text-lg sm:text-xl font-extrabold text-[var(--in)]">{money(resumo.receitas_previstas)}</p></Panel>
        <Panel><span className="text-xs text-[var(--muted)]">Receitas operacionais (real.)</span><p className="num text-lg sm:text-xl font-extrabold text-[var(--in)]">{money(resumo.receitas_realizadas)}</p></Panel>
        <Panel><span className="text-xs text-[var(--muted)]">Despesas operacionais (prev.)</span><p className="num text-lg sm:text-xl font-extrabold text-[var(--out)]">{money(resumo.despesas_previstas)}</p></Panel>
        <Panel><span className="text-xs text-[var(--muted)]">Despesas operacionais (real.)</span><p className="num text-lg sm:text-xl font-extrabold text-[var(--out)]">{money(resumo.despesas_realizadas)}</p></Panel>
      </div>

      <Panel title="Controle de Cauções (Passivo Circulante — Fora da DRE)">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div><span className="text-[var(--muted)]">Recebidas</span><p className="num text-base font-extrabold">{money(resumo.caucoes_recebidas)}</p></div>
          <div><span className="text-[var(--muted)]">Devolvidas ao cliente</span><p className="num text-base font-extrabold">{money(resumo.caucoes_devolvidas)}</p></div>
          <div><span className="text-[var(--muted)]">Aplicadas em obrigações</span><p className="num text-base font-extrabold text-[var(--in)]">{money(resumo.caucoes_utilizadas)}</p></div>
          <div><span className="text-[var(--muted)]">Saldo retido atual</span><p className="num text-base font-extrabold text-[var(--result)]">{money(resumo.caucoes_retidas)}</p></div>
          <div><span className="text-[var(--muted)]">Pendentes a receber</span><p className="num text-base font-extrabold text-[var(--warn)]">{money(resumo.caucoes_pendentes)}</p></div>
        </div>
      </Panel>

      <Panel>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar descrição, cliente, fornecedor…" />
          <Select value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as categorias</option>
            {['LOCACAO', 'CAUCAO', 'DEVOLUCAO_CAUCAO', 'MANUTENCAO', 'MULTA', 'AVARIA', 'KM_EXCEDENTE', 'SEGURO', 'FINANCIAMENTO', 'DOCUMENTACAO', 'SINISTRO', 'COMBUSTIVEL', 'PEDAGIO', 'VENDA_VEICULO'].map((c) => (
              <option key={c} value={c}>{tStatus(c)}</option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
            <option value="">Todos os status</option>
            <option value="PENDENTE">Pendente</option>
            <option value="PARCIAL">Parcial</option>
            <option value="PAGO">Pago</option>
          </Select>
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="De" />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="Até" />
        </div>
        <div className="flex flex-wrap gap-2 items-center justify-end pt-2 border-t border-[var(--line-2)]">
          <Select value={corpClientId} onChange={(e) => setCorpClientId(e.target.value)} className="w-full sm:w-[260px]">
            <option value="">Consolidar faturamento corporativo…</option>
            {pjClients.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </Select>
          <Button variant="secondary" icon={Building2} disabled={!corpClientId} loading={consolidate.isPending} onClick={() => consolidate.mutate()}>Consolidar PJ</Button>
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Vencimento</th><th>Categoria</th><th>Descrição</th><th>Cliente / Fornecedor</th><th className="r">Valor</th><th className="r">Pago</th><th>Status</th><th className="r">Ação</th></tr></thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td className="num whitespace-nowrap">{date(t.vencimento)}</td>
                  <td><StatusPill status={t.rent_categoria || t.tipo} /></td>
                  <td>{t.descricao}</td>
                  <td className="text-xs">{t.client?.nome || t.supplier?.nome || '—'}</td>
                  <td className={`r num font-bold whitespace-nowrap ${t.tipo === 'RECEITA' ? 'text-[var(--in)]' : 'text-[var(--out)]'}`}>{money(t.valor)}</td>
                  <td className="r num whitespace-nowrap">{money(t.valor_pago)}</td>
                  <td><StatusPill status={t.status === 'PENDENTE' ? 'A_VENCER' : t.status} /></td>
                  <td className="r whitespace-nowrap">
                    {t.status !== 'PAGO' && (
                      <Button size="sm" variant="secondary" icon={CheckCircle2} onClick={() => payDemo.mutate(t.id)}>Baixar demo</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
      </section>

      {depositAction && (
        <DepositActionModal
          initial={depositAction}
          rentals={rentals}
          onClose={() => { setDepositAction(null); finQ.refetch(); rentalsQ.refetch(); }}
        />
      )}
    </div>
  );
}

function DepositActionModal({ initial, rentals, onClose }) {
  const [f, setF] = useState(initial);
  const save = useBizMutation(() => {
    const id = f.rentalId;
    if (f.mode === 'receive') return rentApi(`/rentals/${id}/deposit/receive`, { method: 'POST', body: { valor: Number(f.valor), forma_pagamento: f.forma_pagamento || 'PIX' } });
    if (f.mode === 'refund') return rentApi(`/rentals/${id}/deposit/refund`, { method: 'POST', body: { tipo: f.tipo || 'INTEGRAL', ...(f.valor !== '' && f.valor != null ? { valor: Number(f.valor) } : {}), motivo: f.motivo } });
    return rentApi(`/rentals/${id}/deposit/apply`, { method: 'POST', body: { valor: Number(f.valor), categoria_destino: f.categoria_destino || 'AVARIA', motivo: f.motivo } });
  }, { success: 'Operação de caução registrada sem contaminar DRE!', onSuccess: onClose });

  const titles = {
    receive: 'Receber Caução (Passivo Circulante)',
    refund: 'Devolver Caução ao Cliente',
    apply: 'Aplicar Caução em Obrigação Contratual',
  };

  return (
    <Modal open onClose={onClose} title={titles[f.mode]} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={ShieldCheck} loading={save.isPending} onClick={() => save.mutate()}>Confirmar</Button></>}>
      <div className="space-y-3">
        <Field label="Contrato / Locação">
          <Select value={f.rentalId} onChange={(e) => setF({ ...f, rentalId: e.target.value })}>
            {rentals.map((r) => <option key={r.id} value={r.id}>{r.codigo} — {r.client?.nome} (Caução: {money(r.valor_caucao)} · {tStatus(r.caucao_status)})</option>)}
          </Select>
        </Field>
        {f.mode === 'refund' && (
          <Field label="Modalidade da devolução">
            <Select value={f.tipo || 'INTEGRAL'} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
              <option value="INTEGRAL">Devolução integral do saldo retido</option>
              <option value="PARCIAL">Devolução parcial</option>
            </Select>
          </Field>
        )}
        {f.mode === 'apply' && (
          <Field label="Obrigação quitada pela caução">
            <Select value={f.categoria_destino || 'AVARIA'} onChange={(e) => setF({ ...f, categoria_destino: e.target.value })}>
              <option value="AVARIA">Avaria / Franquia</option>
              <option value="MULTA">Multa de trânsito</option>
              <option value="KM_EXCEDENTE">Quilometragem excedente</option>
              <option value="COMBUSTIVEL">Combustível</option>
              <option value="LOCACAO">Diárias / Locação</option>
            </Select>
          </Field>
        )}
        <Field label={f.mode === 'refund' && f.tipo === 'INTEGRAL' ? 'Valor (deixe vazio para saldo integral)' : 'Valor (R$)'}>
          <Input type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} />
        </Field>
        <Field label="Motivo / Observação">
          <Input value={f.motivo || ''} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Ex.: Devolução após vistoria sem avarias" />
        </Field>
      </div>
    </Modal>
  );
}

export function ProfitabilityPage() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [branchId, setBranchId] = useState('');
  const [catId, setCatId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);

  const profQ = useBizQuery('/rent/profitability', { q: dq, branch_id: branchId, category_id: catId, from, to, page, limit, paginated: '1' });
  const branchesQ = useBizQuery('/rent/branches');
  const catsQ = useBizQuery('/rent/categories');

  if (profQ.isLoading) return <Loading />;
  const { formulas = {}, veiculos = [], pagination } = profQ.data || {};

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Rentabilidade por Veículo" subtitle="Visão individual por competência e caixa na mesma janela, diferenciando resultado operacional vs patrimonial (com depreciação acumulada)." />

      <Panel title="Fórmulas aplicadas (auditoria de cálculo)">
        <div className="grid md:grid-cols-2 gap-2 text-xs text-[var(--ink-2)]">
          {Object.entries(formulas).slice(0, 8).map(([k, v]) => <p key={k}><b>{k.replace(/_/g, ' ')}:</b> {v}</p>)}
        </div>
      </Panel>

      <Panel>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar placa ou modelo…" />
          <Select value={branchId} onChange={(e) => { setBranchId(e.target.value); setPage(1); }}><option value="">Todas as filiais</option>{(branchesQ.data || []).map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}</Select>
          <Select value={catId} onChange={(e) => { setCatId(e.target.value); setPage(1); }}><option value="">Todas as categorias</option>{(catsQ.data || []).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Select>
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="Início" />
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="Fim" />
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>Veículo</th><th>Filial / Cat.</th><th className="r">Rec. Líquida</th><th className="r">Caixa Líq.</th>
                <th className="r">Custos Efetivos</th><th className="r">Depr. (Mês / Acum.)</th><th className="r">Rec/Dia</th>
                <th className="r">Custo/KM</th><th className="r">Ocupação</th><th className="r">Res. Operacional</th><th className="r">Res. Patrimonial</th><th className="r">ROI</th>
              </tr>
            </thead>
            <tbody>
              {veiculos.map((v) => (
                <tr key={v.vehicle_id}>
                  <td className="whitespace-nowrap"><b className="num">{v.placa}</b><div className="text-xs text-[var(--muted)]">{v.veiculo}</div></td>
                  <td className="text-xs">{v.filial}<div className="text-[var(--muted)]">{v.categoria}</div></td>
                  <td className="r num">{money(v.receita_liquida)}</td>
                  <td className="r num">{money(v.fluxo_caixa)}</td>
                  <td className="r num text-[var(--out)]">{money(v.despesas_totais_efetivas)}</td>
                  <td className="r num text-xs text-[var(--muted)] whitespace-nowrap">{money(v.depreciacao_mensal)}<div className="text-[11px]">Acum. {money(v.depreciacao_acumulada)}</div></td>
                  <td className="r num">{v.receita_por_diaria != null ? money(v.receita_por_diaria) : '—'}</td>
                  <td className="r num whitespace-nowrap">
                    {v.custo_por_km != null ? money(v.custo_por_km) : <span className="text-xs text-[var(--muted)] inline-flex items-center gap-1">Indisp. <InfoTip title="Custo por KM indisponível" text={v.km_periodo_base} /></span>}
                  </td>
                  <td className="r num">{pct(v.taxa_ocupacao)}<div className="text-[11px] text-[var(--muted)]">{v.dias_produtivos}d prod.</div></td>
                  <td className={`r num font-bold ${v.resultado_operacional >= 0 ? 'text-[var(--in)]' : 'text-[var(--bad)]'}`}>{money(v.resultado_operacional)}</td>
                  <td className={`r num font-bold ${v.resultado_patrimonial >= 0 ? 'text-[var(--in)]' : 'text-[var(--bad)]'}`}>{money(v.resultado_patrimonial)}</td>
                  <td className="r num font-bold">{pct(v.roi_capital_percent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
      </section>
    </div>
  );
}

export function DemobilizationPage() {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [recFilter, setRecFilter] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const candQ = useBizQuery('/rent/demobilization/candidates', { q: dq, recomendacao: recFilter, page, limit, paginated: '1' });
  const [sellFor, setSellFor] = useState(null);

  const items = candQ.data?.items || (Array.isArray(candQ.data) ? candQ.data : []);
  const pagination = candQ.data?.pagination;

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader title="Desmobilização e Renovação de Frota" subtitle="Avaliação por idade, quilometragem, histórico de manutenção e sinistros, preservando todo o histórico após venda." />
      <Panel>
        <div className="grid sm:grid-cols-2 gap-3">
          <SearchInput value={q} onChange={(v) => { setQ(v); setPage(1); }} placeholder="Buscar placa ou modelo…" />
          <Select value={recFilter} onChange={(e) => { setRecFilter(e.target.value); setPage(1); }}>
            <option value="">Todas as recomendações</option>
            <option value="CANDIDATO_VENDA">Candidato à venda</option>
            <option value="MONITORAR">Monitorar</option>
            <option value="MANTER_FROTA">Manter na frota</option>
            <option value="EM_DESMOBILIZACAO">Em desmobilização</option>
            <option value="VENDIDO">Vendido</option>
          </Select>
        </div>
      </Panel>
      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {candQ.isLoading ? <Loading /> : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Veículo</th><th className="r">KM</th><th className="r">Idade</th><th className="r">Manutenção Acum.</th><th className="r">Score</th><th>Recomendação</th><th>Status</th><th className="r">Ação</th></tr></thead>
                <tbody>
                  {items.map((v) => (
                    <tr key={v.id}>
                      <td><b className="num">{v.placa}</b> · {v.marca} {v.modelo}<div className="text-xs text-[var(--muted)]">{(v.motivos || []).join(' · ') || 'Frota saudável'}</div></td>
                      <td className="r num">{v.km_atual.toLocaleString('pt-BR')}</td>
                      <td className="r num">{v.idade_anos} anos</td>
                      <td className="r num">{money(v.custo_manutencao_acumulado)}</td>
                      <td className="r num font-extrabold">{v.score_renovacao}/100</td>
                      <td><StatusPill status={v.recomendacao} /></td>
                      <td><VehicleStatusBadge status={v.status} /></td>
                      <td className="r">{!['VENDIDO', 'LOCADO'].includes(v.status) && <Button size="sm" variant="secondary" icon={LogOut} onClick={() => setSellFor(v)}>Desmobilizar</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar pagination={pagination} onPageChange={setPage} onLimitChange={(n) => { setLimit(n); setPage(1); }} />
          </>
        )}
      </section>
      {sellFor && <DemobilizeModal vehicle={sellFor} onClose={() => { setSellFor(null); candQ.refetch(); }} />}
    </div>
  );
}

function DemobilizeModal({ vehicle, onClose }) {
  const [f, setF] = useState({ acao: 'INICIAR', valor_venda: vehicle.fipe_valor || vehicle.valor_mercado || 60000, comprador_nome: '', comprador_documento: '', observacoes: '' });
  const save = useBizMutation(() => rentApi(`/vehicles/${vehicle.id}/demobilize`, { method: 'POST', body: f }), { success: 'Desmobilização processada!', onSuccess: onClose });
  return (
    <Modal open onClose={onClose} title={`Desmobilização — ${vehicle.placa}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={save.isPending} onClick={() => save.mutate()}>Confirmar</Button></>}>
      <div className="space-y-3">
        <Field label="Ação">
          <Select value={f.acao} onChange={(e) => setF({ ...f, acao: e.target.value })}>
            <option value="INICIAR">Colocar em desmobilização (retirar da operação)</option>
            <option value="CONCLUIR_VENDA">Concluir venda e lançar receita no financeiro</option>
          </Select>
        </Field>
        {f.acao === 'CONCLUIR_VENDA' && (
          <>
            <Field label="Valor de venda (R$)"><Input type="number" value={f.valor_venda} onChange={(e) => setF({ ...f, valor_venda: Number(e.target.value) })} /></Field>
            <Field label="Comprador"><Input value={f.comprador_nome} onChange={(e) => setF({ ...f, comprador_nome: e.target.value })} /></Field>
            <Field label="CPF/CNPJ comprador"><Input value={f.comprador_documento} onChange={(e) => setF({ ...f, comprador_documento: e.target.value })} /></Field>
          </>
        )}
        <Field label="Observações"><Input value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function RentReportsAiPage() {
  const aiQ = useBizQuery('/rent/ai/insights');
  const downQ = useBizQuery('/rent/maintenance/downtime');

  if (aiQ.isLoading) return <Loading />;
  const ai = aiQ.data || {};
  const diag = ai.diagnosticos_deterministicos || {};

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Relatórios Gerenciais & Inteligência Operacional"
        subtitle="Consolidação executiva da locadora e camada preparada para evolução com Inteligência Artificial."
        actions={<Button variant="secondary" icon={Printer} onClick={() => window.print()}>Imprimir relatório</Button>}
      />

      <Panel title="Camada de Inteligência Artificial (Transparência)">
        <div className={`rounded-xl p-4 border text-sm mb-4 ${ai.ai_real_configurada ? 'bg-[var(--in-soft)] border-[var(--in)]/40' : 'bg-[var(--warn-soft)] border-[var(--warn)]/40 text-[var(--warn)]'}`}>
          <div className="flex items-center gap-2 font-bold mb-1">
            <Sparkles className="w-4 h-4" />
            {ai.ai_real_configurada ? 'IA Generativa Ativa' : 'IA Generativa não configurada no ambiente local'}
          </div>
          <p className="text-xs leading-relaxed">{ai.aviso_transparencia}</p>
        </div>
        <h4 className="text-xs font-bold uppercase text-[var(--muted)] mb-2">Arquitetura preparada para:</h4>
        <ul className="grid sm:grid-cols-2 gap-1.5 text-xs text-[var(--ink-2)] list-disc pl-4">
          {(ai.capacidades_planejadas || []).map((c, i) => <li key={i}>{c}</li>)}
        </ul>
      </Panel>

      <div className="grid lg:grid-cols-2 gap-5 min-w-0">
        <Panel title="Veículos com baixa rentabilidade (< 15% margem)" pad={false}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Veículo</th><th className="r">Receita Líq.</th><th className="r">Margem</th><th className="r">Res. Operacional</th></tr></thead>
              <tbody>
                {(diag.veiculos_baixa_rentabilidade || []).map((v) => (
                  <tr key={v.vehicle_id}><td><b className="num">{v.placa}</b> · {v.veiculo}</td><td className="r num">{money(v.receita_liquida)}</td><td className="r num">{pct(v.margem_operacional)}</td><td className="r num">{money(v.resultado_operacional ?? v.resultado_acumulado)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Resumo de Imobilização (Custo Efetivo × Oportunidade)">
          <div className="space-y-2 text-sm">
            <p><b>Ocupação calculada da frota:</b> {pct(diag.ocupacao_atual_percent)}</p>
            <p><b>Total de horas paradas:</b> {downQ.data?.resumo?.total_horas_paradas || 0}h</p>
            <p><b>Despesa efetiva de oficina:</b> {money(downQ.data?.resumo?.despesa_efetiva_manutencao)}</p>
            <p><b>Custo de oportunidade estimado:</b> {money(downQ.data?.resumo?.custo_oportunidade_estimado)}</p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
