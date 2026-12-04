// Bridge de Inteligência Artificial para Claude e ChatGPT (OpenAPI 3.0 + Executor)
// Freedom Empresas — https://freedomfinancas.com.br
const { z } = require('zod');
const { TOOLS } = require('../mcp/tools');
const { audit } = require('../lib/audit');
const { can } = require('../lib/permissions');
const { serialize } = require('../lib/money');
const { badRequest, notFound } = require('../lib/errors');
const reports = require('./reports');
const transactions = require('./transactions');
const { today, startOfMonth, endOfMonth, addDays, ym, ymd } = require('../lib/dates');

const TOOL_ALIASES = {
  listar_clientes: 'buscar_clientes',
  clientes: 'buscar_clientes',
  consultar_clientes: 'buscar_clientes',
  listar_fornecedores: 'buscar_fornecedores',
  fornecedores: 'buscar_fornecedores',
  listar_produtos: 'buscar_produtos_servicos',
  listar_servicos: 'buscar_produtos_servicos',
  listar_produtos_servicos: 'buscar_produtos_servicos',
  produtos: 'buscar_produtos_servicos',
  listar_metas_caixa: 'consultar_metas_caixa',
  metas_caixa: 'consultar_metas_caixa',
  contratos: 'listar_contratos',
  propostas: 'listar_propostas',
  lancamentos: 'listar_lancamentos',
  dashboard: 'resumo_executivo',
  resumo: 'resumo_executivo',
  fluxo_caixa: 'fluxo_caixa_projetado',
  empresa: 'dados_empresa',
  auditoria: 'consultar_auditoria',
};

function listToolsForCtx(ctx) {
  return TOOLS
    .filter((t) => !t.perm || can(ctx.papel, t.perm))
    .map((t) => ({
      name: t.name,
      description: t.description,
      params: Object.keys(t.schema || {}),
    }));
}

/**
 * Executa uma ferramenta do MCP em nome da empresa autenticada.
 */
async function executeTool(ctx, toolName, rawArgs = {}, extraBody = null) {
  if (!toolName) {
    throw badRequest(`Informe o parâmetro "tool". Ferramentas disponíveis: ${TOOLS.slice(0, 15).map((t) => t.name).join(', ')}...`);
  }
  const requested = String(toolName || '').trim();
  const canonical = TOOL_ALIASES[requested] || requested;
  const tool = TOOLS.find((t) => t.name === canonical);
  if (!tool) throw notFound(`Ferramenta de IA "${toolName}"`);
  if (tool.perm && !can(ctx.papel, tool.perm)) {
    throw badRequest(`Sua chave de acesso (${ctx.papel}) não tem permissão para a ferramenta "${toolName}"`);
  }

  let parsedArgs = {};
  if (rawArgs === null || rawArgs === undefined) {
    parsedArgs = {};
  } else if (typeof rawArgs === 'string' && rawArgs.trim()) {
    try {
      const obj = JSON.parse(rawArgs);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) parsedArgs = obj;
    } catch {
      throw badRequest('args_json / args deve ser um JSON válido');
    }
  } else if (rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)) {
    parsedArgs = { ...rawArgs };
  }

  if (extraBody && typeof extraBody === 'object') {
    if (typeof extraBody.args_json === 'string' && extraBody.args_json.trim()) {
      try {
        const obj = JSON.parse(extraBody.args_json);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) Object.assign(parsedArgs, obj);
      } catch {
        throw badRequest('args_json / args deve ser um JSON válido');
      }
    }
    if (!Object.keys(parsedArgs).length) {
      for (const [k, v] of Object.entries(extraBody)) {
        if (!['tool', 'args', 'args_json'].includes(k) && v !== undefined) parsedArgs[k] = v;
      }
    }
  }

  const parsed = z.object(tool.schema || {}).safeParse(parsedArgs);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ');
    throw badRequest(`Parâmetros inválidos para "${toolName}": ${msg}`, parsed.error.issues);
  }

  const result = await tool.handler(ctx, parsed.data);
  await audit(ctx, 'execute', 'ai_tool', null, `Executou ferramenta de IA "${toolName}"`, { tool: toolName, args: parsed.data }).catch(() => {});
  return serialize(result);
}

/**
 * Resumo financeiro consolidado formatado para consumo por IA (ChatGPT / Claude).
 */
async function getAiDashboard(ctx, { periodo = 'mes', de, ate } = {}) {
  const hoje = today();
  let fromDate = null;
  let toDate = null;

  switch (String(periodo).toLowerCase()) {
    case 'hoje':
    case 'dia':
      fromDate = hoje;
      toDate = hoje;
      break;
    case 'semana': {
      const d = new Date(hoje);
      const day = d.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      d.setDate(d.getDate() + diffToMonday);
      fromDate = new Date(d);
      const endW = new Date(d);
      endW.setDate(endW.getDate() + 6);
      toDate = endW;
      break;
    }
    case '15d':
      fromDate = addDays(hoje, -14);
      toDate = hoje;
      break;
    case '30d':
      fromDate = addDays(hoje, -29);
      toDate = hoje;
      break;
    case 'personalizado':
      fromDate = de ? new Date(de) : addDays(hoje, -30);
      toDate = ate ? new Date(ate) : hoje;
      break;
    case 'mes':
    default:
      fromDate = startOfMonth(hoje);
      toDate = endOfMonth(hoje);
      break;
  }

  const [recList, despList, aging, cobrancas] = await Promise.all([
    transactions.list(ctx, { tipo: 'RECEITA', from: ymd(fromDate), to: ymd(toDate) }),
    transactions.list(ctx, { tipo: 'DESPESA', from: ymd(fromDate), to: ymd(toDate) }),
    reports.aging(ctx, { tipo: 'RECEITA' }).catch(() => null),
    reports.situacaoCobrancas(ctx, { ref: ym(fromDate), periodo: '30d' }).catch(() => null),
  ]);

  return {
    empresa: ctx.companyName || 'Empresa conectada',
    periodo: {
      tipo: periodo,
      de: ymd(fromDate),
      ate: ymd(toDate),
    },
    receitas: {
      total: recList.resumo.total,
      recebido: recList.resumo.pago,
      em_aberto: recList.resumo.em_aberto,
      vencido: recList.resumo.vencido,
      quantidade: recList.resumo.quantidade,
      taxa_liquidacao_pct: recList.resumo.total > 0 ? Number(((recList.resumo.pago / recList.resumo.total) * 100).toFixed(1)) : 0,
    },
    despesas: {
      total: despList.resumo.total,
      pago: despList.resumo.pago,
      em_aberto: despList.resumo.em_aberto,
      vencido: despList.resumo.vencido,
      quantidade: despList.resumo.quantidade,
    },
    saldo_periodo: Number((recList.resumo.pago - despList.resumo.pago).toFixed(2)),
    inadimplencia: {
      total_vencido: recList.resumo.vencido,
      aging_por_faixa: aging?.faixas || {},
    },
    asaas: cobrancas?.totais || null,
  };
}

/**
 * Gera a especificação OpenAPI 3.0.3 para criação instantânea de Custom GPTs no ChatGPT.
 */
function generateOpenApiSpec(baseUrl = 'https://app.freedomfinancas.com.br') {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Freedom Empresas - AI Financial Agent',
      version: '1.0.0',
      description: 'API corporativa para operar o Freedom Empresas via ChatGPT e Claude: lançamentos financeiros, contas a pagar e receber, assinaturas e cobranças no Asaas, contratos, clientes e dashboards analíticos.',
    },
    servers: [
      {
        url: baseUrl,
        description: 'Servidor da API Freedom Empresas',
      },
    ],
    components: {
      securitySchemes: {
        ApiKeyAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Token Empresarial (fbk_...)',
          description: 'Insira sua Chave de IA do Freedom Empresas gerada em Configurações > Integrações IA.',
        },
      },
    },
    security: [{ ApiKeyAuth: [] }],
    paths: {
      '/api/biz/ai/dashboard': {
        get: {
          summary: 'Dashboard financeiro consolidado',
          description: 'Consulta métricas do período: receitas, despesas, valores recebidos, saldo, vencidos, taxas e inadimplência.',
          operationId: 'getFinancialDashboard',
          parameters: [
            {
              name: 'periodo',
              in: 'query',
              required: false,
              schema: { type: 'string', enum: ['hoje', 'semana', '15d', '30d', 'mes', 'personalizado'], default: 'mes' },
              description: 'Período desejado para análise',
            },
            {
              name: 'de',
              in: 'query',
              required: false,
              schema: { type: 'string', format: 'date' },
              description: 'Data de início (AAAA-MM-DD) se período for personalizado',
            },
            {
              name: 'ate',
              in: 'query',
              required: false,
              schema: { type: 'string', format: 'date' },
              description: 'Data de término (AAAA-MM-DD) se período for personalizado',
            },
          ],
          responses: {
            '200': { description: 'Resumo financeiro retornado com sucesso' },
            '401': { description: 'Token de IA inválido' },
            '403': { description: 'Módulo de IA não contratado na empresa' },
          },
        },
      },
      '/api/biz/ai/receber': {
        post: {
          summary: 'Criar conta a receber',
          description: 'Lança uma nova conta a receber, opcionalmente com parcelamento, repetição mensal e emissão automática de fatura no Asaas (com link de pagamento, boleto e PIX).',
          operationId: 'createContaReceber',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['descricao', 'valor', 'vencimento'],
                  properties: {
                    descricao: { type: 'string', description: 'Descrição da receita ou serviço prestado' },
                    valor: { type: 'number', description: 'Valor total em BRL' },
                    vencimento: { type: 'string', format: 'date', description: 'Vencimento inicial (AAAA-MM-DD)' },
                    cliente: { type: 'string', description: 'Nome ou razão do cliente' },
                    cliente_id: { type: 'string', description: 'ID do cliente cadastrado' },
                    cobrar_asaas: { type: 'boolean', description: 'Gerar cobrança no Asaas com link de pagamento' },
                    forma_pagamento: { type: 'string', enum: ['BOLETO', 'PIX', 'CARTAO', 'UNDEFINED'] },
                    parcelas: { type: 'integer', description: 'Número de parcelas (se parcelado)' },
                    repetir: { type: 'integer', description: 'Número de repetições mensais' },
                    observacoes: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Conta(s) a receber criada(s) com sucesso' } },
        },
      },
      '/api/biz/ai/pagar': {
        post: {
          summary: 'Criar conta a pagar',
          description: 'Lança uma conta a pagar para fornecedor, custo direto ou despesa operacional.',
          operationId: 'createContaPagar',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['descricao', 'valor', 'vencimento'],
                  properties: {
                    descricao: { type: 'string' },
                    valor: { type: 'number' },
                    vencimento: { type: 'string', format: 'date' },
                    fornecedor: { type: 'string', description: 'Nome do fornecedor' },
                    fornecedor_id: { type: 'string' },
                    parcelas: { type: 'integer' },
                    repetir: { type: 'integer' },
                    ja_pago: { type: 'boolean' },
                    observacoes: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Conta a pagar criada com sucesso' } },
        },
      },
      '/api/biz/ai/assinatura-asaas': {
        post: {
          summary: 'Criar assinatura recorrente no Asaas',
          description: 'Cria uma assinatura recorrente no Asaas diretamente. Cadastra o cliente se necessário com CPF/CNPJ, gera o contrato corporativo e disponibiliza o link de pagamento da primeira cobrança.',
          operationId: 'createAsaasSubscription',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['valor'],
                  properties: {
                    cliente_id: { type: 'string', description: 'ID do cliente cadastrado' },
                    cliente: { type: 'string', description: 'Nome do cliente existente' },
                    novo_cliente: {
                      type: 'object',
                      description: 'Dados para cadastrar novo cliente caso não exista',
                      properties: {
                        nome: { type: 'string' },
                        cpf_cnpj: { type: 'string', description: 'CPF ou CNPJ obrigatório para o Asaas' },
                        email: { type: 'string' },
                        celular: { type: 'string' },
                      },
                    },
                    valor: { type: 'number', description: 'Valor por ciclo' },
                    periodicidade: {
                      type: 'string',
                      enum: ['SEMANAL', 'QUINZENAL', 'MENSAL', 'BIMESTRAL', 'TRIMESTRAL', 'SEMESTRAL', 'ANUAL'],
                      default: 'MENSAL',
                    },
                    vencimento: { type: 'string', format: 'date', description: 'Primeiro vencimento (AAAA-MM-DD)' },
                    descricao: { type: 'string', description: 'Descrição da assinatura ou serviço' },
                  },
                },
              },
            },
          },
          responses: { '201': { description: 'Assinatura criada e sincronizada com sucesso' } },
        },
      },
      '/api/biz/ai/sincronizar-asaas': {
        post: {
          summary: 'Sincronizar cobrança com Asaas',
          description: 'Consulta o status de um lançamento diretamente no Asaas para atualizar se foi pago, obter comprovante e baixa automática.',
          operationId: 'syncAsaasPayment',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lancamento_id'],
                  properties: {
                    lancamento_id: { type: 'string', description: 'ID do lançamento no Freedom' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Lançamento sincronizado' } },
        },
      },
      '/api/biz/ai/gerar-link': {
        post: {
          summary: 'Gerar link de pagamento Asaas para conta existente',
          description: 'Gera cobrança no Asaas com fatura, PIX Copia e Cola e boleto para uma conta a receber em aberto.',
          operationId: 'generatePaymentLink',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lancamento_id'],
                  properties: {
                    lancamento_id: { type: 'string' },
                    forma_pagamento: { type: 'string', enum: ['BOLETO', 'PIX', 'CARTAO', 'UNDEFINED'] },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Link e código PIX gerados' } },
        },
      },
      '/api/biz/ai/baixar': {
        post: {
          summary: 'Registrar pagamento ou recebimento (dar baixa)',
          description: 'Registra a liquidação total ou parcial de um lançamento financeiro.',
          operationId: 'payTransaction',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['lancamento_id'],
                  properties: {
                    lancamento_id: { type: 'string' },
                    valor: { type: 'number', description: 'Valor pago (opcional, padrão: saldo total)' },
                    data_pagamento: { type: 'string', format: 'date' },
                    juros_multa: { type: 'number' },
                    desconto: { type: 'number' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Baixa efetuada com sucesso' } },
        },
      },
      '/api/biz/ai/clientes': {
        get: {
          summary: 'Listar e buscar clientes cadastrados',
          description: 'Lista clientes cadastrados com total real no banco e paginação.',
          operationId: 'listClients',
          parameters: [
            { name: 'busca', in: 'query', required: false, schema: { type: 'string' }, description: 'Termo de busca (nome, nome fantasia, CPF/CNPJ ou e-mail)' },
            { name: 'status', in: 'query', required: false, schema: { type: 'string', enum: ['LEAD', 'ATIVO', 'INATIVO', 'CHURN'] }, description: 'Filtrar por status do cliente' },
            { name: 'limite', in: 'query', required: false, schema: { type: 'integer', minimum: 1, maximum: 200 }, description: 'Itens por página (padrão 50, máx 200)' },
            { name: 'pagina', in: 'query', required: false, schema: { type: 'integer', minimum: 1 }, description: 'Página da listagem (padrão 1)' },
          ],
          responses: { '200': { description: 'Lista paginada e total de clientes' } },
        },
      },
      '/api/biz/ai/contratos': {
        get: {
          summary: 'Listar contratos corporativos',
          description: 'Lista contratos recorrentes e pontuais com MRR, ARR e ticket médio.',
          operationId: 'listContracts',
          parameters: [
            { name: 'status', in: 'query', required: false, schema: { type: 'string', enum: ['RASCUNHO', 'ATIVO', 'PAUSADO', 'ENCERRADO', 'CANCELADO'] }, description: 'Filtrar por status do contrato' },
            { name: 'tipo', in: 'query', required: false, schema: { type: 'string', enum: ['RECORRENTE', 'PONTUAL'] }, description: 'Filtrar por tipo de contrato' },
            { name: 'busca', in: 'query', required: false, schema: { type: 'string' }, description: 'Busca por título ou cliente' },
          ],
          responses: { '200': { description: 'Resumo e lista de contratos' } },
        },
      },
      '/api/biz/ai/lancamentos': {
        get: {
          summary: 'Listar lançamentos financeiros',
          description: 'Lista contas a receber e/ou a pagar com filtros por tipo, situação e período.',
          operationId: 'listTransactions',
          parameters: [
            { name: 'tipo', in: 'query', required: false, schema: { type: 'string', enum: ['RECEITA', 'DESPESA'] } },
            { name: 'situacao', in: 'query', required: false, schema: { type: 'string', enum: ['ABERTO', 'VENCIDO', 'A_VENCER', 'PAGO', 'CANCELADO'] } },
            { name: 'de', in: 'query', required: false, schema: { type: 'string' }, description: 'Data inicial (AAAA-MM ou AAAA-MM-DD)' },
            { name: 'ate', in: 'query', required: false, schema: { type: 'string' }, description: 'Data final (AAAA-MM ou AAAA-MM-DD)' },
            { name: 'busca', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'limite', in: 'query', required: false, schema: { type: 'integer', maximum: 500 } },
          ],
          responses: { '200': { description: 'Resumo e lista de lançamentos' } },
        },
      },
      '/api/biz/ai/tools': {
        get: {
          summary: 'Listar ferramentas disponíveis e seus parâmetros',
          description: 'Retorna todas as ferramentas disponíveis no Freedom Empresas com descrição e lista de parâmetros aceitos.',
          operationId: 'listAiTools',
          responses: { '200': { description: 'Lista de ferramentas e parâmetros' } },
        },
      },
      '/api/biz/ai/execute': {
        post: {
          summary: 'Executar qualquer ferramenta avançada do sistema',
          description: 'Executa qualquer uma das ferramentas do catálogo do Freedom Empresas (DRE, contratos, clientes, propostas, estoque, Asaas, etc.). Use listAiTools para descobrir nomes e parâmetros.',
          operationId: 'executeAiTool',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['tool'],
                  properties: {
                    tool: {
                      type: 'string',
                      enum: [...new Set([...TOOLS.map((t) => t.name), ...Object.keys(TOOL_ALIASES)])],
                      description: 'Nome exato da ferramenta (use listAiTools para ver os parâmetros de cada ferramenta)',
                    },
                    args: {
                      type: 'object',
                      additionalProperties: true,
                      properties: {
                        busca: { type: 'string', description: 'Termo de busca' },
                        status: { type: 'string', description: 'Filtro de status' },
                        mes: { type: 'string', description: 'Mês de referência (AAAA-MM)' },
                        de: { type: 'string', description: 'Início do período (AAAA-MM ou AAAA-MM-DD)' },
                        ate: { type: 'string', description: 'Fim do período (AAAA-MM ou AAAA-MM-DD)' },
                        tipo: { type: 'string', description: 'Filtro de tipo' },
                        situacao: { type: 'string', description: 'Filtro de situação' },
                        limite: { type: 'integer', description: 'Limite de registros por página' },
                        pagina: { type: 'integer', description: 'Número da página' },
                        cliente: { type: 'string', description: 'Nome do cliente' },
                        cliente_id: { type: 'string', description: 'ID do cliente' },
                        contrato: { type: 'string', description: 'Nome ou número do contrato' },
                        contrato_id: { type: 'string', description: 'ID do contrato' },
                        fornecedor: { type: 'string', description: 'Nome do fornecedor' },
                        fornecedor_id: { type: 'string', description: 'ID do fornecedor' },
                        id: { type: 'string', description: 'ID do registro' },
                        acao: { type: 'string', description: 'Ação a executar' },
                      },
                      description: 'Objeto com os parâmetros da ferramenta (opcional quando a ferramenta não exige argumentos).',
                    },
                    args_json: {
                      type: 'string',
                      description: 'Alternativa a args: objeto JSON serializado em string (ex.: "{\"mes\":\"2026-12\"}"). Preferir quando o cliente rejeitar objetos genéricos.',
                    },
                  },
                },
              },
            },
          },
          responses: {
            '200': { description: 'Resultado da execução' },
            '400': { description: 'Parâmetro ausente ou inválido (detalha o campo rejeitado)' },
          },
        },
      },
    },
  };
}

module.exports = {
  listToolsForCtx,
  executeTool,
  getAiDashboard,
  generateOpenApiSpec,
};
