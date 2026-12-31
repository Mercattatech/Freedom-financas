// Matriz de permissões por papel dentro da empresa (Freedom Empresas + Freedom Rent)
const MATRIX = {
  OWNER: ['*'],
  ADMIN: ['*'],
  GERENTE_FILIAL: [
    'financeiro:write', 'cadastros:write', 'contratos:write', 'relatorios:read',
    'operacional:write', 'comercial:write', 'clientes:write',
    'rent:read', 'rent:fleet:write', 'rent:ops:write', 'rent:contracts:write',
    'rent:workshop:write', 'rent:fines:write', 'rent:finance:write', 'rent:config:write',
  ],
  GESTOR_FROTA: [
    'cadastros:write', 'operacional:write', 'relatorios:read',
    'rent:read', 'rent:fleet:write', 'rent:ops:write', 'rent:workshop:write', 'rent:fines:write',
  ],
  ATENDENTE: [
    'clientes:write', 'comercial:write', 'operacional:write',
    'rent:read', 'rent:ops:write', 'rent:contracts:write',
  ],
  FINANCEIRO: [
    'financeiro:write', 'cadastros:write', 'contratos:write', 'relatorios:read',
    'operacional:write', 'comercial:write', 'clientes:write',
    'rent:read', 'rent:contracts:write', 'rent:finance:write',
  ],
  COMERCIAL: [
    'comercial:write', 'clientes:write',
    'rent:read', 'rent:ops:write', 'rent:contracts:write',
  ],
  OFICINA: [
    'operacional:write',
    'rent:read', 'rent:workshop:write',
  ],
  MULTAS: [
    'rent:read', 'rent:fines:write',
  ],
  VISTORIADOR: [
    'operacional:write',
    'rent:read', 'rent:ops:write',
  ],
  OPERACIONAL: [
    'operacional:write',
    'rent:read', 'rent:fleet:write', 'rent:ops:write',
  ],
  CLIENTE_CORPORATIVO: ['rent:portal:read'],
  AUDITOR: ['relatorios:read', 'rent:read', 'config:read'],
  LEITURA: ['relatorios:read', 'rent:read'],
  // Colaborador: só lança e edita contas a pagar e a receber (sem relatórios, configurações ou MCP)
  COLABORADOR: ['financeiro:write'],
};

const ROLE_LABELS = {
  OWNER: 'Proprietário',
  ADMIN: 'Administrador (acesso total + MCP)',
  GERENTE_FILIAL: 'Gerente de Filial',
  GESTOR_FROTA: 'Gestor de Frota',
  ATENDENTE: 'Atendente',
  COMERCIAL: 'Comercial',
  FINANCEIRO: 'Financeiro',
  OFICINA: 'Responsável pela Oficina',
  MULTAS: 'Responsável por Multas',
  VISTORIADOR: 'Vistoriador',
  OPERACIONAL: 'Operacional',
  CLIENTE_CORPORATIVO: 'Cliente Corporativo',
  AUDITOR: 'Auditor',
  LEITURA: 'Somente leitura',
  COLABORADOR: 'Colaborador (só contas a pagar/receber)',
};

const can = (papel, perm) => {
  const list = MATRIX[papel] || [];
  if (list.includes('*') || list.includes(perm)) return true;
  if (perm === 'clientes:write' && list.includes('cadastros:write')) return true;
  if (perm === 'rent:read' && list.some((p) => p.startsWith('rent:') && p !== 'rent:portal:read')) return true;
  return false;
};

const PAPEIS = Object.keys(MATRIX);

module.exports = { can, PAPEIS, MATRIX, ROLE_LABELS };
