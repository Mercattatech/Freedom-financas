// Constantes de domínio do módulo Freedom Rent (Locadoras de Veículos)

const VEHICLE_STATUSES = [
  'DISPONIVEL',
  'RESERVADO',
  'AGUARDANDO_ENTREGA',
  'LOCADO',
  'AGUARDANDO_DEVOLUCAO',
  'EM_PREPARACAO',
  'EM_HIGIENIZACAO',
  'EM_MANUTENCAO_PREVENTIVA',
  'EM_MANUTENCAO_CORRETIVA',
  'EM_OFICINA',
  'EM_TRANSFERENCIA',
  'SINISTRADO',
  'BLOQUEADO_DOCUMENTACAO',
  'BLOQUEADO_ADMINISTRATIVO',
  'EM_DESMOBILIZACAO',
  'VENDIDO',
  'INATIVO',
];

const NON_ALLOCATABLE_STATUSES = new Set([
  'LOCADO',
  'AGUARDANDO_DEVOLUCAO',
  'EM_MANUTENCAO_PREVENTIVA',
  'EM_MANUTENCAO_CORRETIVA',
  'EM_OFICINA',
  'SINISTRADO',
  'BLOQUEADO_DOCUMENTACAO',
  'BLOQUEADO_ADMINISTRATIVO',
  'EM_DESMOBILIZACAO',
  'VENDIDO',
  'INATIVO',
]);

// Mapa de transições válidas entre estados operacionais do veículo
const VALID_STATUS_TRANSITIONS = {
  DISPONIVEL: ['RESERVADO', 'AGUARDANDO_ENTREGA', 'LOCADO', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'EM_TRANSFERENCIA', 'SINISTRADO', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO', 'INATIVO'],
  RESERVADO: ['DISPONIVEL', 'AGUARDANDO_ENTREGA', 'LOCADO', 'EM_PREPARACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'SINISTRADO', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO'],
  AGUARDANDO_ENTREGA: ['DISPONIVEL', 'RESERVADO', 'LOCADO', 'EM_PREPARACAO', 'EM_MANUTENCAO_CORRETIVA', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO'],
  LOCADO: ['AGUARDANDO_DEVOLUCAO', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'DISPONIVEL', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'SINISTRADO', 'BLOQUEADO_ADMINISTRATIVO'],
  AGUARDANDO_DEVOLUCAO: ['LOCADO', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'DISPONIVEL', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'SINISTRADO'],
  EM_PREPARACAO: ['DISPONIVEL', 'RESERVADO', 'AGUARDANDO_ENTREGA', 'EM_HIGIENIZACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_OFICINA', 'BLOQUEADO_DOCUMENTACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO'],
  EM_HIGIENIZACAO: ['DISPONIVEL', 'EM_PREPARACAO', 'RESERVADO', 'AGUARDANDO_ENTREGA', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA'],
  EM_MANUTENCAO_PREVENTIVA: ['DISPONIVEL', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_OFICINA', 'EM_MANUTENCAO_CORRETIVA', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO'],
  EM_MANUTENCAO_CORRETIVA: ['DISPONIVEL', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_OFICINA', 'SINISTRADO', 'EM_DESMOBILIZACAO', 'INATIVO'],
  EM_OFICINA: ['DISPONIVEL', 'EM_PREPARACAO', 'EM_HIGIENIZACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'SINISTRADO', 'EM_DESMOBILIZACAO', 'INATIVO'],
  EM_TRANSFERENCIA: ['DISPONIVEL', 'EM_PREPARACAO', 'RESERVADO', 'EM_OFICINA', 'SINISTRADO', 'BLOQUEADO_ADMINISTRATIVO'],
  SINISTRADO: ['EM_OFICINA', 'EM_MANUTENCAO_CORRETIVA', 'EM_DESMOBILIZACAO', 'VENDIDO', 'INATIVO', 'DISPONIVEL'],
  BLOQUEADO_DOCUMENTACAO: ['DISPONIVEL', 'EM_PREPARACAO', 'BLOQUEADO_ADMINISTRATIVO', 'EM_DESMOBILIZACAO', 'INATIVO'],
  BLOQUEADO_ADMINISTRATIVO: ['DISPONIVEL', 'EM_PREPARACAO', 'BLOQUEADO_DOCUMENTACAO', 'EM_MANUTENCAO_PREVENTIVA', 'EM_MANUTENCAO_CORRETIVA', 'EM_DESMOBILIZACAO', 'INATIVO'],
  EM_DESMOBILIZACAO: ['DISPONIVEL', 'VENDIDO', 'INATIVO', 'BLOQUEADO_ADMINISTRATIVO'],
  VENDIDO: ['INATIVO'],
  INATIVO: ['DISPONIVEL', 'EM_PREPARACAO', 'EM_DESMOBILIZACAO'],
};

const RENTAL_MODALITIES = [
  'DIARIA',
  'SEMANAL',
  'MENSAL',
  'MOTORISTA_APP',
  'CORPORATIVA',
  'TERCEIRIZACAO',
  'ASSINATURA',
];

// 17 etapas do funil operacional de locação
const FUNNEL_STAGES = [
  { etapa: 1, codigo: 'COTACAO', nome: 'Cotação', obrigatorios: [] },
  { etapa: 2, codigo: 'PRE_RESERVA', nome: 'Pré-reserva', obrigatorios: [] },
  { etapa: 3, codigo: 'ANALISE_CADASTRAL', nome: 'Análise cadastral', obrigatorios: ['client_id'] },
  { etapa: 4, codigo: 'RESERVA_CONFIRMADA', nome: 'Reserva confirmada', obrigatorios: ['client_id'] },
  { etapa: 5, codigo: 'AGUARDANDO_PAGAMENTO_CAUCAO', nome: 'Aguardando pagamento ou caução', obrigatorios: ['client_id'] },
  { etapa: 6, codigo: 'AGUARDANDO_ASSINATURA', nome: 'Aguardando assinatura', obrigatorios: ['client_id'] },
  { etapa: 7, codigo: 'CONTRATO_REGULARIZADO', nome: 'Contrato regularizado', obrigatorios: ['client_id', 'contrato_assinado'] },
  { etapa: 8, codigo: 'PREPARACAO_VEICULO', nome: 'Preparação do veículo', obrigatorios: ['vehicle_id'] },
  { etapa: 9, codigo: 'VISTORIA_SAIDA', nome: 'Vistoria de saída', obrigatorios: ['vehicle_id'] },
  { etapa: 10, codigo: 'PRONTO_PARA_ENTREGA', nome: 'Pronto para entrega', obrigatorios: ['vehicle_id', 'contrato_assinado'] },
  { etapa: 11, codigo: 'VEICULO_ENTREGUE', nome: 'Veículo entregue', obrigatorios: ['vehicle_id'] },
  { etapa: 12, codigo: 'LOCACAO_ATIVA', nome: 'Locação ativa', obrigatorios: ['vehicle_id'] },
  { etapa: 13, codigo: 'PROXIMO_VENCIMENTO', nome: 'Próximo do vencimento', obrigatorios: ['vehicle_id'] },
  { etapa: 14, codigo: 'AGUARDANDO_DEVOLUCAO_RENOVACAO', nome: 'Aguardando devolução ou renovação', obrigatorios: ['vehicle_id'] },
  { etapa: 15, codigo: 'VISTORIA_RETORNO', nome: 'Vistoria de retorno', obrigatorios: ['vehicle_id'] },
  { etapa: 16, codigo: 'CONFERENCIA_FINANCEIRA', nome: 'Conferência financeira', obrigatorios: ['vehicle_id'] },
  { etapa: 17, codigo: 'CONTRATO_ENCERRADO', nome: 'Contrato encerrado', obrigatorios: [] },
];

// 12 etapas do fluxo de oficina/manutenção
const WORK_ORDER_STAGES = [
  { etapa: 1, status: 'PROBLEMA_IDENTIFICADO', nome: 'Problema identificado' },
  { etapa: 2, status: 'ABERTA', nome: 'Ordem de serviço aberta' },
  { etapa: 3, status: 'AGUARDANDO_ORCAMENTO', nome: 'Aguardando orçamento' },
  { etapa: 4, status: 'ORCAMENTO_RECEBIDO', nome: 'Orçamento recebido' },
  { etapa: 5, status: 'EM_ANALISE', nome: 'Em análise' },
  { etapa: 6, status: 'APROVADA', nome: 'Aprovado / Reprovado' },
  { etapa: 7, status: 'AUTORIZADA', nome: 'Serviço autorizado' },
  { etapa: 8, status: 'EM_EXECUCAO', nome: 'Em execução' },
  { etapa: 9, status: 'AGUARDANDO_PECAS', nome: 'Aguardando peças' },
  { etapa: 10, status: 'VISTORIA_TECNICA', nome: 'Vistoria técnica' },
  { etapa: 11, status: 'CONCLUIDA', nome: 'Serviço concluído' },
  { etapa: 12, status: 'LIBERADO', nome: 'Veículo liberado' },
];

// 11 etapas do fluxo de multas
const FINE_STAGES = [
  { etapa: 1, status: 'RECEBIDA', nome: 'Multa recebida' },
  { etapa: 2, status: 'CONTRATO_IDENTIFICADO', nome: 'Identificação do contrato' },
  { etapa: 3, status: 'CONFERENCIA_CONDUTOR', nome: 'Conferência do condutor' },
  { etapa: 4, status: 'CLIENTE_NOTIFICADO', nome: 'Notificação do cliente' },
  { etapa: 5, status: 'AGUARDANDO_DOCUMENTACAO', nome: 'Aguardando documentação' },
  { etapa: 6, status: 'CONDUTOR_INDICADO', nome: 'Indicação do condutor' },
  { etapa: 7, status: 'DEFESA_RECURSO', nome: 'Defesa ou recurso' },
  { etapa: 8, status: 'AGUARDANDO_PAGAMENTO', nome: 'Aguardando pagamento' },
  { etapa: 9, status: 'PAGA', nome: 'Pagamento realizado' },
  { etapa: 10, status: 'COBRANCA_RESSARCIMENTO', nome: 'Cobrança ou ressarcimento' },
  { etapa: 11, status: 'ENCERRADA', nome: 'Encerramento' },
];

// 21 eventos de comunicação automatizada
const AUTOMATION_EVENTS = [
  { evento: 'RESERVA_CONFIRMADA', nome: 'Reserva confirmada', canal: 'WHATSAPP', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Olá {{cliente_nome}}, sua reserva {{codigo}} do veículo {{veiculo}} foi confirmada para {{data_retirada}}.' },
  { evento: 'DOCUMENTACAO_PENDENTE', nome: 'Documentação pendente', canal: 'WHATSAPP', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Olá {{cliente_nome}}, precisamos da sua CNH/comprovante atualizado para liberar o contrato {{codigo}}.' },
  { evento: 'CONTRATO_DISPONIVEL', nome: 'Contrato disponível', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Seu contrato de locação {{codigo}} está pronto para conferência e assinatura eletrônica.' },
  { evento: 'CONTRATO_ASSINADO', nome: 'Contrato assinado', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Contrato {{codigo}} assinado com sucesso. Evidências registradas no Freedom Rent.' },
  { evento: 'PAGAMENTO_PENDENTE', nome: 'Pagamento pendente', canal: 'WHATSAPP', antecedencia_horas: 24, destinatario: 'CLIENTE', template: 'Lembrete: há uma cobrança em aberto no valor de {{valor}} com vencimento em {{vencimento}}.' },
  { evento: 'CAUCAO_CONFIRMADA', nome: 'Caução confirmada', canal: 'WHATSAPP', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Recebemos a confirmação da caução de {{valor_caucao}} referente ao contrato {{codigo}}.' },
  { evento: 'VEICULO_EM_PREPARACAO', nome: 'Veículo em preparação', canal: 'WHATSAPP', antecedencia_horas: 4, destinatario: 'CLIENTE', template: 'Seu veículo {{veiculo}} ({{placa}}) entrou em preparação e higienização para retirada.' },
  { evento: 'VEICULO_PRONTO', nome: 'Veículo pronto', canal: 'WHATSAPP', antecedencia_horas: 2, destinatario: 'CLIENTE', template: 'Tudo pronto! O veículo {{veiculo}} ({{placa}}) já aguarda você em {{filial_retirada}}.' },
  { evento: 'RETIRADA_AGENDADA', nome: 'Retirada agendada', canal: 'WHATSAPP', antecedencia_horas: 12, destinatario: 'CLIENTE', template: 'Lembrete de retirada agendada para {{data_retirada}} em {{filial_retirada}}.' },
  { evento: 'ENTREGA_CONFIRMADA', nome: 'Entrega confirmada', canal: 'WHATSAPP', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Entrega do veículo {{veiculo}} ({{placa}}) confirmada com {{km_saida}} km.' },
  { evento: 'LOCACAO_INICIADA', nome: 'Locação iniciada', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Sua locação {{codigo}} foi iniciada. Acompanhe tudo pelo Portal do Cliente: {{portal_url}}.' },
  { evento: 'MANUTENCAO_PROXIMA', nome: 'Manutenção próxima', canal: 'WHATSAPP', antecedencia_horas: 48, destinatario: 'CONDUTOR', template: 'Atenção: o veículo {{veiculo}} ({{placa}}) está próximo da manutenção preventiva. Agende parada.' },
  { evento: 'PAGAMENTO_VENCENDO', nome: 'Pagamento vencendo', canal: 'WHATSAPP', antecedencia_horas: 48, destinatario: 'CLIENTE', template: 'Sua parcela de {{valor}} vence em {{vencimento}}. Evite encargos mantendo em dia.' },
  { evento: 'LOCACAO_PROXIMA_VENCIMENTO', nome: 'Locação próxima do vencimento', canal: 'WHATSAPP', antecedencia_horas: 48, destinatario: 'CLIENTE', template: 'Seu contrato {{codigo}} vence em {{data_fim}}. Deseja renovar ou agendar devolução?' },
  { evento: 'RENOVACAO_DISPONIVEL', nome: 'Renovação disponível', canal: 'WHATSAPP', antecedencia_horas: 72, destinatario: 'CLIENTE', template: 'Renove sua locação {{codigo}} com um clique pelo Portal do Cliente.' },
  { evento: 'DEVOLUCAO_AGENDADA', nome: 'Devolução agendada', canal: 'WHATSAPP', antecedencia_horas: 12, destinatario: 'CLIENTE', template: 'Devolução agendada para {{data_fim}} em {{filial_devolucao}}.' },
  { evento: 'ATRASO_DEVOLUCAO', nome: 'Atraso na devolução', canal: 'WHATSAPP', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Identificamos atraso na devolução do veículo {{placa}}. Entre em contato com a filial.' },
  { evento: 'MULTA_IDENTIFICADA', nome: 'Multa identificada', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Infração {{auto_infracao}} identificada durante o contrato {{codigo}}. Prazo de indicação: {{prazo}}.' },
  { evento: 'SINISTRO_REGISTRADO', nome: 'Sinistro registrado', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'OPERACIONAL', template: 'Sinistro {{codigo}} registrado para o veículo {{placa}}. Acionar assistência/seguradora.' },
  { evento: 'CONTRATO_ENCERRADO', nome: 'Contrato encerrado', canal: 'EMAIL', antecedencia_horas: 0, destinatario: 'CLIENTE', template: 'Contrato {{codigo}} encerrado e conferido. Agradecemos por rodar com a {{empresa}}!' },
  { evento: 'PESQUISA_SATISFACAO', nome: 'Pesquisa de satisfação', canal: 'WHATSAPP', antecedencia_horas: 24, destinatario: 'CLIENTE', template: 'Como foi sua experiência com o veículo {{veiculo}}? Avalie de 0 a 10!' },
];

const INTEGRATION_PROVIDERS = [
  { provedor: 'SERPRO', nome: 'Serpro — Consulta RENAVAM / CNH', categoria: 'GOVERNAMENTAL', oficial: true },
  { provedor: 'SENATRAN', nome: 'Senatran — Consulta Online (Infrações / RENAINF / Recall)', categoria: 'GOVERNAMENTAL', oficial: true },
  { provedor: 'GM_LEAD', nome: 'GM Lead — Captação e CRM de Reservas', categoria: 'ECOSISTEMA_MERCATTA', oficial: true },
  { provedor: 'GM_LINK', nome: 'GM Link — Links e Rastreamento Comercial', categoria: 'ECOSISTEMA_MERCATTA', oficial: true },
  { provedor: 'MERCATTA_GROWTH', nome: 'Mercatta Growth — Funil e Automação', categoria: 'ECOSISTEMA_MERCATTA', oficial: true },
  { provedor: 'N8N', nome: 'n8n — Orquestrador de Webhooks e Workflows', categoria: 'AUTOMACAO', oficial: true },
  { provedor: 'ASSINATURA_ELETRONICA', nome: 'Assinatura Eletrônica (Clicksign / ZapSign / Gov.br)', categoria: 'CONTRATOS', oficial: true },
  { provedor: 'RASTREADOR', nome: 'Rastreadores e Telemetria (Odômetro Automático)', categoria: 'TELEMETRIA', oficial: true },
  { provedor: 'SITE_RESERVAS', nome: 'Site Próprio e Plataformas Externas de Reservas', categoria: 'CANAIS', oficial: true },
];

const DEFAULT_RENT_CONFIG = {
  exigir_cnh_valida_entrega: true,
  exigir_contrato_assinado_entrega: true,
  exigir_vistoria_saida: true,
  exigir_vistoria_retorno: true,
  bloquear_cliente_inadimplente: true,
  dias_alerta_vencimento_contrato: 7,
  dias_alerta_documento: 30,
  alcada_aprovacao_os: 1500,
  taxa_administrativa_multa_percent: 15,
  taxa_administrativa_multa_fixa: 45,
  valor_litro_combustivel_diferenca: 6.49,
  tolerancia_atraso_minutos: 60,
  custo_diario_veiculo_parado_padrao: 140,
  protecoes_padrao: [
    { codigo: 'BASICA', nome: 'Proteção Básica (Terceiros + Casco parcial)', valor_dia: 29, franquia: 3500 },
    { codigo: 'COMPLETA', nome: 'Proteção Completa (Vidros + Terceiros + Franquia reduzida)', valor_dia: 59, franquia: 1500 },
    { codigo: 'PREMIUM_ZERO', nome: 'Proteção Zero Franquia', valor_dia: 89, franquia: 0 },
  ],
  etapas_funil_custom: FUNNEL_STAGES,
  politicas_comerciais: 'Diárias com tolerância de 1h na devolução. Caução obrigatória na retirada. Multas repassadas com taxa administrativa contratual.',
  politicas_locacao: 'Condutor com CNH definitiva válida há mais de 2 anos e cadastro sem restrições financeiras.',
};

module.exports = {
  VEHICLE_STATUSES,
  NON_ALLOCATABLE_STATUSES,
  VALID_STATUS_TRANSITIONS,
  RENTAL_MODALITIES,
  FUNNEL_STAGES,
  WORK_ORDER_STAGES,
  FINE_STAGES,
  AUTOMATION_EVENTS,
  INTEGRATION_PROVIDERS,
  DEFAULT_RENT_CONFIG,
};
