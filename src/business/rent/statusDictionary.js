// Dicionário centralizado de rótulos em português e tons semânticos do Freedom Rent
// Nenhum código técnico (ex.: PENDENTE_DEVOLUCAO, CONDUTOR_INDICADO) deve ser exposto cru na interface.

export const STATUS_DICT = {
  // Status operacionais de veículo (17 estados)
  DISPONIVEL: ['Disponível', 'in'],
  RESERVADO: ['Reservado', 'result'],
  AGUARDANDO_ENTREGA: ['Aguardando entrega', 'result'],
  LOCADO: ['Locado', 'in'],
  AGUARDANDO_DEVOLUCAO: ['Aguardando devolução', 'warn'],
  EM_PREPARACAO: ['Em preparação', 'neutral'],
  EM_HIGIENIZACAO: ['Em higienização', 'neutral'],
  EM_MANUTENCAO_PREVENTIVA: ['Manutenção preventiva', 'warn'],
  EM_MANUTENCAO_CORRETIVA: ['Manutenção corretiva', 'bad'],
  EM_OFICINA: ['Em oficina', 'bad'],
  EM_TRANSFERENCIA: ['Em transferência', 'neutral'],
  SINISTRADO: ['Sinistrado', 'bad'],
  BLOQUEADO_DOCUMENTACAO: ['Bloqueado por doc.', 'bad'],
  BLOQUEADO_ADMINISTRATIVO: ['Bloqueado adm.', 'bad'],
  EM_DESMOBILIZACAO: ['Em desmobilização', 'warn'],
  VENDIDO: ['Vendido', 'muted'],
  INATIVO: ['Inativo', 'muted'],

  // Locações e Contratos
  CONFIRMADA: ['Confirmada', 'result'],
  ATIVA: ['Ativa', 'in'],
  PENDENTE_DEVOLUCAO: ['Devolução pendente', 'warn'],
  ENCERRADA: ['Encerrada', 'muted'],
  CANCELADA: ['Cancelada', 'bad'],

  // Reservas
  COTACAO: ['Cotação', 'neutral'],
  PRE_RESERVA: ['Pré-reserva', 'warn'],
  NO_SHOW: ['Não compareceu', 'bad'],
  LISTA_ESPERA: ['Lista de espera', 'warn'],
  CONVERTIDA: ['Convertida em locação', 'in'],

  // Cauções
  PENDENTE: ['Pendente', 'warn'],
  RETIDA: ['Retida (Passivo)', 'result'],
  RETIDA_PARCIALMENTE: ['Retida parcial (Passivo)', 'warn'],
  DEVOLVIDA: ['Devolvida', 'in'],
  UTILIZADA: ['Compensada em obrigação', 'neutral'],

  // Ordens de Serviço / Oficina
  PROBLEMA_IDENTIFICADO: ['Problema identificado', 'warn'],
  ABERTA: ['OS aberta', 'warn'],
  AGUARDANDO_ORCAMENTO: ['Aguardando orçamento', 'warn'],
  ORCAMENTO_RECEBIDO: ['Orçamento recebido', 'result'],
  EM_ANALISE: ['Em análise', 'result'],
  APROVADA: ['Aprovada', 'in'],
  APROVADO: ['Aprovado', 'in'],
  REPROVADA: ['Reprovada', 'bad'],
  REPROVADO: ['Reprovado', 'bad'],
  AUTORIZADA: ['Serviço autorizado', 'in'],
  EM_EXECUCAO: ['Em execução', 'result'],
  AGUARDANDO_PECAS: ['Aguardando peças', 'warn'],
  VISTORIA_TECNICA: ['Vistoria técnica', 'result'],
  CONCLUIDA: ['Concluída', 'in'],
  LIBERADO: ['Veículo liberado', 'in'],

  // Manutenção preventiva
  VENCIDA: ['Vencida', 'bad'],
  PROXIMA: ['Próxima do vencimento', 'warn'],
  QUILOMETRAGEM: ['Por quilometragem', 'result'],
  TEMPO: ['Por tempo', 'neutral'],

  // Pneus
  ESTOQUE: ['Em estoque', 'neutral'],
  INSTALADO: ['Instalado', 'in'],
  RODIZIO: ['Em rodízio', 'result'],
  RECAPAGEM: ['Em recapagem', 'warn'],
  DESCARTADO: ['Descartado', 'muted'],

  // Documentação veicular
  REGULAR: ['Regular', 'in'],
  VENCENDO: ['Vencendo', 'warn'],
  IRREGULAR: ['Irregular', 'bad'],
  BLOQUEADO: ['Bloqueado', 'bad'],

  // Multas (11 etapas)
  RECEBIDA: ['Multa recebida', 'warn'],
  CONTRATO_IDENTIFICADO: ['Contrato identificado', 'result'],
  CONFERENCIA_CONDUTOR: ['Conferência do condutor', 'warn'],
  CLIENTE_NOTIFICADO: ['Cliente notificado', 'result'],
  AGUARDANDO_DOCUMENTACAO: ['Aguardando documentação', 'warn'],
  CONDUTOR_INDICADO: ['Condutor indicado', 'in'],
  DEFESA_RECURSO: ['Defesa ou recurso', 'result'],
  AGUARDANDO_PAGAMENTO: ['Aguardando pagamento', 'warn'],
  PAGA: ['Paga', 'in'],
  COBRANCA_RESSARCIMENTO: ['Cobrança e ressarcimento', 'warn'],

  // Sinistros
  ABERTO: ['Sinistro aberto', 'bad'],
  EM_REGULACAO: ['Em regulação', 'warn'],
  EM_REPARO: ['Em reparo', 'warn'],
  INDENIZADO: ['Indenizado', 'in'],

  // Modalidades
  DIARIA: ['Locação diária', 'result'],
  SEMANAL: ['Locação semanal', 'result'],
  MENSAL: ['Locação mensal', 'in'],
  MOTORISTA_APP: ['Motorista de aplicativo', 'result'],
  CORPORATIVA: ['Locação corporativa', 'in'],
  TERCEIRIZACAO: ['Terceirização de frota', 'in'],
  ASSINATURA: ['Assinatura de veículos', 'in'],

  // Prioridades & Recomendações & KM
  CRITICA: ['Crítica', 'bad'],
  ALTA: ['Alta', 'warn'],
  MEDIA: ['Média', 'result'],
  BAIXA: ['Baixa', 'neutral'],
  RESOLVIDO: ['Resolvido', 'in'],
  CANDIDATO_VENDA: ['Candidato à venda', 'bad'],
  MONITORAR: ['Monitorar', 'warn'],
  MANTER_FROTA: ['Manter na frota', 'in'],
  REAL: ['Apurado no período', 'in'],
  PARCIAL: ['Apuração parcial', 'warn'],
  ESTIMADO: ['Estimado', 'warn'],
  INDISPONIVEL: ['Indisponível no período', 'muted'],
  SIMULADO_LOCAL: ['Simulado localmente', 'neutral'],
  DEMONSTRATIVO_LOCAL: ['Demonstrativo local', 'neutral'],
  DEMONSTRATIVO: ['Demonstrativo', 'neutral'],

  // Vistorias & Combustível/Pedágio
  SAIDA: ['Vistoria de saída', 'result'],
  RETORNO: ['Vistoria de retorno', 'warn'],
  INTERMEDIARIA: ['Vistoria intermediária', 'neutral'],
  MANUTENCAO: ['Manutenção', 'warn'],
  ABASTECIMENTO: ['Abastecimento', 'result'],
  RECARGA_ELETRICA: ['Recarga elétrica', 'in'],
  PEDAGIO: ['Pedágio', 'neutral'],
  ESTACIONAMENTO: ['Estacionamento', 'neutral'],

  // Categorias financeiras Freedom Rent
  LOCACAO: ['Locação', 'in'],
  CAUCAO: ['Caução recebida (Passivo)', 'result'],
  DEVOLUCAO_CAUCAO: ['Devolução / baixa de caução', 'neutral'],
  AVARIA: ['Avaria / franquia', 'warn'],
  KM_EXCEDENTE: ['Quilometragem excedente', 'warn'],
  COMBUSTIVEL: ['Combustível', 'warn'],
  MULTA: ['Multa', 'bad'],
  DOCUMENTACAO: ['Documentação', 'neutral'],
  SEGURO: ['Seguro', 'neutral'],
  FINANCIAMENTO: ['Financiamento', 'neutral'],
  SINISTRO: ['Sinistro', 'bad'],
  VENDA_VEICULO: ['Venda de veículo', 'result'],
};

export function tStatusMeta(code, fallbackLabel) {
  if (!code && !fallbackLabel) return ['—', 'neutral'];
  const entry = STATUS_DICT[code];
  if (entry) return entry;
  const formatted = fallbackLabel || String(code).replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
  return [formatted, 'neutral'];
}

export function tStatus(code, fallbackLabel) {
  return tStatusMeta(code, fallbackLabel)[0];
}
