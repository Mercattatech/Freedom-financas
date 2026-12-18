// Servidor MCP remoto (Streamable HTTP, sem estado) — /api/biz/mcp
// Conecte no Claude (Configurações › Conectores › Adicionar conector personalizado) com a URL
// e o cabeçalho Authorization: Bearer <chave fbk_...> gerada em Configurações › Integrações IA.
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const prisma = require('../db');
const { TOOLS } = require('./tools');
const { can } = require('../lib/permissions');
const { serialize } = require('../lib/money');
const { contextFromApiKey, API_KEY_PREFIX } = require('../middleware/tenant');
const { getActiveModuleCodes } = require('../services/modules');

const INSTRUCTIONS = `Você está conectado ao Freedom Empresas, ERP financeiro da empresa do usuário.
- Valores em reais (BRL); datas no formato AAAA-MM-DD; meses como AAAA-MM.
- Para perguntas gerais sobre a saúde do negócio, use resumo_executivo ou dashboard_financeiro. Para lucratividade, use margem_contratos, margem_clientes e margem_agencia. Para melhores clientes e LTV, use ranking_clientes.
- Você tem controle total da operação: contas a pagar/receber (inclusive lote, estorno, exclusão), assinaturas/boletos/links/saldo/sync Asaas, emissão/consulta/cancelamento de NFS-e, propostas (inclusive gerar via IA), contratos e reajuste IPCA, produtos/estoque, equipe/horas, metas de caixa & reservas e configurações/membros/auditoria.
- Você pode informar clientes, contratos, fornecedores e produtos pelo nome; se houver ambiguidade, a ferramenta pede o id.
- Antes de ações destrutivas ou de grande impacto (excluir, cancelar contrato, pagar boleto Asaas, emitir NFS-e, estornar, reajustar), confirme valores e datas com o usuário.
- Classifique lançamentos no plano de contas (cadastros_auxiliares) para a DRE e as margens ficarem corretas; despesas de um cliente específico devem ser vinculadas ao contrato.`;

function buildServer(ctx, empresaNome, activeModules = []) {
  const server = new McpServer({ name: 'freedom-empresas', version: '1.0.0' }, { instructions: `${INSTRUCTIONS}\nEmpresa conectada: ${empresaNome}.` });
  for (const tool of TOOLS) {
    if (tool.moduleCode && !activeModules.includes(tool.moduleCode)) continue;
    if (tool.perm && !can(ctx.papel, tool.perm)) continue; // só expõe o que a chave pode fazer
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.schema,
        annotations: { readOnlyHint: !tool.perm || tool.perm === 'relatorios:read', destructiveHint: /cancelar|status|reajustar|excluir|estornar|pagar_boleto|lote/.test(tool.name) },
      },
      async (args) => {
        try {
          const result = await tool.handler(ctx, args || {});
          return { content: [{ type: 'text', text: JSON.stringify(serialize(result), null, 1) }] };
        } catch (e) {
          return { isError: true, content: [{ type: 'text', text: `Erro: ${e.message}` }] };
        }
      },
    );
  }
  return server;
}

async function mcpHandler(req, res) {
  try {
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    const token = (req.headers.authorization || '').split(' ')[1]
      || req.headers['x-api-key']
      || req.query.token
      || req.query.apiKey
      || req.query.key;

    if (!token || !String(token).startsWith(API_KEY_PREFIX)) {
      res.set('WWW-Authenticate', 'Bearer realm="freedom-empresas"');
      return res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: 'Envie a chave de API do Freedom Empresas no cabeçalho Authorization: Bearer fbk_... ou parâmetro ?token=fbk_...' },
        id: null,
      });
    }
    const ctx = await contextFromApiKey(String(token));
    const [company, activeModules] = await Promise.all([
      prisma.bizCompany.findUnique({ where: { id: ctx.companyId }, select: { razao_social: true, nome_fantasia: true } }),
      getActiveModuleCodes(ctx.companyId),
    ]);
    const server = buildServer(ctx, company?.nome_fantasia || company?.razao_social || '', activeModules);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    if (!e.status || e.status >= 500) console.error('[biz mcp]', e);
    if (!res.headersSent) res.status(e.status || 500).json({ jsonrpc: '2.0', error: { code: -32603, message: e.message }, id: null });
  }
}

module.exports = { mcpHandler, buildServer };
