// Ferramentas MCP do módulo Freedom Rent — expostas apenas quando LOCADORA_VEICULOS está ativo na empresa
const { z } = require('zod');
const fleet = require('./services/fleet');
const ops = require('./services/operations');
const maint = require('./services/maintenance');
const analytics = require('./services/analytics');

const RENT_TOOLS = [
  {
    name: 'rent_resumo_executivo',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Dashboard executivo da locadora: frota total, disponíveis, locados, taxa de ocupação, entregas/devoluções, faturamento, inadimplência e rentabilidade.',
    schema: {
      branch_id: z.string().optional().describe('Filtrar por filial'),
      modalidade: z.string().optional().describe('Filtrar por modalidade de locação'),
    },
    handler: (ctx, a) => analytics.getDashboard(ctx, a),
  },
  {
    name: 'rent_listar_frota',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Lista veículos da frota com status, quilometragem, filial e categoria.',
    schema: {
      status: z.string().optional().describe('Filtrar por status operacional'),
      q: z.string().optional().describe('Buscar por placa, marca, modelo ou código interno'),
    },
    handler: (ctx, a) => fleet.listVehicles(ctx, a),
  },
  {
    name: 'rent_disponibilidade',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Consulta disponibilidade da frota em um período para reservas e locações.',
    schema: {
      from: z.string().optional().describe('Data inicial YYYY-MM-DD'),
      to: z.string().optional().describe('Data final YYYY-MM-DD'),
    },
    handler: (ctx, a) => ops.getAvailability(ctx, a),
  },
  {
    name: 'rent_registrar_km',
    perm: 'rent:ops:write',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Registra nova quilometragem de um veículo (com bloqueio contra regressão).',
    schema: {
      vehicle_id: z.string().describe('ID do veículo'),
      km_novo: z.number().describe('Nova quilometragem'),
      origem: z.string().optional().describe('Origem do registro'),
    },
    handler: (ctx, a) => fleet.recordMileage(ctx, a.vehicle_id, a),
  },
  {
    name: 'rent_rentabilidade_frota',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Retorna receita, custos diretos/fixos, ocupação, resultado e ROI por veículo.',
    schema: {},
    handler: (ctx, a) => analytics.getProfitability(ctx, a),
  },
  {
    name: 'rent_alertas_operacionais',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Lista alertas de documentação, CNH, multas, manutenções e atrasos.',
    schema: { status: z.string().optional() },
    handler: (ctx, a) => analytics.listAlerts(ctx, a),
  },
  {
    name: 'rent_manutencoes_vencendo',
    perm: 'rent:read',
    moduleCode: 'LOCADORA_VEICULOS',
    description: 'Lista veículos com manutenção preventiva próxima ou vencida por km ou tempo.',
    schema: {},
    handler: (ctx) => maint.getMaintenanceDue(ctx),
  },
];

module.exports = { RENT_TOOLS };
