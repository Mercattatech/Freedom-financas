-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "full_name" TEXT,
    "password" TEXT NOT NULL,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "role" TEXT NOT NULL DEFAULT 'user',
    "otpCode" TEXT,
    "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    "last_login" TIMESTAMP(3),
    "logins_this_week" INTEGER NOT NULL DEFAULT 0,
    "last_weekly_reset" TIMESTAMP(3),
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,
    "stripe_customer_id" TEXT,
    "stripe_subscription_id" TEXT,
    "subscription_status" TEXT DEFAULT 'inactive',
    "plan_id" TEXT,
    "trial_ends_at" TIMESTAMP(3),
    "current_period_end" TIMESTAMP(3),
    "delinquent_since" TIMESTAMP(3),
    "blocked_at" TIMESTAMP(3),
    "blocked_by" TEXT,
    "whatsapp_phone" TEXT,
    "whatsapp_default_family_id" TEXT,
    "limite_numeros_whatsapp" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappMessage" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "phone" TEXT NOT NULL,
    "meta_message_id" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "message_type" TEXT NOT NULL,
    "raw_payload" JSONB NOT NULL,
    "message_text" TEXT,
    "status" TEXT NOT NULL DEFAULT 'received',
    "error_message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsappMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappSession" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'idle',
    "intent" TEXT,
    "extracted_data" JSONB,
    "missing_fields" JSONB,
    "pending_action" JSONB,
    "last_incoming_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsappSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappFinancialAction" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "action_type" TEXT NOT NULL,
    "extracted_data" JSONB NOT NULL,
    "confirmation_status" TEXT NOT NULL DEFAULT 'pending',
    "related_record_type" TEXT,
    "related_record_id" TEXT,
    "error_message" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappFinancialAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Family" (
    "id" TEXT NOT NULL,
    "nome_familia" TEXT NOT NULL,
    "tipo_familia" TEXT NOT NULL DEFAULT 'SEM_FILHOS',
    "moeda" TEXT NOT NULL DEFAULT 'BRL',
    "created_by" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Family_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "cor" TEXT,
    "icone" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subcategory" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "category_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subcategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialMonth" (
    "id" TEXT NOT NULL,
    "competencia" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABERTO',
    "renda_total_calculada" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Income" (
    "id" TEXT NOT NULL,
    "descricao" TEXT,
    "valor" DOUBLE PRECISION NOT NULL,
    "data_recebimento" TEXT NOT NULL,
    "tipo" TEXT,
    "recorrente" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "month_id" TEXT NOT NULL,
    "category_id" TEXT,
    "subcategory_id" TEXT,
    "family_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Income_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "data" TEXT NOT NULL,
    "forma_pagamento" TEXT,
    "recorrente" BOOLEAN NOT NULL DEFAULT false,
    "tags" TEXT,
    "notes" TEXT,
    "month_id" TEXT NOT NULL,
    "category_id" TEXT,
    "subcategory_id" TEXT,
    "family_id" TEXT,
    "credit_card_id" TEXT,
    "is_fatura_cartao" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "tipo_orcamento" TEXT NOT NULL DEFAULT 'VALOR_FIXO',
    "valor_orcado" DOUBLE PRECISION,
    "percentual_orcado" DOUBLE PRECISION DEFAULT 0,
    "month_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "family_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "valor_alvo" DOUBLE PRECISION NOT NULL,
    "valor_atual" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "prazo" TEXT,
    "descricao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "concluida" BOOLEAN NOT NULL DEFAULT false,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Debt" (
    "id" TEXT NOT NULL,
    "nome_divida" TEXT NOT NULL,
    "credor" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'OUTROS',
    "saldo_inicial" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "saldo_atual" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "juros_mensal_percent" DOUBLE PRECISION,
    "data_inicio" TEXT,
    "vencimento_dia" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ATIVA',
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Debt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DebtPayment" (
    "id" TEXT NOT NULL,
    "valor_pagamento" DOUBLE PRECISION NOT NULL,
    "data_pagamento" TEXT NOT NULL,
    "month_id" TEXT,
    "debt_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DebtPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecurringExpense" (
    "id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "category_id" TEXT NOT NULL,
    "subcategory_id" TEXT,
    "forma_pagamento" TEXT,
    "dia_vencimento" INTEGER NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecurringExpense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentBox" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "objetivo" TEXT,
    "valor_inicial" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "saldo_atual" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tipo_rendimento" TEXT NOT NULL DEFAULT 'PERCENTUAL_MENSAL',
    "taxa_mensal" DOUBLE PRECISION,
    "taxa_anual_cdi" DOUBLE PRECISION,
    "cor" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentBox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvestmentDeposit" (
    "id" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "data" TEXT NOT NULL,
    "descricao" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'APORTE',
    "box_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvestmentDeposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockInvestment" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "nome_empresa" TEXT,
    "tipo" TEXT NOT NULL,
    "quantidade" DOUBLE PRECISION NOT NULL,
    "preco_medio" DOUBLE PRECISION NOT NULL,
    "preco_atual" DOUBLE PRECISION,
    "data_primeira_compra" TEXT,
    "setor" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockInvestment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockAlert" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "target_price" DOUBLE PRECISION NOT NULL,
    "alert_type" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAccess" (
    "id" TEXT NOT NULL,
    "user_email" TEXT NOT NULL,
    "user_name" TEXT,
    "plan_id" TEXT,
    "plan_nome" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "data_inicio" TEXT,
    "data_expiracao" TEXT,
    "limite_familias" INTEGER NOT NULL DEFAULT 1,
    "limite_numeros_whatsapp" INTEGER NOT NULL DEFAULT 1,
    "observacoes" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "stripe_subscription_id" TEXT,
    "stripe_customer_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'MENSAL',
    "preco" DOUBLE PRECISION NOT NULL,
    "preco_mensal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "preco_anual" DOUBLE PRECISION,
    "preco_original" DOUBLE PRECISION,
    "features" TEXT,
    "destaque" BOOLEAN NOT NULL DEFAULT false,
    "badge" TEXT,
    "upsell_texto" TEXT,
    "limite_familias" INTEGER NOT NULL DEFAULT 1,
    "limite_numeros_whatsapp" INTEGER NOT NULL DEFAULT 1,
    "cor" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "trial_dias" INTEGER NOT NULL DEFAULT 7,
    "stripe_product_id" TEXT,
    "stripe_price_id" TEXT,
    "stripe_price_id_mensal" TEXT,
    "stripe_price_id_anual" TEXT,
    "upsell_price_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LandingCms" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "logo_url" TEXT,
    "hero_image_desktop" TEXT,
    "hero_image_mobile" TEXT,
    "problema_image" TEXT,
    "hero_badge" TEXT,
    "hero_titulo" TEXT,
    "hero_subtitulo" TEXT,
    "hero_cta" TEXT,
    "hero_video_url" TEXT,
    "hero_stat1_n" TEXT,
    "hero_stat1_l" TEXT,
    "hero_stat2_n" TEXT,
    "hero_stat2_l" TEXT,
    "hero_stat3_n" TEXT,
    "hero_stat3_l" TEXT,
    "problema_titulo" TEXT,
    "problema_subtitulo" TEXT,
    "features_titulo" TEXT,
    "features_subtitulo" TEXT,
    "depoimentos_titulo" TEXT,
    "depoimentos_subtitulo" TEXT,
    "depoimentos_json" TEXT,
    "planos_titulo" TEXT,
    "planos_subtitulo" TEXT,
    "faq_titulo" TEXT,
    "faqs_json" TEXT,
    "cta_final_titulo" TEXT,
    "cta_final_subtitulo" TEXT,
    "cta_final_btn" TEXT,
    "footer_texto" TEXT,
    "content" JSONB,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandingCms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "valor" DOUBLE PRECISION NOT NULL,
    "descricao" TEXT,
    "data_aquisicao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditCard" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "bandeira" TEXT NOT NULL DEFAULT 'VISA',
    "ultimos_digitos" TEXT,
    "limite" DOUBLE PRECISION DEFAULT 0,
    "dia_fechamento" INTEGER DEFAULT 1,
    "dia_vencimento" INTEGER DEFAULT 10,
    "cor" TEXT DEFAULT '#6366F1',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "family_id" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CreditCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemConfig" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AITrainingExample" (
    "id" TEXT NOT NULL,
    "input_message" TEXT NOT NULL,
    "expected_intent" TEXT NOT NULL,
    "expected_data" JSONB NOT NULL,
    "notes" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AITrainingExample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WhatsappAllowedPhone" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WhatsappAllowedPhone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VslCms" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "video_url" TEXT,
    "video_embed" TEXT,
    "countdown_end_date" TIMESTAMP(3),
    "redirect_url" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VslCms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_company" (
    "id" TEXT NOT NULL,
    "razao_social" TEXT NOT NULL,
    "nome_fantasia" TEXT,
    "cnpj" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "site" TEXT,
    "endereco" JSONB,
    "logo_url" TEXT,
    "cor_primaria" TEXT NOT NULL DEFAULT '#0F172A',
    "cor_secundaria" TEXT NOT NULL DEFAULT '#10B981',
    "regime_tributario" TEXT NOT NULL DEFAULT 'SIMPLES',
    "aliquota_imposto" DECIMAL(6,3) NOT NULL DEFAULT 6,
    "aliquota_comissao" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "meta_margem_contrato" DECIMAL(6,3) NOT NULL DEFAULT 40,
    "rateio_overhead" TEXT NOT NULL DEFAULT 'RECEITA',
    "asaas_api_key" TEXT,
    "asaas_ambiente" TEXT NOT NULL DEFAULT 'SANDBOX',
    "asaas_webhook_token" TEXT,
    "asaas_conta_financeira_id" TEXT,
    "municipal_service_code" TEXT,
    "municipal_service_name" TEXT,
    "nfse_descricao_padrao" TEXT,
    "nfse_emitir_ao_receber" BOOLEAN NOT NULL DEFAULT false,
    "nfse_reter_iss" BOOLEAN NOT NULL DEFAULT false,
    "nfse_aliquota_iss" DECIMAL(6,3),
    "proposta_validade_dias" INTEGER NOT NULL DEFAULT 15,
    "proposta_termos" TEXT,
    "proposta_rodape" TEXT,
    "plano" TEXT NOT NULL DEFAULT 'TRIAL',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "rent_config" JSONB,
    "created_by" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_company_member" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "papel" TEXT NOT NULL DEFAULT 'ADMIN',
    "branch_id" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_company_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_client" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "tipo_pessoa" TEXT NOT NULL DEFAULT 'PJ',
    "nome" TEXT NOT NULL,
    "nome_fantasia" TEXT,
    "documento" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "contato_nome" TEXT,
    "endereco" JSONB,
    "segmento" TEXT,
    "origem" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "observacoes" TEXT,
    "asaas_customer_id" TEXT,
    "cnh_numero" TEXT,
    "cnh_categoria" TEXT,
    "cnh_validade" TIMESTAMP(3),
    "whatsapp" TEXT,
    "responsavel_financeiro" TEXT,
    "responsavel_frota" TEXT,
    "limite_credito" DECIMAL(14,2),
    "restricao_ativa" BOOLEAN NOT NULL DEFAULT false,
    "restricao_motivo" TEXT,
    "documentos" JSONB,
    "validacao_externa_status" TEXT,
    "portal_token" TEXT,
    "portal_token_expires_at" TIMESTAMP(3),
    "portal_token_revoked_at" TIMESTAMP(3),
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_supplier" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "tipo_pessoa" TEXT NOT NULL DEFAULT 'PJ',
    "nome" TEXT NOT NULL,
    "documento" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "categoria" TEXT,
    "tipo_fornecedor" TEXT,
    "chave_pix" TEXT,
    "dados_bancarios" JSONB,
    "observacoes" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_chart_account" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "natureza" TEXT NOT NULL,
    "grupo_dre" TEXT NOT NULL,
    "custo_direto" BOOLEAN NOT NULL DEFAULT false,
    "fixa" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_chart_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_cost_center" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'OPERACIONAL',
    "orcamento_mensal" DECIMAL(14,2),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_cost_center_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_bank_account" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'CORRENTE',
    "banco" TEXT,
    "saldo_inicial" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "data_saldo_inicial" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_bank_account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_product" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'SERVICO',
    "codigo" TEXT,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "categoria" TEXT,
    "unidade" TEXT NOT NULL DEFAULT 'UN',
    "preco_venda" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "horas_estimadas" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "cobranca" TEXT NOT NULL DEFAULT 'UNICA',
    "periodicidade" TEXT,
    "controla_estoque" BOOLEAN NOT NULL DEFAULT false,
    "estoque_atual" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "estoque_minimo" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "account_id" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_stock_movement" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "quantidade" DECIMAL(14,4) NOT NULL,
    "custo_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "saldo_apos" DECIMAL(14,4) NOT NULL,
    "custo_medio_apos" DECIMAL(14,4) NOT NULL,
    "contract_id" TEXT,
    "transaction_id" TEXT,
    "documento" TEXT,
    "observacao" TEXT,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_stock_movement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_proposal" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "client_id" TEXT,
    "prospect_nome" TEXT,
    "prospect_email" TEXT,
    "prospect_empresa" TEXT,
    "titulo" TEXT NOT NULL,
    "introducao" TEXT,
    "escopo" TEXT,
    "condicoes" TEXT,
    "capa_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RASCUNHO',
    "validade" TIMESTAMP(3),
    "desconto_percent" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "total_unico" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_recorrente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_estimado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "prazo_contrato_meses" INTEGER,
    "public_token" TEXT NOT NULL,
    "visualizacoes" INTEGER NOT NULL DEFAULT 0,
    "ultima_visualizacao" TIMESTAMP(3),
    "enviada_em" TIMESTAMP(3),
    "respondida_em" TIMESTAMP(3),
    "aceite_nome" TEXT,
    "aceite_documento" TEXT,
    "aceite_ip" TEXT,
    "motivo_recusa" TEXT,
    "contract_id" TEXT,
    "responsavel" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_proposal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_proposal_item" (
    "id" TEXT NOT NULL,
    "proposal_id" TEXT NOT NULL,
    "product_id" TEXT,
    "descricao" TEXT NOT NULL,
    "detalhes" TEXT,
    "quantidade" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "preco_unitario" DECIMAL(14,2) NOT NULL,
    "desconto_percent" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "custo_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "cobranca" TEXT NOT NULL DEFAULT 'UNICA',
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "biz_proposal_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_contract" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "client_id" TEXT NOT NULL,
    "proposal_id" TEXT,
    "titulo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ATIVO',
    "data_inicio" TIMESTAMP(3) NOT NULL,
    "data_fim" TIMESTAMP(3),
    "periodicidade" TEXT NOT NULL DEFAULT 'MENSAL',
    "dia_vencimento" INTEGER NOT NULL DEFAULT 10,
    "valor_recorrente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_pontual" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "parcelas_pontual" INTEGER NOT NULL DEFAULT 1,
    "custo_previsto_mensal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "horas_previstas_mensal" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "aliquota_imposto" DECIMAL(6,3),
    "comissao_percent" DECIMAL(6,3),
    "forma_pagamento" TEXT NOT NULL DEFAULT 'BOLETO',
    "cobrar_via_asaas" BOOLEAN NOT NULL DEFAULT true,
    "asaas_subscription_id" TEXT,
    "indice_reajuste" TEXT,
    "data_reajuste" TIMESTAMP(3),
    "cost_center_id" TEXT,
    "responsavel" TEXT,
    "motivo_cancelamento" TEXT,
    "cancelado_em" TIMESTAMP(3),
    "observacoes" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_contract_item" (
    "id" TEXT NOT NULL,
    "contract_id" TEXT NOT NULL,
    "product_id" TEXT,
    "descricao" TEXT NOT NULL,
    "quantidade" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "preco_unitario" DECIMAL(14,2) NOT NULL,
    "custo_unitario" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "cobranca" TEXT NOT NULL DEFAULT 'RECORRENTE',

    CONSTRAINT "biz_contract_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_transaction" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "valor_pago" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "juros_multa" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "desconto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxa" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vencimento" TIMESTAMP(3) NOT NULL,
    "competencia" TIMESTAMP(3) NOT NULL,
    "data_pagamento" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "forma_pagamento" TEXT,
    "documento" TEXT,
    "parcela" INTEGER,
    "total_parcelas" INTEGER,
    "grupo_parcelas" TEXT,
    "recorrente" BOOLEAN NOT NULL DEFAULT false,
    "client_id" TEXT,
    "supplier_id" TEXT,
    "contract_id" TEXT,
    "account_id" TEXT,
    "cost_center_id" TEXT,
    "bank_account_id" TEXT,
    "asaas_payment_id" TEXT,
    "asaas_status" TEXT,
    "asaas_invoice_url" TEXT,
    "asaas_boleto_url" TEXT,
    "asaas_pix_payload" TEXT,
    "asaas_invoice_id" TEXT,
    "nfse_numero" TEXT,
    "nfse_status" TEXT,
    "nfse_pdf_url" TEXT,
    "nfse_xml_url" TEXT,
    "nfse_rps_numero" TEXT,
    "nfse_erro" TEXT,
    "observacoes" TEXT,
    "anexo_url" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "vehicle_id" TEXT,
    "rental_id" TEXT,
    "branch_id" TEXT,
    "rent_categoria" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_team_member" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "email" TEXT,
    "cargo" TEXT,
    "vinculo" TEXT NOT NULL DEFAULT 'CLT',
    "custo_mensal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "horas_mes" DECIMAL(10,2) NOT NULL DEFAULT 160,
    "custo_hora_override" DECIMAL(14,4),
    "produtivo" BOOLEAN NOT NULL DEFAULT true,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_team_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_time_entry" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "team_member_id" TEXT NOT NULL,
    "contract_id" TEXT,
    "data" TIMESTAMP(3) NOT NULL,
    "horas" DECIMAL(10,2) NOT NULL,
    "custo_hora" DECIMAL(14,4) NOT NULL,
    "descricao" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_time_entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_api_key" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "prefixo" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "escopo" TEXT NOT NULL DEFAULT 'ESCRITA',
    "user_id" TEXT NOT NULL,
    "ultimo_uso" TIMESTAMP(3),
    "revogada" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_api_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_audit_log" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'APP',
    "acao" TEXT NOT NULL,
    "entidade" TEXT NOT NULL,
    "entidade_id" TEXT,
    "resumo" TEXT,
    "dados" JSONB,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_webhook_event" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "provedor" TEXT NOT NULL DEFAULT 'ASAAS',
    "evento_id" TEXT NOT NULL,
    "evento" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEBIDO',
    "erro" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_webhook_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_module_catalog" (
    "id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "categoria" TEXT NOT NULL DEFAULT 'SEGMENTO',
    "versao" TEXT NOT NULL DEFAULT '1.0.0',
    "planos_incluidos" TEXT[] DEFAULT ARRAY['PRO', 'ENTERPRISE']::TEXT[],
    "limites_padrao" JSONB,
    "disponivel" BOOLEAN NOT NULL DEFAULT true,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_module_catalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_company_module" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "module_code" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT false,
    "origem" TEXT NOT NULL DEFAULT 'ADICIONAL',
    "plano_vinculado" TEXT,
    "limite_veiculos" INTEGER,
    "limite_usuarios" INTEGER,
    "limite_filiais" INTEGER,
    "limites_extra" JSONB,
    "ativado_em" TIMESTAMP(3),
    "desativado_em" TIMESTAMP(3),
    "ativado_por" TEXT,
    "desativado_por" TEXT,
    "motivo_desativacao" TEXT,
    "pendente_encerramento" BOOLEAN NOT NULL DEFAULT false,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "biz_company_module_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "biz_company_module_history" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "module_code" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "ativo_antes" BOOLEAN,
    "ativo_depois" BOOLEAN,
    "detalhes" JSONB,
    "motivo" TEXT,
    "user_id" TEXT,
    "user_email" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "biz_company_module_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_branch" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'FILIAL',
    "cnpj" TEXT,
    "telefone" TEXT,
    "email" TEXT,
    "responsavel" TEXT,
    "endereco" JSONB,
    "horarios" JSONB,
    "ponto_retirada" BOOLEAN NOT NULL DEFAULT true,
    "ponto_devolucao" BOOLEAN NOT NULL DEFAULT true,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_vehicle_category" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "tarifa_diaria" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_semanal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_quinzenal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_mensal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_app_semanal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_corporativa" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tarifa_assinatura" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "km_franquia_dia" INTEGER,
    "km_franquia_mes" INTEGER,
    "valor_km_excedente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_hora_extra" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "caucao_padrao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "protecoes" JSONB,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_vehicle_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_vehicle" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "branch_id" TEXT,
    "category_id" TEXT,
    "cost_center_id" TEXT,
    "codigo_interno" TEXT,
    "placa" TEXT NOT NULL,
    "renavam" TEXT,
    "chassi" TEXT,
    "marca" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "versao" TEXT,
    "ano_fabricacao" INTEGER,
    "ano_modelo" INTEGER,
    "cor" TEXT,
    "combustivel" TEXT NOT NULL DEFAULT 'FLEX',
    "cambio" TEXT NOT NULL DEFAULT 'AUTOMATICO',
    "capacidade_passageiros" INTEGER NOT NULL DEFAULT 5,
    "km_atual" INTEGER NOT NULL DEFAULT 0,
    "patio" TEXT,
    "localizacao" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DISPONIVEL',
    "disponivel_para_locacao" BOOLEAN NOT NULL DEFAULT true,
    "data_entrada_frota" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fotografias" JSONB,
    "modalidade_aquisicao" TEXT NOT NULL DEFAULT 'PROPRIO',
    "proprietario_nome" TEXT,
    "valor_aquisicao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "data_aquisicao" TIMESTAMP(3),
    "valor_residual" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_mercado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fipe_codigo" TEXT,
    "fipe_valor" DECIMAL(14,2),
    "depreciacao_mensal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "financiamento" JSONB,
    "seguro_info" JSONB,
    "rastreador_info" JSONB,
    "data_desmobilizacao" TIMESTAMP(3),
    "valor_venda" DECIMAL(14,2),
    "comprador_nome" TEXT,
    "comprador_documento" TEXT,
    "observacoes" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_vehicle_status_log" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "status_anterior" TEXT,
    "status_novo" TEXT NOT NULL,
    "motivo" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "user_id" TEXT,
    "user_email" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_vehicle_status_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_mileage_log" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "km_anterior" INTEGER NOT NULL,
    "km_novo" INTEGER NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "foto_hodometro_url" TEXT,
    "correcao_autorizada" BOOLEAN NOT NULL DEFAULT false,
    "justificativa" TEXT,
    "user_id" TEXT,
    "user_email" TEXT,
    "data_registro" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_mileage_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_additional_driver" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cpf" TEXT,
    "cnh_numero" TEXT,
    "cnh_categoria" TEXT,
    "cnh_validade" TIMESTAMP(3),
    "telefone" TEXT,
    "email" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_additional_driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_reservation" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "client_id" TEXT,
    "category_id" TEXT,
    "vehicle_id" TEXT,
    "pickup_branch_id" TEXT,
    "return_branch_id" TEXT,
    "modalidade" TEXT NOT NULL DEFAULT 'DIARIA',
    "status" TEXT NOT NULL DEFAULT 'CONFIRMADA',
    "data_retirada" TIMESTAMP(3) NOT NULL,
    "data_devolucao" TIMESTAMP(3) NOT NULL,
    "valor_previsto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_caucao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "protecao_nome" TEXT,
    "servicos_extras" JSONB,
    "origem" TEXT NOT NULL DEFAULT 'BALCAO',
    "rental_id" TEXT,
    "observacoes" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_contract_template" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "modalidade" TEXT NOT NULL DEFAULT 'GERAL',
    "versao" INTEGER NOT NULL DEFAULT 1,
    "conteudo" TEXT NOT NULL,
    "clausulas" JSONB,
    "padrao" BOOLEAN NOT NULL DEFAULT false,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_contract_template_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_rental" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "codigo" TEXT NOT NULL,
    "reservation_id" TEXT,
    "client_id" TEXT NOT NULL,
    "driver_id" TEXT,
    "vehicle_id" TEXT,
    "category_id" TEXT,
    "pickup_branch_id" TEXT,
    "return_branch_id" TEXT,
    "cost_center_id" TEXT,
    "template_id" TEXT,
    "modalidade" TEXT NOT NULL DEFAULT 'DIARIA',
    "etapa_funil" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'RASCUNHO',
    "data_inicio" TIMESTAMP(3) NOT NULL,
    "data_fim_prevista" TIMESTAMP(3) NOT NULL,
    "data_entrega_real" TIMESTAMP(3),
    "data_devolucao_real" TIMESTAMP(3),
    "periodicidade_cobranca" TEXT NOT NULL DEFAULT 'UNICA',
    "valor_tarifa" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_protecao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_taxas" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_desconto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_total_previsto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_caucao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "caucao_status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "km_franquia" INTEGER,
    "km_livre" BOOLEAN NOT NULL DEFAULT false,
    "valor_km_excedente" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "km_saida" INTEGER,
    "km_retorno" INTEGER,
    "combustivel_saida" TEXT,
    "combustivel_retorno" TEXT,
    "cobrancas_devolucao" JSONB,
    "cobrancas_confirmadas" BOOLEAN NOT NULL DEFAULT false,
    "versao" INTEGER NOT NULL DEFAULT 1,
    "contrato_texto" TEXT,
    "contrato_assinado" BOOLEAN NOT NULL DEFAULT false,
    "assinado_em" TIMESTAMP(3),
    "assinado_por" TEXT,
    "assinatura_evidencias" JSONB,
    "aditivos" JSONB,
    "responsavel" TEXT,
    "prazo_etapa" TIMESTAMP(3),
    "historico_funil" JSONB,
    "sla_horas_substituicao" INTEGER,
    "observacoes" TEXT,
    "created_by" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_rental_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_inspection" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "tipo" TEXT NOT NULL,
    "data_vistoria" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "km" INTEGER NOT NULL DEFAULT 0,
    "nivel_combustivel" TEXT NOT NULL DEFAULT 'CHEIO',
    "carga_bateria_percent" INTEGER,
    "checklist" JSONB,
    "avarias" JSONB,
    "fotografias" JSONB,
    "videos" JSONB,
    "assinatura_cliente_url" TEXT,
    "assinatura_cliente_nome" TEXT,
    "responsavel_nome" TEXT,
    "observacoes" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_inspection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_maintenance_plan" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "category_id" TEXT,
    "nome" TEXT NOT NULL,
    "marca" TEXT,
    "modelo" TEXT,
    "versao" TEXT,
    "tipo_utilizacao" TEXT,
    "item_manutencao" TEXT NOT NULL,
    "intervalo_km" INTEGER,
    "intervalo_dias" INTEGER,
    "antecedencia_alerta_km" INTEGER NOT NULL DEFAULT 1000,
    "antecedencia_alerta_dias" INTEGER NOT NULL DEFAULT 15,
    "bloquear_se_vencida" BOOLEAN NOT NULL DEFAULT false,
    "custo_estimado" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_maintenance_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_work_order" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "numero" INTEGER NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "supplier_id" TEXT,
    "tipo" TEXT NOT NULL DEFAULT 'CORRETIVA',
    "etapa" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'ABERTA',
    "descricao_problema" TEXT NOT NULL,
    "diagnostico" TEXT,
    "km_entrada" INTEGER NOT NULL DEFAULT 0,
    "data_entrada" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "previsao_saida" TIMESTAMP(3),
    "data_conclusao" TIMESTAMP(3),
    "responsavel" TEXT,
    "fotografias" JSONB,
    "pecas" JSONB,
    "orcamentos" JSONB,
    "custo_pecas" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_mao_obra" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_guincho" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_substituto" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "custo_total" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "nota_fiscal" TEXT,
    "garantia_ate" TIMESTAMP(3),
    "horas_imobilizacao" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "transaction_id" TEXT,
    "aprovado_por" TEXT,
    "aprovado_em" TIMESTAMP(3),
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_work_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_tire" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "marca" TEXT NOT NULL,
    "modelo" TEXT,
    "medida" TEXT NOT NULL,
    "data_aquisicao" TIMESTAMP(3),
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vehicle_id" TEXT,
    "posicao" TEXT,
    "data_instalacao" TIMESTAMP(3),
    "km_instalacao" INTEGER,
    "km_atual_veiculo" INTEGER,
    "sulco_mm" DECIMAL(6,2),
    "status" TEXT NOT NULL DEFAULT 'ESTOQUE',
    "garantia_km" INTEGER,
    "historico_movimentos" JSONB,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_tire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_vehicle_document" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "numero" TEXT,
    "orgao_seguradora" TEXT,
    "vencimento" TIMESTAMP(3),
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'REGULAR',
    "bloqueia_operacao" BOOLEAN NOT NULL DEFAULT false,
    "arquivo_url" TEXT,
    "comprovante_url" TEXT,
    "transaction_id" TEXT,
    "observacoes" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_vehicle_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_fine" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "client_id" TEXT,
    "auto_infracao" TEXT NOT NULL,
    "orgao_autuador" TEXT NOT NULL,
    "codigo_infracao" TEXT,
    "descricao" TEXT NOT NULL,
    "data_infracao" TIMESTAMP(3) NOT NULL,
    "local" TEXT,
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxa_administrativa" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "prazo_indicacao_condutor" TIMESTAMP(3),
    "prazo_defesa" TIMESTAMP(3),
    "vencimento" TIMESTAMP(3),
    "etapa" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'RECEBIDA',
    "requer_conferencia_humana" BOOLEAN NOT NULL DEFAULT false,
    "condutor_confirmado" BOOLEAN NOT NULL DEFAULT false,
    "condutor_nome" TEXT,
    "documento_url" TEXT,
    "transaction_pagar_id" TEXT,
    "transaction_receber_id" TEXT,
    "observacoes" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_fine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_claim" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "client_id" TEXT,
    "substitute_vehicle_id" TEXT,
    "tipo" TEXT NOT NULL,
    "data_ocorrencia" TIMESTAMP(3) NOT NULL,
    "local" TEXT,
    "boletim_ocorrencia" TEXT,
    "seguradora" TEXT,
    "apolice" TEXT,
    "valor_franquia" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_prejuizo" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_indenizacao" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valor_ressarcimento" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ABERTO',
    "documentos" JSONB,
    "prazo_regulacao" TIMESTAMP(3),
    "transaction_custo_id" TEXT,
    "transaction_ressarc_id" TEXT,
    "descricao" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_fuel_toll_log" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "tipo" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "km" INTEGER,
    "litros_kwh" DECIMAL(10,3),
    "valor" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "fornecedor" TEXT,
    "tag_cartao" TEXT,
    "local" TEXT,
    "origem" TEXT NOT NULL DEFAULT 'MANUAL',
    "transaction_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_fuel_toll_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_automation_rule" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "evento" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "antecedencia_horas" INTEGER NOT NULL DEFAULT 0,
    "horario_envio" TEXT,
    "destinatario" TEXT NOT NULL DEFAULT 'CLIENTE',
    "template" TEXT NOT NULL,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_automation_rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_outbox_message" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "evento" TEXT NOT NULL,
    "canal" TEXT NOT NULL,
    "destinatario" TEXT NOT NULL,
    "assunto" TEXT,
    "conteudo" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SIMULADO_LOCAL',
    "tentativas" INTEGER NOT NULL DEFAULT 1,
    "erro" TEXT,
    "modo" TEXT NOT NULL DEFAULT 'DEMONSTRATIVO_LOCAL',
    "entidade_tipo" TEXT,
    "entidade_id" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_outbox_message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_integration_config" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "provedor" TEXT NOT NULL,
    "ambiente" TEXT NOT NULL DEFAULT 'HOMOLOGACAO',
    "ativo" BOOLEAN NOT NULL DEFAULT false,
    "credenciais_cripto" TEXT,
    "certificado_info" JSONB,
    "config_extra" JSONB,
    "ultima_sincronizacao" TIMESTAMP(3),
    "consumo_mes" INTEGER NOT NULL DEFAULT 0,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_integration_config_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_integration_log" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "provedor" TEXT NOT NULL,
    "acao" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DEMONSTRATIVO',
    "detalhes" JSONB,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_integration_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_alert" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "prioridade" TEXT NOT NULL DEFAULT 'MEDIA',
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "entidade_tipo" TEXT,
    "entidade_id" TEXT,
    "responsavel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ABERTO',
    "chave_unica" TEXT NOT NULL,
    "resolvido_em" TIMESTAMP(3),
    "resolvido_por" TEXT,
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rent_alert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rent_client_request" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "rental_id" TEXT,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT,
    "dados" JSONB,
    "status" TEXT NOT NULL DEFAULT 'ABERTA',
    "created_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rent_client_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_whatsapp_phone_key" ON "User"("whatsapp_phone");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappMessage_meta_message_id_key" ON "WhatsappMessage"("meta_message_id");

-- CreateIndex
CREATE INDEX "WhatsappSession_phone_idx" ON "WhatsappSession"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialMonth_family_id_competencia_key" ON "FinancialMonth"("family_id", "competencia");

-- CreateIndex
CREATE UNIQUE INDEX "Budget_month_id_category_id_key" ON "Budget"("month_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "UserAccess_user_email_key" ON "UserAccess"("user_email");

-- CreateIndex
CREATE UNIQUE INDEX "SystemConfig_key_key" ON "SystemConfig"("key");

-- CreateIndex
CREATE UNIQUE INDEX "WhatsappAllowedPhone_phone_key" ON "WhatsappAllowedPhone"("phone");

-- CreateIndex
CREATE INDEX "biz_company_member_user_id_idx" ON "biz_company_member"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_company_member_company_id_user_id_key" ON "biz_company_member"("company_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_client_portal_token_key" ON "biz_client"("portal_token");

-- CreateIndex
CREATE INDEX "biz_client_company_id_status_idx" ON "biz_client"("company_id", "status");

-- CreateIndex
CREATE INDEX "biz_supplier_company_id_idx" ON "biz_supplier"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_chart_account_company_id_codigo_key" ON "biz_chart_account"("company_id", "codigo");

-- CreateIndex
CREATE INDEX "biz_product_company_id_tipo_idx" ON "biz_product"("company_id", "tipo");

-- CreateIndex
CREATE INDEX "biz_stock_movement_company_id_product_id_idx" ON "biz_stock_movement"("company_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_proposal_public_token_key" ON "biz_proposal"("public_token");

-- CreateIndex
CREATE UNIQUE INDEX "biz_proposal_company_id_numero_key" ON "biz_proposal"("company_id", "numero");

-- CreateIndex
CREATE INDEX "biz_contract_company_id_status_idx" ON "biz_contract"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "biz_contract_company_id_numero_key" ON "biz_contract"("company_id", "numero");

-- CreateIndex
CREATE UNIQUE INDEX "biz_transaction_asaas_payment_id_key" ON "biz_transaction"("asaas_payment_id");

-- CreateIndex
CREATE INDEX "biz_transaction_company_id_tipo_status_idx" ON "biz_transaction"("company_id", "tipo", "status");

-- CreateIndex
CREATE INDEX "biz_transaction_company_id_vencimento_idx" ON "biz_transaction"("company_id", "vencimento");

-- CreateIndex
CREATE INDEX "biz_transaction_company_id_competencia_idx" ON "biz_transaction"("company_id", "competencia");

-- CreateIndex
CREATE INDEX "biz_transaction_contract_id_idx" ON "biz_transaction"("contract_id");

-- CreateIndex
CREATE INDEX "biz_transaction_company_id_vehicle_id_idx" ON "biz_transaction"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "biz_transaction_company_id_rental_id_idx" ON "biz_transaction"("company_id", "rental_id");

-- CreateIndex
CREATE INDEX "biz_time_entry_company_id_data_idx" ON "biz_time_entry"("company_id", "data");

-- CreateIndex
CREATE INDEX "biz_time_entry_contract_id_idx" ON "biz_time_entry"("contract_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_api_key_hash_key" ON "biz_api_key"("hash");

-- CreateIndex
CREATE INDEX "biz_audit_log_company_id_created_date_idx" ON "biz_audit_log"("company_id", "created_date");

-- CreateIndex
CREATE UNIQUE INDEX "biz_webhook_event_provedor_evento_id_key" ON "biz_webhook_event"("provedor", "evento_id");

-- CreateIndex
CREATE UNIQUE INDEX "biz_module_catalog_codigo_key" ON "biz_module_catalog"("codigo");

-- CreateIndex
CREATE INDEX "biz_company_module_company_id_ativo_idx" ON "biz_company_module"("company_id", "ativo");

-- CreateIndex
CREATE UNIQUE INDEX "biz_company_module_company_id_module_code_key" ON "biz_company_module"("company_id", "module_code");

-- CreateIndex
CREATE INDEX "biz_company_module_history_company_id_module_code_created_d_idx" ON "biz_company_module_history"("company_id", "module_code", "created_date");

-- CreateIndex
CREATE INDEX "rent_branch_company_id_ativa_idx" ON "rent_branch"("company_id", "ativa");

-- CreateIndex
CREATE INDEX "rent_vehicle_category_company_id_idx" ON "rent_vehicle_category"("company_id");

-- CreateIndex
CREATE INDEX "rent_vehicle_company_id_status_idx" ON "rent_vehicle"("company_id", "status");

-- CreateIndex
CREATE INDEX "rent_vehicle_company_id_branch_id_idx" ON "rent_vehicle"("company_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "rent_vehicle_company_id_placa_key" ON "rent_vehicle"("company_id", "placa");

-- CreateIndex
CREATE INDEX "rent_vehicle_status_log_company_id_vehicle_id_created_date_idx" ON "rent_vehicle_status_log"("company_id", "vehicle_id", "created_date");

-- CreateIndex
CREATE INDEX "rent_mileage_log_company_id_vehicle_id_data_registro_idx" ON "rent_mileage_log"("company_id", "vehicle_id", "data_registro");

-- CreateIndex
CREATE INDEX "rent_additional_driver_company_id_client_id_idx" ON "rent_additional_driver"("company_id", "client_id");

-- CreateIndex
CREATE INDEX "rent_reservation_company_id_status_idx" ON "rent_reservation"("company_id", "status");

-- CreateIndex
CREATE INDEX "rent_reservation_company_id_vehicle_id_data_retirada_data_d_idx" ON "rent_reservation"("company_id", "vehicle_id", "data_retirada", "data_devolucao");

-- CreateIndex
CREATE UNIQUE INDEX "rent_reservation_company_id_codigo_key" ON "rent_reservation"("company_id", "codigo");

-- CreateIndex
CREATE INDEX "rent_contract_template_company_id_idx" ON "rent_contract_template"("company_id");

-- CreateIndex
CREATE INDEX "rent_rental_company_id_status_idx" ON "rent_rental"("company_id", "status");

-- CreateIndex
CREATE INDEX "rent_rental_company_id_etapa_funil_idx" ON "rent_rental"("company_id", "etapa_funil");

-- CreateIndex
CREATE INDEX "rent_rental_company_id_vehicle_id_idx" ON "rent_rental"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "rent_rental_company_id_numero_key" ON "rent_rental"("company_id", "numero");

-- CreateIndex
CREATE INDEX "rent_inspection_company_id_vehicle_id_idx" ON "rent_inspection"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "rent_inspection_company_id_rental_id_idx" ON "rent_inspection"("company_id", "rental_id");

-- CreateIndex
CREATE INDEX "rent_maintenance_plan_company_id_idx" ON "rent_maintenance_plan"("company_id");

-- CreateIndex
CREATE INDEX "rent_work_order_company_id_status_idx" ON "rent_work_order"("company_id", "status");

-- CreateIndex
CREATE INDEX "rent_work_order_company_id_vehicle_id_idx" ON "rent_work_order"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "rent_work_order_company_id_numero_key" ON "rent_work_order"("company_id", "numero");

-- CreateIndex
CREATE INDEX "rent_tire_company_id_vehicle_id_idx" ON "rent_tire"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "rent_tire_company_id_codigo_key" ON "rent_tire"("company_id", "codigo");

-- CreateIndex
CREATE INDEX "rent_vehicle_document_company_id_vehicle_id_idx" ON "rent_vehicle_document"("company_id", "vehicle_id");

-- CreateIndex
CREATE INDEX "rent_vehicle_document_company_id_vencimento_idx" ON "rent_vehicle_document"("company_id", "vencimento");

-- CreateIndex
CREATE INDEX "rent_fine_company_id_status_idx" ON "rent_fine"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rent_fine_company_id_auto_infracao_key" ON "rent_fine"("company_id", "auto_infracao");

-- CreateIndex
CREATE INDEX "rent_claim_company_id_status_idx" ON "rent_claim"("company_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rent_claim_company_id_codigo_key" ON "rent_claim"("company_id", "codigo");

-- CreateIndex
CREATE INDEX "rent_fuel_toll_log_company_id_vehicle_id_idx" ON "rent_fuel_toll_log"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "rent_automation_rule_company_id_evento_key" ON "rent_automation_rule"("company_id", "evento");

-- CreateIndex
CREATE UNIQUE INDEX "rent_outbox_message_idempotency_key_key" ON "rent_outbox_message"("idempotency_key");

-- CreateIndex
CREATE INDEX "rent_outbox_message_company_id_created_date_idx" ON "rent_outbox_message"("company_id", "created_date");

-- CreateIndex
CREATE UNIQUE INDEX "rent_integration_config_company_id_provedor_key" ON "rent_integration_config"("company_id", "provedor");

-- CreateIndex
CREATE INDEX "rent_integration_log_company_id_provedor_created_date_idx" ON "rent_integration_log"("company_id", "provedor", "created_date");

-- CreateIndex
CREATE UNIQUE INDEX "rent_alert_chave_unica_key" ON "rent_alert"("chave_unica");

-- CreateIndex
CREATE INDEX "rent_alert_company_id_status_prioridade_idx" ON "rent_alert"("company_id", "status", "prioridade");

-- CreateIndex
CREATE INDEX "rent_client_request_company_id_client_id_idx" ON "rent_client_request"("company_id", "client_id");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "Plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Family" ADD CONSTRAINT "Family_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "User"("email") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subcategory" ADD CONSTRAINT "Subcategory_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialMonth" ADD CONSTRAINT "FinancialMonth_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Income" ADD CONSTRAINT "Income_month_id_fkey" FOREIGN KEY ("month_id") REFERENCES "FinancialMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Income" ADD CONSTRAINT "Income_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Income" ADD CONSTRAINT "Income_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "Subcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_month_id_fkey" FOREIGN KEY ("month_id") REFERENCES "FinancialMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "Subcategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_credit_card_id_fkey" FOREIGN KEY ("credit_card_id") REFERENCES "CreditCard"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_month_id_fkey" FOREIGN KEY ("month_id") REFERENCES "FinancialMonth"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Debt" ADD CONSTRAINT "Debt_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DebtPayment" ADD CONSTRAINT "DebtPayment_debt_id_fkey" FOREIGN KEY ("debt_id") REFERENCES "Debt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecurringExpense" ADD CONSTRAINT "RecurringExpense_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentBox" ADD CONSTRAINT "InvestmentBox_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvestmentDeposit" ADD CONSTRAINT "InvestmentDeposit_box_id_fkey" FOREIGN KEY ("box_id") REFERENCES "InvestmentBox"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockInvestment" ADD CONSTRAINT "StockInvestment_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockAlert" ADD CONSTRAINT "StockAlert_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditCard" ADD CONSTRAINT "CreditCard_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "Family"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WhatsappAllowedPhone" ADD CONSTRAINT "WhatsappAllowedPhone_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_company_member" ADD CONSTRAINT "biz_company_member_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_client" ADD CONSTRAINT "biz_client_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_supplier" ADD CONSTRAINT "biz_supplier_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_chart_account" ADD CONSTRAINT "biz_chart_account_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_cost_center" ADD CONSTRAINT "biz_cost_center_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_bank_account" ADD CONSTRAINT "biz_bank_account_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_product" ADD CONSTRAINT "biz_product_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_product" ADD CONSTRAINT "biz_product_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "biz_chart_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_stock_movement" ADD CONSTRAINT "biz_stock_movement_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_stock_movement" ADD CONSTRAINT "biz_stock_movement_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "biz_product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_stock_movement" ADD CONSTRAINT "biz_stock_movement_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "biz_contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_proposal" ADD CONSTRAINT "biz_proposal_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_proposal" ADD CONSTRAINT "biz_proposal_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_proposal_item" ADD CONSTRAINT "biz_proposal_item_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "biz_proposal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_proposal_item" ADD CONSTRAINT "biz_proposal_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "biz_product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_contract" ADD CONSTRAINT "biz_contract_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_contract" ADD CONSTRAINT "biz_contract_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_contract" ADD CONSTRAINT "biz_contract_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "biz_cost_center"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_contract_item" ADD CONSTRAINT "biz_contract_item_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "biz_contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_contract_item" ADD CONSTRAINT "biz_contract_item_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "biz_product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "biz_supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "biz_contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "biz_chart_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "biz_cost_center"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_transaction" ADD CONSTRAINT "biz_transaction_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "biz_bank_account"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_team_member" ADD CONSTRAINT "biz_team_member_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_time_entry" ADD CONSTRAINT "biz_time_entry_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_time_entry" ADD CONSTRAINT "biz_time_entry_team_member_id_fkey" FOREIGN KEY ("team_member_id") REFERENCES "biz_team_member"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_time_entry" ADD CONSTRAINT "biz_time_entry_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "biz_contract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_api_key" ADD CONSTRAINT "biz_api_key_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_audit_log" ADD CONSTRAINT "biz_audit_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_webhook_event" ADD CONSTRAINT "biz_webhook_event_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_company_module" ADD CONSTRAINT "biz_company_module_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "biz_company_module_history" ADD CONSTRAINT "biz_company_module_history_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_branch" ADD CONSTRAINT "rent_branch_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle_category" ADD CONSTRAINT "rent_vehicle_category_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle" ADD CONSTRAINT "rent_vehicle_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle" ADD CONSTRAINT "rent_vehicle_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "rent_branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle" ADD CONSTRAINT "rent_vehicle_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "rent_vehicle_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle" ADD CONSTRAINT "rent_vehicle_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "biz_cost_center"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle_status_log" ADD CONSTRAINT "rent_vehicle_status_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle_status_log" ADD CONSTRAINT "rent_vehicle_status_log_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_mileage_log" ADD CONSTRAINT "rent_mileage_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_mileage_log" ADD CONSTRAINT "rent_mileage_log_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_additional_driver" ADD CONSTRAINT "rent_additional_driver_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_additional_driver" ADD CONSTRAINT "rent_additional_driver_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "rent_vehicle_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_pickup_branch_id_fkey" FOREIGN KEY ("pickup_branch_id") REFERENCES "rent_branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_reservation" ADD CONSTRAINT "rent_reservation_return_branch_id_fkey" FOREIGN KEY ("return_branch_id") REFERENCES "rent_branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_contract_template" ADD CONSTRAINT "rent_contract_template_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "rent_vehicle_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_pickup_branch_id_fkey" FOREIGN KEY ("pickup_branch_id") REFERENCES "rent_branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_return_branch_id_fkey" FOREIGN KEY ("return_branch_id") REFERENCES "rent_branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_rental" ADD CONSTRAINT "rent_rental_cost_center_id_fkey" FOREIGN KEY ("cost_center_id") REFERENCES "biz_cost_center"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_inspection" ADD CONSTRAINT "rent_inspection_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_inspection" ADD CONSTRAINT "rent_inspection_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_inspection" ADD CONSTRAINT "rent_inspection_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rent_rental"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_maintenance_plan" ADD CONSTRAINT "rent_maintenance_plan_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_maintenance_plan" ADD CONSTRAINT "rent_maintenance_plan_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "rent_vehicle_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_work_order" ADD CONSTRAINT "rent_work_order_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_work_order" ADD CONSTRAINT "rent_work_order_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_work_order" ADD CONSTRAINT "rent_work_order_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "biz_supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_tire" ADD CONSTRAINT "rent_tire_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_tire" ADD CONSTRAINT "rent_tire_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle_document" ADD CONSTRAINT "rent_vehicle_document_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_vehicle_document" ADD CONSTRAINT "rent_vehicle_document_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fine" ADD CONSTRAINT "rent_fine_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fine" ADD CONSTRAINT "rent_fine_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fine" ADD CONSTRAINT "rent_fine_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rent_rental"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fine" ADD CONSTRAINT "rent_fine_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_claim" ADD CONSTRAINT "rent_claim_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_claim" ADD CONSTRAINT "rent_claim_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_claim" ADD CONSTRAINT "rent_claim_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rent_rental"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_claim" ADD CONSTRAINT "rent_claim_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_claim" ADD CONSTRAINT "rent_claim_substitute_vehicle_id_fkey" FOREIGN KEY ("substitute_vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fuel_toll_log" ADD CONSTRAINT "rent_fuel_toll_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_fuel_toll_log" ADD CONSTRAINT "rent_fuel_toll_log_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rent_vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_automation_rule" ADD CONSTRAINT "rent_automation_rule_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_outbox_message" ADD CONSTRAINT "rent_outbox_message_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_integration_config" ADD CONSTRAINT "rent_integration_config_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_integration_log" ADD CONSTRAINT "rent_integration_log_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_alert" ADD CONSTRAINT "rent_alert_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_client_request" ADD CONSTRAINT "rent_client_request_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "biz_company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_client_request" ADD CONSTRAINT "rent_client_request_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "biz_client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rent_client_request" ADD CONSTRAINT "rent_client_request_rental_id_fkey" FOREIGN KEY ("rental_id") REFERENCES "rent_rental"("id") ON DELETE SET NULL ON UPDATE CASCADE;

