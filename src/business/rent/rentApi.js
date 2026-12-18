// Helpers, constantes e chamadas HTTP do módulo Freedom Rent
import React from 'react';
import { biz, companyStore, API_BASE } from '../api';
import { STATUS_DICT, tStatus, tStatusMeta } from './statusDictionary';

export const rentApi = (path, opts) => biz(`/rent${path}`, opts);

export { STATUS_DICT, tStatus, tStatusMeta };

export async function uploadRentFile(file, folder = 'inspections') {
  const fd = new FormData();
  fd.append('folder', folder);
  fd.append('file', file);
  return biz('/rent/uploads', { method: 'POST', body: fd });
}

export async function fetchRentBlobUrl(urlPath) {
  const token = localStorage.getItem('freedom_access_token');
  const companyId = companyStore.get();
  const full = urlPath.startsWith('http')
    ? urlPath
    : `${API_BASE}${urlPath.startsWith('/api') ? urlPath.slice(4) : urlPath}`;
  const res = await fetch(full, {
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(companyId && { 'x-company-id': companyId }),
    },
  });
  if (!res.ok) throw new Error('Falha ao carregar arquivo protegido');
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function portalFetch(token, path = '', { method = 'GET', body, portalJwt } = {}) {
  const res = await fetch(`${API_BASE}/biz/rent-portal/${encodeURIComponent(token)}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(portalJwt && { Authorization: `Bearer ${portalJwt}` }),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* sem corpo */ }
  if (!res.ok) {
    const err = new Error(data?.message || `Erro ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const VEHICLE_STATUS_LABELS = Object.fromEntries(
  ['DISPONIVEL', 'RESERVADO', 'AGUARDANDO_ENTREGA', 'LOCADO', 'AGUARDANDO_DEVOLUCAO', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'EM_TRANSFERENCIA', 'SINISTRADO', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO', 'VENDIDO', 'INATIVO']
    .map((k) => [k, STATUS_DICT[k]]),
);

export const MODALIDADES = [
  ['DIARIA', 'Locação Diária'],
  ['SEMANAL', 'Semanal'],
  ['MENSAL', 'Mensal'],
  ['MOTORISTA_APP', 'Motorista de App'],
  ['CORPORATIVA', 'Corporativa'],
  ['TERCEIRIZACAO', 'Terceirização de Frota'],
  ['ASSINATURA', 'Assinatura de Veículos'],
];

export const FUNNEL_STAGES = [
  { etapa: 1, nome: 'Cotação' },
  { etapa: 2, nome: 'Pré-reserva' },
  { etapa: 3, nome: 'Análise cadastral' },
  { etapa: 4, nome: 'Reserva confirmada' },
  { etapa: 5, nome: 'Aguardando pagamento/caução' },
  { etapa: 6, nome: 'Aguardando assinatura' },
  { etapa: 7, nome: 'Contrato regularizado' },
  { etapa: 8, nome: 'Preparação do veículo' },
  { etapa: 9, nome: 'Vistoria de saída' },
  { etapa: 10, nome: 'Pronto para entrega' },
  { etapa: 11, nome: 'Veículo entregue' },
  { etapa: 12, nome: 'Locação ativa' },
  { etapa: 13, nome: 'Próximo do vencimento' },
  { etapa: 14, nome: 'Aguardando devolução/renovação' },
  { etapa: 15, nome: 'Vistoria de retorno' },
  { etapa: 16, nome: 'Conferência financeira' },
  { etapa: 17, nome: 'Contrato encerrado' },
];

export const WORK_ORDER_STAGES = [
  { etapa: 1, status: 'PROBLEMA_IDENTIFICADO', nome: '1. Problema identificado' },
  { etapa: 2, status: 'ABERTA', nome: '2. OS aberta' },
  { etapa: 3, status: 'AGUARDANDO_ORCAMENTO', nome: '3. Aguardando orçamento' },
  { etapa: 4, status: 'ORCAMENTO_RECEBIDO', nome: '4. Orçamento recebido' },
  { etapa: 5, status: 'EM_ANALISE', nome: '5. Em análise' },
  { etapa: 6, status: 'APROVADA', nome: '6. Aprovado / Reprovado' },
  { etapa: 7, status: 'AUTORIZADA', nome: '7. Serviço autorizado' },
  { etapa: 8, status: 'EM_EXECUCAO', nome: '8. Em execução' },
  { etapa: 9, status: 'AGUARDANDO_PECAS', nome: '9. Aguardando peças' },
  { etapa: 10, status: 'VISTORIA_TECNICA', nome: '10. Vistoria técnica' },
  { etapa: 11, status: 'CONCLUIDA', nome: '11. Serviço concluído' },
  { etapa: 12, status: 'LIBERADO', nome: '12. Veículo liberado' },
];

export const FINE_STAGES = [
  { etapa: 1, status: 'RECEBIDA', nome: '1. Multa recebida' },
  { etapa: 2, status: 'CONTRATO_IDENTIFICADO', nome: '2. Identificação do contrato' },
  { etapa: 3, status: 'CONFERENCIA_CONDUTOR', nome: '3. Conferência do condutor' },
  { etapa: 4, status: 'CLIENTE_NOTIFICADO', nome: '4. Notificação do cliente' },
  { etapa: 5, status: 'AGUARDANDO_DOCUMENTACAO', nome: '5. Aguardando documentação' },
  { etapa: 6, status: 'CONDUTOR_INDICADO', nome: '6. Indicação do condutor' },
  { etapa: 7, status: 'DEFESA_RECURSO', nome: '7. Defesa ou recurso' },
  { etapa: 8, status: 'AGUARDANDO_PAGAMENTO', nome: '8. Aguardando pagamento' },
  { etapa: 9, status: 'PAGA', nome: '9. Pagamento realizado' },
  { etapa: 10, status: 'COBRANCA_RESSARCIMENTO', nome: '10. Cobrança e ressarcimento' },
  { etapa: 11, status: 'ENCERRADA', nome: '11. Encerramento' },
];

export const TONE_CLASSES = {
  in: 'bg-[var(--in-soft)] text-[var(--in)]',
  bad: 'bg-[var(--bad-soft)] text-[var(--bad)]',
  warn: 'bg-[var(--warn-soft)] text-[var(--warn)]',
  result: 'bg-[var(--result-soft)] text-[var(--result)]',
  neutral: 'bg-[var(--line-2)] text-[var(--ink-2)]',
  muted: 'bg-[var(--line-2)] text-[var(--muted)]',
};

export function VehicleStatusBadge({ status }) {
  const [label, tone] = tStatusMeta(status);
  return React.createElement(
    'span',
    { className: `inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE_CLASSES[tone] || TONE_CLASSES.neutral}` },
    label,
  );
}
