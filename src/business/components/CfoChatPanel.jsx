import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import {
  Send, Sparkles, RotateCcw, AlertTriangle, Loader2, Bot, User, Wrench, Zap, Brain, ExternalLink, X,
} from 'lucide-react';
import { biz } from '../api';
import { cx } from './ui';

const QUICK_PROMPTS = [
  'Faça um diagnóstico completo da saúde financeira da empresa e me diga as 3 prioridades para os próximos 30 dias.',
  'Onde posso cortar custos e aumentar a margem líquida sem prejudicar o crescimento?',
  'Analise meu fluxo de caixa projetado para 90 dias e aponte qualquer risco de aperto.',
  'Monte um plano prático (com aporte mensal e juros compostos) para bater minha meta de caixa e ter 6 meses de fôlego.',
  'Quais clientes e contratos estão gerando mais margem — e quais merecem renegociação ou reajuste?',
  'Faça uma auditoria do meu plano de contas e lançamentos sem classificação para melhorar a confiabilidade da DRE.',
];

const TOOL_LABELS = {
  consultar_lancamentos: 'Lançamentos',
  consultar_dre: 'DRE',
  consultar_margem_contratos: 'Margem de contratos',
  consultar_inadimplencia: 'Inadimplência',
  consultar_fluxo_caixa: 'Fluxo de caixa',
  consultar_clientes_ranking: 'Ranking de clientes',
  consultar_metas_caixa: 'Metas de caixa',
};

function MarkdownMessage({ content }) {
  return (
    <div className="text-sm leading-relaxed text-[var(--ink)] space-y-2 [&_h1]:text-base [&_h1]:font-extrabold [&_h1]:mt-3 [&_h1]:mb-1 [&_h2]:text-[15px] [&_h2]:font-bold [&_h2]:mt-3 [&_h2]:mb-1 [&_h3]:text-sm [&_h3]:font-bold [&_h3]:mt-2.5 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_p]:leading-relaxed [&_strong]:font-bold [&_strong]:text-[var(--ink)] [&_code]:text-xs [&_code]:bg-[var(--line-2)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_blockquote]:border-l-2 [&_blockquote]:border-indigo-500 [&_blockquote]:pl-3 [&_blockquote]:text-[var(--ink-2)] [&_table]:w-full [&_table]:text-xs [&_table]:border-collapse [&_th]:text-left [&_th]:border-b [&_th]:border-[var(--line)] [&_th]:py-1.5 [&_th]:px-2 [&_td]:border-b [&_td]:border-[var(--line-2)] [&_td]:py-1.5 [&_td]:px-2">
      <ReactMarkdown>{content}</ReactMarkdown>
    </div>
  );
}

export default function CfoChatPanel({ variant = 'full', openaiConfigurado = true, aiStatus = null, onOpenFull, onClose }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('fast');
  const [providerPref, setProviderPref] = useState('AUTO');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const providersDisponiveis = aiStatus?.providers_disponiveis || [];
  const hasBothProviders = providersDisponiveis.length > 1;
  const activeProviderLabel = aiStatus?.provider_ativo === 'GEMINI' ? 'Gemini' : aiStatus?.provider_ativo === 'OPENAI' ? 'OpenAI' : null;
  const activeModelName = mode === 'deep' ? aiStatus?.modelos_ativos?.deep : aiStatus?.modelos_ativos?.fast;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text) => {
    const content = String(text ?? input).trim();
    if (!content || loading) return;
    setError('');
    const nextHistory = [...messages, { role: 'user', content }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const res = await biz('/ai/cfo/chat', {
        method: 'POST',
        body: {
          mode,
          provider: hasBothProviders && providerPref !== 'AUTO' ? providerPref : undefined,
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        },
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply || 'Não foi possível gerar uma resposta agora.',
          tools_used: res.tools_used || [],
          provider: res.provider,
          model: res.model,
        },
      ]);
    } catch (e) {
      setError(e?.message || 'Erro ao consultar o Consultor CFO IA.');
    } finally {
      setLoading(false);
    }
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const isDrawer = variant === 'drawer';

  return (
    <div
      className={cx(
        'flex flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden',
        isDrawer ? 'h-full border-0 rounded-none' : 'min-h-[560px] h-[calc(100vh-300px)] max-h-[760px]',
      )}
    >
      {/* Barra superior do chat */}
      <div className="px-4 py-3 border-b border-[var(--line)] bg-[var(--paper)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white grid place-items-center shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold text-[var(--ink)] leading-tight flex items-center gap-1.5">
              Consultor CFO IA
              {activeProviderLabel && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-700 dark:text-indigo-300">
                  {activeProviderLabel}{activeModelName ? ` · ${activeModelName}` : ''}
                </span>
              )}
            </p>
            <p className="text-[11px] text-[var(--muted)]">Especialista em finanças empresariais · lê seus dados reais</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasBothProviders && (
            <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold">
              {[['AUTO', 'Auto'], ['GEMINI', 'Gemini'], ['OPENAI', 'OpenAI']].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setProviderPref(k)}
                  className={cx(
                    'px-2 py-1 rounded-md transition',
                    providerPref === k ? 'bg-[var(--ink)] text-[var(--surface)] shadow-sm' : 'text-[var(--ink-2)] hover:bg-[var(--line-2)]',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--surface)] p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setMode('fast')}
              className={cx(
                'inline-flex items-center gap-1 px-2 py-1 rounded-md transition',
                mode === 'fast' ? 'bg-indigo-600 text-white shadow-sm' : 'text-[var(--ink-2)] hover:bg-[var(--line-2)]',
              )}
              title="Modelo rápido mais recente do provedor"
            >
              <Zap className="w-3 h-3" /> Rápido
            </button>
            <button
              type="button"
              onClick={() => setMode('deep')}
              className={cx(
                'inline-flex items-center gap-1 px-2 py-1 rounded-md transition',
                mode === 'deep' ? 'bg-emerald-600 text-white shadow-sm' : 'text-[var(--ink-2)] hover:bg-[var(--line-2)]',
              )}
              title="Modelo mais avançado disponível do provedor"
            >
              <Brain className="w-3 h-3" /> Profundo
            </button>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => { setMessages([]); setError(''); }}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[11px] font-semibold text-[var(--ink-2)] hover:bg-[var(--line-2)] transition"
              title="Limpar e começar nova conversa"
            >
              <RotateCcw className="w-3 h-3" /> Nova
            </button>
          )}

          {isDrawer && onOpenFull && (
            <Link
              to="/empresas/consultor-ia"
              onClick={onOpenFull}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-[var(--line-2)] transition"
              title="Abrir página completa do Consultor CFO IA"
            >
              <ExternalLink className="w-3 h-3" /> Tela cheia
            </Link>
          )}

          {isDrawer && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--line-2)] transition"
              aria-label="Fechar Consultor CFO IA"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Aviso se OpenAI não estiver configurada */}
      {!openaiConfigurado && (
        <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900/50 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Configure sua chave do Google Gemini ou OpenAI para ativar o Consultor CFO IA.
          </span>
          <Link
            to="/empresas/configuracoes?aba=ia"
            className="font-bold underline whitespace-nowrap hover:opacity-80"
          >
            Configurar chave IA
          </Link>
        </div>
      )}

      {/* Área de mensagens */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!messages.length ? (
          <div className="h-full flex flex-col justify-center items-center text-center px-2 py-6">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 grid place-items-center mb-3">
              <Bot className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              Como posso ajudar nas finanças da sua empresa hoje?
            </h3>
            <p className="text-xs text-[var(--muted)] max-w-md mt-1 mb-5">
              Analiso sua DRE, fluxo de caixa, inadimplência, margens de contratos, classificação de despesas e metas de caixa para entregar recomendações práticas de CFO.
            </p>
            <div className={cx('grid gap-2 w-full max-w-2xl', isDrawer ? 'grid-cols-1' : 'sm:grid-cols-2')}>
              {QUICK_PROMPTS.slice(0, isDrawer ? 4 : 6).map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  disabled={loading}
                  className="text-left p-3 rounded-xl border border-[var(--line)] bg-[var(--paper)] hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 text-xs text-[var(--ink-2)] leading-snug transition disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={cx('flex gap-2.5', m.role === 'user' ? 'justify-end' : 'justify-start')}
            >
              {m.role === 'assistant' && (
                <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white grid place-items-center shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}
              <div
                className={cx(
                  'max-w-[88%] rounded-2xl px-4 py-3',
                  m.role === 'user'
                    ? 'bg-indigo-600 text-white text-sm leading-relaxed rounded-tr-sm'
                    : 'bg-[var(--paper)] border border-[var(--line)] rounded-tl-sm',
                )}
              >
                {m.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{m.content}</p>
                ) : (
                  <>
                    <MarkdownMessage content={m.content} />
                    {(m.tools_used?.length > 0 || m.model) && (
                      <div className="mt-3 pt-2 border-t border-[var(--line)] flex flex-wrap items-center gap-1.5">
                        {m.model && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--line-2)] text-[var(--ink-2)]">
                            {m.provider === 'GEMINI' ? 'Gemini' : m.provider === 'OPENAI' ? 'OpenAI' : 'IA'} · {m.model}
                          </span>
                        )}
                        {m.tools_used?.length > 0 && (
                          <>
                            <Wrench className="w-3 h-3 text-[var(--muted)] ml-1" />
                            <span className="text-[10px] text-[var(--muted)] font-medium">Dados consultados:</span>
                            {m.tools_used.map((t) => (
                              <span
                                key={t}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                              >
                                {TOOL_LABELS[t] || t}
                              </span>
                            ))}
                          </>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
              {m.role === 'user' && (
                <div className="w-7 h-7 rounded-lg bg-[var(--ink)] text-[var(--surface)] grid place-items-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))
        )}

        {loading && (
          <div className="flex gap-2.5 items-start">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 to-emerald-500 text-white grid place-items-center shrink-0">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
            <div className="rounded-2xl rounded-tl-sm bg-[var(--paper)] border border-[var(--line)] px-4 py-3 text-xs text-[var(--muted)] flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
              Analisando seus indicadores, DRE e fluxo de caixa…
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-800 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Campo de envio */}
      <form
        onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
        className="p-3 border-t border-[var(--line)] bg-[var(--paper)] shrink-0"
      >
        <div className="flex items-end gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={isDrawer ? 2 : 1}
            placeholder="Pergunte sobre saúde financeira, margem, caixa, custos ou plano de ação…"
            className="flex-1 resize-none rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 max-h-32"
            disabled={loading}
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="h-10 w-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white grid place-items-center shrink-0 transition disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Enviar pergunta"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        <p className="text-[10px] text-[var(--muted)] mt-1.5 px-1">
          Enter envia · Shift+Enter quebra linha · Consultor CFO IA é exclusivamente leitura e usa os dados reais da empresa.
        </p>
      </form>
    </div>
  );
}
