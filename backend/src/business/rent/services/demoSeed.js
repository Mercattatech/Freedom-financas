// Seed de demonstração local do módulo Freedom Rent
// NUNCA executar fora de banco local (127.0.0.1 / localhost).
const bcrypt = require('bcryptjs');
const prisma = require('../../db');
const { seedCompany, ensureRentChartAccounts } = require('../../services/seed');
const { ensureCatalog, toggleModule } = require('../../services/modules');
const { encrypt, randomToken } = require('../../lib/crypto');
const { assertDemoAllowed } = require('../lib/demoGuard');
const { ensureAutomationRules } = require('./ecosystem');
const { refreshAlerts } = require('./analytics');

function assertLocalDatabase() {
  assertDemoAllowed('Seed demonstrativo local');
  const url = process.env.DATABASE_URL || '';
  if (!/127\.0\.0\.1|localhost/.test(url)) {
    throw new Error('BLOQUEADO POR SEGURANÇA: seedDemo só pode ser executado contra banco local (127.0.0.1 ou localhost).');
  }
}

const dOffset = (days) => new Date(Date.now() + days * 86400000);

async function runDemoSeed() {
  assertLocalDatabase();
  await ensureCatalog();

  // 1. Usuário demo local
  const email = 'demo@mercattafreedom.local';
  const passwordHash = await bcrypt.hash('Freedom@2026', 10);
  const user = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      full_name: 'Matheus Mercatta (Demo Local)',
      password: passwordHash,
      is_verified: true,
      role: 'admin',
      subscription_status: 'active',
    },
    update: { password: passwordHash, is_verified: true, disabled: false },
  });

  // Limpa apenas empresas demo anteriores para idempotência
  await prisma.bizCompany.deleteMany({
    where: { razao_social: { in: ['Mercatta Drive Locadora Ltda', 'Mercatta Studio Digital Ltda'] } },
  });

  // 2. Empresa 1: Mercatta Drive Locadora (módulo LOCADORA_VEICULOS ATIVO)
  const drive = await prisma.$transaction(async (tx) => {
    const c = await tx.bizCompany.create({
      data: {
        razao_social: 'Mercatta Drive Locadora Ltda',
        nome_fantasia: 'Mercatta Drive Locadora',
        cnpj: '45123789000155',
        email: 'operacao@mercattadrive.local',
        telefone: '(11) 3040-8800',
        regime_tributario: 'LUCRO_PRESUMIDO'.replace('LUCRO_', ''),
        aliquota_imposto: 8.5,
        aliquota_comissao: 3,
        meta_margem_contrato: 38,
        cor_primaria: '#0F172A',
        cor_secundaria: '#0EA5E9',
        plano: 'PRO',
        asaas_webhook_token: encrypt(randomToken(32)),
        created_by: user.id,
      },
    });
    await tx.bizCompanyMember.create({ data: { company_id: c.id, user_id: user.id, email: user.email, papel: 'OWNER' } });
    const { asaasBankAccountId } = await seedCompany(tx, c.id);
    await ensureRentChartAccounts(tx, c.id);
    return tx.bizCompany.update({ where: { id: c.id }, data: { asaas_conta_financeira_id: asaasBankAccountId } });
  });
  const rentAccounts = await ensureRentChartAccounts(prisma, drive.id);
  const driveBank = await prisma.bizBankAccount.findFirst({ where: { company_id: drive.id, ativo: true }, orderBy: { nome: 'asc' } });

  const ctx = { companyId: drive.id, userId: user.id, email: user.email, origem: 'SISTEMA', papel: 'OWNER' };
  await toggleModule(ctx, 'LOCADORA_VEICULOS', {
    ativo: true,
    origem: 'PLANO',
    plano_vinculado: 'PRO',
    limite_veiculos: 100,
    limite_usuarios: 25,
    limite_filiais: 10,
    motivo: 'Ativação inicial ambiente de demonstração local',
  });

  // 3 filiais
  const branches = await Promise.all([
    prisma.rentBranch.create({
      data: {
        company_id: drive.id, codigo: 'SP-MAT', nome: 'Matriz São Paulo — Paulista', tipo: 'MATRIZ', cnpj: '45123789000155',
        telefone: '(11) 3040-8800', responsavel: 'Mariana Costa',
        endereco: { logradouro: 'Av. Paulista', numero: '1450', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', cep: '01310-100' },
        horarios: { seg_sex: '07:30-20:00', sab: '08:00-16:00', dom: '09:00-13:00' },
      },
    }),
    prisma.rentBranch.create({
      data: {
        company_id: drive.id, codigo: 'GRU-AERO', nome: 'Filial Aeroporto Guarulhos', tipo: 'LOJA', cnpj: '45123789000236',
        telefone: '(11) 2445-9900', responsavel: 'Rafael Almeida',
        endereco: { logradouro: 'Rod. Hélio Smidt', numero: 's/n', bairro: 'Cumbica', cidade: 'Guarulhos', uf: 'SP', cep: '07190-100' },
        horarios: { seg_sex: '24 horas', sab: '24 horas', dom: '24 horas' },
      },
    }),
    prisma.rentBranch.create({
      data: {
        company_id: drive.id, codigo: 'CPS-CAM', nome: 'Filial Campinas — Cambuí', tipo: 'FILIAL', cnpj: '45123789000317',
        telefone: '(19) 3255-7100', responsavel: 'Bruno Nogueira',
        endereco: { logradouro: 'Rua Coronel Quirino', numero: '920', bairro: 'Cambuí', cidade: 'Campinas', uf: 'SP', cep: '13025-001' },
        horarios: { seg_sex: '08:00-18:30', sab: '08:00-14:00', dom: 'Fechado' },
      },
    }),
  ]);

  // 6 categorias
  const cats = await Promise.all([
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-ECO', nome: 'Econômico Hatch', tarifa_diaria: 129, tarifa_semanal: 760, tarifa_quinzenal: 1420, tarifa_mensal: 2590, tarifa_app_semanal: 690, tarifa_corporativa: 2390, tarifa_assinatura: 2790, km_franquia_dia: 200, km_franquia_mes: 4000, valor_km_excedente: 0.95, valor_hora_extra: 22, caucao_padrao: 1000 } }),
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-SED', nome: 'Sedan Executivo', tarifa_diaria: 189, tarifa_semanal: 1120, tarifa_quinzenal: 2090, tarifa_mensal: 3790, tarifa_app_semanal: 890, tarifa_corporativa: 3490, tarifa_assinatura: 3990, km_franquia_dia: 250, km_franquia_mes: 4500, valor_km_excedente: 1.25, valor_hora_extra: 32, caucao_padrao: 1500 } }),
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-SUV', nome: 'SUV Compacto', tarifa_diaria: 239, tarifa_semanal: 1390, tarifa_quinzenal: 2590, tarifa_mensal: 4690, tarifa_app_semanal: 1050, tarifa_corporativa: 4290, tarifa_assinatura: 4890, km_franquia_dia: 250, km_franquia_mes: 4000, valor_km_excedente: 1.45, valor_hora_extra: 40, caucao_padrao: 2000 } }),
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-SUV7', nome: 'SUV 7 Lugares', tarifa_diaria: 349, tarifa_semanal: 2090, tarifa_quinzenal: 3890, tarifa_mensal: 6890, tarifa_app_semanal: 0, tarifa_corporativa: 6290, tarifa_assinatura: 7190, km_franquia_dia: 300, km_franquia_mes: 4500, valor_km_excedente: 1.95, valor_hora_extra: 55, caucao_padrao: 3000 } }),
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-UTL', nome: 'Utilitário / Picape', tarifa_diaria: 279, tarifa_semanal: 1650, tarifa_quinzenal: 3090, tarifa_mensal: 5490, tarifa_app_semanal: 0, tarifa_corporativa: 4990, tarifa_assinatura: 5690, km_franquia_dia: 300, km_franquia_mes: 5000, valor_km_excedente: 1.65, valor_hora_extra: 45, caucao_padrao: 2500 } }),
    prisma.rentVehicleCategory.create({ data: { company_id: drive.id, codigo: 'CAT-EL', nome: 'Elétrico / App Pro', tarifa_diaria: 219, tarifa_semanal: 1290, tarifa_quinzenal: 2450, tarifa_mensal: 4390, tarifa_app_semanal: 980, tarifa_corporativa: 4100, tarifa_assinatura: 4590, km_franquia_dia: 300, km_franquia_mes: 6000, valor_km_excedente: 1.15, valor_hora_extra: 35, caucao_padrao: 1800 } }),
  ]);

  const ccFrota = await prisma.bizCostCenter.create({ data: { company_id: drive.id, codigo: 'FROTA', nome: 'Operação de Frota', tipo: 'OPERACIONAL' } });

  // 30 veículos coerentes com status e modalidades variadas
  const fleetSpecs = [
    ['MD-001', 'MER1A01', 'Volkswagen', 'Polo', 'Track 1.0', 0, 2025, 'Branco', 'FLEX', 'MANUAL', 14200, 'LOCADO', 'PROPRIO', 82000],
    ['MD-002', 'MER1A02', 'Volkswagen', 'Polo', 'Highline 1.0 TSI', 0, 2025, 'Cinza', 'FLEX', 'AUTOMATICO', 18900, 'DISPONIVEL', 'PROPRIO', 98000],
    ['MD-003', 'MER1A03', 'Chevrolet', 'Onix', 'LT 1.0 Turbo', 0, 2024, 'Prata', 'FLEX', 'AUTOMATICO', 32400, 'LOCADO', 'FINANCIADO', 89000],
    ['MD-004', 'MER1A04', 'Hyundai', 'HB20', 'Comfort Plus', 0, 2024, 'Branco', 'FLEX', 'MANUAL', 41500, 'EM_MANUTENCAO_PREVENTIVA', 'PROPRIO', 84000],
    ['MD-005', 'MER1A05', 'Fiat', 'Argo', 'Drive 1.0', 0, 2023, 'Vermelho', 'FLEX', 'MANUAL', 68200, 'DISPONIVEL', 'PROPRIO', 76000],
    ['MD-006', 'MER1A06', 'Renault', 'Kwid', 'Zen 1.0', 0, 2023, 'Branco', 'FLEX', 'MANUAL', 84500, 'EM_DESMOBILIZACAO', 'PROPRIO', 64000],
    ['MD-007', 'MER2B01', 'Toyota', 'Corolla', 'XEi 2.0', 1, 2025, 'Preto', 'FLEX', 'CVT', 16500, 'LOCADO', 'FINANCIADO', 154000],
    ['MD-008', 'MER2B02', 'Toyota', 'Corolla', 'Altis Hybrid', 1, 2025, 'Branco Pérola', 'HIBRIDO', 'CVT', 11200, 'RESERVADO', 'FINANCIADO', 182000],
    ['MD-009', 'MER2B03', 'Chevrolet', 'Onix Plus', 'Premier', 1, 2024, 'Azul', 'FLEX', 'AUTOMATICO', 28400, 'LOCADO', 'PROPRIO', 108000],
    ['MD-010', 'MER2B04', 'Volkswagen', 'Virtus', 'Exclusive 250 TSI', 1, 2024, 'Cinza', 'FLEX', 'AUTOMATICO', 24100, 'DISPONIVEL', 'PROPRIO', 135000],
    ['MD-011', 'MER2B05', 'Honda', 'City', 'Touring 1.5', 1, 2024, 'Prata', 'FLEX', 'CVT', 35900, 'AGUARDANDO_ENTREGA', 'ARRENDADO', 129000],
    ['MD-012', 'MER3C01', 'Volkswagen', 'T-Cross', 'Highline 250 TSI', 2, 2025, 'Cinza Platinum', 'FLEX', 'AUTOMATICO', 18400, 'LOCADO', 'FINANCIADO', 162000],
    ['MD-013', 'MER3C02', 'Hyundai', 'Creta', 'Ultimate 2.0', 2, 2025, 'Branco', 'FLEX', 'AUTOMATICO', 15800, 'LOCADO', 'FINANCIADO', 168000],
    ['MD-014', 'MER3C03', 'Jeep', 'Renegade', 'Longitude T270', 2, 2024, 'Preto', 'FLEX', 'AUTOMATICO', 39200, 'EM_OFICINA', 'PROPRIO', 142000],
    ['MD-015', 'MER3C04', 'Fiat', 'Pulse', 'Audace T200', 2, 2024, 'Prata', 'FLEX', 'CVT', 29800, 'DISPONIVEL', 'PROPRIO', 118000],
    ['MD-016', 'MER3C05', 'Nissan', 'Kicks', 'Advance 1.6', 2, 2024, 'Branco', 'FLEX', 'CVT', 44100, 'EM_PREPARACAO', 'PROPRIO', 121000],
    ['MD-017', 'MER3C06', 'Chevrolet', 'Tracker', 'Premier 1.2', 2, 2024, 'Azul', 'FLEX', 'AUTOMATICO', 31600, 'DISPONIVEL', 'TERCEIRO', 139000],
    ['MD-018', 'MER4D01', 'Jeep', 'Commander', 'Overland TD380', 3, 2025, 'Cinza', 'DIESEL', 'AUTOMATICO', 19300, 'LOCADO', 'FINANCIADO', 265000],
    ['MD-019', 'MER4D02', 'Caoa Chery', 'Tiggo 8', 'Max Drive', 3, 2024, 'Preto', 'GASOLINA', 'AUTOMATICO', 27400, 'DISPONIVEL', 'FINANCIADO', 189000],
    ['MD-020', 'MER4D03', 'Toyota', 'SW4', 'SRX 7L 4x4', 3, 2024, 'Branco', 'DIESEL', 'AUTOMATICO', 33800, 'RESERVADO', 'FINANCIADO', 365000],
    ['MD-021', 'MER5E01', 'Fiat', 'Strada', 'Ranch CD 1.0T', 4, 2025, 'Branco', 'FLEX', 'CVT', 22100, 'LOCADO', 'PROPRIO', 132000],
    ['MD-022', 'MER5E02', 'Toyota', 'Hilux', 'SRX 4x4', 4, 2024, 'Prata', 'DIESEL', 'AUTOMATICO', 47500, 'LOCADO', 'FINANCIADO', 298000],
    ['MD-023', 'MER5E03', 'Fiat', 'Fiorino', 'Endurance 1.4', 4, 2023, 'Branco', 'FLEX', 'MANUAL', 61200, 'EM_MANUTENCAO_CORRETIVA', 'PROPRIO', 105000],
    ['MD-024', 'MER5E04', 'Ford', 'Ranger', 'XLS 4x4', 4, 2024, 'Cinza', 'DIESEL', 'AUTOMATICO', 36900, 'DISPONIVEL', 'PROPRIO', 245000],
    ['MD-025', 'MER6F01', 'BYD', 'Dolphin', 'GS EV', 5, 2025, 'Cinza', 'ELETRICO', 'AUTOMATICO', 17600, 'LOCADO', 'FINANCIADO', 159800],
    ['MD-026', 'MER6F02', 'BYD', 'Dolphin Mini', 'EV 5L', 5, 2025, 'Verde', 'ELETRICO', 'AUTOMATICO', 14900, 'LOCADO', 'FINANCIADO', 115800],
    ['MD-027', 'MER6F03', 'BYD', 'Song Plus', 'DM-i Hybrid', 5, 2025, 'Branco', 'HIBRIDO', 'AUTOMATICO', 12400, 'DISPONIVEL', 'PROPRIO', 239800],
    ['MD-028', 'MER6F04', 'GWM', 'Ora 03', 'Skin EV', 5, 2024, 'Azul', 'ELETRICO', 'AUTOMATICO', 26800, 'SINISTRADO', 'PROPRIO', 150000],
    ['MD-029', 'MER6F05', 'Chevrolet', 'Onix', 'LTZ App Pack', 5, 2024, 'Preto', 'FLEX', 'AUTOMATICO', 52300, 'BLOQUEADO_DOCUMENTACAO', 'PROPRIO', 94000],
    ['MD-030', 'MER6F06', 'Hyundai', 'HB20S', 'Limited App', 5, 2024, 'Prata', 'FLEX', 'AUTOMATICO', 48900, 'EM_HIGIENIZACAO', 'PROPRIO', 97000],
  ];

  const vehicles = [];
  for (let i = 0; i < fleetSpecs.length; i++) {
    const [cod, placa, marca, modelo, versao, catIdx, ano, cor, comb, cambio, km, status, modAq, valorAq] = fleetSpecs[i];
    const branch = branches[i % 3];
    const v = await prisma.rentVehicle.create({
      data: {
        company_id: drive.id,
        branch_id: branch.id,
        category_id: cats[catIdx].id,
        cost_center_id: ccFrota.id,
        codigo_interno: cod,
        placa,
        renavam: `01${String(345678900 + i).slice(0, 9)}`,
        chassi: `9BWZZZ377VT${String(100000 + i)}`,
        marca,
        modelo,
        versao,
        ano_fabricacao: ano - 1,
        ano_modelo: ano,
        cor,
        combustivel: comb,
        cambio,
        capacidade_passageiros: catIdx === 3 ? 7 : 5,
        km_atual: km,
        patio: `Pátio ${branch.codigo}`,
        localizacao: branch.nome,
        status,
        disponivel_para_locacao: status === 'DISPONIVEL',
        data_entrada_frota: dOffset(-220 + i * 4),
        modalidade_aquisicao: modAq,
        proprietario_nome: modAq === 'TERCEIRO' ? 'Investidor Frota Alfa SPE' : 'Mercatta Drive Locadora',
        valor_aquisicao: valorAq,
        data_aquisicao: dOffset(-220 + i * 4),
        valor_residual: Math.round(valorAq * 0.68),
        valor_mercado: Math.round(valorAq * 0.89),
        fipe_codigo: `005${100 + i}-4`,
        fipe_valor: Math.round(valorAq * 0.91),
        depreciacao_mensal: Math.round(valorAq * 0.011),
        financiamento: modAq === 'FINANCIADO' ? { banco: 'Banco Santander', parcela_mensal: Math.round(valorAq * 0.022), parcelas_restantes: 28, saldo_devedor: Math.round(valorAq * 0.55) } : null,
        seguro_info: { seguradora: 'Porto Seguro Auto Frota', apolice: `PS-2026-${7000 + i}`, premio_anual: Math.round(valorAq * 0.036), franquia: 3200 },
        rastreador_info: { provedor: 'Sascar Telemetria', imei: `3589001100${10000 + i}`, ativo: true },
      },
    });
    await prisma.rentVehicleStatusLog.create({
      data: { company_id: drive.id, vehicle_id: v.id, status_anterior: null, status_novo: status, motivo: 'Carga inicial da frota demonstrativa', user_email: user.email },
    });
    await prisma.rentMileageLog.create({
      data: {
        company_id: drive.id,
        vehicle_id: v.id,
        km_anterior: Math.max(0, km - 2400),
        km_novo: Math.max(0, km - 1100),
        origem: 'CADASTRO',
        data_registro: dOffset(-60),
        user_email: user.email,
      },
    });
    if (i < 27) {
      await prisma.rentMileageLog.create({
        data: {
          company_id: drive.id,
          vehicle_id: v.id,
          km_anterior: Math.max(0, km - 1100),
          km_novo: km,
          origem: 'LOCACAO',
          data_registro: dOffset(-2),
          user_email: user.email,
        },
      });
    }
    vehicles.push(v);
  }

  // 12 Clientes (PF, PJ Corporativo e Motoristas de App)
  const clientsData = [
    { tipo_pessoa: 'PF', nome: 'Carlos Eduardo Mendonça', documento: '32165498701', cnh_numero: '04589123400', cnh_categoria: 'B', cnh_validade: dOffset(420), email: 'carlos.mendonca@demo.local', telefone: '(11) 99111-2233', whatsapp: '5511991112233', segmento: 'Pessoa Física', limite_credito: 15000, portal_token: 'mercatta-drive-cliente-demo', portal_token_expires_at: dOffset(60) },
    { tipo_pessoa: 'PJ', nome: 'Construtora Horizonte Engenharia Ltda', nome_fantasia: 'Horizonte Engenharia', documento: '12345678000190', cnh_numero: '05678123911', cnh_categoria: 'D', cnh_validade: dOffset(310), email: 'frota@horizontecorp.local', telefone: '(11) 4002-7788', responsavel_financeiro: 'Fernanda Dias', responsavel_frota: 'Roberto Lima', segmento: 'Corporativo / Terceirização', limite_credito: 120000, portal_token: 'mercatta-drive-corp-demo', portal_token_expires_at: dOffset(60) },
    { tipo_pessoa: 'PF', nome: 'Lucas Ferreira (Motorista App)', documento: '45678912302', cnh_numero: '06789123455', cnh_categoria: 'B', cnh_validade: dOffset(540), email: 'lucas.app@demo.local', telefone: '(11) 98222-3344', whatsapp: '5511982223344', segmento: 'Motorista de Aplicativo', limite_credito: 6000 },
    { tipo_pessoa: 'PF', nome: 'Juliana Martins Souza', documento: '78912345603', cnh_numero: '07891234566', cnh_categoria: 'B', cnh_validade: dOffset(12), email: 'juliana.souza@demo.local', telefone: '(19) 99333-4455', segmento: 'Pessoa Física', limite_credito: 12000 },
    { tipo_pessoa: 'PJ', nome: 'Logística Rápida Express S.A.', nome_fantasia: 'Rápida Express', documento: '23456789000112', email: 'contratos@rapidaexpress.local', telefone: '(11) 3322-9900', responsavel_financeiro: 'Claudio Nunes', responsavel_frota: 'Diego Reis', segmento: 'Corporativo', limite_credito: 95000 },
    { tipo_pessoa: 'PF', nome: 'Thiago Oliveira (Motorista App EV)', documento: '65432198704', cnh_numero: '08912345677', cnh_categoria: 'B', cnh_validade: dOffset(600), email: 'thiago.ev@demo.local', telefone: '(11) 98444-5566', segmento: 'Motorista de Aplicativo', limite_credito: 8000 },
    { tipo_pessoa: 'PF', nome: 'Amanda Costa Ribeiro', documento: '14725836905', cnh_numero: '09123456788', cnh_categoria: 'B', cnh_validade: dOffset(260), email: 'amanda.ribeiro@demo.local', telefone: '(11) 97555-6677', segmento: 'Assinatura Mensal', limite_credito: 20000 },
    { tipo_pessoa: 'PJ', nome: 'AgroVale Insumos e Tecnologia Ltda', nome_fantasia: 'AgroVale Tech', documento: '34567890000145', email: 'frota@agrovale.local', telefone: '(19) 3888-1122', responsavel_financeiro: 'Patrícia Gomes', responsavel_frota: 'Marcos Pires', segmento: 'Terceirização de Frota', limite_credito: 150000 },
    { tipo_pessoa: 'PF', nome: 'Rafael Batista (Motorista App)', documento: '25836914706', cnh_numero: '01234567899', cnh_categoria: 'B', cnh_validade: dOffset(-5), email: 'rafael.app@demo.local', telefone: '(11) 96666-7788', segmento: 'Motorista de Aplicativo', limite_credito: 5000 },
    { tipo_pessoa: 'PF', nome: 'Beatriz Almeida Santos', documento: '36914725807', cnh_numero: '02345678910', cnh_categoria: 'B', cnh_validade: dOffset(480), email: 'beatriz.almeida@demo.local', telefone: '(11) 95777-8899', segmento: 'Pessoa Física', limite_credito: 18000 },
    { tipo_pessoa: 'PJ', nome: 'MedCare Diagnósticos Ltda', nome_fantasia: 'MedCare Saúde', documento: '45678901000178', email: 'compras@medcare.local', telefone: '(11) 3111-4455', responsavel_financeiro: 'Renata Vieira', responsavel_frota: 'André Campos', segmento: 'Corporativo', limite_credito: 80000 },
    { tipo_pessoa: 'PF', nome: 'Gustavo Henrique Rocha', documento: '98765432108', cnh_numero: '03456789120', cnh_categoria: 'B', cnh_validade: dOffset(190), email: 'gustavo.rocha@demo.local', telefone: '(19) 99888-0011', segmento: 'Pessoa Física', restricao_ativa: true, restricao_motivo: 'Inadimplência pendente em contrato anterior', limite_credito: 0 },
  ];
  const clients = [];
  for (const cd of clientsData) {
    clients.push(await prisma.bizClient.create({ data: { company_id: drive.id, ...cd } }));
  }

  // Condutores adicionais para empresa corporativa
  await prisma.rentAdditionalDriver.createMany({
    data: [
      { company_id: drive.id, client_id: clients[1].id, nome: 'Eng. Roberto Lima', cpf: '11122233344', cnh_numero: '05511223344', cnh_categoria: 'B', cnh_validade: dOffset(380), telefone: '(11) 99123-4567' },
      { company_id: drive.id, client_id: clients[1].id, nome: 'Eng. Camila Torres', cpf: '55566677788', cnh_numero: '06611223355', cnh_categoria: 'B', cnh_validade: dOffset(290), telefone: '(11) 99765-4321' },
    ],
  });

  // Fornecedores de oficina / borracharia / autopeças / guincho
  const suppliers = await Promise.all([
    prisma.bizSupplier.create({ data: { company_id: drive.id, nome: 'Auto Center Paulista Bosch Service', tipo_fornecedor: 'OFICINA', categoria: 'Manutenção Mecânica', telefone: '(11) 3288-9000', email: 'os@boschpaulista.local' } }),
    prisma.bizSupplier.create({ data: { company_id: drive.id, nome: 'Concessionária Original VW/Audi', tipo_fornecedor: 'CONCESSIONARIA', categoria: 'Revisão Garantia', telefone: '(11) 3900-4500', email: 'frota@originalvw.local' } }),
    prisma.bizSupplier.create({ data: { company_id: drive.id, nome: 'Rede Pneus & Alinhamento Express', tipo_fornecedor: 'BORRACHARIA', categoria: 'Pneus e Geometria', telefone: '(11) 3455-2211' } }),
    prisma.bizSupplier.create({ data: { company_id: drive.id, nome: 'SOS Guinchos 24h Metropolitana', tipo_fornecedor: 'GUINCHO', categoria: 'Remoção e Socorro', telefone: '(11) 99999-2424' } }),
  ]);

  // Modelo padrão de contrato
  const tpl = await prisma.rentContractTemplate.create({
    data: {
      company_id: drive.id,
      nome: 'Contrato Padrão Freedom Rent — Todas as Modalidades',
      modalidade: 'GERAL',
      padrao: true,
      conteudo: 'CONTRATO DE LOCAÇÃO DE VEÍCULO Nº {{codigo}}\nLOCADORA: {{empresa_nome}} ({{empresa_cnpj}})\nLOCATÁRIO: {{cliente_nome}} ({{cliente_documento}} | CNH {{cliente_cnh}})\nVEÍCULO: {{veiculo_desc}} — Placa {{veiculo_placa}} — KM Saída: {{km_saida}}\nMODALIDADE: {{modalidade}} | VIGÊNCIA: {{data_inicio}} até {{data_fim}}\nVALOR PREVISTO: R$ {{valor_total}} | CAUÇÃO: R$ {{valor_caucao}}\n\nCláusula 1: Entrega e devolução mediante vistoria digital assinada.\nCláusula 2: Multas e avarias são repassadas conforme política comercial vigente.',
    },
  });

  // Locações e Contratos (cobrindo todas as 6 modalidades e etapas do funil)
  const rentalSpecs = [
    { vIdx: 0, cIdx: 2, mod: 'MOTORISTA_APP', etapa: 12, status: 'ATIVA', ini: -12, fim: 18, tar: 2760, cau: 1000, retida: 'RETIDA', ass: true, kmS: 13100, pago: true },
    { vIdx: 2, cIdx: 0, mod: 'DIARIA', etapa: 13, status: 'ATIVA', ini: -5, fim: 2, tar: 903, cau: 1000, retida: 'RETIDA', ass: true, kmS: 31900, pago: true },
    { vIdx: 6, cIdx: 1, mod: 'CORPORATIVA', etapa: 12, status: 'ATIVA', ini: -25, fim: 155, tar: 3490, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 14200, pago: true },
    { vIdx: 8, cIdx: 4, mod: 'TERCEIRIZACAO', etapa: 12, status: 'ATIVA', ini: -40, fim: 325, tar: 3190, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 25100, pago: true },
    { vIdx: 11, cIdx: 6, mod: 'ASSINATURA', etapa: 12, status: 'ATIVA', ini: -18, fim: 342, tar: 4890, cau: 2000, retida: 'RETIDA', ass: true, kmS: 17100, pago: true },
    { vIdx: 12, cIdx: 1, mod: 'CORPORATIVA', etapa: 14, status: 'PENDENTE_DEVOLUCAO', ini: -28, fim: -1, tar: 4290, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 13900, pago: false },
    { vIdx: 17, cIdx: 7, mod: 'TERCEIRIZACAO', etapa: 12, status: 'ATIVA', ini: -30, fim: 335, tar: 6290, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 17200, pago: true },
    { vIdx: 20, cIdx: 7, mod: 'TERCEIRIZACAO', etapa: 12, status: 'ATIVA', ini: -20, fim: 345, tar: 4990, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 20400, pago: true },
    { vIdx: 21, cIdx: 1, mod: 'CORPORATIVA', etapa: 12, status: 'ATIVA', ini: -15, fim: 165, tar: 6490, cau: 0, retida: 'DEVOLVIDA', ass: true, kmS: 45100, pago: false },
    { vIdx: 24, cIdx: 5, mod: 'MOTORISTA_APP', etapa: 12, status: 'ATIVA', ini: -10, fim: 20, tar: 3920, cau: 1800, retida: 'RETIDA', ass: true, kmS: 16200, pago: true },
    { vIdx: 25, cIdx: 2, mod: 'SEMANAL', etapa: 11, status: 'ATIVA', ini: -3, fim: 4, tar: 1290, cau: 1800, retida: 'RETIDA', ass: true, kmS: 14450, pago: true },
    { vIdx: 10, cIdx: 9, mod: 'MENSAL', etapa: 10, status: 'CONFIRMADA', ini: 1, fim: 31, tar: 3790, cau: 1500, retida: 'RETIDA', ass: true, kmS: 35900, pago: true },
    { vIdx: 7, cIdx: 10, mod: 'CORPORATIVA', etapa: 6, status: 'CONFIRMADA', ini: 2, fim: 92, tar: 3490, cau: 0, retida: 'PENDENTE', ass: false, kmS: 11200, pago: false },
    { vIdx: 19, cIdx: 3, mod: 'DIARIA', etapa: 5, status: 'CONFIRMADA', ini: 3, fim: 8, tar: 1745, cau: 3000, retida: 'PENDENTE', ass: false, kmS: 33800, pago: false },
  ];

  const rentals = [];
  for (let i = 0; i < rentalSpecs.length; i++) {
    const s = rentalSpecs[i];
    const v = vehicles[s.vIdx];
    const cl = clients[s.cIdx];
    const numLoc = i + 1;
    const codigo = `LOC-${String(numLoc).padStart(4, '0')}`;
    const ini = dOffset(s.ini);
    const fim = dOffset(s.fim);

    const r = await prisma.rentRental.create({
      data: {
        company_id: drive.id,
        numero: numLoc,
        codigo,
        client_id: cl.id,
        vehicle_id: v.id,
        category_id: v.category_id,
        pickup_branch_id: v.branch_id,
        return_branch_id: v.branch_id,
        cost_center_id: ccFrota.id,
        template_id: tpl.id,
        modalidade: s.mod,
        etapa_funil: s.etapa,
        status: s.status,
        data_inicio: ini,
        data_fim_prevista: fim,
        data_entrega_real: s.etapa >= 11 ? ini : null,
        periodicidade_cobranca: s.mod === 'MOTORISTA_APP' || s.mod === 'SEMANAL' ? 'SEMANAL' : s.mod === 'DIARIA' ? 'UNICA' : 'MENSAL',
        valor_tarifa: s.tar,
        valor_protecao: 180,
        valor_taxas: 50,
        valor_total_previsto: s.tar + 230,
        valor_caucao: s.cau,
        caucao_status: s.retida,
        km_franquia: s.mod === 'CORPORATIVA' ? 4500 : 3000,
        valor_km_excedente: 1.2,
        km_saida: s.kmS,
        combustivel_saida: 'CHEIO',
        contrato_texto: `CONTRATO ${codigo} — ${cl.nome} — ${v.marca} ${v.modelo} (${v.placa})`,
        contrato_assinado: s.ass,
        assinado_em: s.ass ? ini : null,
        assinado_por: s.ass ? cl.nome : null,
        assinatura_evidencias: s.ass ? { modo: 'DEMONSTRATIVO_LOCAL', metodo: 'ASSINATURA_DEMO_LOCAL' } : null,
        responsavel: user.email,
        historico_funil: [{ etapa: s.etapa, data: ini.toISOString(), autor: user.email }],
      },
    });
    rentals.push(r);

    // Lançamento de receita real no BizTransaction
    await prisma.bizTransaction.create({
      data: {
        company_id: drive.id,
        tipo: 'RECEITA',
        descricao: `Locação ${codigo} (${s.mod}) — ${cl.nome}`,
        valor: s.tar + 230,
        valor_pago: s.pago ? s.tar + 230 : 0,
        data_pagamento: s.pago ? ini : null,
        vencimento: s.pago ? ini : dOffset(s.fim < 0 ? -2 : 5),
        competencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)),
        status: s.pago ? 'PAGO' : 'PENDENTE',
        forma_pagamento: 'PIX',
        client_id: cl.id,
        vehicle_id: v.id,
        rental_id: r.id,
        branch_id: v.branch_id,
        cost_center_id: ccFrota.id,
        rent_categoria: 'LOCACAO',
        origem: 'LOCADORA',
      },
    });
    if (s.cau > 0 && s.retida === 'RETIDA') {
      await prisma.bizTransaction.create({
        data: {
          company_id: drive.id,
          tipo: 'RECEITA',
          descricao: `Caução ${codigo} — ${cl.nome}`,
          valor: s.cau,
          valor_pago: s.cau,
          data_pagamento: ini,
          vencimento: ini,
          competencia: new Date(Date.UTC(ini.getUTCFullYear(), ini.getUTCMonth(), 1)),
          status: 'PAGO',
          forma_pagamento: 'CARTAO',
          bank_account_id: driveBank?.id || null,
          account_id: rentAccounts['1.3.03']?.id || null,
          client_id: cl.id,
          vehicle_id: v.id,
          rental_id: r.id,
          branch_id: v.branch_id,
          rent_categoria: 'CAUCAO',
          origem: 'LOCADORA',
          observacoes: 'Caução de garantia (Passivo circulante) — não contabilizar como receita operacional.',
        },
      });
    }
  }

  // Reservas futuras + entregas programadas
  await prisma.rentReservation.createMany({
    data: [
      { company_id: drive.id, codigo: 'RES-0001', client_id: clients[0].id, category_id: cats[1].id, vehicle_id: vehicles[7].id, pickup_branch_id: branches[1].id, return_branch_id: branches[1].id, modalidade: 'DIARIA', status: 'CONFIRMADA', data_retirada: dOffset(2), data_devolucao: dOffset(6), valor_previsto: 756, valor_caucao: 1500, origem: 'SITE' },
      { company_id: drive.id, codigo: 'RES-0002', client_id: clients[9].id, category_id: cats[3].id, vehicle_id: vehicles[19].id, pickup_branch_id: branches[0].id, return_branch_id: branches[0].id, modalidade: 'DIARIA', status: 'CONFIRMADA', data_retirada: dOffset(3), data_devolucao: dOffset(8), valor_previsto: 1745, valor_caucao: 3000, origem: 'BALCAO' },
      { company_id: drive.id, codigo: 'RES-0003', client_id: clients[4].id, category_id: cats[2].id, vehicle_id: null, pickup_branch_id: branches[2].id, return_branch_id: branches[2].id, modalidade: 'CORPORATIVA', status: 'CONFIRMADA', data_retirada: dOffset(5), data_devolucao: dOffset(35), valor_previsto: 4290, valor_caucao: 0, origem: 'WHATSAPP' },
      { company_id: drive.id, codigo: 'RES-0004', client_id: clients[5].id, category_id: cats[5].id, vehicle_id: null, pickup_branch_id: branches[0].id, return_branch_id: branches[0].id, modalidade: 'MOTORISTA_APP', status: 'PRE_RESERVA', data_retirada: dOffset(7), data_devolucao: dOffset(21), valor_previsto: 1960, valor_caucao: 1800, origem: 'GM_LEAD' },
    ],
  });

  // Vistorias digitais (saída e retorno demonstrativas)
  await prisma.rentInspection.createMany({
    data: [
      { company_id: drive.id, vehicle_id: vehicles[0].id, rental_id: rentals[0].id, tipo: 'SAIDA', km: 13100, nivel_combustivel: 'CHEIO', checklist: { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK', estepe: 'OK' }, avarias: [], assinatura_cliente_nome: clients[2].nome, responsavel_nome: 'Mariana Costa' },
      { company_id: drive.id, vehicle_id: vehicles[12].id, rental_id: rentals[5].id, tipo: 'SAIDA', km: 13900, nivel_combustivel: 'CHEIO', checklist: { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK' }, avarias: [{ regiao: 'Para-choque traseiro', x: 78, y: 65, severidade: 'LEVE', descricao: 'Micro risco superficial' }], assinatura_cliente_nome: 'Eng. Roberto Lima', responsavel_nome: 'Rafael Almeida' },
      { company_id: drive.id, vehicle_id: vehicles[24].id, rental_id: rentals[9].id, tipo: 'SAIDA', km: 16200, nivel_combustivel: 'CHEIO', carga_bateria_percent: 96, checklist: { lataria: 'OK', interior: 'OK', pneus: 'OK', cabo_recarga: 'OK' }, avarias: [], assinatura_cliente_nome: clients[5].nome, responsavel_nome: 'Mariana Costa' },
    ],
  });

  // Planos de manutenção preventiva
  await prisma.rentMaintenancePlan.createMany({
    data: [
      { company_id: drive.id, nome: 'Revisão Preventiva 10.000 km (Óleo + Filtros)', item_manutencao: 'OLEO', intervalo_km: 10000, intervalo_dias: 180, antecedencia_alerta_km: 1500, antecedencia_alerta_dias: 20, custo_estimado: 680 },
      { company_id: drive.id, nome: 'Inspeção de Freios & Pastilhas (20.000 km)', item_manutencao: 'FREIOS', intervalo_km: 20000, intervalo_dias: 365, antecedencia_alerta_km: 2000, antecedencia_alerta_dias: 30, bloquear_se_vencida: true, custo_estimado: 920 },
      { company_id: drive.id, category_id: cats[5].id, nome: 'Check-up Bateria & Arrefecimento EV/App', item_manutencao: 'BATERIA', intervalo_km: 15000, intervalo_dias: 180, antecedencia_alerta_km: 1500, antecedencia_alerta_dias: 15, custo_estimado: 540 },
    ],
  });

  // 6 Ordens de serviço (3 com múltiplos orçamentos aguardando aprovação!)
  const woSpecs = [
    { num: 1, vIdx: 13, sIdx: 0, tipo: 'CORRETIVA', etapa: 5, status: 'EM_ANALISE', desc: 'Ruído na suspensão dianteira + troca de amortecedores', km: 39200, entr: -3, prev: 2, p: 1450, m: 650, g: 0, hrs: 72, orcs: [{ id: 'ORC-1', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 1450, valor_mao_obra: 650, valor_total: 2100, prazo_dias: 3, garantia_dias: 180, status: 'PENDENTE' }, { id: 'ORC-2', supplier_id: suppliers[1].id, fornecedor_nome: suppliers[1].nome, valor_pecas: 1890, valor_mao_obra: 790, valor_total: 2680, prazo_dias: 4, garantia_dias: 365, status: 'PENDENTE' }] },
    { num: 2, vIdx: 3, sIdx: 1, tipo: 'PREVENTIVA', etapa: 4, status: 'EM_ANALISE', desc: 'Revisão 40.000 km + correia e fluídos', km: 41500, entr: -1, prev: 1, p: 980, m: 420, g: 0, hrs: 24, orcs: [{ id: 'ORC-1', supplier_id: suppliers[1].id, fornecedor_nome: suppliers[1].nome, valor_pecas: 980, valor_mao_obra: 420, valor_total: 1400, prazo_dias: 1, garantia_dias: 180, status: 'PENDENTE' }, { id: 'ORC-2', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 840, valor_mao_obra: 390, valor_total: 1230, prazo_dias: 2, garantia_dias: 90, status: 'PENDENTE' }] },
    { num: 3, vIdx: 22, sIdx: 0, tipo: 'CORRETIVA', etapa: 5, status: 'EM_ANALISE', desc: 'Embreagem patinando e vazamento de radiador', km: 61200, entr: -4, prev: -1, p: 1750, m: 780, g: 320, hrs: 96, orcs: [{ id: 'ORC-1', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 1750, valor_mao_obra: 780, valor_total: 2530, prazo_dias: 3, garantia_dias: 180, status: 'PENDENTE' }] },
    { num: 4, vIdx: 27, sIdx: 1, tipo: 'SINISTRO', etapa: 8, status: 'EM_EXECUCAO', desc: 'Funilaria e substituição de farol LED esquerdo após colisão leve', km: 26800, entr: -6, prev: 5, p: 3200, m: 1400, g: 450, hrs: 144, orcs: [] },
    { num: 5, vIdx: 11, sIdx: 0, tipo: 'PREVENTIVA', etapa: 12, status: 'LIBERADO', desc: 'Revisão 15.000 km concluída', km: 15200, entr: -25, prev: -24, conc: -24, p: 520, m: 290, g: 0, hrs: 8, orcs: [] },
    { num: 6, vIdx: 0, sIdx: 2, tipo: 'PREVENTIVA', etapa: 12, status: 'LIBERADO', desc: 'Alinhamento, balanceamento e rodízio de pneus', km: 12500, entr: -18, prev: -18, conc: -18, p: 0, m: 240, g: 0, hrs: 4, orcs: [] },
  ];
  for (const w of woSpecs) {
    const v = vehicles[w.vIdx];
    const total = w.p + w.m + w.g;
    let txId = null;
    if (w.status === 'LIBERADO') {
      const tx = await prisma.bizTransaction.create({
        data: {
          company_id: drive.id, tipo: 'DESPESA', descricao: `OS #${w.num} (${w.tipo}) — ${v.placa}`,
          valor: total, valor_pago: total, data_pagamento: dOffset(w.conc), vencimento: dOffset(w.conc),
          competencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)),
          status: 'PAGO', supplier_id: suppliers[w.sIdx].id, vehicle_id: v.id, branch_id: v.branch_id, rent_categoria: 'MANUTENCAO', origem: 'LOCADORA',
        },
      });
      txId = tx.id;
    }
    await prisma.rentWorkOrder.create({
      data: {
        company_id: drive.id, numero: w.num, vehicle_id: v.id, supplier_id: suppliers[w.sIdx].id,
        tipo: w.tipo, etapa: w.etapa, status: w.status, descricao_problema: w.desc, km_entrada: w.km,
        data_entrada: dOffset(w.entr), previsao_saida: dOffset(w.prev), data_conclusao: w.conc ? dOffset(w.conc) : null,
        orcamentos: w.orcs, custo_pecas: w.p, custo_mao_obra: w.m, custo_guincho: w.g, custo_total: total,
        horas_imobilizacao: w.hrs, transaction_id: txId, responsavel: 'Oficina Central',
      },
    });
  }

  // Pneus
  for (let i = 0; i < 16; i++) {
    const v = vehicles[i % 4];
    const pos = ['DE', 'DD', 'TE', 'TD'][i % 4];
    await prisma.rentTire.create({
      data: {
        company_id: drive.id, codigo: `PN-${String(i + 1).padStart(4, '0')}`,
        marca: i % 2 === 0 ? 'Michelin' : 'Pirelli', modelo: i % 2 === 0 ? 'Primacy 4' : 'Cinturato P7',
        medida: '205/55 R16', valor: 590, data_aquisicao: dOffset(-140),
        vehicle_id: v.id, posicao: pos, data_instalacao: dOffset(-120), km_instalacao: Math.max(0, v.km_atual - 9500),
        sulco_mm: 6.2 - (i % 3) * 0.8, status: 'INSTALADO', garantia_km: 60000,
      },
    });
  }

  // Documentos veiculares (incluindo vencendo e vencido para gerar alertas reais)
  for (let i = 0; i < 18; i++) {
    const v = vehicles[i];
    const vencDays = i === 28 ? -10 : i < 5 ? 12 + i * 3 : 90 + i * 5;
    const status = vencDays < 0 ? 'VENCIDO' : vencDays <= 30 ? 'VENCENDO' : 'REGULAR';
    await prisma.rentVehicleDocument.create({
      data: {
        company_id: drive.id, vehicle_id: v.id,
        tipo: i % 3 === 0 ? 'SEGURO' : i % 3 === 1 ? 'IPVA' : 'LICENCIAMENTO',
        numero: `DOC-2026-${1000 + i}`,
        orgao_seguradora: i % 3 === 0 ? 'Porto Seguro' : 'DETRAN-SP',
        vencimento: dOffset(vencDays),
        valor: i % 3 === 0 ? 3400 : i % 3 === 1 ? 2150 : 168,
        status,
        bloqueia_operacao: status === 'VENCIDO',
      },
    });
  }

  // Multas (com vínculo automático e 1 pendente de conferência humana)
  await prisma.rentFine.createMany({
    data: [
      { company_id: drive.id, vehicle_id: vehicles[0].id, rental_id: rentals[0].id, client_id: clients[2].id, auto_infracao: 'AIT-SP-2026-1001', orgao_autuador: 'CET-SP', codigo_infracao: '74550', descricao: 'Transitar em velocidade superior à máxima em até 20%', data_infracao: dOffset(-6), local: 'Av. 23 de Maio, km 4', valor: 130.16, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(9), vencimento: dOffset(20), etapa: 4, status: 'CLIENTE_NOTIFICADO', condutor_confirmado: true, condutor_nome: clients[2].nome },
      { company_id: drive.id, vehicle_id: vehicles[2].id, rental_id: rentals[1].id, client_id: clients[0].id, auto_infracao: 'AIT-SP-2026-1002', orgao_autuador: 'DER-SP', codigo_infracao: '60503', descricao: 'Avançar o sinal vermelho do semáforo', data_infracao: dOffset(-3), local: 'Av. Rebouças x Brasil', valor: 293.47, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(12), vencimento: dOffset(25), etapa: 3, status: 'CONFERENCIA_CONDUTOR', requer_conferencia_humana: true, condutor_nome: clients[0].nome },
      { company_id: drive.id, vehicle_id: vehicles[6].id, rental_id: rentals[2].id, client_id: clients[1].id, auto_infracao: 'AIT-SP-2026-1003', orgao_autuador: 'PRF', codigo_infracao: '74630', descricao: 'Excesso de velocidade entre 20% e 50%', data_infracao: dOffset(-10), local: 'Rod. Dutra km 214', valor: 195.23, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(5), vencimento: dOffset(15), etapa: 6, status: 'CONDUTOR_INDICADO', condutor_confirmado: true, condutor_nome: 'Eng. Roberto Lima' },
      { company_id: drive.id, vehicle_id: vehicles[11].id, rental_id: rentals[4].id, client_id: clients[6].id, auto_infracao: 'AIT-SP-2026-1004', orgao_autuador: 'CET-SP', codigo_infracao: '55412', descricao: 'Estacionamento rotativo irregular', data_infracao: dOffset(-8), local: 'Rua Oscar Freire, 400', valor: 195.23, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(7), vencimento: dOffset(18), etapa: 8, status: 'AGUARDANDO_PAGAMENTO', condutor_confirmado: true, condutor_nome: clients[6].nome },
      { company_id: drive.id, vehicle_id: vehicles[24].id, rental_id: rentals[9].id, client_id: clients[5].id, auto_infracao: 'AIT-SP-2026-1005', orgao_autuador: 'CET-SP', codigo_infracao: '57463', descricao: 'Transitar em horário de rodízio municipal', data_infracao: dOffset(-4), local: 'Marginal Pinheiros', valor: 130.16, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(11), vencimento: dOffset(22), etapa: 2, status: 'CONTRATO_IDENTIFICADO', condutor_confirmado: true, condutor_nome: clients[5].nome },
      { company_id: drive.id, vehicle_id: vehicles[21].id, rental_id: rentals[8].id, client_id: clients[1].id, auto_infracao: 'AIT-SP-2026-1006', orgao_autuador: 'ARTESP', codigo_infracao: '60681', descricao: 'Evasão de pedágio automático', data_infracao: dOffset(-12), local: 'Rod. Bandeirantes km 48', valor: 195.23, taxa_administrativa: 45, prazo_indicacao_condutor: dOffset(3), vencimento: dOffset(10), etapa: 10, status: 'COBRANCA_RESSARCIMENTO', condutor_confirmado: true, condutor_nome: 'Eng. Camila Torres' },
      { company_id: drive.id, vehicle_id: vehicles[17].id, rental_id: rentals[6].id, client_id: clients[7].id, auto_infracao: 'AIT-SP-2026-1007', orgao_autuador: 'DER-SP', codigo_infracao: '74550', descricao: 'Velocidade acima do limite até 20%', data_infracao: dOffset(-22), local: 'Rod. Anhanguera km 92', valor: 130.16, taxa_administrativa: 45, etapa: 11, status: 'ENCERRADA', condutor_confirmado: true, condutor_nome: 'Marcos Pires' },
    ],
  });

  // 3 Sinistros
  await prisma.rentClaim.createMany({
    data: [
      { company_id: drive.id, codigo: 'SIN-0001', vehicle_id: vehicles[27].id, client_id: clients[5].id, substitute_vehicle_id: vehicles[26].id, tipo: 'COLISAO', data_ocorrencia: dOffset(-7), local: 'Av. Faria Lima, 2100', boletim_ocorrencia: 'BO-SP-99881/2026', seguradora: 'Porto Seguro', apolice: 'PS-2026-7027', valor_franquia: 3200, valor_prejuizo: 4600, valor_indenizacao: 0, status: 'EM_REPARO', prazo_regulacao: dOffset(14), descricao: 'Colisão frontal leve em cruzamento; veículo substituto entregue ao condutor.' },
      { company_id: drive.id, codigo: 'SIN-0002', vehicle_id: vehicles[13].id, tipo: 'DANOS_TERCEIROS', data_ocorrencia: dOffset(-35), local: 'Campinas — Centro', boletim_ocorrencia: 'BO-CPS-44112/2026', seguradora: 'Porto Seguro', valor_franquia: 0, valor_prejuizo: 2100, valor_ressarcimento: 2100, status: 'ENCERRADO', descricao: 'Raspagem em estacionamento; terceiro ressarciu integralmente.' },
      { company_id: drive.id, codigo: 'SIN-0003', vehicle_id: vehicles[22].id, rental_id: rentals[7].id, client_id: clients[7].id, tipo: 'ACIDENTE', data_ocorrencia: dOffset(-16), local: 'Rod. Dom Pedro I', boletim_ocorrencia: 'BO-CPS-55102/2026', seguradora: 'Porto Seguro', valor_franquia: 2500, valor_prejuizo: 2800, status: 'EM_ANALISE', prazo_regulacao: dOffset(10), descricao: 'Avaria mecânica após passagem em buraco com necessidade de guincho.' },
    ],
  });

  // Despesas de seguro e financiamento para cálculo fiel de rentabilidade por veículo
  for (let i = 0; i < 10; i++) {
    const v = vehicles[i];
    await prisma.bizTransaction.create({
      data: {
        company_id: drive.id, tipo: 'DESPESA', descricao: `Seguro mensal proporcional — ${v.placa}`,
        valor: 290, valor_pago: 290, data_pagamento: dOffset(-5), vencimento: dOffset(-5),
        competencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)),
        status: 'PAGO', vehicle_id: v.id, branch_id: v.branch_id, rent_categoria: 'SEGURO', origem: 'LOCADORA',
      },
    });
    if (v.modalidade_aquisicao === 'FINANCIADO') {
      await prisma.bizTransaction.create({
        data: {
          company_id: drive.id, tipo: 'DESPESA', descricao: `Parcela financiamento — ${v.placa}`,
          valor: 1850, valor_pago: 1850, data_pagamento: dOffset(-7), vencimento: dOffset(-7),
          competencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)),
          status: 'PAGO', vehicle_id: v.id, branch_id: v.branch_id, rent_categoria: 'FINANCIAMENTO', origem: 'LOCADORA',
        },
      });
    }
  }

  // Abastecimentos, recargas EV e pedágios
  for (let i = 0; i < 12; i++) {
    const v = vehicles[i % 8];
    const isEv = v.combustivel === 'ELETRICO';
    await prisma.rentFuelTollLog.create({
      data: {
        company_id: drive.id, vehicle_id: v.id,
        tipo: isEv ? 'RECARGA_ELETRICA' : i % 3 === 0 ? 'PEDAGIO' : 'ABASTECIMENTO',
        data: dOffset(-i), km: v.km_atual, litros_kwh: isEv ? 42.5 : i % 3 === 0 ? null : 38.2,
        valor: isEv ? 68.5 : i % 3 === 0 ? 44.8 : 229.4,
        fornecedor: isEv ? 'Eletroposto Shell Recharge' : i % 3 === 0 ? 'Sem Parar Tag' : 'Posto Ipiranga Paulista',
        tag_cartao: i % 3 === 0 ? 'TAG-SP-9901' : null,
        local: 'São Paulo - SP',
      },
    });
  }

  // 21 automações + caixa de saída demonstrativa + conectores + alertas
  await ensureAutomationRules(drive.id);
  await prisma.rentOutboxMessage.createMany({
    data: [
      { company_id: drive.id, evento: 'ENTREGA_CONFIRMADA', canal: 'WHATSAPP', destinatario: 'Lucas Ferreira (5511982223344)', assunto: '[SIMULAÇÃO LOCAL] Entrega confirmada', conteudo: 'Entrega do veículo Volkswagen Polo (MER1A01) confirmada com 13.100 km.', idempotency_key: `seed-outbox-1-${drive.id}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
      { company_id: drive.id, evento: 'MULTA_IDENTIFICADA', canal: 'EMAIL', destinatario: 'Lucas Ferreira (lucas.app@demo.local)', assunto: '[SIMULAÇÃO LOCAL] Multa identificada', conteudo: 'Infração AIT-SP-2026-1001 identificada durante o contrato LOC-0001. Prazo de indicação: 9 dias.', idempotency_key: `seed-outbox-2-${drive.id}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
      { company_id: drive.id, evento: 'PAGAMENTO_VENCENDO', canal: 'WHATSAPP', destinatario: 'Horizonte Engenharia', assunto: '[SIMULAÇÃO LOCAL] Pagamento vencendo', conteudo: 'Sua parcela de R$ 4.520,00 vence em 5 dias. Evite encargos mantendo em dia.', idempotency_key: `seed-outbox-3-${drive.id}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
    ],
  });

  await refreshAlerts(ctx);

  // 3. Empresa 2: Mercatta Studio Digital (SEM módulo de locação — demonstra isolamento e controle modular)
  const studio = await prisma.$transaction(async (tx) => {
    const c = await tx.bizCompany.create({
      data: {
        razao_social: 'Mercatta Studio Digital Ltda',
        nome_fantasia: 'Mercatta Studio Digital',
        cnpj: '55987654000122',
        email: 'financeiro@mercattastudio.local',
        telefone: '(11) 3888-7700',
        regime_tributario: 'SIMPLES',
        aliquota_imposto: 6,
        cor_primaria: '#1E1B4B',
        cor_secundaria: '#7C3AED',
        plano: 'ESSENCIAL',
        asaas_webhook_token: encrypt(randomToken(32)),
        created_by: user.id,
      },
    });
    await tx.bizCompanyMember.create({ data: { company_id: c.id, user_id: user.id, email: user.email, papel: 'OWNER' } });
    const { asaasBankAccountId } = await seedCompany(tx, c.id);
    await ensureRentChartAccounts(tx, c.id);
    return tx.bizCompany.update({ where: { id: c.id }, data: { asaas_conta_financeira_id: asaasBankAccountId } });
  });

  const studioClient = await prisma.bizClient.create({
    data: { company_id: studio.id, tipo_pessoa: 'PJ', nome: 'Clínica Odonto Sorriso Ltda', documento: '11222333000144', email: 'contato@odontosorriso.local', status: 'ATIVO' },
  });
  await prisma.bizTransaction.create({
    data: {
      company_id: studio.id, tipo: 'RECEITA', descricao: 'Fee Mensal Gestão de Tráfego — Odonto Sorriso',
      valor: 4500, valor_pago: 4500, data_pagamento: dOffset(-4), vencimento: dOffset(-4),
      competencia: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)),
      status: 'PAGO', client_id: studioClient.id, origem: 'MANUAL',
    },
  });

  return {
    user: { email, password_demo: 'Freedom@2026' },
    mercatta_drive: { id: drive.id, nome: drive.nome_fantasia, modulo_locadora: true, veiculos: vehicles.length, filiais: branches.length },
    mercatta_studio: { id: studio.id, nome: studio.nome_fantasia, modulo_locadora: false },
    portal_urls: {
      pf: '/portal-locacao/mercatta-drive-cliente-demo',
      pj_corporativo: '/portal-locacao/mercatta-drive-corp-demo',
    },
  };
}

module.exports = { runDemoSeed };
