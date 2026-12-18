import React, { useEffect, useRef, useState } from 'react';
import { Repeat, ClipboardCheck, CheckCircle2, Printer, Plus, AlertTriangle, Camera, Upload, Video, FileText, Eraser, Eye } from 'lucide-react';
import { toast } from 'sonner';
import { useBizQuery, useBizMutation } from '../../BizContext';
import { rentApi, uploadRentFile, fetchRentBlobUrl, tStatus } from '../rentApi';
import { PageHeader, Panel, Button, Field, Input, Select, Textarea, Modal, Loading, StatusPill } from '../../components/ui';
import { money, date } from '../../format';

function AuthMediaThumb({ url, tipo = 'FOTO', name }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    let active = true;
    let objUrl = null;
    if (!url) return undefined;
    if (url.startsWith('data:')) {
      setBlobUrl(url);
      return undefined;
    }
    fetchRentBlobUrl(url)
      .then((u) => {
        objUrl = u;
        if (active) setBlobUrl(u);
      })
      .catch(() => { if (active) setErr(true); });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [url]);

  if (err) return <span className="text-[11px] text-[var(--bad)]">Erro ao carregar {name || 'anexo'}</span>;
  if (!blobUrl) return <span className="text-[11px] text-[var(--muted)]">Carregando anexo…</span>;

  if (tipo === 'VIDEO') {
    return <video src={blobUrl} controls className="w-full max-h-36 rounded-lg border border-[var(--line)] bg-black" />;
  }
  if (tipo === 'DOC') {
    return (
      <a href={blobUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--result)] underline">
        <FileText className="w-3.5 h-3.5" /> {name || 'Abrir documento'}
      </a>
    );
  }
  return <img src={blobUrl} alt={name || 'Evidência'} className="w-20 h-16 object-cover rounded-lg border border-[var(--line)]" />;
}

function SignaturePad({ value, onChange }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = value;
    }
  }, []);

  const getPos = (e) => {
    const c = canvasRef.current;
    const rect = c.getBoundingClientRect();
    const scaleX = c.width / rect.width;
    const scaleY = c.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const start = (e) => {
    const c = canvasRef.current;
    if (!c) return;
    c.setPointerCapture?.(e.pointerId);
    drawing.current = true;
    const ctx = c.getContext('2d');
    const p = getPos(e);
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };

  const move = (e) => {
    if (!drawing.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const p = getPos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const end = () => {
    if (!drawing.current || !canvasRef.current) return;
    drawing.current = false;
    onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clear = () => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.width, c.height);
    onChange('');
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-semibold text-[var(--ink-2)]">Assinatura na tela (dedo, caneta ou mouse)</span>
        <Button size="sm" variant="ghost" icon={Eraser} onClick={clear}>Limpar</Button>
      </div>
      <canvas
        ref={canvasRef}
        width={420}
        height={130}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerLeave={end}
        style={{ touchAction: 'none' }}
        className="w-full h-[120px] rounded-lg border border-dashed border-[var(--line)] bg-white cursor-crosshair"
      />
      <p className="text-[11px] text-[var(--muted)]">
        Captura manuscrita local para conferência de vistoria (não equivale à assinatura eletrônica externa homologada).
      </p>
    </div>
  );
}

export function DeliveriesPage() {
  const rentalsQ = useBizQuery('/rent/rentals');
  const [deliverFor, setDeliverFor] = useState(null);
  const [returnFor, setReturnFor] = useState(null);

  const confirmCharges = useBizMutation((id) => rentApi(`/rentals/${id}/confirm-charges`, { method: 'POST' }), {
    success: 'Cobranças adicionais conferidas e lançadas no financeiro!',
    onSuccess: () => rentalsQ.refetch(),
  });

  const rentals = rentalsQ.data?.items || (Array.isArray(rentalsQ.data) ? rentalsQ.data : []);
  const toDeliver = rentals.filter((r) => ['CONFIRMADA', 'RASCUNHO'].includes(r.status));
  const activeOrPending = rentals.filter((r) => ['ATIVA', 'PENDENTE_DEVOLUCAO'].includes(r.status));

  return (
    <div className="space-y-6 min-w-0">
      <PageHeader title="Entregas e Devoluções" subtitle="Registre entregas com validação contratual e devoluções com apuração automática de km excedente, combustível, diárias extras e avarias." />

      <div className="grid xl:grid-cols-2 gap-5 min-w-0">
        <Panel title={`Entregas Programadas (${toDeliver.length})`} pad={false}>
          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[var(--line-2)]">
            {toDeliver.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--muted)]">Nenhuma entrega programada.</p>
            ) : toDeliver.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <b className="num text-[var(--result)]">{r.codigo}</b>
                  <span className="text-xs num text-[var(--muted)]">{date(r.data_inicio)}</span>
                </div>
                <p className="text-sm font-bold">{r.client?.nome}</p>
                <p className="text-xs text-[var(--muted)]">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : 'Sem veículo alocado'}</p>
                <Button size="sm" icon={Repeat} disabled={!r.vehicle_id} onClick={() => setDeliverFor(r)} className="w-full">Registrar entrega</Button>
              </div>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Contrato</th><th>Cliente</th><th>Veículo</th><th>Previsto</th><th className="r">Ação</th></tr></thead>
              <tbody>
                {toDeliver.map((r) => (
                  <tr key={r.id}>
                    <td className="num font-bold whitespace-nowrap">{r.codigo}</td>
                    <td>{r.client?.nome}</td>
                    <td className="whitespace-nowrap">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : 'Sem veículo'}</td>
                    <td className="num whitespace-nowrap">{date(r.data_inicio)}</td>
                    <td className="r"><Button size="sm" icon={Repeat} disabled={!r.vehicle_id} onClick={() => setDeliverFor(r)}>Entregar</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title={`Locações para Devolução / Conferência (${activeOrPending.length})`} pad={false}>
          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-[var(--line-2)]">
            {activeOrPending.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--muted)]">Nenhuma devolução pendente.</p>
            ) : activeOrPending.map((r) => (
              <div key={r.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <b className="num text-[var(--result)]">{r.codigo}</b>
                  <StatusPill status={r.status} />
                </div>
                <p className="text-sm font-bold">{r.client?.nome}</p>
                <p className="text-xs text-[var(--muted)]">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'} · Retorno: {date(r.data_fim_prevista)}</p>
                {r.status === 'PENDENTE_DEVOLUCAO' && r.cobrancas_devolucao && !r.cobrancas_confirmadas ? (
                  <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => confirmCharges.mutate(r.id)} className="w-full">
                    Confirmar {money(r.cobrancas_devolucao.total_adicional)}
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setReturnFor(r)} className="w-full">Registrar devolução</Button>
                )}
              </div>
            ))}
          </div>
          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Contrato</th><th>Cliente</th><th>Veículo</th><th>Prev. Retorno</th><th className="r">Ação</th></tr></thead>
              <tbody>
                {activeOrPending.map((r) => (
                  <tr key={r.id}>
                    <td className="num font-bold whitespace-nowrap">{r.codigo}</td>
                    <td>{r.client?.nome}</td>
                    <td className="whitespace-nowrap">{r.vehicle ? `${r.vehicle.placa} · ${r.vehicle.modelo}` : '—'}</td>
                    <td className="num whitespace-nowrap">{date(r.data_fim_prevista)}</td>
                    <td className="r whitespace-nowrap">
                      {r.status === 'PENDENTE_DEVOLUCAO' && r.cobrancas_devolucao && !r.cobrancas_confirmadas ? (
                        <Button size="sm" variant="primary" icon={CheckCircle2} onClick={() => confirmCharges.mutate(r.id)}>
                          Confirmar {money(r.cobrancas_devolucao.total_adicional)}
                        </Button>
                      ) : (
                        <Button size="sm" variant="secondary" onClick={() => setReturnFor(r)}>Devolver</Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {deliverFor && <DeliverModal rental={deliverFor} onClose={() => { setDeliverFor(null); rentalsQ.refetch(); }} />}
      {returnFor && <ReturnModal rental={returnFor} onClose={() => { setReturnFor(null); rentalsQ.refetch(); }} />}
    </div>
  );
}

function DeliverModal({ rental, onClose }) {
  const [f, setF] = useState({ km_saida: rental.vehicle?.km_atual || 0, combustivel_saida: 'CHEIO', assinatura_cliente_nome: rental.client?.nome || '', observacoes: '' });
  const deliver = useBizMutation(() => rentApi(`/rentals/${rental.id}/deliver`, { method: 'POST', body: f }), {
    success: 'Entrega confirmada! Veículo agora está LOCADO.',
    onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} title={`Registrar Entrega — ${rental.codigo}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={deliver.isPending} onClick={() => deliver.mutate()}>Confirmar entrega</Button></>}>
      <div className="space-y-3">
        <Field label="KM de saída"><Input type="number" value={f.km_saida} onChange={(e) => setF({ ...f, km_saida: Number(e.target.value) })} /></Field>
        <Field label="Combustível">
          <Select value={f.combustivel_saida} onChange={(e) => setF({ ...f, combustivel_saida: e.target.value })}>
            {['CHEIO', '3/4', '1/2', '1/4', 'RESERVA'].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Assinatura do cliente/condutor"><Input value={f.assinatura_cliente_nome} onChange={(e) => setF({ ...f, assinatura_cliente_nome: e.target.value })} /></Field>
        <Field label="Observações"><Textarea rows={2} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function ReturnModal({ rental, onClose }) {
  const [f, setF] = useState({
    km_retorno: (rental.km_saida ?? rental.vehicle?.km_atual ?? 0) + 120,
    combustivel_retorno: 'CHEIO',
    valor_avarias: 0,
    outras_taxas: 0,
    confirmar_cobrancas: false,
    observacoes: '',
  });
  const ret = useBizMutation(() => rentApi(`/rentals/${rental.id}/return`, { method: 'POST', body: f }), {
    success: 'Devolução registrada com cálculo automático de diferenças!',
    onSuccess: onClose,
  });
  return (
    <Modal open onClose={onClose} title={`Registrar Devolução — ${rental.codigo}`} description={`KM saída: ${rental.km_saida ?? rental.vehicle?.km_atual ?? 0} km · Franquia: ${rental.km_franquia || 'Livre'}`} footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button loading={ret.isPending} onClick={() => ret.mutate()}>Registrar devolução</Button></>}>
      <div className="space-y-3">
        <Field label="KM de retorno"><Input type="number" value={f.km_retorno} onChange={(e) => setF({ ...f, km_retorno: Number(e.target.value) })} /></Field>
        <Field label="Combustível retorno">
          <Select value={f.combustivel_retorno} onChange={(e) => setF({ ...f, combustivel_retorno: e.target.value })}>
            {['CHEIO', '3/4', '1/2', '1/4', 'RESERVA'].map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Avarias apuradas (R$)"><Input type="number" value={f.valor_avarias} onChange={(e) => setF({ ...f, valor_avarias: Number(e.target.value) })} /></Field>
          <Field label="Outras taxas (R$)"><Input type="number" value={f.outras_taxas} onChange={(e) => setF({ ...f, outras_taxas: Number(e.target.value) })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={f.confirmar_cobrancas} onChange={(e) => setF({ ...f, confirmar_cobrancas: e.target.checked })} />
          Confirmar e lançar adicionais direto no financeiro (desmarque para conferir antes)
        </label>
        <Field label="Observações da devolução"><Textarea rows={2} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

const CAR_REGIONS = [
  { id: 'Dianteira', x: 50, y: 12 },
  { id: 'Capô', x: 50, y: 27 },
  { id: 'Para-brisa', x: 50, y: 39 },
  { id: 'Lateral Esq.', x: 18, y: 52 },
  { id: 'Teto', x: 50, y: 54 },
  { id: 'Lateral Dir.', x: 82, y: 52 },
  { id: 'Vidro Traseiro', x: 50, y: 72 },
  { id: 'Traseira', x: 50, y: 88 },
];

export function InspectionsPage() {
  const [open, setOpen] = useState(false);
  const [compareRentalId, setCompareRentalId] = useState('');
  const [selected, setSelected] = useState(null);

  const inspQ = useBizQuery('/rent/inspections');
  const vehiclesQ = useBizQuery('/rent/vehicles');
  const rentalsQ = useBizQuery('/rent/rentals');
  const compareQ = useBizQuery(`/rent/rentals/${compareRentalId}/inspections/compare`, {}, { enabled: !!compareRentalId });

  const list = inspQ.data?.items || (Array.isArray(inspQ.data) ? inspQ.data : []);
  const vehicles = vehiclesQ.data?.items || (Array.isArray(vehiclesQ.data) ? vehiclesQ.data : []);
  const rentals = rentalsQ.data?.items || (Array.isArray(rentalsQ.data) ? rentalsQ.data : []);

  return (
    <div className="space-y-5 min-w-0">
      <PageHeader
        title="Vistorias Digitais (Mobile-First)"
        subtitle="Checklist completo, captura de fotos/vídeos/documentos, mapa visual de avarias, assinatura na tela, comparação saída × retorno e PDF."
        actions={<Button icon={Plus} onClick={() => setOpen(true)}>Nova vistoria</Button>}
      />

      <Panel title="Comparar Vistoria de Saída × Retorno">
        <div className="flex flex-wrap gap-3 items-center">
          <Select value={compareRentalId} onChange={(e) => setCompareRentalId(e.target.value)} className="max-w-md">
            <option value="">Selecione um contrato para comparar…</option>
            {rentals.map((r) => <option key={r.id} value={r.id}>{r.codigo} — {r.client?.nome} ({r.vehicle?.placa || 'sem placa'})</option>)}
          </Select>
          {compareQ.data && (
            <div className="text-sm flex flex-wrap gap-4">
              <span>Saída: <b>{compareQ.data.saida ? `${compareQ.data.saida.km} km` : 'Não registrada'}</b></span>
              <span>Retorno: <b>{compareQ.data.retorno ? `${compareQ.data.retorno.km} km` : 'Não registrada'}</b></span>
              {compareQ.data.km_percorrido != null && <span>Percorrido: <b className="num">{compareQ.data.km_percorrido} km</b></span>}
              <span>Novas avarias: <b className={compareQ.data.novas_avarias?.length ? 'text-[var(--bad)]' : 'text-[var(--in)]'}>{compareQ.data.novas_avarias?.length || 0}</b></span>
            </div>
          )}
        </div>
      </Panel>

      <section className="rounded-xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
        {inspQ.isLoading ? <Loading /> : (
          <>
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-[var(--line-2)]">
              {list.map((i) => (
                <div key={i.id} className="p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <StatusPill status={i.tipo} />
                    <span className="text-xs num text-[var(--muted)]">{new Date(i.data_vistoria).toLocaleDateString('pt-BR')}</span>
                  </div>
                  <p className="text-sm font-bold">{i.vehicle?.placa} · {i.vehicle?.modelo}</p>
                  <p className="text-xs text-[var(--muted)]">KM: <b className="num">{Number(i.km).toLocaleString('pt-BR')}</b> · Comb.: {i.nivel_combustivel} · Avarias: {(i.avarias || []).length}</p>
                  <Button size="sm" variant="secondary" icon={Eye} onClick={() => setSelected(i)} className="w-full">Ver laudo e evidências</Button>
                </div>
              ))}
            </div>
            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="tbl">
                <thead><tr><th>Data</th><th>Tipo</th><th>Veículo</th><th>Contrato</th><th className="r">KM</th><th>Combustível</th><th>Avarias</th><th>Anexos</th><th>Responsável</th><th className="r">Laudo</th></tr></thead>
                <tbody>
                  {list.map((i) => {
                    const docsCount = Array.isArray(i.checklist?.documentos_anexos) ? i.checklist.documentos_anexos.length : 0;
                    const mediaCount = (i.fotografias?.length || 0) + (i.videos?.length || 0) + docsCount;
                    return (
                      <tr key={i.id}>
                        <td className="num whitespace-nowrap">{new Date(i.data_vistoria).toLocaleString('pt-BR')}</td>
                        <td><StatusPill status={i.tipo} /></td>
                        <td className="whitespace-nowrap"><b className="num">{i.vehicle?.placa}</b> · {i.vehicle?.modelo}</td>
                        <td className="num">{i.rental?.codigo || '—'}</td>
                        <td className="r num whitespace-nowrap">{Number(i.km).toLocaleString('pt-BR')} km</td>
                        <td>{i.nivel_combustivel}{i.carga_bateria_percent != null ? ` · Bat ${i.carga_bateria_percent}%` : ''}</td>
                        <td>{(i.avarias || []).length > 0 ? <span className="text-[var(--bad)] font-bold">{i.avarias.length} avaria(s)</span> : 'Sem avarias'}</td>
                        <td className="text-xs num">{mediaCount} arq.{i.assinatura_cliente_url ? ' · Assin.' : ''}</td>
                        <td>{i.responsavel_nome || '—'}</td>
                        <td className="r"><Button size="sm" variant="secondary" icon={Printer} onClick={() => setSelected(i)}>Relatório</Button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {open && <NewInspectionModal vehicles={vehicles} rentals={rentals} onClose={() => { setOpen(false); inspQ.refetch(); }} />}

      {selected && (
        <Modal
          open
          onClose={() => setSelected(null)}
          width={760}
          title={`Laudo de Vistoria (${tStatus(selected.tipo)}) — ${selected.vehicle?.placa}`}
          footer={<><Button variant="secondary" icon={Printer} onClick={() => window.print()}>Imprimir PDF</Button><Button onClick={() => setSelected(null)}>Fechar</Button></>}
        >
          <div className="space-y-4 text-sm">
            <div className="grid sm:grid-cols-2 gap-3 rounded-xl border border-[var(--line)] bg-[var(--paper)]/50 p-3">
              <p><b>Data:</b> {new Date(selected.data_vistoria).toLocaleString('pt-BR')}</p>
              <p><b>Contrato:</b> {selected.rental?.codigo || 'Avulsa'}</p>
              <p><b>Quilometragem:</b> {Number(selected.km).toLocaleString('pt-BR')} km</p>
              <p><b>Combustível:</b> {selected.nivel_combustivel}{selected.carga_bateria_percent != null ? ` · Bateria ${selected.carga_bateria_percent}%` : ''}</p>
              <p><b>Responsável:</b> {selected.responsavel_nome || '—'}</p>
              <p><b>Cliente / Condutor:</b> {selected.assinatura_cliente_nome || '—'}</p>
            </div>

            <div>
              <h4 className="font-bold mb-1">Avarias registradas</h4>
              <p className="text-xs text-[var(--ink-2)]">
                {(selected.avarias || []).length === 0
                  ? 'Nenhuma avaria apontada nesta vistoria.'
                  : selected.avarias.map((a) => `${a.regiao} (${a.severidade || 'LEVE'}): ${a.descricao}`).join(' | ')}
              </p>
            </div>

            {selected.assinatura_cliente_url && (
              <div>
                <h4 className="font-bold mb-1">Assinatura manuscrita capturada</h4>
                <div className="inline-block rounded-lg border border-[var(--line)] bg-white p-2">
                  <img src={selected.assinatura_cliente_url} alt="Assinatura do cliente" className="max-h-24" />
                </div>
                <p className="text-[11px] text-[var(--muted)] mt-0.5">Captura local na tela (registro de conferência operacional).</p>
              </div>
            )}

            {(selected.fotografias?.length > 0 || selected.videos?.length > 0 || selected.checklist?.documentos_anexos?.length > 0) && (
              <div className="space-y-2">
                <h4 className="font-bold">Evidências anexadas (armazenamento isolado por empresa)</h4>
                <div className="flex flex-wrap gap-2">
                  {(selected.fotografias || []).map((u, idx) => <AuthMediaThumb key={`f-${idx}`} url={u} tipo="FOTO" name={`Foto ${idx + 1}`} />)}
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  {(selected.videos || []).map((u, idx) => <AuthMediaThumb key={`v-${idx}`} url={u} tipo="VIDEO" name={`Vídeo ${idx + 1}`} />)}
                </div>
                <div className="flex flex-wrap gap-3">
                  {(selected.checklist?.documentos_anexos || []).map((u, idx) => <AuthMediaThumb key={`d-${idx}`} url={u} tipo="DOC" name={`Documento ${idx + 1}`} />)}
                </div>
              </div>
            )}

            <p><b>Observações:</b> {selected.observacoes || '—'}</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

function NewInspectionModal({ vehicles, rentals, onClose }) {
  const [f, setF] = useState({
    vehicle_id: vehicles[0]?.id || '',
    rental_id: '',
    tipo: 'SAIDA',
    km: vehicles[0]?.km_atual || 0,
    nivel_combustivel: 'CHEIO',
    carga_bateria_percent: '',
    assinatura_cliente_nome: '',
    assinatura_cliente_url: '',
    fotografias: [],
    videos: [],
    documentos: [],
    observacoes: '',
    checklist: { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK', acessorios: 'OK', equipamentos: 'OK' },
    avarias: [],
  });
  const [dmgText, setDmgText] = useState('Risco leve');
  const [uploading, setUploading] = useState(false);

  const save = useBizMutation(() => rentApi('/inspections', { method: 'POST', body: f }), {
    success: 'Vistoria digital registrada com evidências!',
    onSuccess: onClose,
  });

  const addPin = (reg) => {
    setF((p) => ({
      ...p,
      avarias: [...p.avarias, { regiao: reg.id, x: reg.x, y: reg.y, severidade: 'LEVE', descricao: dmgText || 'Avaria marcada' }],
    }));
  };

  const handleUpload = async (files, targetField) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const urls = [];
      for (const file of files) {
        const res = await uploadRentFile(file, 'inspections');
        urls.push(res.url);
      }
      setF((p) => ({ ...p, [targetField]: [...p[targetField], ...urls] }));
      toast.success(`${urls.length} arquivo(s) enviado(s) com segurança!`);
    } catch (e) {
      toast.error(e.message || 'Falha ao enviar arquivo');
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal open onClose={onClose} width={840} title="Nova Vistoria Digital" footer={<><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button icon={ClipboardCheck} loading={save.isPending || uploading} onClick={() => save.mutate()}>Salvar vistoria</Button></>}>
      <div className="grid md:grid-cols-[1fr_240px] gap-4">
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Veículo">
              <Select value={f.vehicle_id} onChange={(e) => {
                const veh = vehicles.find((v) => v.id === e.target.value);
                setF({ ...f, vehicle_id: e.target.value, km: veh?.km_atual || 0 });
              }}>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.placa} — {v.marca} {v.modelo}</option>)}
              </Select>
            </Field>
            <Field label="Tipo">
              <Select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
                <option value="SAIDA">Vistoria inicial (Saída)</option>
                <option value="RETORNO">Vistoria final (Retorno)</option>
                <option value="INTERMEDIARIA">Intermediária</option>
                <option value="MANUTENCAO">Manutenção</option>
              </Select>
            </Field>
            <Field label="Contrato (opcional)">
              <Select value={f.rental_id} onChange={(e) => setF({ ...f, rental_id: e.target.value })}>
                <option value="">Sem vínculo direto</option>
                {rentals.map((r) => <option key={r.id} value={r.id}>{r.codigo} — {r.client?.nome}</option>)}
              </Select>
            </Field>
            <Field label="Quilometragem"><Input type="number" value={f.km} onChange={(e) => setF({ ...f, km: Number(e.target.value) })} /></Field>
            <Field label="Combustível">
              <Select value={f.nivel_combustivel} onChange={(e) => setF({ ...f, nivel_combustivel: e.target.value })}>
                {['CHEIO', '3/4', '1/2', '1/4', 'RESERVA'].map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </Field>
            <Field label="Carga bateria EV (%)"><Input type="number" value={f.carga_bateria_percent} onChange={(e) => setF({ ...f, carga_bateria_percent: e.target.value })} placeholder="Opcional" /></Field>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(f.checklist).map(([k, val]) => (
              <Field key={k} label={k.toUpperCase()}>
                <Select value={val} onChange={(e) => setF({ ...f, checklist: { ...f.checklist, [k]: e.target.value } })} className="h-9 text-xs">
                  <option value="OK">OK</option>
                  <option value="AVARIA">Com avaria</option>
                  <option value="AUSENTE">Ausente</option>
                </Select>
              </Field>
            ))}
          </div>

          {/* Captura de mídia (câmera, fotos, vídeos, documentos) */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)]/40 p-3 space-y-2">
            <span className="text-xs font-bold block">Evidências da vistoria (Fotos, Câmera, Vídeos e Documentos)</span>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold cursor-pointer hover:bg-[var(--paper)]">
                <Camera className="w-3.5 h-3.5" /> Tirar / Enviar Foto
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" multiple className="hidden" onChange={(e) => handleUpload(e.target.files, 'fotografias')} />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold cursor-pointer hover:bg-[var(--paper)]">
                <Video className="w-3.5 h-3.5" /> Vídeo (MP4/WebM)
                <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => handleUpload(e.target.files, 'videos')} />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-xs font-semibold cursor-pointer hover:bg-[var(--paper)]">
                <Upload className="w-3.5 h-3.5" /> Documento PDF
                <input type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => handleUpload(e.target.files, 'documentos')} />
              </label>
            </div>
            {(f.fotografias.length > 0 || f.videos.length > 0 || f.documentos.length > 0) && (
              <div className="flex flex-wrap gap-2 pt-1">
                {f.fotografias.map((u, idx) => <AuthMediaThumb key={`pf-${idx}`} url={u} tipo="FOTO" name={`Foto ${idx + 1}`} />)}
                {f.videos.map((u, idx) => <span key={`pv-${idx}`} className="text-[11px] px-2 py-1 rounded bg-[var(--surface)] border border-[var(--line)]">Vídeo {idx + 1} anexado</span>)}
                {f.documentos.map((u, idx) => <span key={`pd-${idx}`} className="text-[11px] px-2 py-1 rounded bg-[var(--surface)] border border-[var(--line)]">Doc {idx + 1} anexado</span>)}
              </div>
            )}
          </div>

          <Field label="Nome do cliente / condutor"><Input value={f.assinatura_cliente_nome} onChange={(e) => setF({ ...f, assinatura_cliente_nome: e.target.value })} placeholder="Nome completo de conferência" /></Field>
          <SignaturePad value={f.assinatura_cliente_url} onChange={(url) => setF({ ...f, assinatura_cliente_url: url })} />
          <Field label="Observações"><Textarea rows={2} value={f.observacoes} onChange={(e) => setF({ ...f, observacoes: e.target.value })} /></Field>
        </div>

        {/* Mapa visual interativo de avarias por região */}
        <div className="rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3 flex flex-col items-center">
          <p className="text-xs font-bold mb-1">Mapa de Avarias por Região</p>
          <Input value={dmgText} onChange={(e) => setDmgText(e.target.value)} placeholder="Descrição da avaria" className="h-8 text-xs mb-2" />
          <div className="relative w-[180px] h-[250px] rounded-2xl border-2 border-slate-400 bg-white dark:bg-slate-900">
            <svg viewBox="0 0 100 100" className="w-full h-full opacity-25">
              <rect x="20" y="8" width="60" height="84" rx="14" fill="none" stroke="currentColor" strokeWidth="2" />
              <rect x="26" y="28" width="48" height="44" rx="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
            {CAR_REGIONS.map((reg) => {
              const hasDmg = f.avarias.some((a) => a.regiao === reg.id);
              return (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => addPin(reg)}
                  title={`Marcar avaria em ${reg.id}`}
                  style={{ left: `${reg.x}%`, top: `${reg.y}%` }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center border ${hasDmg ? 'bg-rose-600 text-white border-rose-800' : 'bg-white text-slate-700 border-slate-400 hover:bg-amber-100'}`}
                >
                  {hasDmg ? <AlertTriangle className="w-3 h-3" /> : '+'}
                </button>
              );
            })}
          </div>
          <div className="w-full mt-2 space-y-1 max-h-24 overflow-y-auto text-[11px]">
            {f.avarias.map((a, idx) => (
              <div key={idx} className="flex justify-between bg-[var(--bad-soft)] text-[var(--bad)] px-2 py-0.5 rounded">
                <span>{a.regiao}: {a.descricao}</span>
                <button type="button" onClick={() => setF({ ...f, avarias: f.avarias.filter((_, i) => i !== idx) })}>×</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}
