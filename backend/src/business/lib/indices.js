// Consulta oficial do IPCA acumulado 12 meses (Banco Central do Brasil — SGS série 13522)
// e cotação oficial USD/BRL (PTAX Olinda Banco Central com fallback AwesomeAPI e Frankfurter/ECB).
const { today, ymd } = require('./dates');

const BCB_HEADERS = { 'User-Agent': 'FreedomEmpresas/1.0 (+https://www.mercattafreedom.com.br)', Accept: 'application/json' };
let cache = { data: null, expiresAt: 0 };
const fxCache = new Map(); // dateYmd -> { data, expiresAt }

async function fetchJson(url, timeoutMs = 8000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: BCB_HEADERS, signal: ac.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getIpca12m({ force = false } = {}) {
  if (!force && cache.data && Date.now() < cache.expiresAt) return cache.data;

  try {
    const rows = await fetchJson('https://api.bcb.gov.br/dados/serie/bcdata.sgs.13522/dados/ultimos/1?formato=json');
    const last = Array.isArray(rows) ? rows[rows.length - 1] : null;
    const valor = last?.valor != null ? Number(String(last.valor).replace(',', '.')) : NaN;
    if (!Number.isFinite(valor)) throw new Error('Resposta inválida da série 13522');
    const data = { indice: 'IPCA', acumulado_12m: Math.round(valor * 100) / 100, referencia: last.data, fonte: 'Banco Central (SGS 13522)' };
    cache = { data, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
    return data;
  } catch (e1) {
    // Fallback: compõe os últimos 12 meses da série mensal do IPCA (SGS 433)
    const rows = await fetchJson('https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados/ultimos/12?formato=json');
    if (!Array.isArray(rows) || rows.length < 12) throw new Error(`Falha ao consultar IPCA no Banco Central: ${e1.message}`);
    const fator = rows.reduce((acc, r) => acc * (1 + Number(String(r.valor).replace(',', '.')) / 100), 1);
    const acumulado = Math.round((fator - 1) * 10000) / 100;
    const data = { indice: 'IPCA', acumulado_12m: acumulado, referencia: rows[rows.length - 1].data, fonte: 'Banco Central (SGS 433)' };
    cache = { data, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
    return data;
  }
}

const fmtMmDdYyyy = (d) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}-${d.getUTCFullYear()}`;
const round4Local = (v) => Math.round((Number(v) + Number.EPSILON) * 10000) / 10000;

/**
 * Consulta o câmbio oficial USD → BRL (cotação de venda) para uma data (AAAA-MM-DD).
 * Se a data for futura, fim de semana ou feriado, usa o último dia útil com cotação disponível.
 */
async function getUsdBrlRate(dateStr = null, { force = false } = {}) {
  const todayYmd = ymd(today());
  const requested = dateStr ? String(dateStr).slice(0, 10) : todayYmd;
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(requested);
  const refYmd = isValidDate && requested <= todayYmd ? requested : todayYmd;
  const isToday = refYmd === todayYmd;

  if (!force) {
    const cached = fxCache.get(refYmd);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.data, data_solicitada: requested };
    }
  }

  const endDate = new Date(`${refYmd}T12:00:00Z`);
  const startDate = new Date(endDate.getTime() - 10 * 86400000);
  const ttl = isToday ? 2 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const errors = [];

  // 1. Fonte primária: Banco Central do Brasil — PTAX (Olinda)
  try {
    const di = fmtMmDdYyyy(startDate);
    const df = fmtMmDdYyyy(endDate);
    const url = `https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)?@dataInicial='${di}'&@dataFinalCotacao='${df}'&$top=10&$orderby=dataHoraCotacao%20desc&$format=json`;
    const json = await fetchJson(url, 8000);
    const row = Array.isArray(json?.value) ? json.value[0] : null;
    const cotacao = row?.cotacaoVenda != null ? Number(row.cotacaoVenda) : NaN;
    if (!Number.isFinite(cotacao) || cotacao <= 0) throw new Error('Sem cotação PTAX no período');
    const dataCotacao = String(row.dataHoraCotacao || refYmd).slice(0, 10);
    const data = { moeda: 'USD', cotacao: round4Local(cotacao), data_cotacao: dataCotacao, fonte: 'Banco Central (PTAX)' };
    fxCache.set(refYmd, { data, expiresAt: Date.now() + ttl });
    return { ...data, data_solicitada: requested };
  } catch (e) {
    errors.push(`PTAX: ${e.message}`);
  }

  // 2. Fallback 1: AwesomeAPI
  try {
    const endCompact = refYmd.replace(/-/g, '');
    const url = isToday
      ? 'https://economia.awesomeapi.com.br/json/last/USD-BRL'
      : `https://economia.awesomeapi.com.br/json/daily/USD-BRL/10?end_date=${endCompact}`;
    const json = await fetchJson(url, 8000);
    const row = isToday ? json?.USDBRL : (Array.isArray(json) ? json[0] : null);
    const rawRate = row?.ask ?? row?.bid;
    const cotacao = rawRate != null ? Number(rawRate) : NaN;
    if (!Number.isFinite(cotacao) || cotacao <= 0) throw new Error('Sem cotação na AwesomeAPI');
    let dataCotacao = refYmd;
    if (row?.create_date) dataCotacao = String(row.create_date).slice(0, 10);
    else if (row?.timestamp) dataCotacao = ymd(new Date(Number(row.timestamp) * 1000));
    const data = { moeda: 'USD', cotacao: round4Local(cotacao), data_cotacao: dataCotacao, fonte: 'AwesomeAPI' };
    fxCache.set(refYmd, { data, expiresAt: Date.now() + ttl });
    return { ...data, data_solicitada: requested };
  } catch (e) {
    errors.push(`AwesomeAPI: ${e.message}`);
  }

  // 3. Fallback 2: Frankfurter (ECB)
  try {
    const url = isToday
      ? 'https://api.frankfurter.app/latest?from=USD&to=BRL'
      : `https://api.frankfurter.app/${refYmd}?from=USD&to=BRL`;
    const json = await fetchJson(url, 8000);
    const cotacao = json?.rates?.BRL != null ? Number(json.rates.BRL) : NaN;
    if (!Number.isFinite(cotacao) || cotacao <= 0) throw new Error('Sem cotação na Frankfurter');
    const data = { moeda: 'USD', cotacao: round4Local(cotacao), data_cotacao: json.date || refYmd, fonte: 'Frankfurter (ECB)' };
    fxCache.set(refYmd, { data, expiresAt: Date.now() + ttl });
    return { ...data, data_solicitada: requested };
  } catch (e) {
    errors.push(`Frankfurter: ${e.message}`);
  }

  throw new Error(`Falha ao consultar cotação USD/BRL (${errors.join(' | ')})`);
}

/**
 * Próximo dia 1º de janeiro a partir da data de referência.
 * Ex.: 2026-11-23 → 2027-01-01; 2027-01-01 → 2028-01-01.
 */
function nextJanFirst(ref) {
  const d = ref instanceof Date && !Number.isNaN(ref.getTime()) ? ref : today();
  return new Date(Date.UTC(d.getUTCFullYear() + 1, 0, 1));
}

module.exports = { getIpca12m, getUsdBrlRate, nextJanFirst };
