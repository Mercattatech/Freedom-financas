// Hub Multi-LLM (Google Gemini & OpenAI) com descoberta dinâmica dos modelos mais recentes
// Evita modelos travados no código: consulta as APIs oficiais dos provedores e faz cache de 6h.
const crypto = require('crypto');
const { OpenAI, toFile } = require('openai');
const prisma = require('../db');
const configService = require('../../services/configService');
const { encrypt, decrypt, mask } = require('../lib/crypto');
const { badRequest, HttpError } = require('../lib/errors');
const { audit } = require('../lib/audit');

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const MODEL_CACHE = new Map(); // cacheKey -> { fetchedAt, data }
let aiColsReady = false;

const keyHash = (k) => crypto.createHash('sha256').update(String(k || '')).digest('hex').slice(0, 12);

async function ensureAiColumns() {
  if (aiColsReady) return;
  const alters = [
    `ALTER TABLE "biz_company" ADD COLUMN IF NOT EXISTS "openai_api_key" TEXT`,
    `ALTER TABLE "biz_company" ADD COLUMN IF NOT EXISTS "gemini_api_key" TEXT`,
    `ALTER TABLE "biz_company" ADD COLUMN IF NOT EXISTS "ai_provider" TEXT`,
    `ALTER TABLE "biz_company" ADD COLUMN IF NOT EXISTS "ai_model_fast" TEXT`,
    `ALTER TABLE "biz_company" ADD COLUMN IF NOT EXISTS "ai_model_deep" TEXT`,
  ];
  for (const sql of alters) {
    await prisma.$executeRawUnsafe(sql);
  }
  aiColsReady = true;
}

async function readCompanyAiRow(companyId) {
  if (!companyId) return null;
  try {
    await ensureAiColumns();
    const rows = await prisma.$queryRawUnsafe(
      `SELECT "openai_api_key", "gemini_api_key", "ai_provider", "ai_model_fast", "ai_model_deep" FROM "biz_company" WHERE "id" = $1 LIMIT 1`,
      companyId,
    );
    return rows?.[0] || null;
  } catch (e) {
    console.error('[llmProvider readCompanyAiRow]', e.message);
    return null;
  }
}

async function resolveKeys(companyId) {
  const row = await readCompanyAiRow(companyId);
  const companyOpenai = row?.openai_api_key ? decrypt(row.openai_api_key) : null;
  const companyGemini = row?.gemini_api_key ? decrypt(row.gemini_api_key) : null;
  const globalOpenai = await configService.get('OPENAI_API_KEY');
  const globalGemini = await configService.get('GEMINI_API_KEY');

  const openaiKey = companyOpenai || globalOpenai || null;
  const geminiKey = companyGemini || globalGemini || null;

  const prefRaw = String(row?.ai_provider || 'AUTO').toUpperCase();
  const providerPreferido = ['AUTO', 'GEMINI', 'OPENAI'].includes(prefRaw) ? prefRaw : 'AUTO';

  return {
    row,
    companyOpenai,
    companyGemini,
    globalOpenai: Boolean(globalOpenai),
    globalGemini: Boolean(globalGemini),
    openaiKey,
    geminiKey,
    providerPreferido,
    modelFastPref: String(row?.ai_model_fast || '').trim(),
    modelDeepPref: String(row?.ai_model_deep || '').trim(),
  };
}

function parseGeminiVersion(id) {
  const m = String(id || '').match(/gemini-(\d+)(?:\.(\d+))?/i);
  if (!m) return { major: 0, minor: 0 };
  return { major: parseInt(m[1], 10) || 0, minor: parseInt(m[2] || '0', 10) || 0 };
}

function compareVersionsDesc(a, b) {
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  return 0;
}

function humanizeGeminiLabel(id, displayName) {
  if (displayName && String(displayName).trim()) return String(displayName).trim();
  return String(id).replace(/^gemini-/i, 'Gemini ').replace(/-/g, ' ');
}

function classifyGeminiTier(id) {
  const low = String(id).toLowerCase();
  if (low.includes('flash-lite') || low.includes('lite')) return 'lite';
  if (low.includes('flash')) return 'fast';
  if (low.includes('pro')) return 'deep';
  return 'standard';
}

function buildFallbackGeminiCatalog() {
  return {
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', tier: 'fast', preview: false },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', tier: 'deep', preview: false },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash', tier: 'fast', preview: false },
    ],
    recommended: { fast: 'gemini-2.5-flash', deep: 'gemini-2.5-pro' },
    fastCandidates: ['gemini-2.5-flash', 'gemini-2.0-flash'],
    deepCandidates: ['gemini-2.5-pro', 'gemini-2.5-flash'],
    fetchedAt: null,
  };
}

async function fetchGeminiModels(apiKey, forceRefresh = false) {
  if (!apiKey) return buildFallbackGeminiCatalog();
  const cKey = `gemini:${keyHash(apiKey)}`;
  const cached = MODEL_CACHE.get(cKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=${encodeURIComponent(apiKey)}`);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200) || 'Falha ao listar modelos'}`);
  }
  const payload = await res.json();
  const rawList = Array.isArray(payload?.models) ? payload.models : [];

  const EXCLUDE_RE = /(embedding|aqa|imagen|veo|tts|image|robotics|computer-use|vision|bison|gecko|nano|customtools|-001|thinking-exp|learnlm|gemma|audio|live|native-audio|transcribe|omni|argon|carbon|helium|hydrogen|neon|lyria|antigravity|deep-research)/i;

  const filtered = rawList
    .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => ({
      id: String(m.name || '').replace(/^models\//, ''),
      displayName: m.displayName || '',
    }))
    .filter((m) => /^gemini-/i.test(m.id) && !EXCLUDE_RE.test(m.id));

  const enriched = filtered.map((m) => {
    const v = parseGeminiVersion(m.id);
    const preview = /(preview|exp|experimental)/i.test(m.id);
    const isLatestAlias = /-latest$/i.test(m.id);
    const tier = classifyGeminiTier(m.id);
    return {
      id: m.id,
      label: humanizeGeminiLabel(m.id, m.displayName),
      tier,
      preview,
      isLatestAlias,
      ...v,
    };
  });

  // Ordenação: estáveis mais novos primeiro, depois aliases latest, depois previews mais novos
  enriched.sort((a, b) => {
    if (a.preview !== b.preview) return a.preview ? 1 : -1;
    const vc = compareVersionsDesc(a, b);
    if (vc !== 0) return vc;
    if (a.isLatestAlias !== b.isLatestAlias) return a.isLatestAlias ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  const ids = enriched.map((m) => m.id);
  const stableFlash = enriched.filter((m) => m.tier === 'fast' && !m.preview && !m.isLatestAlias).map((m) => m.id);
  const previewFlash = enriched.filter((m) => m.tier === 'fast' && m.preview).map((m) => m.id);
  const stablePro = enriched.filter((m) => m.tier === 'deep' && !m.preview && !m.isLatestAlias).map((m) => m.id);
  const previewPro = enriched.filter((m) => m.tier === 'deep' && m.preview).map((m) => m.id);

  const uniq = (arr) => [...new Set(arr.filter(Boolean))];
  const preferredFast = ['gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'].filter((id) => ids.includes(id));
  const preferredDeep = ['gemini-pro-latest', 'gemini-3.1-pro-preview', 'gemini-flash-latest', 'gemini-3-flash-preview', 'gemini-flash-lite-latest'].filter((id) => ids.includes(id));

  const fastCandidates = uniq([
    ...preferredFast,
    ...stableFlash,
    ...previewFlash,
    'gemini-3.5-flash-lite',
    'gemini-flash-lite-latest',
  ]);
  const deepCandidates = uniq([
    ...preferredDeep,
    ...stablePro,
    ...previewPro,
    ...stableFlash,
    ...previewFlash,
    'gemini-3.5-flash-lite',
  ]);

  const data = {
    models: enriched.map(({ id, label, tier, preview }) => ({ id, label, tier, preview })),
    recommended: {
      fast: fastCandidates[0] || 'gemini-2.5-flash',
      deep: deepCandidates[0] || 'gemini-2.5-pro',
    },
    fastCandidates,
    deepCandidates,
    fetchedAt: new Date().toISOString(),
  };

  MODEL_CACHE.set(cKey, { fetchedAt: Date.now(), data });
  return data;
}

function scoreOpenAIModel(id) {
  const low = String(id).toLowerCase();
  const mGpt = low.match(/^gpt-(\d+)(?:\.(\d+))?/);
  if (mGpt) {
    const major = parseInt(mGpt[1], 10);
    const minor = parseInt(mGpt[2] || '0', 10);
    return major * 100 + minor * 10;
  }
  const mO = low.match(/^o(\d+)/);
  if (mO) return 400 + parseInt(mO[1], 10) * 5;
  return 0;
}

function buildFallbackOpenAICatalog() {
  return {
    models: [
      { id: 'gpt-4.1-mini', label: 'gpt-4.1-mini', tier: 'fast', preview: false },
      { id: 'gpt-4.1', label: 'gpt-4.1', tier: 'deep', preview: false },
      { id: 'gpt-4o-mini', label: 'gpt-4o-mini', tier: 'fast', preview: false },
      { id: 'gpt-4o', label: 'gpt-4o', tier: 'deep', preview: false },
    ],
    recommended: { fast: 'gpt-4.1-mini', deep: 'gpt-4.1' },
    fastCandidates: ['gpt-4.1-mini', 'gpt-4o-mini'],
    deepCandidates: ['gpt-4.1', 'gpt-4o', 'gpt-4o-mini'],
    fetchedAt: null,
  };
}

async function fetchOpenAIModels(apiKey, forceRefresh = false) {
  if (!apiKey) return buildFallbackOpenAICatalog();
  const cKey = `openai:${keyHash(apiKey)}`;
  const cached = MODEL_CACHE.get(cKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.data;
  }

  const openai = new OpenAI({ apiKey });
  const list = await openai.models.list();
  const raw = Array.isArray(list?.data) ? list.data : [];

  const ALLOW_RE = /^(gpt-(4o|4\.\d+|5(\.\d+)?)|o[134](-mini|-pro)?)/i;
  const EXCLUDE_RE = /(realtime|audio|transcribe|tts|whisper|image|dall-e|embedding|moderation|search|codex|instruct|diarize)/i;

  const filtered = raw.filter((m) => ALLOW_RE.test(m.id) && !EXCLUDE_RE.test(m.id));
  const idSet = new Set(filtered.map((m) => m.id));

  // Deduplica snapshots datados (-YYYY-MM-DD) quando o alias canônico existe
  const deduped = filtered.filter((m) => {
    const base = m.id.replace(/-\d{4}-\d{2}-\d{2}$/, '');
    if (base !== m.id && idSet.has(base)) return false;
    return true;
  });

  deduped.sort((a, b) => {
    const sDiff = scoreOpenAIModel(b.id) - scoreOpenAIModel(a.id);
    if (sDiff !== 0) return sDiff;
    return (b.created || 0) - (a.created || 0);
  });

  const models = deduped.map((m) => {
    const low = m.id.toLowerCase();
    const tier = low.includes('nano') ? 'lite' : low.includes('mini') ? 'fast' : 'deep';
    return {
      id: m.id,
      label: m.id,
      tier,
      preview: /(preview|alpha|beta)/i.test(m.id),
    };
  });

  const miniIds = models.filter((m) => m.tier === 'fast' && !m.preview).map((m) => m.id);
  const deepIds = models.filter((m) => m.tier === 'deep' && !m.preview).map((m) => m.id);
  const uniq = (arr) => [...new Set(arr.filter(Boolean))];

  const fastCandidates = uniq([...miniIds, 'gpt-4.1-mini', 'gpt-4o-mini']);
  const deepCandidates = uniq([...deepIds, 'gpt-4.1', 'gpt-4o', 'gpt-4o-mini']);

  const data = {
    models,
    recommended: {
      fast: fastCandidates[0] || 'gpt-4o-mini',
      deep: deepCandidates[0] || 'gpt-4o',
    },
    fastCandidates,
    deepCandidates,
    fetchedAt: new Date().toISOString(),
  };

  MODEL_CACHE.set(cKey, { fetchedAt: Date.now(), data });
  return data;
}

async function getCatalogSafe(provider, apiKey, forceRefresh = false) {
  if (!apiKey) {
    return provider === 'GEMINI' ? buildFallbackGeminiCatalog() : buildFallbackOpenAICatalog();
  }
  try {
    return provider === 'GEMINI'
      ? await fetchGeminiModels(apiKey, forceRefresh)
      : await fetchOpenAIModels(apiKey, forceRefresh);
  } catch (e) {
    console.warn(`[llmProvider ${provider} models]`, e.message);
    const fb = provider === 'GEMINI' ? buildFallbackGeminiCatalog() : buildFallbackOpenAICatalog();
    return { ...fb, erro: e.message };
  }
}

function chooseActiveProvider(keys, requestedProvider) {
  const available = [];
  if (keys.geminiKey) available.push('GEMINI');
  if (keys.openaiKey) available.push('OPENAI');
  if (!available.length) return { providerAtivo: null, available };

  const req = String(requestedProvider || '').toUpperCase();
  if (['GEMINI', 'OPENAI'].includes(req) && available.includes(req)) {
    return { providerAtivo: req, available };
  }

  if (keys.providerPreferido !== 'AUTO' && available.includes(keys.providerPreferido)) {
    return { providerAtivo: keys.providerPreferido, available };
  }

  // AUTO: prioriza Gemini quando ambos estão ativos
  if (available.includes('GEMINI')) return { providerAtivo: 'GEMINI', available };
  return { providerAtivo: 'OPENAI', available };
}

function buildCandidatesForProvider(provider, catalog, tier, prefModel) {
  const baseList = tier === 'deep' ? (catalog.deepCandidates || []) : (catalog.fastCandidates || []);
  const pref = String(prefModel || '').trim();
  // Só aplica preferência manual se pertencer ao provedor atual
  const prefMatches = pref && (
    (provider === 'GEMINI' && /^gemini-/i.test(pref))
    || (provider === 'OPENAI' && /^(gpt-|o[134])/i.test(pref))
  );
  const list = prefMatches ? [pref, ...baseList] : [...baseList];
  return [...new Set(list.filter(Boolean))];
}

async function getAiStatus(ctx, { refresh = false } = {}) {
  const keys = await resolveKeys(ctx.companyId);
  const [geminiCat, openaiCat] = await Promise.all([
    getCatalogSafe('GEMINI', keys.geminiKey, refresh),
    getCatalogSafe('OPENAI', keys.openaiKey, refresh),
  ]);

  const { providerAtivo, available } = chooseActiveProvider(keys, null);
  const activeCat = providerAtivo === 'GEMINI' ? geminiCat : providerAtivo === 'OPENAI' ? openaiCat : null;

  const fastList = providerAtivo && activeCat
    ? buildCandidatesForProvider(providerAtivo, activeCat, 'fast', keys.modelFastPref)
    : [];
  const deepList = providerAtivo && activeCat
    ? buildCandidatesForProvider(providerAtivo, activeCat, 'deep', keys.modelDeepPref)
    : [];

  return {
    configurado: available.length > 0,
    provider_preferido: keys.providerPreferido,
    provider_ativo: providerAtivo,
    providers_disponiveis: available,
    gemini: {
      configurado_empresa: Boolean(keys.companyGemini),
      configurado_global: keys.globalGemini,
      configurado: Boolean(keys.geminiKey),
      chave_mascarada: keys.companyGemini ? mask(keys.companyGemini) : null,
      modelos: geminiCat.models,
      recomendado: geminiCat.recommended,
      atualizado_em: geminiCat.fetchedAt,
      erro: geminiCat.erro || null,
    },
    openai: {
      configurado_empresa: Boolean(keys.companyOpenai),
      configurado_global: keys.globalOpenai,
      configurado: Boolean(keys.openaiKey),
      chave_mascarada: keys.companyOpenai ? mask(keys.companyOpenai) : null,
      modelos: openaiCat.models,
      recomendado: openaiCat.recommended,
      atualizado_em: openaiCat.fetchedAt,
      erro: openaiCat.erro || null,
    },
    model_fast_pref: keys.modelFastPref,
    model_deep_pref: keys.modelDeepPref,
    modelos_ativos: {
      fast: fastList[0] || null,
      deep: deepList[0] || null,
    },
  };
}

async function updateCompanyAiConfig(ctx, body = {}) {
  await ensureAiColumns();
  const conexao = {};

  if (Object.prototype.hasOwnProperty.call(body, 'openai_api_key')) {
    const val = body.openai_api_key;
    if (val === null || val === '') {
      await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "openai_api_key" = NULL WHERE "id" = $1`, ctx.companyId);
      await audit(ctx, 'update', 'empresa', ctx.companyId, 'Chave OpenAI da empresa removida').catch(() => {});
      conexao.openai = { ok: true, removida: true };
    } else {
      const clean = String(val).trim();
      if (!clean.startsWith('sk-')) throw badRequest('A chave da OpenAI deve começar com "sk-".');
      try {
        await fetchOpenAIModels(clean, true);
        conexao.openai = { ok: true };
      } catch (e) {
        conexao.openai = { ok: false, erro: e.message || 'Falha ao validar chave na OpenAI' };
      }
      await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "openai_api_key" = $1 WHERE "id" = $2`, encrypt(clean), ctx.companyId);
      await audit(ctx, 'update', 'empresa', ctx.companyId, 'Chave OpenAI da empresa configurada').catch(() => {});
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'gemini_api_key')) {
    const val = body.gemini_api_key;
    if (val === null || val === '') {
      await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "gemini_api_key" = NULL WHERE "id" = $1`, ctx.companyId);
      await audit(ctx, 'update', 'empresa', ctx.companyId, 'Chave Google Gemini da empresa removida').catch(() => {});
      conexao.gemini = { ok: true, removida: true };
    } else {
      const clean = String(val).trim();
      if (clean.length < 20) throw badRequest('Chave do Google Gemini inválida. Copie a chave completa gerada no Google AI Studio (ex.: AIza... ou AQ....).');
      try {
        await fetchGeminiModels(clean, true);
        conexao.gemini = { ok: true };
      } catch (e) {
        conexao.gemini = { ok: false, erro: e.message || 'Falha ao validar chave no Google Gemini' };
      }
      await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "gemini_api_key" = $1 WHERE "id" = $2`, encrypt(clean), ctx.companyId);
      await audit(ctx, 'update', 'empresa', ctx.companyId, 'Chave Google Gemini da empresa configurada').catch(() => {});
    }
  }

  if (Object.prototype.hasOwnProperty.call(body, 'ai_provider')) {
    const p = String(body.ai_provider || 'AUTO').toUpperCase();
    if (!['AUTO', 'GEMINI', 'OPENAI'].includes(p)) throw badRequest('Provedor de IA inválido. Use AUTO, GEMINI ou OPENAI.');
    await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "ai_provider" = $1 WHERE "id" = $2`, p, ctx.companyId);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'ai_model_fast')) {
    const m = body.ai_model_fast ? String(body.ai_model_fast).trim() : null;
    await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "ai_model_fast" = $1 WHERE "id" = $2`, m, ctx.companyId);
  }

  if (Object.prototype.hasOwnProperty.call(body, 'ai_model_deep')) {
    const m = body.ai_model_deep ? String(body.ai_model_deep).trim() : null;
    await prisma.$executeRawUnsafe(`UPDATE "biz_company" SET "ai_model_deep" = $1 WHERE "id" = $2`, m, ctx.companyId);
  }

  const status = await getAiStatus(ctx, { refresh: true });
  return { ...status, conexao };
}

// Compatibilidade com endpoints legados /company/openai/*
async function getOpenAIStatus(ctx) {
  const s = await getAiStatus(ctx);
  return {
    configurado_empresa: s.openai.configurado_empresa,
    configurado_global: s.openai.configurado_global,
    configurado: s.openai.configurado,
    chave_mascarada: s.openai.chave_mascarada,
  };
}

async function setCompanyOpenAIKey(ctx, apiKey) {
  const res = await updateCompanyAiConfig(ctx, { openai_api_key: apiKey });
  return {
    configurado_empresa: res.openai.configurado_empresa,
    configurado_global: res.openai.configurado_global,
    configurado: res.openai.configurado,
    chave_mascarada: res.openai.chave_mascarada,
    conexao: res.conexao?.openai || { ok: true },
  };
}

async function getOpenAIClient(companyId) {
  const keys = await resolveKeys(companyId);
  if (!keys.openaiKey) {
    throw new HttpError(400, 'Chave da OpenAI não configurada. Cadastre sua chave em Configurações › Controle por IA.');
  }
  return new OpenAI({ apiKey: keys.openaiKey });
}

// ───────────── Helpers de chamada ─────────────
const openaiSupportsTemp = (model) => !/^(o[134]|gpt-5)/i.test(String(model || ''));

function buildExecutionPlan(keys, { geminiCat, openaiCat }, tier, requestedProvider) {
  const { providerAtivo, available } = chooseActiveProvider(keys, requestedProvider);
  if (!providerAtivo) {
    throw new HttpError(400, 'Nenhuma chave de IA configurada. Cadastre uma chave do Google Gemini ou OpenAI em Configurações › Controle por IA.');
  }
  const req = String(requestedProvider || '').toUpperCase();
  const explicit = ['GEMINI', 'OPENAI'].includes(req) && available.includes(req);
  const order = explicit ? [providerAtivo] : [providerAtivo, ...available.filter((p) => p !== providerAtivo)];
  const prefModel = tier === 'deep' ? keys.modelDeepPref : keys.modelFastPref;

  return order.map((provider) => {
    const apiKey = provider === 'GEMINI' ? keys.geminiKey : keys.openaiKey;
    const catalog = provider === 'GEMINI' ? geminiCat : openaiCat;
    const models = buildCandidatesForProvider(provider, catalog, tier, prefModel);
    return { provider, apiKey, models };
  });
}

async function callGeminiRest(apiKey, model, payload, timeoutMs = 15000) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ac.signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Gemini (${model}): timeout após ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    let msg = txt.slice(0, 260);
    try {
      const j = JSON.parse(txt);
      if (j?.error?.message) msg = j.error.message;
    } catch { /* raw text */ }
    throw new Error(`Gemini (${model}) HTTP ${res.status}: ${msg}`);
  }
  return res.json();
}

function extractGeminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => typeof p.text === 'string').map((p) => p.text).join('').trim();
}

function extractGeminiFunctionCalls(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.filter((p) => p.functionCall).map((p) => p.functionCall);
}

function toGeminiToolDeclarations(openaiTools = []) {
  const decls = openaiTools.map((t) => {
    const fn = t.function || t;
    const params = fn.parameters;
    const hasProps = params && params.properties && Object.keys(params.properties).length > 0;
    return {
      name: fn.name,
      description: fn.description || '',
      ...(hasProps ? { parameters: params } : {}),
    };
  });
  return decls.length ? [{ functionDeclarations: decls }] : undefined;
}

// ───────────── API Unificada ─────────────
async function generateJson(ctx, { systemPrompt, userContent, tier = 'fast', provider } = {}) {
  const keys = await resolveKeys(ctx.companyId);
  const [geminiCat, openaiCat] = await Promise.all([
    getCatalogSafe('GEMINI', keys.geminiKey, false),
    getCatalogSafe('OPENAI', keys.openaiKey, false),
  ]);
  const plan = buildExecutionPlan(keys, { geminiCat, openaiCat }, tier, provider);

  const primaryErrors = [];
  const fallbackErrors = [];
  const timeoutMs = tier === 'deep' ? 25000 : 15000;
  for (let sIdx = 0; sIdx < plan.length; sIdx += 1) {
    const step = plan[sIdx];
    const bucket = sIdx === 0 ? primaryErrors : fallbackErrors;
    for (const model of step.models.slice(0, 5)) {
      try {
        if (step.provider === 'GEMINI') {
          const data = await callGeminiRest(step.apiKey, model, {
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.3,
            },
          }, timeoutMs);
          const text = extractGeminiText(data);
          if (text) return { text, provider: 'GEMINI', model };
          throw new Error(`Resposta vazia do modelo ${model}`);
        } else {
          const openai = new OpenAI({ apiKey: step.apiKey });
          const completion = await openai.chat.completions.create({
            model,
            response_format: { type: 'json_object' },
            ...(openaiSupportsTemp(model) ? { temperature: 0.3 } : {}),
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userContent },
            ],
          });
          const text = String(completion.choices?.[0]?.message?.content || '').trim();
          if (text) return { text, provider: 'OPENAI', model };
          throw new Error(`Resposta vazia do modelo ${model}`);
        }
      } catch (e) {
        bucket.push(e.message);
        console.warn(`[llmProvider generateJson fallback] ${step.provider}/${model}:`, e.message);
      }
    }
  }
  const errMsg = primaryErrors[0] || fallbackErrors[0] || 'erro desconhecido';
  throw new HttpError(502, `Falha ao gerar resposta com IA: ${errMsg}`);
}

async function runOpenAIChatWithTools({ apiKey, model, systemPrompt, messages, tools, onToolCall, maxRounds }) {
  const openai = new OpenAI({ apiKey });
  const apiMessages = [{ role: 'system', content: systemPrompt }, ...messages];
  const toolsUsed = [];
  const tempOpt = openaiSupportsTemp(model) ? { temperature: 0.3 } : {};

  let reply = '';
  for (let round = 0; round < maxRounds; round += 1) {
    const completion = await openai.chat.completions.create({
      model,
      messages: apiMessages,
      tools: tools?.length ? tools : undefined,
      tool_choice: tools?.length ? 'auto' : undefined,
      ...tempOpt,
    });
    const msg = completion.choices?.[0]?.message;
    if (!msg) break;

    if (msg.tool_calls && msg.tool_calls.length > 0 && onToolCall) {
      apiMessages.push(msg);
      for (const tc of msg.tool_calls) {
        const fnName = tc.function?.name;
        let parsedArgs = {};
        try {
          parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
        } catch {
          parsedArgs = {};
        }
        let result;
        try {
          result = await onToolCall(fnName, parsedArgs);
        } catch (err) {
          result = { erro: err.message || 'Falha ao consultar ferramenta' };
        }
        if (!toolsUsed.includes(fnName)) toolsUsed.push(fnName);
        apiMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(result).slice(0, 14000),
        });
      }
      continue;
    }

    reply = String(msg.content || '').trim();
    break;
  }

  if (!reply) {
    const final = await openai.chat.completions.create({
      model,
      messages: apiMessages,
      ...tempOpt,
    });
    reply = String(final.choices?.[0]?.message?.content || '').trim();
  }

  return { reply, tools_used: toolsUsed, provider: 'OPENAI', model };
}

async function runGeminiChatWithTools({ apiKey, model, systemPrompt, messages, tools, onToolCall, maxRounds, timeoutMs = 15000 }) {
  const geminiTools = toGeminiToolDeclarations(tools);
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));
  const toolsUsed = [];

  let reply = '';
  for (let round = 0; round < maxRounds; round += 1) {
    const data = await callGeminiRest(apiKey, model, {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      ...(geminiTools ? { tools: geminiTools } : {}),
      generationConfig: { temperature: 0.3 },
    }, timeoutMs);

    const candidateContent = data?.candidates?.[0]?.content;
    const calls = extractGeminiFunctionCalls(data);

    if (calls.length > 0 && candidateContent && onToolCall) {
      // Preserva o content bruto (inclui thoughtSignature em Gemini 2.5/3)
      contents.push(candidateContent);
      const responseParts = [];
      for (const call of calls) {
        const fnName = call.name;
        const parsedArgs = call.args && typeof call.args === 'object' ? call.args : {};
        let result;
        try {
          result = await onToolCall(fnName, parsedArgs);
        } catch (err) {
          result = { erro: err.message || 'Falha ao consultar ferramenta' };
        }
        if (!toolsUsed.includes(fnName)) toolsUsed.push(fnName);
        const safeStr = JSON.stringify(result).slice(0, 14000);
        let safeObj;
        try {
          safeObj = JSON.parse(safeStr);
          if (!safeObj || typeof safeObj !== 'object' || Array.isArray(safeObj)) {
            safeObj = { result: safeObj };
          }
        } catch {
          safeObj = { result: safeStr };
        }
        responseParts.push({
          functionResponse: {
            name: fnName,
            response: safeObj,
          },
        });
      }
      contents.push({ role: 'user', parts: responseParts });
      continue;
    }

    reply = extractGeminiText(data);
    break;
  }

  if (!reply) {
    const finalData = await callGeminiRest(apiKey, model, {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { temperature: 0.3 },
    }, timeoutMs);
    reply = extractGeminiText(finalData);
  }

  return { reply, tools_used: toolsUsed, provider: 'GEMINI', model };
}

async function chatWithTools(ctx, { systemPrompt, messages, tools = [], onToolCall, mode = 'fast', provider, maxRounds = 3 } = {}) {
  const tier = mode === 'deep' ? 'deep' : 'fast';
  const keys = await resolveKeys(ctx.companyId);
  const [geminiCat, openaiCat] = await Promise.all([
    getCatalogSafe('GEMINI', keys.geminiKey, false),
    getCatalogSafe('OPENAI', keys.openaiKey, false),
  ]);
  const plan = buildExecutionPlan(keys, { geminiCat, openaiCat }, tier, provider);
  const timeoutMs = tier === 'deep' ? 25000 : 15000;

  const primaryErrors = [];
  const fallbackErrors = [];
  for (let sIdx = 0; sIdx < plan.length; sIdx += 1) {
    const step = plan[sIdx];
    const bucket = sIdx === 0 ? primaryErrors : fallbackErrors;
    for (const model of step.models.slice(0, 5)) {
      try {
        if (step.provider === 'GEMINI') {
          return await runGeminiChatWithTools({ apiKey: step.apiKey, model, systemPrompt, messages, tools, onToolCall, maxRounds, timeoutMs });
        }
        return await runOpenAIChatWithTools({ apiKey: step.apiKey, model, systemPrompt, messages, tools, onToolCall, maxRounds });
      } catch (e) {
        bucket.push(e.message);
        console.warn(`[llmProvider chatWithTools fallback] ${step.provider}/${model}:`, e.message);
      }
    }
  }
  const errMsg = primaryErrors[0] || fallbackErrors[0] || 'erro desconhecido';
  throw new HttpError(502, `Falha ao consultar IA: ${errMsg}`);
}

async function transcribeAudio(ctx, { buffer, filename = 'reuniao.webm', mimeType = 'audio/webm', provider } = {}) {
  if (!buffer?.length) throw badRequest('Nenhum áudio enviado para transcrição.');
  const keys = await resolveKeys(ctx.companyId);
  const [geminiCat, openaiCat] = await Promise.all([
    getCatalogSafe('GEMINI', keys.geminiKey, false),
    getCatalogSafe('OPENAI', keys.openaiKey, false),
  ]);
  const plan = buildExecutionPlan(keys, { geminiCat, openaiCat }, 'fast', provider);

  const primaryErrors = [];
  const fallbackErrors = [];
  for (let sIdx = 0; sIdx < plan.length; sIdx += 1) {
    const step = plan[sIdx];
    const bucket = sIdx === 0 ? primaryErrors : fallbackErrors;
    if (step.provider === 'GEMINI') {
      for (const model of step.models.slice(0, 5)) {
        try {
          const data = await callGeminiRest(step.apiKey, model, {
            contents: [
              {
                role: 'user',
                parts: [
                  { text: 'Transcreva fielmente todo o áudio a seguir em português do Brasil. Retorne apenas a transcrição, sem comentários adicionais.' },
                  { inlineData: { mimeType: mimeType || 'audio/webm', data: buffer.toString('base64') } },
                ],
              },
            ],
            generationConfig: { temperature: 0.1 },
          }, 25000);
          const text = extractGeminiText(data);
          if (text) return { text, provider: 'GEMINI', model };
          throw new Error(`Transcrição vazia do modelo ${model}`);
        } catch (e) {
          bucket.push(e.message);
          console.warn(`[llmProvider transcribeAudio fallback] GEMINI/${model}:`, e.message);
        }
      }
    } else {
      try {
        const openai = new OpenAI({ apiKey: step.apiKey });
        const ext = (String(filename).split('.').pop() || 'webm').toLowerCase();
        const safeName = ['mp3', 'mp4', 'mpeg', 'mpga', 'm4a', 'wav', 'webm', 'ogg', 'flac'].includes(ext) ? filename : 'reuniao.webm';
        const file = await toFile(buffer, safeName, { type: mimeType || 'audio/webm' });
        const res = await openai.audio.transcriptions.create({ file, model: 'whisper-1', language: 'pt' });
        return { text: String(res?.text || '').trim(), provider: 'OPENAI', model: 'whisper-1' };
      } catch (e) {
        bucket.push(e.message);
        console.warn(`[llmProvider transcribeAudio fallback] OPENAI:`, e.message);
      }
    }
  }
  const errMsg = primaryErrors[0] || fallbackErrors[0] || 'erro desconhecido';
  throw new HttpError(502, `Falha ao transcrever áudio: ${errMsg}`);
}

module.exports = {
  getAiStatus,
  updateCompanyAiConfig,
  getOpenAIStatus,
  setCompanyOpenAIKey,
  getOpenAIClient,
  generateJson,
  chatWithTools,
  transcribeAudio,
};
