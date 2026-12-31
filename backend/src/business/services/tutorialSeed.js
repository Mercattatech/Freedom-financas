// Seed de empresas de aula/tutorial para gravação e demonstração completa.
// Executado exclusivamente via rota autenticada por OWNER.
// SEGURANÇA: nunca altera a empresa ativa do usuário (ctx.companyId) nem qualquer
// outra empresa — remove e recria APENAS os CNPJs fixos de tutorial abaixo.
const crypto = require('crypto');
const prisma = require('../db');
const { seedCompany, ensureRentChartAccounts } = require('./seed');
const { ensureCatalog, toggleModule } = require('./modules');
const { ensureAutomationRules } = require('../rent/services/ecosystem');
const { refreshAlerts } = require('../rent/services/analytics');
const cashGoals = require('./cashGoals');
const { encrypt, randomToken } = require('../lib/crypto');
const { forbidden } = require('../lib/errors');
const { round2 } = require('../lib/money');

const CNPJ_LOCADORA = '48400700000175';
const CNPJ_SERVICOS = '49500800000188';
const BASE_DATE = new Date('2026-12-31T12:00:00.000Z');
const SALDO_INIT_DATE = new Date('2027-01-01T00:00:00.000Z');

const uid = () => crypto.randomUUID();
const dOffset = (days) => new Date(BASE_DATE.getTime() + days * 86400000);
const ymDate = (year, month0, day = 10) => new Date(Date.UTC(year, month0, Math.min(day, 28), 12, 0, 0));
const compDate = (year, month0) => new Date(Date.UTC(year, month0, 1, 0, 0, 0));

function listMonths(startYear, startMonth1, endYear, endMonth1) {
  const out = [];
  let y = startYear;
  let m = startMonth1 - 1;
  while (y < endYear || (y === endYear && m <= endMonth1 - 1)) {
    out.push({ year: y, month0: m });
    m += 1;
    if (m >= 12) { m = 0; y += 1; }
  }
  return out;
}

async function mapChartAccounts(companyId) {
  const rows = await prisma.bizChartAccount.findMany({
    where: { company_id: companyId },
    select: { id: true, codigo: true },
  });
  return Object.fromEntries(rows.map((r) => [r.codigo, r.id]));
}

async function mapCostCenters(companyId) {
  const rows = await prisma.bizCostCenter.findMany({
    where: { company_id: companyId },
    select: { id: true, codigo: true },
  });
  return Object.fromEntries(rows.map((r) => [r.codigo, r.id]));
}

async function ensureDemoCleanup(cnpj, protectedCompanyId) {
  const existing = await prisma.bizCompany.findMany({
    where: { cnpj },
    select: { id: true, cnpj: true },
  });
  for (const c of existing) {
    if (c.id === protectedCompanyId) {
      throw forbidden('Operação abortada: CNPJ de tutorial coincide com a empresa ativa.');
    }
    await prisma.bizCompany.delete({ where: { id: c.id } });
  }
}

async function createBaseCompany({ ownerId, ownerEmail, data, bankUpdates }) {
  const created = await prisma.$transaction(async (tx) => {
    const c = await tx.bizCompany.create({
      data: {
        ...data,
        asaas_webhook_token: encrypt(randomToken(32)),
        created_by: ownerId,
      },
    });
    await tx.bizCompanyMember.create({
      data: { company_id: c.id, user_id: ownerId, email: ownerEmail, papel: 'OWNER' },
    });
    const { asaasBankAccountId } = await seedCompany(tx, c.id);
    await ensureRentChartAccounts(tx, c.id);
    await tx.bizCompany.update({
      where: { id: c.id },
      data: { asaas_conta_financeira_id: asaasBankAccountId },
    });
    return { company: c, asaasBankAccountId };
  });

  const cid = created.company.id;
  // Atualiza contas criadas por seedCompany (Caixa interno / Conta Asaas) com data limpa
  await prisma.bizBankAccount.updateMany({
    where: { company_id: cid },
    data: { data_saldo_inicial: SALDO_INIT_DATE, saldo_inicial: 0 },
  });

  const banks = {};
  const existingBanks = await prisma.bizBankAccount.findMany({ where: { company_id: cid } });
  for (const b of existingBanks) {
    if (b.tipo === 'ASAAS') banks.asaas = b.id;
    if (b.tipo === 'CAIXA') {
      banks.caixa = b.id;
      if (bankUpdates.caixa != null) {
        await prisma.bizBankAccount.update({
          where: { id: b.id },
          data: { saldo_inicial: bankUpdates.caixa, data_saldo_inicial: SALDO_INIT_DATE },
        });
      }
    }
  }

  for (const extra of bankUpdates.extras || []) {
    const id = uid();
    await prisma.bizBankAccount.create({
      data: {
        id,
        company_id: cid,
        nome: extra.nome,
        tipo: extra.tipo,
        banco: extra.banco,
        saldo_inicial: extra.saldo_inicial,
        data_saldo_inicial: SALDO_INIT_DATE,
      },
    });
    banks[extra.key] = id;
  }

  const [accounts, costCenters] = await Promise.all([
    mapChartAccounts(cid),
    mapCostCenters(cid),
  ]);

  return { company: created.company, banks, accounts, costCenters };
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. LOCADORA DE VEÍCULOS — 48 MESES, 40 VEÍCULOS, 70% OCUPAÇÃO, TICKET R$ 750
// ─────────────────────────────────────────────────────────────────────────────
async function seedLocadoraTutorial(ctx) {
  await ensureCatalog();
  await ensureDemoCleanup(CNPJ_LOCADORA, ctx.companyId);

  const { company: drive, banks, accounts, costCenters } = await createBaseCompany({
    ownerId: ctx.userId,
    ownerEmail: ctx.email,
    data: {
      razao_social: 'Freedom Drive Locadora de Veículos Ltda (Demo)',
      nome_fantasia: 'Freedom Drive Locadora (Demo)',
      cnpj: CNPJ_LOCADORA,
      email: 'operacao@freedomdrive.demo',
      telefone: '(11) 3040-8800',
      regime_tributario: 'PRESUMIDO',
      aliquota_imposto: 8.5,
      aliquota_comissao: 3,
      meta_margem_contrato: 38,
      meta_prolabore_mensal: 18000,
      cor_primaria: '#0F172A',
      cor_secundaria: '#0EA5E9',
      plano: 'PRO',
    },
    bankUpdates: {
      caixa: 3200,
      extras: [
        { key: 'corrente', nome: 'Itaú Empresas', tipo: 'CORRENTE', banco: 'Itaú', saldo_inicial: 85400 },
        { key: 'reserva', nome: 'BTG Reserva Frota', tipo: 'INVESTIMENTO', banco: 'BTG Pactual', saldo_inicial: 162500 },
      ],
    },
  });

  const cid = drive.id;
  const demoCtx = { companyId: cid, userId: ctx.userId, email: ctx.email, origem: 'SISTEMA', papel: 'OWNER' };

  await toggleModule(demoCtx, 'LOCADORA_VEICULOS', {
    ativo: true,
    origem: 'PLANO',
    plano_vinculado: 'PRO',
    limite_veiculos: 100,
    limite_usuarios: 25,
    limite_filiais: 10,
    motivo: 'Empresa modelo para aulas e tutoriais (48 meses, 40 veículos, 70% ocupação)',
  });

  // Centro de custo dedicado da frota
  const ccFrotaId = uid();
  await prisma.bizCostCenter.create({
    data: { id: ccFrotaId, company_id: cid, codigo: 'FROTA', nome: 'Operação de Frota', tipo: 'OPERACIONAL' },
  });

  // 3 Filiais
  const branches = [
    {
      id: uid(), company_id: cid, codigo: 'SP-MAT', nome: 'Matriz São Paulo — Paulista', tipo: 'MATRIZ', cnpj: CNPJ_LOCADORA,
      telefone: '(11) 3040-8800', responsavel: 'Mariana Costa',
      endereco: { logradouro: 'Av. Paulista', numero: '1450', bairro: 'Bela Vista', cidade: 'São Paulo', uf: 'SP', cep: '01310-100' },
      horarios: { seg_sex: '07:30-20:00', sab: '08:00-16:00', dom: '09:00-13:00' },
    },
    {
      id: uid(), company_id: cid, codigo: 'GRU-AERO', nome: 'Filial Aeroporto Guarulhos', tipo: 'LOJA', cnpj: '48400700000256',
      telefone: '(11) 2445-9900', responsavel: 'Rafael Almeida',
      endereco: { logradouro: 'Rod. Hélio Smidt', numero: 's/n', bairro: 'Cumbica', cidade: 'Guarulhos', uf: 'SP', cep: '07190-100' },
      horarios: { seg_sex: '24 horas', sab: '24 horas', dom: '24 horas' },
    },
    {
      id: uid(), company_id: cid, codigo: 'CPS-CAM', nome: 'Filial Campinas — Cambuí', tipo: 'FILIAL', cnpj: '48400700000337',
      telefone: '(19) 3255-7100', responsavel: 'Bruno Nogueira',
      endereco: { logradouro: 'Rua Coronel Quirino', numero: '920', bairro: 'Cambuí', cidade: 'Campinas', uf: 'SP', cep: '13025-001' },
      horarios: { seg_sex: '08:00-18:30', sab: '08:00-14:00', dom: 'Fechado' },
    },
  ];
  await prisma.rentBranch.createMany({ data: branches });

  // 6 Categorias
  const cats = [
    { id: uid(), company_id: cid, codigo: 'CAT-ECO', nome: 'Econômico Hatch', tarifa_diaria: 129, tarifa_semanal: 680, tarifa_quinzenal: 1280, tarifa_mensal: 2490, tarifa_app_semanal: 680, tarifa_corporativa: 2350, tarifa_assinatura: 2690, km_franquia_dia: 200, km_franquia_mes: 4000, valor_km_excedente: 0.95, valor_hora_extra: 22, caucao_padrao: 1000 },
    { id: uid(), company_id: cid, codigo: 'CAT-SED', nome: 'Sedan Executivo', tarifa_diaria: 179, tarifa_semanal: 750, tarifa_quinzenal: 1450, tarifa_mensal: 2890, tarifa_app_semanal: 750, tarifa_corporativa: 2790, tarifa_assinatura: 3190, km_franquia_dia: 250, km_franquia_mes: 4500, valor_km_excedente: 1.2, valor_hora_extra: 30, caucao_padrao: 1500 },
    { id: uid(), company_id: cid, codigo: 'CAT-SUV', nome: 'SUV Compacto', tarifa_diaria: 219, tarifa_semanal: 820, tarifa_quinzenal: 1590, tarifa_mensal: 3190, tarifa_app_semanal: 820, tarifa_corporativa: 2990, tarifa_assinatura: 3490, km_franquia_dia: 250, km_franquia_mes: 4000, valor_km_excedente: 1.4, valor_hora_extra: 38, caucao_padrao: 2000 },
    { id: uid(), company_id: cid, codigo: 'CAT-SUV7', nome: 'SUV 7 Lugares', tarifa_diaria: 289, tarifa_semanal: 900, tarifa_quinzenal: 1760, tarifa_mensal: 3690, tarifa_app_semanal: 0, tarifa_corporativa: 3490, tarifa_assinatura: 3890, km_franquia_dia: 300, km_franquia_mes: 4500, valor_km_excedente: 1.85, valor_hora_extra: 50, caucao_padrao: 2500 },
    { id: uid(), company_id: cid, codigo: 'CAT-UTL', nome: 'Utilitário / Picape', tarifa_diaria: 239, tarifa_semanal: 800, tarifa_quinzenal: 1550, tarifa_mensal: 3290, tarifa_app_semanal: 0, tarifa_corporativa: 2990, tarifa_assinatura: 3490, km_franquia_dia: 300, km_franquia_mes: 5000, valor_km_excedente: 1.6, valor_hora_extra: 42, caucao_padrao: 2200 },
    { id: uid(), company_id: cid, codigo: 'CAT-EL', nome: 'Elétrico / App Pro', tarifa_diaria: 199, tarifa_semanal: 760, tarifa_quinzenal: 1490, tarifa_mensal: 2990, tarifa_app_semanal: 760, tarifa_corporativa: 2850, tarifa_assinatura: 3190, km_franquia_dia: 300, km_franquia_mes: 6000, valor_km_excedente: 1.1, valor_hora_extra: 34, caucao_padrao: 1800 },
  ];
  await prisma.rentVehicleCategory.createMany({ data: cats });

  // 40 Veículos: EXATAMENTE 28 LOCADO (70,0%), 6 DISPONIVEL, 2 RESERVADO,
  // 1 EM_MANUTENCAO_PREVENTIVA, 1 EM_OFICINA, 1 SINISTRADO, 1 EM_DESMOBILIZACAO
  const fleetSpecs = [
    // 28 LOCADO (indices 0..27)
    ['FD-001', 'FRD1A01', 'Volkswagen', 'Polo', 'Track 1.0', 0, 2024, 'Branco', 'FLEX', 'MANUAL', 48200, 'LOCADO', 'PROPRIO', 82000],
    ['FD-002', 'FRD1A02', 'Chevrolet', 'Onix', 'LT 1.0 Turbo', 0, 2024, 'Prata', 'FLEX', 'AUTOMATICO', 51400, 'LOCADO', 'FINANCIADO', 89000],
    ['FD-003', 'FRD1A03', 'Hyundai', 'HB20', 'Comfort Plus', 0, 2023, 'Branco', 'FLEX', 'MANUAL', 74200, 'LOCADO', 'PROPRIO', 80000],
    ['FD-004', 'FRD1A04', 'Fiat', 'Argo', 'Drive 1.0', 0, 2023, 'Cinza', 'FLEX', 'MANUAL', 81900, 'LOCADO', 'PROPRIO', 76000],
    ['FD-005', 'FRD1A05', 'Renault', 'Kwid', 'Outsider 1.0', 0, 2024, 'Branco', 'FLEX', 'MANUAL', 39400, 'LOCADO', 'PROPRIO', 69000],
    ['FD-006', 'FRD1A06', 'Volkswagen', 'Polo', 'Highline 1.0 TSI', 0, 2025, 'Cinza', 'FLEX', 'AUTOMATICO', 22100, 'LOCADO', 'FINANCIADO', 98000],
    ['FD-007', 'FRD1A07', 'Chevrolet', 'Onix', 'LTZ 1.0 Turbo', 0, 2025, 'Preto', 'FLEX', 'AUTOMATICO', 18700, 'LOCADO', 'FINANCIADO', 96000],
    ['FD-008', 'FRD2B01', 'Toyota', 'Corolla', 'XEi 2.0', 1, 2025, 'Preto', 'FLEX', 'CVT', 24500, 'LOCADO', 'FINANCIADO', 154000],
    ['FD-009', 'FRD2B02', 'Chevrolet', 'Onix Plus', 'Premier', 1, 2024, 'Azul', 'FLEX', 'AUTOMATICO', 44800, 'LOCADO', 'PROPRIO', 108000],
    ['FD-010', 'FRD2B03', 'Volkswagen', 'Virtus', 'Exclusive 250 TSI', 1, 2024, 'Cinza', 'FLEX', 'AUTOMATICO', 38100, 'LOCADO', 'PROPRIO', 135000],
    ['FD-011', 'FRD2B04', 'Honda', 'City', 'EXL 1.5', 1, 2024, 'Prata', 'FLEX', 'CVT', 41900, 'LOCADO', 'FINANCIADO', 129000],
    ['FD-012', 'FRD2B05', 'Hyundai', 'HB20S', 'Platinum Plus', 1, 2024, 'Prata', 'FLEX', 'AUTOMATICO', 46200, 'LOCADO', 'PROPRIO', 112000],
    ['FD-013', 'FRD2B06', 'Toyota', 'Yaris Sedan', 'XLS 1.5', 1, 2023, 'Branco', 'FLEX', 'CVT', 68400, 'LOCADO', 'PROPRIO', 104000],
    ['FD-014', 'FRD3C01', 'Volkswagen', 'T-Cross', 'Highline 250 TSI', 2, 2025, 'Cinza Platinum', 'FLEX', 'AUTOMATICO', 26400, 'LOCADO', 'FINANCIADO', 162000],
    ['FD-015', 'FRD3C02', 'Hyundai', 'Creta', 'Ultimate 2.0', 2, 2025, 'Branco', 'FLEX', 'AUTOMATICO', 21800, 'LOCADO', 'FINANCIADO', 168000],
    ['FD-016', 'FRD3C03', 'Fiat', 'Pulse', 'Audace T200', 2, 2024, 'Prata', 'FLEX', 'CVT', 39800, 'LOCADO', 'PROPRIO', 118000],
    ['FD-017', 'FRD3C04', 'Nissan', 'Kicks', 'Advance 1.6', 2, 2024, 'Branco', 'FLEX', 'CVT', 47100, 'LOCADO', 'PROPRIO', 121000],
    ['FD-018', 'FRD3C05', 'Chevrolet', 'Tracker', 'Premier 1.2', 2, 2024, 'Azul', 'FLEX', 'AUTOMATICO', 37600, 'LOCADO', 'TERCEIRO', 139000],
    ['FD-019', 'FRD3C06', 'Jeep', 'Compass', 'Longitude T270', 2, 2024, 'Cinza', 'FLEX', 'AUTOMATICO', 42500, 'LOCADO', 'FINANCIADO', 178000],
    ['FD-020', 'FRD4D01', 'Jeep', 'Commander', 'Overland TD380', 3, 2025, 'Cinza', 'DIESEL', 'AUTOMATICO', 29300, 'LOCADO', 'FINANCIADO', 265000],
    ['FD-021', 'FRD4D02', 'Caoa Chery', 'Tiggo 8', 'Max Drive', 3, 2024, 'Preto', 'GASOLINA', 'AUTOMATICO', 35400, 'LOCADO', 'FINANCIADO', 189000],
    ['FD-022', 'FRD5E01', 'Fiat', 'Strada', 'Ranch CD 1.0T', 4, 2025, 'Branco', 'FLEX', 'CVT', 31100, 'LOCADO', 'PROPRIO', 132000],
    ['FD-023', 'FRD5E02', 'Toyota', 'Hilux', 'SRX 4x4', 4, 2024, 'Prata', 'DIESEL', 'AUTOMATICO', 58500, 'LOCADO', 'FINANCIADO', 298000],
    ['FD-024', 'FRD5E03', 'Ford', 'Ranger', 'XLS 4x4', 4, 2024, 'Cinza', 'DIESEL', 'AUTOMATICO', 44900, 'LOCADO', 'PROPRIO', 245000],
    ['FD-025', 'FRD6F01', 'BYD', 'Dolphin', 'GS EV', 5, 2025, 'Cinza', 'ELETRICO', 'AUTOMATICO', 27600, 'LOCADO', 'FINANCIADO', 159800],
    ['FD-026', 'FRD6F02', 'BYD', 'Dolphin Mini', 'EV 5L', 5, 2025, 'Verde', 'ELETRICO', 'AUTOMATICO', 21900, 'LOCADO', 'FINANCIADO', 115800],
    ['FD-027', 'FRD6F03', 'BYD', 'Song Plus', 'DM-i Hybrid', 5, 2025, 'Branco', 'HIBRIDO', 'AUTOMATICO', 19400, 'LOCADO', 'PROPRIO', 239800],
    ['FD-028', 'FRD6F04', 'GWM', 'Ora 03', 'Skin EV', 5, 2024, 'Azul', 'ELETRICO', 'AUTOMATICO', 32800, 'LOCADO', 'PROPRIO', 150000],
    // 6 DISPONIVEL (indices 28..33)
    ['FD-029', 'FRD1D01', 'Fiat', 'Mobi', 'Trekking 1.0', 0, 2024, 'Branco', 'FLEX', 'MANUAL', 34200, 'DISPONIVEL', 'PROPRIO', 71000],
    ['FD-030', 'FRD1D02', 'Volkswagen', 'Polo', 'Comfortline TSI', 0, 2024, 'Prata', 'FLEX', 'AUTOMATICO', 29800, 'DISPONIVEL', 'PROPRIO', 92000],
    ['FD-031', 'FRD2D01', 'Toyota', 'Corolla', 'Altis Hybrid', 1, 2025, 'Branco Pérola', 'HIBRIDO', 'CVT', 15400, 'DISPONIVEL', 'FINANCIADO', 182000],
    ['FD-032', 'FRD3D01', 'Fiat', 'Fastback', 'Impetus T200', 2, 2025, 'Preto', 'FLEX', 'CVT', 16200, 'DISPONIVEL', 'PROPRIO', 148000],
    ['FD-033', 'FRD5D01', 'Fiat', 'Toro', 'Volcano T270', 4, 2024, 'Cinza', 'FLEX', 'AUTOMATICO', 41200, 'DISPONIVEL', 'PROPRIO', 172000],
    ['FD-034', 'FRD6D01', 'Renault', 'Kwid E-Tech', 'EV', 5, 2024, 'Branco', 'ELETRICO', 'AUTOMATICO', 24600, 'DISPONIVEL', 'PROPRIO', 99900],
    // 2 RESERVADO (indices 34..35)
    ['FD-035', 'FRD2R01', 'Honda', 'City', 'Touring 1.5', 1, 2025, 'Preto', 'FLEX', 'CVT', 13200, 'RESERVADO', 'ARRENDADO', 134000],
    ['FD-036', 'FRD4R01', 'Toyota', 'SW4', 'SRX 7L 4x4', 3, 2024, 'Branco', 'DIESEL', 'AUTOMATICO', 38800, 'RESERVADO', 'FINANCIADO', 365000],
    // 4 em manutenção / oficina / sinistro / desmobilização (indices 36..39)
    ['FD-037', 'FRD1M01', 'Hyundai', 'HB20', 'Limited 1.0', 0, 2023, 'Prata', 'FLEX', 'MANUAL', 66500, 'EM_MANUTENCAO_PREVENTIVA', 'PROPRIO', 83000],
    ['FD-038', 'FRD3M01', 'Jeep', 'Renegade', 'Longitude T270', 2, 2024, 'Preto', 'FLEX', 'AUTOMATICO', 45200, 'EM_OFICINA', 'PROPRIO', 142000],
    ['FD-039', 'FRD6S01', 'Fiat', 'Fiorino', 'Endurance 1.4', 4, 2023, 'Branco', 'FLEX', 'MANUAL', 71800, 'SINISTRADO', 'PROPRIO', 105000],
    ['FD-040', 'FRD1X01', 'Renault', 'Logan', 'Zen 1.0', 0, 2022, 'Branco', 'FLEX', 'MANUAL', 112400, 'EM_DESMOBILIZACAO', 'PROPRIO', 62000],
  ];

  const vehicles = [];
  const statusLogs = [];
  const mileageLogs = [];

  for (let i = 0; i < fleetSpecs.length; i++) {
    const [cod, placa, marca, modelo, versao, catIdx, ano, cor, comb, cambio, km, status, modAq, valorAq] = fleetSpecs[i];
    const branch = branches[i % 3];
    // Entradas distribuídas ao longo dos 48 meses (-1460 dias até -180 dias)
    const entryDays = -1460 + Math.round((i / 39) * 1280);
    const entryDate = dOffset(entryDays);
    const vId = uid();
    const v = {
      id: vId,
      company_id: cid,
      branch_id: branch.id,
      category_id: cats[catIdx].id,
      cost_center_id: ccFrotaId,
      codigo_interno: cod,
      placa,
      renavam: `02${String(456789100 + i).slice(0, 9)}`,
      chassi: `9BWFDZ377VT${String(200000 + i)}`,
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
      data_entrada_frota: entryDate,
      modalidade_aquisicao: modAq,
      proprietario_nome: modAq === 'TERCEIRO' ? 'Investidor Frota Alfa SPE' : 'Freedom Drive Locadora (Demo)',
      valor_aquisicao: valorAq,
      data_aquisicao: entryDate,
      valor_residual: Math.round(valorAq * 0.66),
      valor_mercado: Math.round(valorAq * 0.87),
      fipe_codigo: `006${100 + i}-4`,
      fipe_valor: Math.round(valorAq * 0.89),
      depreciacao_mensal: Math.round(valorAq * 0.011),
      financiamento: modAq === 'FINANCIADO'
        ? { banco: 'Banco Santander', parcela_mensal: Math.round(valorAq * 0.021), parcelas_restantes: 24 + (i % 12), saldo_devedor: Math.round(valorAq * 0.48) }
        : null,
      seguro_info: { seguradora: 'Porto Seguro Auto Frota', apolice: `FD-2026-${8000 + i}`, premio_anual: Math.round(valorAq * 0.036), franquia: 3200 },
      rastreador_info: { provedor: 'Sascar Telemetria', imei: `3591002200${10000 + i}`, ativo: true },
    };
    vehicles.push(v);
    statusLogs.push({
      id: uid(), company_id: cid, vehicle_id: vId, status_anterior: null, status_novo: status,
      motivo: 'Carga inicial da frota tutorial (48 meses de operação)', user_email: ctx.email,
    });
    mileageLogs.push(
      { id: uid(), company_id: cid, vehicle_id: vId, km_anterior: Math.max(0, km - 4200), km_novo: Math.max(0, km - 1800), origem: 'CADASTRO', data_registro: dOffset(-60), user_email: ctx.email },
      { id: uid(), company_id: cid, vehicle_id: vId, km_anterior: Math.max(0, km - 1800), km_novo: km, origem: 'LOCACAO', data_registro: dOffset(-2), user_email: ctx.email },
    );
  }
  await prisma.rentVehicle.createMany({ data: vehicles });
  await prisma.rentVehicleStatusLog.createMany({ data: statusLogs });
  await prisma.rentMileageLog.createMany({ data: mileageLogs });

  // 20 Clientes (PF, PJ e Motoristas de App) — 1 com restrição, 1 CNH vencendo, 1 vencida
  const clientsData = [
    { tipo_pessoa: 'PF', nome: 'Carlos Eduardo Mendonça', documento: '32165498711', cnh_numero: '04589123401', cnh_categoria: 'B', cnh_validade: dOffset(420), email: 'carlos.mendonca@freedomdrive.demo', telefone: '(11) 99111-2233', whatsapp: '5511991112233', segmento: 'Pessoa Física', limite_credito: 15000, portal_token: 'freedom-drive-pf-demo', portal_token_expires_at: dOffset(365) },
    { tipo_pessoa: 'PJ', nome: 'Construtora Horizonte Engenharia Ltda', nome_fantasia: 'Horizonte Engenharia', documento: '12345678000191', cnh_numero: '05678123912', cnh_categoria: 'D', cnh_validade: dOffset(310), email: 'frota@horizonte.demo', telefone: '(11) 4002-7788', responsavel_financeiro: 'Fernanda Dias', responsavel_frota: 'Roberto Lima', segmento: 'Corporativo / Terceirização', limite_credito: 120000, portal_token: 'freedom-drive-corp-demo', portal_token_expires_at: dOffset(365) },
    { tipo_pessoa: 'PF', nome: 'Lucas Ferreira (Motorista App)', documento: '45678912312', cnh_numero: '06789123456', cnh_categoria: 'B', cnh_validade: dOffset(540), email: 'lucas.app@freedomdrive.demo', telefone: '(11) 98222-3344', whatsapp: '5511982223344', segmento: 'Motorista de Aplicativo', limite_credito: 6000 },
    { tipo_pessoa: 'PF', nome: 'Juliana Martins Souza', documento: '78912345613', cnh_numero: '07891234567', cnh_categoria: 'B', cnh_validade: dOffset(12), email: 'juliana.souza@freedomdrive.demo', telefone: '(19) 99333-4455', segmento: 'Pessoa Física', limite_credito: 12000 },
    { tipo_pessoa: 'PJ', nome: 'Logística Rápida Express S.A.', nome_fantasia: 'Rápida Express', documento: '23456789000113', email: 'contratos@rapidaexpress.demo', telefone: '(11) 3322-9900', responsavel_financeiro: 'Claudio Nunes', responsavel_frota: 'Diego Reis', segmento: 'Corporativo', limite_credito: 95000 },
    { tipo_pessoa: 'PF', nome: 'Thiago Oliveira (Motorista App EV)', documento: '65432198714', cnh_numero: '08912345678', cnh_categoria: 'B', cnh_validade: dOffset(600), email: 'thiago.ev@freedomdrive.demo', telefone: '(11) 98444-5566', segmento: 'Motorista de Aplicativo', limite_credito: 8000 },
    { tipo_pessoa: 'PF', nome: 'Amanda Costa Ribeiro', documento: '14725836915', cnh_numero: '09123456789', cnh_categoria: 'B', cnh_validade: dOffset(260), email: 'amanda.ribeiro@freedomdrive.demo', telefone: '(11) 97555-6677', segmento: 'Assinatura Mensal', limite_credito: 20000 },
    { tipo_pessoa: 'PJ', nome: 'AgroVale Insumos e Tecnologia Ltda', nome_fantasia: 'AgroVale Tech', documento: '34567890000146', email: 'frota@agrovale.demo', telefone: '(19) 3888-1122', responsavel_financeiro: 'Patrícia Gomes', responsavel_frota: 'Marcos Pires', segmento: 'Terceirização de Frota', limite_credito: 150000 },
    { tipo_pessoa: 'PF', nome: 'Rafael Batista (Motorista App)', documento: '25836914716', cnh_numero: '01234567890', cnh_categoria: 'B', cnh_validade: dOffset(-5), email: 'rafael.app@freedomdrive.demo', telefone: '(11) 96666-7788', segmento: 'Motorista de Aplicativo', limite_credito: 5000 },
    { tipo_pessoa: 'PF', nome: 'Beatriz Almeida Santos', documento: '36914725817', cnh_numero: '02345678911', cnh_categoria: 'B', cnh_validade: dOffset(480), email: 'beatriz.almeida@freedomdrive.demo', telefone: '(11) 95777-8899', segmento: 'Pessoa Física', limite_credito: 18000 },
    { tipo_pessoa: 'PJ', nome: 'MedCare Diagnósticos Ltda', nome_fantasia: 'MedCare Saúde', documento: '45678901000179', email: 'compras@medcare.demo', telefone: '(11) 3111-4455', responsavel_financeiro: 'Renata Vieira', responsavel_frota: 'André Campos', segmento: 'Corporativo', limite_credito: 80000 },
    { tipo_pessoa: 'PF', nome: 'Gustavo Henrique Rocha', documento: '98765432118', cnh_numero: '03456789121', cnh_categoria: 'B', cnh_validade: dOffset(190), email: 'gustavo.rocha@freedomdrive.demo', telefone: '(19) 99888-0011', segmento: 'Pessoa Física', restricao_ativa: true, restricao_motivo: 'Inadimplência pendente em contrato anterior', limite_credito: 0 },
    { tipo_pessoa: 'PF', nome: 'Marcelo Teixeira (Motorista App)', documento: '11144477719', cnh_numero: '04455667788', cnh_categoria: 'B', cnh_validade: dOffset(510), email: 'marcelo.app@freedomdrive.demo', telefone: '(11) 99222-8877', segmento: 'Motorista de Aplicativo', limite_credito: 7000 },
    { tipo_pessoa: 'PF', nome: 'Patrícia Lopes Cavalcante', documento: '22255588820', cnh_numero: '05566778899', cnh_categoria: 'B', cnh_validade: dOffset(390), email: 'patricia.lopes@freedomdrive.demo', telefone: '(11) 99333-7766', segmento: 'Assinatura Mensal', limite_credito: 18000 },
    { tipo_pessoa: 'PJ', nome: 'SolarGrid Energia Sustentável Ltda', nome_fantasia: 'SolarGrid', documento: '56789012000180', email: 'operacoes@solargrid.demo', telefone: '(19) 3200-4455', responsavel_financeiro: 'Henrique Dias', responsavel_frota: 'Tiago Ramos', segmento: 'Corporativo', limite_credito: 110000 },
    { tipo_pessoa: 'PF', nome: 'Eduardo Barbosa Nunes', documento: '33366699921', cnh_numero: '06677889900', cnh_categoria: 'B', cnh_validade: dOffset(620), email: 'eduardo.nunes@freedomdrive.demo', telefone: '(11) 98111-5544', segmento: 'Motorista de Aplicativo', limite_credito: 6500 },
    { tipo_pessoa: 'PF', nome: 'Vanessa Araújo Mendes', documento: '44477700022', cnh_numero: '07788990011', cnh_categoria: 'B', cnh_validade: dOffset(440), email: 'vanessa.mendes@freedomdrive.demo', telefone: '(11) 97222-4433', segmento: 'Pessoa Física', limite_credito: 16000 },
    { tipo_pessoa: 'PJ', nome: 'VetPrime Clínicas Veterinárias S.A.', nome_fantasia: 'VetPrime', documento: '67890123000191', email: 'financeiro@vetprime.demo', telefone: '(11) 3555-2211', responsavel_financeiro: 'Carolina Vaz', responsavel_frota: 'Paulo Cesar', segmento: 'Terceirização de Frota', limite_credito: 90000 },
    { tipo_pessoa: 'PF', nome: 'Felipe Duarte Gomes (Motorista App)', documento: '55588811123', cnh_numero: '08899001122', cnh_categoria: 'B', cnh_validade: dOffset(350), email: 'felipe.app@freedomdrive.demo', telefone: '(19) 98333-1122', segmento: 'Motorista de Aplicativo', limite_credito: 7500 },
    { tipo_pessoa: 'PF', nome: 'Renata Silveira Campos', documento: '66699922224', cnh_numero: '09900112233', cnh_categoria: 'B', cnh_validade: dOffset(280), email: 'renata.campos@freedomdrive.demo', telefone: '(11) 96444-3322', segmento: 'Assinatura Mensal', limite_credito: 22000 },
  ];
  const clients = clientsData.map((cd) => ({ id: uid(), company_id: cid, ...cd }));
  await prisma.bizClient.createMany({ data: clients });

  // 3 Condutores adicionais (1 CNH vencendo)
  await prisma.rentAdditionalDriver.createMany({
    data: [
      { id: uid(), company_id: cid, client_id: clients[1].id, nome: 'Eng. Roberto Lima', cpf: '11122233345', cnh_numero: '05511223345', cnh_categoria: 'B', cnh_validade: dOffset(380), telefone: '(11) 99123-4567' },
      { id: uid(), company_id: cid, client_id: clients[1].id, nome: 'Eng. Camila Torres', cpf: '55566677789', cnh_numero: '06611223356', cnh_categoria: 'B', cnh_validade: dOffset(15), telefone: '(11) 99765-4321' },
      { id: uid(), company_id: cid, client_id: clients[7].id, nome: 'Marcos Pires', cpf: '22233344456', cnh_numero: '07711223367', cnh_categoria: 'C', cnh_validade: dOffset(460), telefone: '(19) 98765-1122' },
    ],
  });

  // 6 Fornecedores
  const suppliers = [
    { id: uid(), company_id: cid, nome: 'Auto Center Paulista Bosch Service', tipo_fornecedor: 'OFICINA', categoria: 'Manutenção Mecânica', telefone: '(11) 3288-9000', email: 'os@boschpaulista.demo' },
    { id: uid(), company_id: cid, nome: 'Concessionária Original VW/Audi', tipo_fornecedor: 'CONCESSIONARIA', categoria: 'Revisão Garantia', telefone: '(11) 3900-4500', email: 'frota@originalvw.demo' },
    { id: uid(), company_id: cid, nome: 'Rede Pneus & Alinhamento Express', tipo_fornecedor: 'BORRACHARIA', categoria: 'Pneus e Geometria', telefone: '(11) 3455-2211' },
    { id: uid(), company_id: cid, nome: 'SOS Guinchos 24h Metropolitana', tipo_fornecedor: 'GUINCHO', categoria: 'Remoção e Socorro', telefone: '(11) 99999-2424' },
    { id: uid(), company_id: cid, nome: 'Porto Seguro Auto Frota', tipo_fornecedor: 'SEGURADORA', categoria: 'Seguros', telefone: '0800-727-0800', email: 'frota@portoseguro.demo' },
    { id: uid(), company_id: cid, nome: 'Sascar Telemetria e Rastreamento', tipo_fornecedor: 'FORNECEDOR', categoria: 'Telemetria', telefone: '0800-400-1234', email: 'suporte@sascar.demo' },
  ];
  await prisma.bizSupplier.createMany({ data: suppliers });

  // Template de Contrato
  const tplId = uid();
  await prisma.rentContractTemplate.create({
    data: {
      id: tplId,
      company_id: cid,
      nome: 'Contrato Padrão Freedom Drive — Todas as Modalidades',
      modalidade: 'GERAL',
      padrao: true,
      conteudo: 'CONTRATO DE LOCAÇÃO DE VEÍCULO Nº {{codigo}}\nLOCADORA: {{empresa_nome}} ({{empresa_cnpj}})\nLOCATÁRIO: {{cliente_nome}} ({{cliente_documento}} | CNH {{cliente_cnh}})\nVEÍCULO: {{veiculo_desc}} — Placa {{veiculo_placa}} — KM Saída: {{km_saida}}\nMODALIDADE: {{modalidade}} | VIGÊNCIA: {{data_inicio}} até {{data_fim}}\nTARIFA: R$ {{valor_total}} | CAUÇÃO: R$ {{valor_caucao}}\n\nCláusula 1: Entrega e devolução mediante vistoria digital assinada.\nCláusula 2: Multas e avarias são repassadas conforme política comercial vigente.',
    },
  });

  // 28 Locações ATIVAS (nos 28 veículos LOCADO) com média EXATA = R$ 750,00 (soma = R$ 21.000,00)
  const tarifasExatas28 = [
    600, 620, 640, 660, 680, 700, 710, 720, 730, 735, 740, 745, 748, 750,
    750, 752, 755, 760, 765, 770, 780, 790, 800, 820, 840, 860, 880, 900,
  ];
  const modalidadesCiclo = [
    'MOTORISTA_APP', 'SEMANAL', 'DIARIA', 'MENSAL', 'CORPORATIVA', 'ASSINATURA', 'TERCEIRIZACAO',
  ];

  const rentals = [];
  for (let i = 0; i < 28; i++) {
    const v = vehicles[i];
    const cl = clients[i % 19 === 11 ? 12 : i % 20]; // evita cliente restrito
    const mod = modalidadesCiclo[i % modalidadesCiclo.length];
    const tar = tarifasExatas28[i];
    const numLoc = i + 1;
    const codigo = `LOC-${String(numLoc).padStart(4, '0')}`;
    const ini = dOffset(-10 - (i % 20));
    const fim = dOffset(10 + (i % 25) * 3);
    const cau = mod === 'CORPORATIVA' || mod === 'TERCEIRIZACAO' ? 0 : 1200 + (i % 3) * 300;
    rentals.push({
      id: uid(),
      company_id: cid,
      numero: numLoc,
      codigo,
      client_id: cl.id,
      vehicle_id: v.id,
      category_id: v.category_id,
      pickup_branch_id: v.branch_id,
      return_branch_id: v.branch_id,
      cost_center_id: ccFrotaId,
      template_id: tplId,
      modalidade: mod,
      etapa_funil: i === 27 ? 14 : 12,
      status: i === 27 ? 'PENDENTE_DEVOLUCAO' : 'ATIVA',
      data_inicio: ini,
      data_fim_prevista: i === 27 ? dOffset(-1) : fim,
      data_entrega_real: ini,
      periodicidade_cobranca: mod === 'CORPORATIVA' || mod === 'TERCEIRIZACAO' || mod === 'MENSAL' || mod === 'ASSINATURA' ? 'MENSAL' : 'SEMANAL',
      valor_tarifa: tar,
      valor_protecao: 0,
      valor_taxas: 0,
      valor_total_previsto: tar,
      valor_caucao: cau,
      caucao_status: cau > 0 ? 'RETIDA' : 'DEVOLVIDA',
      km_franquia: mod === 'CORPORATIVA' ? 4500 : 3000,
      valor_km_excedente: 1.15,
      km_saida: Math.max(0, v.km_atual - 1800),
      combustivel_saida: 'CHEIO',
      contrato_texto: `CONTRATO ${codigo} — ${cl.nome} — ${v.marca} ${v.modelo} (${v.placa})`,
      contrato_assinado: true,
      assinado_em: ini,
      assinado_por: cl.nome,
      assinatura_evidencias: { modo: 'DEMONSTRATIVO', metodo: 'ASSINATURA_DIGITAL_DEMO' },
      responsavel: ctx.email,
      historico_funil: [{ etapa: 12, data: ini.toISOString(), autor: ctx.email }],
    });
  }

  // 2 CONFIRMADA nos veículos RESERVADO (indices 34, 35)
  for (let k = 0; k < 2; k++) {
    const v = vehicles[34 + k];
    const cl = clients[k === 0 ? 10 : 3];
    const numLoc = 29 + k;
    const codigo = `LOC-${String(numLoc).padStart(4, '0')}`;
    const ini = dOffset(2 + k);
    const fim = dOffset(16 + k * 14);
    const tar = k === 0 ? 750 : 900;
    rentals.push({
      id: uid(), company_id: cid, numero: numLoc, codigo, client_id: cl.id, vehicle_id: v.id,
      category_id: v.category_id, pickup_branch_id: v.branch_id, return_branch_id: v.branch_id,
      cost_center_id: ccFrotaId, template_id: tplId, modalidade: k === 0 ? 'CORPORATIVA' : 'DIARIA',
      etapa_funil: k === 0 ? 8 : 6, status: 'CONFIRMADA', data_inicio: ini, data_fim_prevista: fim,
      periodicidade_cobranca: 'SEMANAL', valor_tarifa: tar, valor_protecao: 0, valor_taxas: 0, valor_total_previsto: tar,
      valor_caucao: k === 0 ? 0 : 2500, caucao_status: k === 0 ? 'DEVOLVIDA' : 'PENDENTE',
      km_franquia: 3000, valor_km_excedente: 1.2, km_saida: v.km_atual, combustivel_saida: 'CHEIO',
      contrato_texto: `CONTRATO ${codigo} — ${cl.nome} — ${v.marca} ${v.modelo} (${v.placa})`,
      contrato_assinado: k === 0, responsavel: ctx.email,
      historico_funil: [{ etapa: k === 0 ? 8 : 6, data: BASE_DATE.toISOString(), autor: ctx.email }],
    });
  }

  // 6 ENCERRADA recentes (para histórico de devoluções e métricas)
  for (let k = 0; k < 6; k++) {
    const v = vehicles[28 + k];
    const cl = clients[(k + 4) % 19 === 11 ? 14 : (k + 4) % 19];
    const numLoc = 31 + k;
    const codigo = `LOC-${String(numLoc).padStart(4, '0')}`;
    const ini = dOffset(-45 - k * 5);
    const fim = dOffset(-15 - k * 4);
    const tar = 700 + k * 20;
    rentals.push({
      id: uid(), company_id: cid, numero: numLoc, codigo, client_id: cl.id, vehicle_id: v.id,
      category_id: v.category_id, pickup_branch_id: v.branch_id, return_branch_id: v.branch_id,
      cost_center_id: ccFrotaId, template_id: tplId, modalidade: k % 2 === 0 ? 'SEMANAL' : 'DIARIA',
      etapa_funil: 17, status: 'ENCERRADA', data_inicio: ini, data_fim_prevista: fim,
      data_entrega_real: ini, data_devolucao_real: fim,
      periodicidade_cobranca: 'SEMANAL', valor_tarifa: tar, valor_protecao: 0, valor_taxas: 0, valor_total_previsto: tar,
      valor_caucao: 1000, caucao_status: 'DEVOLVIDA', km_franquia: 2500, valor_km_excedente: 1.0,
      km_saida: Math.max(0, v.km_atual - 2400), km_retorno: v.km_atual,
      combustivel_saida: 'CHEIO', combustivel_retorno: 'CHEIO',
      contrato_texto: `CONTRATO ${codigo} — ${cl.nome} — ${v.marca} ${v.modelo} (${v.placa})`,
      contrato_assinado: true, assinado_em: ini, assinado_por: cl.nome, responsavel: ctx.email,
      historico_funil: [{ etapa: 17, data: fim.toISOString(), autor: ctx.email }],
    });
  }
  await prisma.rentRental.createMany({ data: rentals });

  // 6 Reservas futuras
  await prisma.rentReservation.createMany({
    data: [
      { id: uid(), company_id: cid, codigo: 'RES-0001', client_id: clients[0].id, category_id: cats[1].id, vehicle_id: vehicles[34].id, pickup_branch_id: branches[1].id, return_branch_id: branches[1].id, modalidade: 'DIARIA', status: 'CONFIRMADA', data_retirada: dOffset(2), data_devolucao: dOffset(6), valor_previsto: 750, valor_caucao: 1500, origem: 'SITE' },
      { id: uid(), company_id: cid, codigo: 'RES-0002', client_id: clients[9].id, category_id: cats[3].id, vehicle_id: vehicles[35].id, pickup_branch_id: branches[0].id, return_branch_id: branches[0].id, modalidade: 'DIARIA', status: 'CONFIRMADA', data_retirada: dOffset(3), data_devolucao: dOffset(8), valor_previsto: 900, valor_caucao: 2500, origem: 'BALCAO' },
      { id: uid(), company_id: cid, codigo: 'RES-0003', client_id: clients[4].id, category_id: cats[2].id, vehicle_id: null, pickup_branch_id: branches[2].id, return_branch_id: branches[2].id, modalidade: 'CORPORATIVA', status: 'CONFIRMADA', data_retirada: dOffset(5), data_devolucao: dOffset(35), valor_previsto: 2990, valor_caucao: 0, origem: 'WHATSAPP' },
      { id: uid(), company_id: cid, codigo: 'RES-0004', client_id: clients[5].id, category_id: cats[5].id, vehicle_id: null, pickup_branch_id: branches[0].id, return_branch_id: branches[0].id, modalidade: 'MOTORISTA_APP', status: 'PRE_RESERVA', data_retirada: dOffset(7), data_devolucao: dOffset(21), valor_previsto: 1520, valor_caucao: 1800, origem: 'GM_LEAD' },
      { id: uid(), company_id: cid, codigo: 'RES-0005', client_id: clients[14].id, category_id: cats[4].id, vehicle_id: null, pickup_branch_id: branches[1].id, return_branch_id: branches[1].id, modalidade: 'TERCEIRIZACAO', status: 'CONFIRMADA', data_retirada: dOffset(9), data_devolucao: dOffset(189), valor_previsto: 3290, valor_caucao: 0, origem: 'COMERCIAL' },
      { id: uid(), company_id: cid, codigo: 'RES-0006', client_id: clients[16].id, category_id: cats[0].id, vehicle_id: null, pickup_branch_id: branches[2].id, return_branch_id: branches[2].id, modalidade: 'SEMANAL', status: 'PRE_RESERVA', data_retirada: dOffset(12), data_devolucao: dOffset(19), valor_previsto: 680, valor_caucao: 1000, origem: 'SITE' },
    ],
  });

  // 8 Vistorias digitais
  await prisma.rentInspection.createMany({
    data: Array.from({ length: 8 }, (_, i) => ({
      id: uid(),
      company_id: cid,
      vehicle_id: vehicles[i < 6 ? i : 24 + (i - 6)].id,
      rental_id: rentals[i < 6 ? i : 24 + (i - 6)].id,
      tipo: i === 5 ? 'RETORNO' : 'SAIDA',
      km: vehicles[i < 6 ? i : 24 + (i - 6)].km_atual - (i === 5 ? 0 : 1200),
      nivel_combustivel: 'CHEIO',
      carga_bateria_percent: i >= 6 ? 94 : null,
      checklist: { lataria: 'OK', interior: 'OK', pneus: 'OK', vidros: 'OK', estepe: 'OK' },
      avarias: i === 2 ? [{ regiao: 'Para-choque traseiro', x: 78, y: 65, severidade: 'LEVE', descricao: 'Micro risco superficial' }] : [],
      assinatura_cliente_nome: clients[i % 10].nome,
      responsavel_nome: i % 2 === 0 ? 'Mariana Costa' : 'Rafael Almeida',
    })),
  });

  // 4 Planos de manutenção preventiva
  await prisma.rentMaintenancePlan.createMany({
    data: [
      { id: uid(), company_id: cid, nome: 'Revisão Preventiva 10.000 km (Óleo + Filtros)', item_manutencao: 'OLEO', intervalo_km: 10000, intervalo_dias: 180, antecedencia_alerta_km: 1500, antecedencia_alerta_dias: 20, custo_estimado: 680 },
      { id: uid(), company_id: cid, nome: 'Inspeção de Freios & Pastilhas (20.000 km)', item_manutencao: 'FREIOS', intervalo_km: 20000, intervalo_dias: 365, antecedencia_alerta_km: 2000, antecedencia_alerta_dias: 30, bloquear_se_vencida: true, custo_estimado: 920 },
      { id: uid(), company_id: cid, category_id: cats[5].id, nome: 'Check-up Bateria & Arrefecimento EV/App', item_manutencao: 'BATERIA', intervalo_km: 15000, intervalo_dias: 180, antecedencia_alerta_km: 1500, antecedencia_alerta_dias: 15, custo_estimado: 540 },
      { id: uid(), company_id: cid, nome: 'Alinhamento, Balanceamento & Rodízio (12.000 km)', item_manutencao: 'PNEUS', intervalo_km: 12000, intervalo_dias: 180, antecedencia_alerta_km: 1500, antecedencia_alerta_dias: 20, custo_estimado: 280 },
    ],
  });

  // 8 Ordens de serviço (3 com múltiplos orçamentos pendentes, 2 em execução, 3 concluídas)
  const woData = [
    { num: 1, vIdx: 37, sIdx: 0, tipo: 'CORRETIVA', etapa: 5, status: 'EM_ANALISE', desc: 'Ruído na suspensão dianteira + troca de amortecedores', km: 45200, entr: -3, prev: 2, p: 1450, m: 650, g: 0, hrs: 72, orcs: [{ id: 'ORC-1', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 1450, valor_mao_obra: 650, valor_total: 2100, prazo_dias: 3, garantia_dias: 180, status: 'PENDENTE' }, { id: 'ORC-2', supplier_id: suppliers[1].id, fornecedor_nome: suppliers[1].nome, valor_pecas: 1890, valor_mao_obra: 790, valor_total: 2680, prazo_dias: 4, garantia_dias: 365, status: 'PENDENTE' }] },
    { num: 2, vIdx: 36, sIdx: 1, tipo: 'PREVENTIVA', etapa: 4, status: 'EM_ANALISE', desc: 'Revisão 65.000 km + correia e fluídos', km: 66500, entr: -1, prev: 1, p: 980, m: 420, g: 0, hrs: 24, orcs: [{ id: 'ORC-1', supplier_id: suppliers[1].id, fornecedor_nome: suppliers[1].nome, valor_pecas: 980, valor_mao_obra: 420, valor_total: 1400, prazo_dias: 1, garantia_dias: 180, status: 'PENDENTE' }, { id: 'ORC-2', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 840, valor_mao_obra: 390, valor_total: 1230, prazo_dias: 2, garantia_dias: 90, status: 'PENDENTE' }] },
    { num: 3, vIdx: 38, sIdx: 0, tipo: 'CORRETIVA', etapa: 5, status: 'EM_ANALISE', desc: 'Embreagem patinando e vazamento de radiador', km: 71800, entr: -4, prev: -1, p: 1750, m: 780, g: 320, hrs: 96, orcs: [{ id: 'ORC-1', supplier_id: suppliers[0].id, fornecedor_nome: suppliers[0].nome, valor_pecas: 1750, valor_mao_obra: 780, valor_total: 2530, prazo_dias: 3, garantia_dias: 180, status: 'PENDENTE' }, { id: 'ORC-2', supplier_id: suppliers[1].id, fornecedor_nome: suppliers[1].nome, valor_pecas: 2050, valor_mao_obra: 910, valor_total: 2960, prazo_dias: 5, garantia_dias: 365, status: 'PENDENTE' }] },
    { num: 4, vIdx: 38, sIdx: 1, tipo: 'SINISTRO', etapa: 8, status: 'EM_EXECUCAO', desc: 'Funilaria e substituição de para-choque e farol esquerdo', km: 71800, entr: -6, prev: 5, p: 3200, m: 1400, g: 450, hrs: 144, orcs: [] },
    { num: 5, vIdx: 39, sIdx: 2, tipo: 'CORRETIVA', etapa: 7, status: 'EM_EXECUCAO', desc: 'Preparação estética pré-desmobilização', km: 112400, entr: -2, prev: 3, p: 450, m: 600, g: 0, hrs: 48, orcs: [] },
    { num: 6, vIdx: 13, sIdx: 0, tipo: 'PREVENTIVA', etapa: 12, status: 'LIBERADO', desc: 'Revisão 25.000 km concluída', km: 25200, entr: -25, prev: -24, conc: -24, p: 520, m: 290, g: 0, hrs: 8, orcs: [] },
    { num: 7, vIdx: 0, sIdx: 2, tipo: 'PREVENTIVA', etapa: 12, status: 'LIBERADO', desc: 'Alinhamento, balanceamento e rodízio de pneus', km: 47200, entr: -18, prev: -18, conc: -18, p: 0, m: 240, g: 0, hrs: 4, orcs: [] },
    { num: 8, vIdx: 7, sIdx: 1, tipo: 'PREVENTIVA', etapa: 12, status: 'LIBERADO', desc: 'Revisão 20.000 km Concessionária', km: 22100, entr: -12, prev: -11, conc: -11, p: 690, m: 380, g: 0, hrs: 12, orcs: [] },
  ];
  await prisma.rentWorkOrder.createMany({
    data: woData.map((w) => {
      const v = vehicles[w.vIdx];
      return {
        id: uid(), company_id: cid, numero: w.num, vehicle_id: v.id, supplier_id: suppliers[w.sIdx].id,
        tipo: w.tipo, etapa: w.etapa, status: w.status, descricao_problema: w.desc, km_entrada: w.km,
        data_entrada: dOffset(w.entr), previsao_saida: dOffset(w.prev), data_conclusao: w.conc ? dOffset(w.conc) : null,
        orcamentos: w.orcs, custo_pecas: w.p, custo_mao_obra: w.m, custo_guincho: w.g, custo_total: w.p + w.m + w.g,
        horas_imobilizacao: w.hrs, responsavel: 'Oficina Central',
      };
    }),
  });

  // 24 Pneus
  await prisma.rentTire.createMany({
    data: Array.from({ length: 24 }, (_, i) => {
      const v = vehicles[i % 6];
      const pos = ['DE', 'DD', 'TE', 'TD'][i % 4];
      return {
        id: uid(), company_id: cid, codigo: `PN-${String(i + 1).padStart(4, '0')}`,
        marca: i % 2 === 0 ? 'Michelin' : 'Pirelli', modelo: i % 2 === 0 ? 'Primacy 4' : 'Cinturato P7',
        medida: '205/55 R16', valor: 590, data_aquisicao: dOffset(-160),
        vehicle_id: v.id, posicao: pos, data_instalacao: dOffset(-140), km_instalacao: Math.max(0, v.km_atual - 11500),
        sulco_mm: round2(6.4 - (i % 4) * 0.8), status: 'INSTALADO', garantia_km: 60000,
      };
    }),
  });

  // 30 Documentos veiculares (regulares, vencendo e vencido)
  await prisma.rentVehicleDocument.createMany({
    data: Array.from({ length: 30 }, (_, i) => {
      const v = vehicles[i];
      const vencDays = i === 29 ? -8 : i < 6 ? 10 + i * 3 : 85 + i * 4;
      const status = vencDays < 0 ? 'VENCIDO' : vencDays <= 30 ? 'VENCENDO' : 'REGULAR';
      return {
        id: uid(), company_id: cid, vehicle_id: v.id,
        tipo: i % 3 === 0 ? 'SEGURO' : i % 3 === 1 ? 'IPVA' : 'LICENCIAMENTO',
        numero: `DOC-2026-${2000 + i}`,
        orgao_seguradora: i % 3 === 0 ? 'Porto Seguro' : 'DETRAN-SP',
        vencimento: dOffset(vencDays),
        valor: i % 3 === 0 ? 3400 : i % 3 === 1 ? 2150 : 168,
        status,
        bloqueia_operacao: status === 'VENCIDO',
      };
    }),
  });

  // 10 Multas
  await prisma.rentFine.createMany({
    data: Array.from({ length: 10 }, (_, i) => ({
      id: uid(),
      company_id: cid,
      vehicle_id: vehicles[i].id,
      rental_id: rentals[i].id,
      client_id: rentals[i].client_id,
      auto_infracao: `AIT-SP-2026-${3001 + i}`,
      orgao_autuador: i % 3 === 0 ? 'CET-SP' : i % 3 === 1 ? 'DER-SP' : 'PRF',
      codigo_infracao: i % 2 === 0 ? '74550' : '60503',
      descricao: i % 2 === 0 ? 'Transitar em velocidade superior à máxima em até 20%' : 'Estacionamento irregular / semáforo',
      data_infracao: dOffset(-3 - i * 3),
      local: i % 2 === 0 ? 'Av. 23 de Maio, km 4' : 'Rod. Bandeirantes, km 48',
      valor: i % 2 === 0 ? 130.16 : 195.23,
      taxa_administrativa: 45,
      prazo_indicacao_condutor: dOffset(12 - (i % 8)),
      vencimento: dOffset(20 + i),
      etapa: i < 2 ? 3 : i < 5 ? 6 : i < 8 ? 8 : 11,
      status: i === 0 ? 'CONFERENCIA_CONDUTOR' : i < 3 ? 'CLIENTE_NOTIFICADO' : i < 6 ? 'CONDUTOR_INDICADO' : i < 8 ? 'AGUARDANDO_PAGAMENTO' : 'ENCERRADA',
      requer_conferencia_humana: i === 0,
      condutor_confirmado: i !== 0,
      condutor_nome: clients[i % 10].nome,
    })),
  });

  // 4 Sinistros
  await prisma.rentClaim.createMany({
    data: [
      { id: uid(), company_id: cid, codigo: 'SIN-0001', vehicle_id: vehicles[38].id, client_id: clients[5].id, substitute_vehicle_id: vehicles[28].id, tipo: 'COLISAO', data_ocorrencia: dOffset(-7), local: 'Av. Faria Lima, 2100', boletim_ocorrencia: 'BO-SP-99101/2026', seguradora: 'Porto Seguro', apolice: 'FD-2026-8038', valor_franquia: 3200, valor_prejuizo: 4600, valor_indenizacao: 0, status: 'EM_REPARO', prazo_regulacao: dOffset(14), descricao: 'Colisão frontal leve em cruzamento; veículo substituto entregue ao condutor.' },
      { id: uid(), company_id: cid, codigo: 'SIN-0002', vehicle_id: vehicles[37].id, tipo: 'DANOS_TERCEIROS', data_ocorrencia: dOffset(-35), local: 'Campinas — Centro', boletim_ocorrencia: 'BO-CPS-44212/2026', seguradora: 'Porto Seguro', valor_franquia: 0, valor_prejuizo: 2100, valor_ressarcimento: 2100, status: 'ENCERRADO', descricao: 'Raspagem em estacionamento; terceiro ressarciu integralmente.' },
      { id: uid(), company_id: cid, codigo: 'SIN-0003', vehicle_id: vehicles[22].id, rental_id: rentals[22].id, client_id: rentals[22].client_id, tipo: 'ACIDENTE', data_ocorrencia: dOffset(-16), local: 'Rod. Dom Pedro I', boletim_ocorrencia: 'BO-CPS-55902/2026', seguradora: 'Porto Seguro', valor_franquia: 2500, valor_prejuizo: 2800, status: 'EM_ANALISE', prazo_regulacao: dOffset(10), descricao: 'Avaria em roda e suspensão após passagem em buraco.' },
      { id: uid(), company_id: cid, codigo: 'SIN-0004', vehicle_id: vehicles[14].id, tipo: 'COLISAO', data_ocorrencia: dOffset(-95), local: 'Guarulhos — Dutra', boletim_ocorrencia: 'BO-GRU-12345/2026', seguradora: 'Porto Seguro', valor_franquia: 1800, valor_prejuizo: 6400, valor_indenizacao: 4600, status: 'ENCERRADO', descricao: 'Batida traseira indenizada pela seguradora.' },
    ],
  });

  // 18 Abastecimentos, recargas EV e pedágios
  await prisma.rentFuelTollLog.createMany({
    data: Array.from({ length: 18 }, (_, i) => {
      const v = vehicles[i % 10];
      const isEv = v.combustivel === 'ELETRICO';
      return {
        id: uid(), company_id: cid, vehicle_id: v.id,
        tipo: isEv ? 'RECARGA_ELETRICA' : i % 3 === 0 ? 'PEDAGIO' : 'ABASTECIMENTO',
        data: dOffset(-i * 2), km: v.km_atual, litros_kwh: isEv ? 42.5 : i % 3 === 0 ? null : 38.2,
        valor: isEv ? 68.5 : i % 3 === 0 ? 44.8 : 229.4,
        fornecedor: isEv ? 'Eletroposto Shell Recharge' : i % 3 === 0 ? 'Sem Parar Tag' : 'Posto Ipiranga Paulista',
        tag_cartao: i % 3 === 0 ? 'TAG-FD-9901' : null,
        local: 'São Paulo - SP',
      };
    }),
  });

  // 48 MESES DE HISTÓRICO FINANCEIRO (2023-01 .. 2026-12) + 2027-01..2027-03
  const months48 = listMonths(2023, 1, 2026, 12);
  const future3 = listMonths(2027, 1, 2027, 3);
  const txRows = [];

  for (let idx = 0; idx < months48.length; idx++) {
    const { year, month0 } = months48[idx];
    const progress = idx / 47; // 0.0 -> 1.0
    // Evolução real de receita: ~R$ 37.800 (18 carros) até ~R$ 84.000 (40 carros × 70% × 4 × 750)
    const revBase = round2(37800 + progress * 46200);
    // Pequena sazonalidade (+8% em jul/dez, -5% em fev)
    const season = month0 === 6 || month0 === 11 ? 1.08 : month0 === 1 ? 0.95 : 1.0;
    const revTotal = round2(revBase * season);

    const r1 = round2(revTotal * 0.38);
    const r2 = round2(revTotal * 0.32);
    const r3 = round2(revTotal * 0.18);
    const r4 = round2(revTotal - r1 - r2 - r3);

    const isLastMonth = idx === 47;
    const comp = compDate(year, month0);

    // 4 blocos de receita por mês espalhados nos dias 2, 5, 8 e 12 (PMR ~8-12 dias)
    const revChunks = [
      { label: 'Locações Motoristas App', val: r1, dayV: 2, dayP: 3, cli: clients[2].id, veh: vehicles[0].id, ren: rentals[0].id },
      { label: 'Contratos Corporativos & Terceirização', val: r2, dayV: 5, dayP: 7, cli: clients[1].id, veh: vehicles[7].id, ren: rentals[7].id },
      { label: 'Assinaturas Mensais PF', val: r3, dayV: 8, dayP: 9, cli: clients[6].id, veh: vehicles[13].id, ren: rentals[13].id },
      { label: 'Diárias Balcão & Aeroporto', val: r4, dayV: 12, dayP: 13, cli: clients[0].id, veh: vehicles[2].id, ren: rentals[2].id },
    ];
    for (let j = 0; j < revChunks.length; j++) {
      const ch = revChunks[j];
      const venc = ymDate(year, month0, ch.dayV);
      txRows.push({
        id: uid(), company_id: cid, tipo: 'RECEITA',
        descricao: `${ch.label} — ${String(month0 + 1).padStart(2, '0')}/${year}`,
        valor: ch.val,
        valor_pago: ch.val,
        data_pagamento: ymDate(year, month0, ch.dayP),
        vencimento: venc,
        competencia: comp,
        status: 'PAGO',
        forma_pagamento: j % 2 === 0 ? 'PIX' : 'BOLETO',
        client_id: ch.cli,
        vehicle_id: ch.veh,
        rental_id: ch.ren,
        branch_id: branches[j % 3].id,
        account_id: j === 1 ? accounts['1.1.01'] : accounts['1.1.02'],
        cost_center_id: ccFrotaId,
        bank_account_id: banks.corrente,
        rent_categoria: 'LOCACAO',
        origem: 'LOCADORA',
      });
    }

    // Despesas (~76% da receita => ~24% margem líquida) distribuídas nos dias 16, 20 e 25 (PMP saudável)
    const expTotal = round2(revTotal * (isLastMonth ? 0.75 : 0.76));
    const prolabore = round2(10000 + progress * 8000); // R$ 10k -> R$ 18k/mês
    const financiamento = round2(expTotal * 0.25);
    const manutencao = round2(expTotal * 0.17);
    const seguro = round2(expTotal * 0.12);
    const impostos = round2(revTotal * 0.085);
    const equipe = round2(expTotal * 0.12);
    const admin = round2(Math.max(1800, expTotal - prolabore - financiamento - manutencao - seguro - impostos - equipe));

    const expDefs = [
      { desc: 'Financiamento da Frota', val: financiamento, day: 16, acc: accounts['9.1.04'], sup: suppliers[4].id, cat: 'FINANCIAMENTO', veh: vehicles[1].id },
      { desc: 'Manutenção Preventiva e Peças', val: manutencao, day: 18, acc: accounts['3.1.01'], sup: suppliers[0].id, cat: 'MANUTENCAO', veh: vehicles[13].id },
      { desc: 'Seguro Auto Frota (Porto Seguro)', val: seguro, day: 20, acc: accounts['3.1.03'], sup: suppliers[4].id, cat: 'SEGURO', veh: vehicles[7].id },
      { desc: 'Impostos s/ Faturamento (Presumido)', val: impostos, day: 20, acc: accounts['2.1.02'], sup: null, cat: null, veh: null },
      { desc: 'Folha Equipe Atendimento & Pátio', val: equipe, day: 22, acc: accounts['4.1.01'], sup: null, cat: null, veh: null },
      { desc: 'Pró-labore Diretoria', val: prolabore, day: 25, acc: accounts['4.1.02'], sup: null, cat: null, veh: null },
      { desc: 'Aluguel Pátios, Telemetria & Admin', val: admin, day: 25, acc: accounts['5.1.01'], sup: suppliers[5].id, cat: null, veh: null },
    ];
    for (const e of expDefs) {
      if (!(e.val > 0)) continue;
      const venc = ymDate(year, month0, e.day);
      txRows.push({
        id: uid(), company_id: cid, tipo: 'DESPESA',
        descricao: `${e.desc} — ${String(month0 + 1).padStart(2, '0')}/${year}`,
        valor: e.val, valor_pago: e.val, data_pagamento: venc, vencimento: venc, competencia: comp,
        status: 'PAGO', forma_pagamento: 'TRANSFERENCIA',
        supplier_id: e.sup, vehicle_id: e.veh, branch_id: branches[0].id,
        account_id: e.acc, cost_center_id: ccFrotaId, bank_account_id: banks.corrente,
        rent_categoria: e.cat, origem: e.cat ? 'LOCADORA' : 'MANUAL',
      });
    }
  }

  // Caução retida recente (passivo circulante 1.3.03 — fora da DRE)
  txRows.push({
    id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Cauções Retidas em Garantia — Carteira Ativa',
    valor: 18500, valor_pago: 18500, data_pagamento: ymDate(2026, 11, 10), vencimento: ymDate(2026, 11, 10), competencia: compDate(2026, 11),
    status: 'PAGO', forma_pagamento: 'CARTAO', client_id: clients[2].id, account_id: accounts['1.3.03'],
    bank_account_id: banks.corrente, rent_categoria: 'CAUCAO', origem: 'LOCADORA',
  });

  // 3 recebíveis vencidos controlados (~3,5% sobre 90 dias para score realista)
  txRows.push(
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Diária em atraso — Gustavo Henrique Rocha', valor: 2950, valor_pago: 0, vencimento: ymDate(2026, 10, 18), competencia: compDate(2026, 10), status: 'PENDENTE', forma_pagamento: 'BOLETO', client_id: clients[11].id, vehicle_id: vehicles[4].id, branch_id: branches[0].id, account_id: accounts['1.1.02'], cost_center_id: ccFrotaId, rent_categoria: 'LOCACAO', origem: 'LOCADORA' },
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Semana em atraso (App) — Rafael Batista', valor: 1520, valor_pago: 0, vencimento: ymDate(2026, 11, 12), competencia: compDate(2026, 11), status: 'PENDENTE', forma_pagamento: 'PIX', client_id: clients[8].id, vehicle_id: vehicles[2].id, branch_id: branches[1].id, account_id: accounts['1.1.02'], cost_center_id: ccFrotaId, rent_categoria: 'LOCACAO', origem: 'LOCADORA' },
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Multa + taxa repasse pendente — LOC-0002', valor: 480, valor_pago: 0, vencimento: ymDate(2026, 11, 22), competencia: compDate(2026, 11), status: 'PENDENTE', forma_pagamento: 'BOLETO', client_id: clients[0].id, vehicle_id: vehicles[1].id, branch_id: branches[0].id, account_id: accounts['1.1.02'], cost_center_id: ccFrotaId, rent_categoria: 'MULTA', origem: 'LOCADORA' },
  );

  // 3 meses futuros (Jan–Mar 2027) em aberto
  for (const { year, month0 } of future3) {
    const comp = compDate(year, month0);
    const label = `${String(month0 + 1).padStart(2, '0')}/${year}`;
    txRows.push(
      { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: `Previsão Locações App & Semanal — ${label}`, valor: 34500, valor_pago: 0, vencimento: ymDate(year, month0, 5), competencia: comp, status: 'PENDENTE', forma_pagamento: 'PIX', client_id: clients[2].id, account_id: accounts['1.1.02'], cost_center_id: ccFrotaId, rent_categoria: 'LOCACAO', origem: 'LOCADORA' },
      { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: `Contratos Corporativos & Assinaturas — ${label}`, valor: 49500, valor_pago: 0, vencimento: ymDate(year, month0, 10), competencia: comp, status: 'PENDENTE', forma_pagamento: 'BOLETO', client_id: clients[1].id, account_id: accounts['1.1.01'], cost_center_id: ccFrotaId, rent_categoria: 'LOCACAO', origem: 'LOCADORA' },
      { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: `Financiamento da Frota — ${label}`, valor: 16200, valor_pago: 0, vencimento: ymDate(year, month0, 16), competencia: comp, status: 'PENDENTE', forma_pagamento: 'BOLETO', supplier_id: suppliers[4].id, account_id: accounts['9.1.04'], cost_center_id: ccFrotaId, rent_categoria: 'FINANCIAMENTO', origem: 'LOCADORA' },
      { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: `Seguro Frota & Telemetria — ${label}`, valor: 8900, valor_pago: 0, vencimento: ymDate(year, month0, 20), competencia: comp, status: 'PENDENTE', forma_pagamento: 'BOLETO', supplier_id: suppliers[4].id, account_id: accounts['3.1.03'], cost_center_id: ccFrotaId, rent_categoria: 'SEGURO', origem: 'LOCADORA' },
      { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: `Folha Equipe & Pró-labore — ${label}`, valor: 25600, valor_pago: 0, vencimento: ymDate(year, month0, 25), competencia: comp, status: 'PENDENTE', forma_pagamento: 'TRANSFERENCIA', account_id: accounts['4.1.02'], cost_center_id: ccFrotaId, origem: 'MANUAL' },
    );
  }
  await prisma.bizTransaction.createMany({ data: txRows });

  // 6 Contratos B2B (aba Contratos do ERP)
  await prisma.bizContract.createMany({
    data: [
      { id: uid(), company_id: cid, numero: 1, client_id: clients[1].id, titulo: 'Terceirização 5 Veículos — Horizonte Engenharia', tipo: 'RECORRENTE', status: 'ATIVO', data_inicio: compDate(2024, 0), periodicidade: 'MENSAL', dia_vencimento: 5, valor_recorrente: 14500, custo_previsto_mensal: 7200, forma_pagamento: 'BOLETO', indice_reajuste: 'IPCA', data_reajuste: new Date('2027-01-01T00:00:00.000Z'), cost_center_id: ccFrotaId, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 2, client_id: clients[4].id, titulo: 'Frota Operacional 4 Veículos — Rápida Express', tipo: 'RECORRENTE', status: 'ATIVO', data_inicio: compDate(2024, 5), periodicidade: 'MENSAL', dia_vencimento: 10, valor_recorrente: 11200, custo_previsto_mensal: 5800, forma_pagamento: 'BOLETO', indice_reajuste: 'IPCA', data_reajuste: new Date('2027-06-01T00:00:00.000Z'), cost_center_id: ccFrotaId, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 3, client_id: clients[7].id, titulo: 'Locação Picapes Campo — AgroVale Tech', tipo: 'RECORRENTE', status: 'ATIVO', data_inicio: compDate(2025, 0), periodicidade: 'MENSAL', dia_vencimento: 8, valor_recorrente: 9600, custo_previsto_mensal: 4900, forma_pagamento: 'PIX', indice_reajuste: 'IGPM', data_reajuste: new Date('2027-01-01T00:00:00.000Z'), cost_center_id: ccFrotaId, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 4, client_id: clients[10].id, titulo: 'Carros Executivos — MedCare Saúde', tipo: 'RECORRENTE', status: 'ATIVO', data_inicio: compDate(2025, 3), periodicidade: 'MENSAL', dia_vencimento: 10, valor_recorrente: 6400, custo_previsto_mensal: 3100, forma_pagamento: 'BOLETO', indice_reajuste: 'IPCA', cost_center_id: ccFrotaId, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 5, client_id: clients[14].id, titulo: 'Frota Técnica — SolarGrid Energia', tipo: 'RECORRENTE', status: 'ATIVO', data_inicio: compDate(2025, 8), periodicidade: 'MENSAL', dia_vencimento: 12, valor_recorrente: 5800, custo_previsto_mensal: 3000, forma_pagamento: 'PIX', indice_reajuste: 'IPCA', cost_center_id: ccFrotaId, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 6, client_id: clients[17].id, titulo: 'Unidade Móvel — VetPrime Clínicas', tipo: 'PONTUAL', status: 'ATIVO', data_inicio: compDate(2026, 9), data_fim: compDate(2027, 2), periodicidade: 'MENSAL', dia_vencimento: 15, valor_pontual: 12000, parcelas_pontual: 3, custo_previsto_mensal: 2100, forma_pagamento: 'BOLETO', cost_center_id: ccFrotaId, responsavel: ctx.email },
    ],
  });

  // 4 Propostas Comerciais
  await prisma.bizProposal.createMany({
    data: [
      { id: uid(), company_id: cid, numero: 1, client_id: clients[1].id, titulo: 'Expansão Frota Corporativa +3 SUVs', status: 'ENVIADA', validade: dOffset(15), total_recorrente: 9800, custo_estimado: 5100, prazo_contrato_meses: 24, public_token: `fd-prop-1-${uid().slice(0, 8)}`, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 2, prospect_nome: 'Renato Magalhães', prospect_empresa: 'Constrular Obras Ltda', prospect_email: 'renato@constrular.demo', titulo: 'Terceirização 6 Picapes 4x4', status: 'VISUALIZADA', validade: dOffset(20), total_recorrente: 18900, custo_estimado: 9400, prazo_contrato_meses: 36, public_token: `fd-prop-2-${uid().slice(0, 8)}`, visualizacoes: 4, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 3, client_id: clients[10].id, titulo: 'Plano Assinatura Diretoria (2 Híbridos)', status: 'ACEITA', validade: dOffset(-5), total_recorrente: 6980, custo_estimado: 3600, prazo_contrato_meses: 12, public_token: `fd-prop-3-${uid().slice(0, 8)}`, aceite_nome: 'Renata Vieira', responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 4, prospect_nome: 'Cláudia Ferreira', prospect_empresa: 'BioFarme Logística', prospect_email: 'claudia@biofarme.demo', titulo: 'Frota Utilitários Refrigerados', status: 'RASCUNHO', validade: dOffset(30), total_recorrente: 22400, custo_estimado: 12100, prazo_contrato_meses: 24, public_token: `fd-prop-4-${uid().slice(0, 8)}`, responsavel: ctx.email },
    ],
  });

  // 6 Colaboradores
  await prisma.bizTeamMember.createMany({
    data: [
      { id: uid(), company_id: cid, nome: 'Mariana Costa', email: 'mariana@freedomdrive.demo', cargo: 'Gerente de Operações', vinculo: 'CLT', custo_mensal: 7800, horas_mes: 160, produtivo: true },
      { id: uid(), company_id: cid, nome: 'Rafael Almeida', email: 'rafael@freedomdrive.demo', cargo: 'Coordenador Aeroporto GRU', vinculo: 'CLT', custo_mensal: 5900, horas_mes: 160, produtivo: true },
      { id: uid(), company_id: cid, nome: 'Bruno Nogueira', email: 'bruno@freedomdrive.demo', cargo: 'Consultor Campinas', vinculo: 'CLT', custo_mensal: 4800, horas_mes: 160, produtivo: true },
      { id: uid(), company_id: cid, nome: 'Camila Freitas', email: 'camila@freedomdrive.demo', cargo: 'Analista de Multas & Sinistros', vinculo: 'CLT', custo_mensal: 4500, horas_mes: 160, produtivo: true },
      { id: uid(), company_id: cid, nome: 'Diego Santos', email: 'diego@freedomdrive.demo', cargo: 'Vistoriador de Pátio', vinculo: 'PJ', custo_mensal: 3600, horas_mes: 160, produtivo: true },
      { id: uid(), company_id: cid, nome: 'Helena Duarte', email: 'helena@freedomdrive.demo', cargo: 'Financeiro & Faturamento', vinculo: 'CLT', custo_mensal: 5400, horas_mes: 160, produtivo: false },
    ],
  });

  // 3 Metas de Caixa com juros compostos
  const goal1 = await cashGoals.createGoal(demoCtx, {
    nome: 'Reserva de Emergência Frota (6 meses)',
    descricao: 'Colchão de segurança para manutenção pesada, sinistros e vacância.',
    valor_meta: 320000, aporte_mensal: 12000, taxa_mensal_percent: 0.92, prazo_meses: 18, bank_account_id: banks.reserva, cor: '#10B981',
  });
  await cashGoals.addEntry(demoCtx, goal1.id, { tipo: 'APORTE', valor: 105000, data: '2026-06-15', observacoes: 'Reserva acumulada 2023–2026' });
  await cashGoals.addEntry(demoCtx, goal1.id, { tipo: 'APORTE', valor: 57500, data: '2026-12-20', observacoes: 'Aporte fechamento exercício 2026' });

  const goal2 = await cashGoals.createGoal(demoCtx, {
    nome: 'Fundo Renovação de Frota 2027',
    descricao: 'Entrada para aquisição de 5 novos veículos híbridos/elétricos.',
    valor_meta: 200000, aporte_mensal: 8500, taxa_mensal_percent: 0.95, prazo_meses: 16, bank_account_id: banks.reserva, cor: '#0EA5E9',
  });
  await cashGoals.addEntry(demoCtx, goal2.id, { tipo: 'APORTE', valor: 68000, data: '2026-10-10', observacoes: 'Resultado venda de seminovos' });

  const goal3 = await cashGoals.createGoal(demoCtx, {
    nome: 'Provisão IPVA & Seguros 2027',
    descricao: 'Reserva dedicada para pagamento à vista com desconto.',
    valor_meta: 140000, aporte_mensal: 10000, taxa_mensal_percent: 0.85, prazo_meses: 12, bank_account_id: banks.corrente, cor: '#F59E0B',
  });
  await cashGoals.addEntry(demoCtx, goal3.id, { tipo: 'APORTE', valor: 42000, data: '2026-11-30', observacoes: 'Provisão Q4' });

  // Automações + Outbox + Alertas
  await ensureAutomationRules(cid);
  await prisma.rentOutboxMessage.createMany({
    data: [
      { id: uid(), company_id: cid, evento: 'ENTREGA_CONFIRMADA', canal: 'WHATSAPP', destinatario: 'Lucas Ferreira (5511982223344)', assunto: '[TUTORIAL] Entrega confirmada', conteudo: 'Entrega do veículo Volkswagen Polo (FRD1A01) confirmada com vistoria assinada.', idempotency_key: `tut-outbox-1-${cid}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
      { id: uid(), company_id: cid, evento: 'MULTA_IDENTIFICADA', canal: 'EMAIL', destinatario: 'carlos.mendonca@freedomdrive.demo', assunto: '[TUTORIAL] Multa identificada', conteudo: 'Infração AIT-SP-2026-3001 identificada. Prazo de indicação: 12 dias.', idempotency_key: `tut-outbox-2-${cid}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
      { id: uid(), company_id: cid, evento: 'PAGAMENTO_VENCENDO', canal: 'WHATSAPP', destinatario: 'Horizonte Engenharia', assunto: '[TUTORIAL] Fatura vencendo', conteudo: 'Sua fatura mensal de R$ 14.500,00 vence em 5 dias.', idempotency_key: `tut-outbox-3-${cid}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
      { id: uid(), company_id: cid, evento: 'DOCUMENTO_VENCENDO', canal: 'EMAIL', destinatario: 'operacao@freedomdrive.demo', assunto: '[TUTORIAL] Alerta de documento', conteudo: 'Veículo FD-030 (FRD1X01) possui documentação pendente de regularização.', idempotency_key: `tut-outbox-4-${cid}`, status: 'SIMULADO_LOCAL', modo: 'DEMONSTRATIVO_LOCAL' },
    ],
  });

  await refreshAlerts(demoCtx);

  const avgTicket = round2(tarifasExatas28.reduce((s, n) => s + n, 0) / tarifasExatas28.length);
  return {
    company_id: cid,
    nome: drive.nome_fantasia,
    cnpj: CNPJ_LOCADORA,
    modulo_locadora: true,
    veiculos: vehicles.length,
    locados: 28,
    ocupacao_percent: round2((28 / vehicles.length) * 100),
    ticket_medio: avgTicket,
    clientes: clients.length,
    locacoes: rentals.length,
    meses_historico: 48,
    lancamentos: txRows.length,
    portal_urls: {
      pf: '/portal-locacao/freedom-drive-pf-demo',
      pj_corporativo: '/portal-locacao/freedom-drive-corp-demo',
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. PRESTADORA DE SERVIÇOS B2B — 24 MESES, TODAS AS FUNÇÕES ERP (SEM LOCADORA)
// ─────────────────────────────────────────────────────────────────────────────
async function seedServicosTutorial(ctx) {
  await ensureDemoCleanup(CNPJ_SERVICOS, ctx.companyId);

  const { company: srv, banks, accounts, costCenters } = await createBaseCompany({
    ownerId: ctx.userId,
    ownerEmail: ctx.email,
    data: {
      razao_social: 'Mercatta Serviços Digitais Ltda (Demo)',
      nome_fantasia: 'Mercatta Serviços (Demo)',
      cnpj: CNPJ_SERVICOS,
      email: 'financeiro@mercattaservicos.demo',
      telefone: '(11) 3888-7700',
      regime_tributario: 'SIMPLES',
      aliquota_imposto: 6,
      aliquota_comissao: 5,
      meta_margem_contrato: 45,
      meta_prolabore_mensal: 15000,
      cor_primaria: '#1E1B4B',
      cor_secundaria: '#7C3AED',
      plano: 'PRO',
    },
    bankUpdates: {
      caixa: 1800,
      extras: [
        { key: 'corrente', nome: 'BTG Pactual Empresas', tipo: 'CORRENTE', banco: 'BTG Pactual', saldo_inicial: 48500 },
        { key: 'reserva', nome: 'Reserva CDB Liquidez', tipo: 'INVESTIMENTO', banco: 'BTG Pactual', saldo_inicial: 115000 },
      ],
    },
  });

  const cid = srv.id;
  const demoCtx = { companyId: cid, userId: ctx.userId, email: ctx.email, origem: 'SISTEMA', papel: 'OWNER' };

  // 16 Clientes B2B
  const clientDefs = [
    ['Clínica Odonto Sorriso Ltda', '11222333000155', 'contato@odontosorriso.demo', 'Saúde'],
    ['Construtora Vértice Engenharia', '22333444000166', 'marketing@vertice.demo', 'Construção'],
    ['Rede FarmaVida Drogarias', '33444555000177', 'growth@farmavida.demo', 'Varejo'],
    ['TechCloud SaaS Global Inc.', '44555666000188', 'ap@techcloud.demo', 'Tecnologia (USD)'],
    ['Atlas Consulting Group LLC', '55666777000199', 'finance@atlasgroup.demo', 'Consultoria (USD)'],
    ['Academia Corpo Ativo S.A.', '66777888000100', 'diretoria@corpoativo.demo', 'Fitness'],
    ['Café Serrano Torrefação', '77888999000111', 'comercial@cafeserrano.demo', 'Alimentos'],
    ['Imobiliária Nova Era Ltda', '88999000000122', 'vendas@novaera.demo', 'Imobiliário'],
    ['Instituto EduFuture', '99000111000133', 'adm@edufuture.demo', 'Educação'],
    ['Moda Urbana E-commerce', '10111222000144', 'mkt@modaurbana.demo', 'E-commerce'],
    ['Advocacia Pires & Associados', '20222333000155', 'contato@piresadv.demo', 'Jurídico'],
    ['Laboratório VitaCheck', '30333444000166', 'compras@vitacheck.demo', 'Saúde'],
    ['AutoPeças Prime Brasil', '40444555000177', 'marketing@autopecasprime.demo', 'Automotivo'],
    ['Bela Vista Hotel Boutique', '50555666000188', 'reservas@belavistahotel.demo', 'Turismo'],
    ['EcoPack Embalagens Ltda', '60666777000199', 'comercial@ecopack.demo', 'Indústria'],
    ['PetShop Amigo Fiel', '70777888000100', 'adm@amigofiel.demo', 'Varejo Pet'],
  ];
  const clients = clientDefs.map(([nome, documento, email, segmento]) => ({
    id: uid(), company_id: cid, tipo_pessoa: 'PJ', nome, documento, email, segmento, status: 'ATIVO',
  }));
  await prisma.bizClient.createMany({ data: clients });

  // 8 Fornecedores (incluindo fornecedores internacionais em USD)
  const supplierDefs = [
    ['Vercel Inc.', 'TECNOLOGIA', 'billing@vercel.com'],
    ['OpenAI LLC', 'IA / SOFTWARE', 'billing@openai.com'],
    ['Amazon AWS', 'CLOUD', 'aws@amazon.com'],
    ['Contabilidade Exata Ltda', 'CONTABILIDADE', 'contato@exata.demo'],
    ['Estúdio Luz & Som', 'PRODUCAO', 'prod@luzesom.demo'],
    ['Meta Ads / Facebook', 'MIDIA', 'ads@meta.com'],
    ['Google Workspace', 'SOFTWARE', 'billing@google.com'],
    ['Coworking Paulista Hub', 'INFRAESTRUTURA', 'adm@paulistahub.demo'],
  ];
  const suppliers = supplierDefs.map(([nome, categoria, email]) => ({
    id: uid(), company_id: cid, nome, categoria, email,
  }));
  await prisma.bizSupplier.createMany({ data: suppliers });

  // 8 Produtos & Serviços (2 com estoque controlado, 1 em alerta de estoque baixo)
  const products = [
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'SRV-TRF', nome: 'Gestão de Tráfego Pago', unidade: 'MES', preco_venda: 4500, custo_unitario: 1400, horas_estimadas: 22, cobranca: 'RECORRENTE', periodicidade: 'MENSAL', account_id: accounts['1.1.01'] },
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'SRV-SOC', nome: 'Social Media & Conteúdo', unidade: 'MES', preco_venda: 3800, custo_unitario: 1200, horas_estimadas: 26, cobranca: 'RECORRENTE', periodicidade: 'MENSAL', account_id: accounts['1.1.01'] },
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'SRV-IA', nome: 'Automação Comercial & IA', unidade: 'MES', preco_venda: 5900, custo_unitario: 1850, horas_estimadas: 28, cobranca: 'RECORRENTE', periodicidade: 'MENSAL', account_id: accounts['1.1.03'] },
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'SRV-CRM', nome: 'Licença Freedom CRM + Onboarding', unidade: 'MES', preco_venda: 2200, custo_unitario: 350, horas_estimadas: 6, cobranca: 'RECORRENTE', periodicidade: 'MENSAL', account_id: accounts['1.1.03'] },
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'PRJ-SITE', nome: 'Desenvolvimento Site / Landing Page', unidade: 'PROJETO', preco_venda: 12500, custo_unitario: 4200, horas_estimadas: 55, cobranca: 'UNICA', account_id: accounts['1.1.02'] },
    { id: uid(), company_id: cid, tipo: 'SERVICO', codigo: 'PRJ-AUD', nome: 'Pacote Produção Audiovisual', unidade: 'PROJETO', preco_venda: 9800, custo_unitario: 4600, horas_estimadas: 38, cobranca: 'UNICA', account_id: accounts['1.1.04'] },
    { id: uid(), company_id: cid, tipo: 'PRODUTO', codigo: 'PRD-KIT', nome: 'Kit Onboarding Impresso & Brinde', unidade: 'UN', preco_venda: 450, custo_unitario: 165, cobranca: 'UNICA', controla_estoque: true, estoque_atual: 24, estoque_minimo: 10, account_id: accounts['1.1.05'] },
    { id: uid(), company_id: cid, tipo: 'PRODUTO', codigo: 'PRD-MIC', nome: 'Microfone Lapela Kit Gravação', unidade: 'UN', preco_venda: 890, custo_unitario: 420, cobranca: 'UNICA', controla_estoque: true, estoque_atual: 3, estoque_minimo: 5, account_id: accounts['1.1.05'] },
  ];
  await prisma.bizProduct.createMany({ data: products });

  // Movimentações de estoque iniciais
  await prisma.bizStockMovement.createMany({
    data: [
      { id: uid(), company_id: cid, product_id: products[6].id, tipo: 'ENTRADA', quantidade: 30, custo_unitario: 165, saldo_apos: 30, custo_medio_apos: 165, documento: 'NF-00412', observacao: 'Compra lote kits Q4', data: dOffset(-40), created_by: ctx.email },
      { id: uid(), company_id: cid, product_id: products[6].id, tipo: 'SAIDA', quantidade: 6, custo_unitario: 165, saldo_apos: 24, custo_medio_apos: 165, observacao: 'Envio para clientes novos', data: dOffset(-10), created_by: ctx.email },
      { id: uid(), company_id: cid, product_id: products[7].id, tipo: 'ENTRADA', quantidade: 8, custo_unitario: 420, saldo_apos: 8, custo_medio_apos: 420, documento: 'NF-00488', observacao: 'Reposição kits gravação', data: dOffset(-50), created_by: ctx.email },
      { id: uid(), company_id: cid, product_id: products[7].id, tipo: 'SAIDA', quantidade: 5, custo_unitario: 420, saldo_apos: 3, custo_medio_apos: 420, observacao: 'Estoque abaixo do mínimo (alerta ativo)', data: dOffset(-5), created_by: ctx.email },
    ],
  });

  // 14 Contratos (11 recorrentes somando MRR = R$ 62.500 / ARR = R$ 750.000 + 3 pontuais)
  const ccPerf = costCenters.PERF || null;
  const ccCri = costCenters.CRI || null;
  const ccTec = costCenters.TEC || null;
  const contractSpecs = [
    { cli: 0, titulo: 'Fee Full Marketing — Odonto Sorriso', tipo: 'RECORRENTE', val: 6500, custo: 2200, hrs: 32, dia: 5, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-01-01' },
    { cli: 1, titulo: 'Growth & Performance — Vértice Engenharia', tipo: 'RECORRENTE', val: 7200, custo: 2600, hrs: 38, dia: 8, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-01-01' },
    { cli: 2, titulo: 'Gestão Tráfego & CRM — FarmaVida', tipo: 'RECORRENTE', val: 8400, custo: 3100, hrs: 42, dia: 10, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-03-01' },
    { cli: 3, titulo: 'Retainer Automação IA (USD) — TechCloud', tipo: 'RECORRENTE', val: 8515, custo: 2400, hrs: 28, dia: 10, cc: ccTec, reaj: 'FIXO', dReaj: '2027-01-01' },
    { cli: 5, titulo: 'Social Media + Ads — Corpo Ativo', tipo: 'RECORRENTE', val: 4800, custo: 3100, hrs: 45, dia: 5, cc: ccCri, reaj: 'IPCA', dReaj: '2027-02-01' }, // margem comprimida
    { cli: 6, titulo: 'E-commerce & Mídia — Café Serrano', tipo: 'RECORRENTE', val: 4200, custo: 1650, hrs: 24, dia: 12, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-04-01' },
    { cli: 7, titulo: 'Leads Imobiliários — Nova Era', tipo: 'RECORRENTE', val: 5800, custo: 2100, hrs: 28, dia: 10, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-01-01' },
    { cli: 8, titulo: 'Captação Alunos — EduFuture', tipo: 'RECORRENTE', val: 5200, custo: 3500, hrs: 48, dia: 7, cc: ccPerf, reaj: 'IGPM', dReaj: '2027-01-01' }, // abaixo da meta margem
    { cli: 9, titulo: 'Performance E-commerce — Moda Urbana', tipo: 'RECORRENTE', val: 4600, custo: 1600, hrs: 22, dia: 10, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-05-01' },
    { cli: 11, titulo: 'Conteúdo & SEO — VitaCheck', tipo: 'RECORRENTE', val: 3885, custo: 1400, hrs: 20, dia: 15, cc: ccCri, reaj: 'IPCA', dReaj: '2027-01-01' },
    { cli: 13, titulo: 'Reservas Diretas — Bela Vista Hotel', tipo: 'RECORRENTE', val: 3400, custo: 1150, hrs: 18, dia: 8, cc: ccPerf, reaj: 'IPCA', dReaj: '2027-06-01' },
    // 3 Pontuais
    { cli: 4, titulo: 'Projeto BI & Automação (USD) — Atlas Group', tipo: 'PONTUAL', val: 12488, custo: 4200, hrs: 52, dia: 15, cc: ccTec, parcelas: 1 },
    { cli: 10, titulo: 'Novo Site Institucional — Pires Advogados', tipo: 'PONTUAL', val: 14500, custo: 4900, hrs: 60, dia: 12, cc: ccTec, parcelas: 2 },
    { cli: 12, titulo: 'Campanha Lançamento + Vídeo — AutoPeças Prime', tipo: 'PONTUAL', val: 11800, custo: 5100, hrs: 44, dia: 18, cc: ccCri, parcelas: 2 },
  ];
  const contracts = contractSpecs.map((cs, i) => ({
    id: uid(),
    company_id: cid,
    numero: i + 1,
    client_id: clients[cs.cli].id,
    titulo: cs.titulo,
    tipo: cs.tipo,
    status: 'ATIVO',
    data_inicio: compDate(2025, i % 10),
    periodicidade: 'MENSAL',
    dia_vencimento: cs.dia,
    valor_recorrente: cs.tipo === 'RECORRENTE' ? cs.val : 0,
    valor_pontual: cs.tipo === 'PONTUAL' ? cs.val : 0,
    parcelas_pontual: cs.parcelas || 1,
    custo_previsto_mensal: cs.custo,
    horas_previstas_mensal: cs.hrs,
    forma_pagamento: i % 3 === 0 ? 'PIX' : 'BOLETO',
    indice_reajuste: cs.reaj || null,
    data_reajuste: cs.dReaj ? new Date(`${cs.dReaj}T00:00:00.000Z`) : null,
    cost_center_id: cs.cc,
    responsavel: ctx.email,
  }));
  await prisma.bizContract.createMany({ data: contracts });
  const mrrEstimado = round2(contracts.filter((c) => c.tipo === 'RECORRENTE').reduce((s, c) => s + Number(c.valor_recorrente), 0));

  // 6 Propostas comerciais com links públicos válidos
  await prisma.bizProposal.createMany({
    data: [
      { id: uid(), company_id: cid, numero: 1, client_id: clients[14].id, titulo: 'Plano Growth + Automação IA — EcoPack', status: 'ENVIADA', validade: dOffset(15), total_unico: 6500, total_recorrente: 6800, custo_estimado: 2500, prazo_contrato_meses: 12, public_token: `ms-prop-1-${uid().slice(0, 8)}`, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 2, client_id: clients[15].id, titulo: 'Marketing Local & Recorrência — Amigo Fiel', status: 'VISUALIZADA', validade: dOffset(10), total_unico: 0, total_recorrente: 3900, custo_estimado: 1300, prazo_contrato_meses: 12, public_token: `ms-prop-2-${uid().slice(0, 8)}`, visualizacoes: 5, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 3, prospect_nome: 'Bruno Mendes', prospect_empresa: 'Veloce Mobility', prospect_email: 'bruno@veloce.demo', titulo: 'Funil Completo B2B + CRM', status: 'ACEITA', validade: dOffset(-3), total_unico: 8500, total_recorrente: 5900, custo_estimado: 2100, prazo_contrato_meses: 12, public_token: `ms-prop-3-${uid().slice(0, 8)}`, aceite_nome: 'Bruno Mendes', responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 4, prospect_nome: 'Fernanda Rocha', prospect_empresa: 'Studio Forma', prospect_email: 'fer@studioforma.demo', titulo: 'Redesign E-commerce Shopify', status: 'RASCUNHO', validade: dOffset(25), total_unico: 15800, total_recorrente: 0, custo_estimado: 5400, public_token: `ms-prop-4-${uid().slice(0, 8)}`, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 5, prospect_nome: 'Ricardo Souza', prospect_empresa: 'MegaFrio Logística', prospect_email: 'ricardo@megafrio.demo', titulo: 'Geração de Demanda Industrial', status: 'RECUSADA', validade: dOffset(-10), total_unico: 0, total_recorrente: 7500, custo_estimado: 2800, motivo_recusa: 'Projeto adiado para o próximo semestre', public_token: `ms-prop-5-${uid().slice(0, 8)}`, responsavel: ctx.email },
      { id: uid(), company_id: cid, numero: 6, client_id: clients[3].id, titulo: 'AI Ops Expansion (USD) — TechCloud', status: 'ENVIADA', validade: dOffset(20), total_unico: 4500, total_recorrente: 12488, custo_estimado: 3600, prazo_contrato_meses: 12, public_token: `ms-prop-6-${uid().slice(0, 8)}`, responsavel: ctx.email },
    ],
  });

  // 6 Colaboradores + Apontamentos de horas (últimos 3 meses)
  const teamMembers = [
    { id: uid(), company_id: cid, nome: 'Ana Clara Silva', email: 'ana@mercattaservicos.demo', cargo: 'Gestora de Tráfego Sênior', vinculo: 'CLT', custo_mensal: 7200, horas_mes: 160, produtivo: true },
    { id: uid(), company_id: cid, nome: 'Pedro Henrique Costa', email: 'pedro@mercattaservicos.demo', cargo: 'Engenheiro de Automação & IA', vinculo: 'PJ', custo_mensal: 8400, horas_mes: 160, produtivo: true },
    { id: uid(), company_id: cid, nome: 'Juliana Rocha', email: 'juliana@mercattaservicos.demo', cargo: 'Designer & Diretora Criativa', vinculo: 'CLT', custo_mensal: 6400, horas_mes: 160, produtivo: true },
    { id: uid(), company_id: cid, nome: 'Lucas Martins', email: 'lucas@mercattaservicos.demo', cargo: 'Copywriter & Conteúdo', vinculo: 'FREELANCER', custo_mensal: 0, horas_mes: 80, custo_hora_override: 85, produtivo: true },
    { id: uid(), company_id: cid, nome: 'Mariana Souza', email: 'mariana@mercattaservicos.demo', cargo: 'Atendimento & CS', vinculo: 'CLT', custo_mensal: 5100, horas_mes: 160, produtivo: true },
    { id: uid(), company_id: cid, nome: 'Matheus Diretor', email: ctx.email, cargo: 'Sócio-Diretor', vinculo: 'SOCIO', custo_mensal: 15000, horas_mes: 160, produtivo: false },
  ];
  await prisma.bizTeamMember.createMany({ data: teamMembers });

  const timeEntries = [];
  for (const { year, month0 } of listMonths(2026, 10, 2026, 12)) {
    for (let cIdx = 0; cIdx < 8; cIdx++) {
      const tm = teamMembers[cIdx % 5];
      const custoHora = tm.custo_hora_override ? Number(tm.custo_hora_override) : round2(Number(tm.custo_mensal) / Number(tm.horas_mes));
      // Contratos 4 e 7 com mais horas lançadas para demonstrar margem abaixo da meta
      const horas = (cIdx === 4 || cIdx === 7) ? 58 : 18 + (cIdx % 4) * 5;
      timeEntries.push({
        id: uid(),
        company_id: cid,
        team_member_id: tm.id,
        contract_id: contracts[cIdx].id,
        data: ymDate(year, month0, 12 + cIdx),
        horas,
        custo_hora: custoHora,
        descricao: `Entregas e otimizações mensais — ${contracts[cIdx].titulo.split('—')[0].trim()}`,
        created_by: ctx.email,
      });
    }
  }
  await prisma.bizTimeEntry.createMany({ data: timeEntries });

  // 24 MESES DE HISTÓRICO FINANCEIRO (2025-01 .. 2026-12) + 2027-01..2027-03
  const months24 = listMonths(2025, 1, 2026, 12);
  const future3 = listMonths(2027, 1, 2027, 3);
  const txRows = [];

  for (let idx = 0; idx < months24.length; idx++) {
    const { year, month0 } = months24[idx];
    const progress = idx / 23;
    const revTotal = round2(41000 + progress * 27500); // ~41k -> ~68.5k/mês
    const comp = compDate(year, month0);
    const label = `${String(month0 + 1).padStart(2, '0')}/${year}`;

    const revChunks = [
      { desc: `Fees Recorrentes Carteira B2B — ${label}`, val: round2(revTotal * 0.56), dayV: 5, dayP: 6, cli: clients[0].id, ct: contracts[0].id, acc: accounts['1.1.01'], cc: ccPerf },
      { desc: `Automação IA & Licenças SaaS — ${label}`, val: round2(revTotal * 0.28), dayV: 10, dayP: 11, cli: clients[2].id, ct: contracts[2].id, acc: accounts['1.1.03'], cc: ccTec },
      { desc: `Projetos Pontuais & Audiovisual — ${label}`, val: round2(revTotal * 0.16), dayV: 12, dayP: 14, cli: clients[10].id, ct: contracts[12].id, acc: accounts['1.1.02'], cc: ccCri },
    ];
    for (let j = 0; j < revChunks.length; j++) {
      const ch = revChunks[j];
      txRows.push({
        id: uid(), company_id: cid, tipo: 'RECEITA', descricao: ch.desc,
        valor: ch.val, valor_pago: ch.val, data_pagamento: ymDate(year, month0, ch.dayP),
        vencimento: ymDate(year, month0, ch.dayV), competencia: comp, status: 'PAGO',
        forma_pagamento: j === 0 ? 'BOLETO' : 'PIX', client_id: ch.cli, contract_id: ch.ct,
        account_id: ch.acc, cost_center_id: ch.cc, bank_account_id: banks.corrente, origem: 'CONTRATO',
      });
    }

    // Despesas (~65% receita => margem líquida saudável ~35%)
    const expTotal = round2(revTotal * 0.65);
    const prolabore = round2(9500 + progress * 5500); // R$ 9.5k -> R$ 15k
    const salarios = round2(expTotal * 0.34);
    const freelancers = round2(expTotal * 0.14);
    const impostos = round2(revTotal * 0.06);
    const soft = round2(expTotal * 0.09);
    const admin = round2(Math.max(1500, expTotal - prolabore - salarios - freelancers - impostos - soft));

    const expDefs = [
      { desc: `Folha Equipe CLT & PJ — ${label}`, val: salarios, day: 18, acc: accounts['4.1.01'], sup: null, cc: costCenters.ADM },
      { desc: `Freelancers & Produção — ${label}`, val: freelancers, day: 20, acc: accounts['3.1.01'], sup: suppliers[4].id, cc: ccCri },
      { desc: `Simples Nacional (DAS) — ${label}`, val: impostos, day: 20, acc: accounts['2.1.01'], sup: null, cc: costCenters.ADM },
      { desc: `Softwares, Cloud & IA — ${label}`, val: soft, day: 22, acc: accounts['5.1.02'], sup: suppliers[0].id, cc: ccTec },
      { desc: `Pró-labore Sócios — ${label}`, val: prolabore, day: 25, acc: accounts['4.1.02'], sup: null, cc: costCenters.ADM },
      { desc: `Contabilidade, Coworking & Admin — ${label}`, val: admin, day: 25, acc: accounts['5.1.03'], sup: suppliers[3].id, cc: costCenters.ADM },
    ];
    for (const e of expDefs) {
      const venc = ymDate(year, month0, e.day);
      txRows.push({
        id: uid(), company_id: cid, tipo: 'DESPESA', descricao: e.desc,
        valor: e.val, valor_pago: e.val, data_pagamento: venc, vencimento: venc, competencia: comp,
        status: 'PAGO', forma_pagamento: 'PIX', supplier_id: e.sup, account_id: e.acc,
        cost_center_id: e.cc, bank_account_id: banks.corrente, origem: 'MANUAL',
      });
    }
  }

  // 2 recebíveis vencidos controlados (~3% sobre 90 dias para demonstração de inadimplência/régua)
  txRows.push(
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Parcela projeto em atraso — AutoPeças Prime', valor: 3400, valor_pago: 0, vencimento: ymDate(2026, 10, 20), competencia: compDate(2026, 10), status: 'PENDENTE', forma_pagamento: 'BOLETO', client_id: clients[12].id, contract_id: contracts[13].id, account_id: accounts['1.1.02'], cost_center_id: ccCri, origem: 'CONTRATO' },
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Fee mensal em atraso — PetShop Amigo Fiel', valor: 2650, valor_pago: 0, vencimento: ymDate(2026, 11, 14), competencia: compDate(2026, 11), status: 'PENDENTE', forma_pagamento: 'PIX', client_id: clients[15].id, account_id: accounts['1.1.01'], cost_center_id: ccPerf, origem: 'MANUAL' },
  );

  // Lançamentos em Dólar (USD) com câmbio PTAX 31/12/2026 para demonstração do recurso multimoeda
  const ptax = 5.6768;
  const ptaxDate = new Date('2026-12-31T00:00:00.000Z');
  txRows.push(
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Retainer Automação IA (US$ 1.500,00) — TechCloud', valor: round2(1500 * ptax), valor_usd: 1500, cotacao_usd: ptax, cotacao_data: ptaxDate, valor_pago: 0, vencimento: ymDate(2027, 0, 10), competencia: compDate(2027, 0), status: 'PENDENTE', forma_pagamento: 'TRANSFERENCIA', client_id: clients[3].id, contract_id: contracts[3].id, account_id: accounts['1.1.03'], cost_center_id: ccTec, origem: 'CONTRATO' },
    { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: 'Projeto BI & Automação (US$ 2.200,00) — Atlas Group', valor: round2(2200 * ptax), valor_usd: 2200, cotacao_usd: ptax, cotacao_data: ptaxDate, valor_pago: 0, vencimento: ymDate(2027, 0, 15), competencia: compDate(2027, 0), status: 'PENDENTE', forma_pagamento: 'TRANSFERENCIA', client_id: clients[4].id, contract_id: contracts[11].id, account_id: accounts['1.1.02'], cost_center_id: ccTec, origem: 'CONTRATO' },
    { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: 'OpenAI API Usage (US$ 120,00)', valor: round2(120 * ptax), valor_usd: 120, cotacao_usd: ptax, cotacao_data: ptaxDate, valor_pago: 0, vencimento: ymDate(2027, 0, 8), competencia: compDate(2027, 0), status: 'PENDENTE', forma_pagamento: 'CARTAO', supplier_id: suppliers[1].id, account_id: accounts['5.1.02'], cost_center_id: ccTec, origem: 'MANUAL' },
    { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: 'Vercel Pro + AWS Cloud (US$ 250,00)', valor: round2(250 * ptax), valor_usd: 250, cotacao_usd: ptax, cotacao_data: ptaxDate, valor_pago: 0, vencimento: ymDate(2027, 0, 12), competencia: compDate(2027, 0), status: 'PENDENTE', forma_pagamento: 'CARTAO', supplier_id: suppliers[0].id, account_id: accounts['5.1.02'], cost_center_id: ccTec, origem: 'MANUAL' },
  );

  // Projeção futura Jan–Mar 2027 (em aberto)
  for (const { year, month0 } of future3) {
    const comp = compDate(year, month0);
    const label = `${String(month0 + 1).padStart(2, '0')}/${year}`;
    txRows.push(
      { id: uid(), company_id: cid, tipo: 'RECEITA', descricao: `Previsão Fees Recorrentes — ${label}`, valor: 53985, valor_pago: 0, vencimento: ymDate(year, month0, 8), competencia: comp, status: 'PENDENTE', forma_pagamento: 'BOLETO', client_id: clients[0].id, account_id: accounts['1.1.01'], cost_center_id: ccPerf, origem: 'CONTRATO' },
      { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: `Folha Equipe & PJ — ${label}`, valor: 27100, valor_pago: 0, vencimento: ymDate(year, month0, 18), competencia: comp, status: 'PENDENTE', forma_pagamento: 'PIX', account_id: accounts['4.1.01'], cost_center_id: costCenters.ADM, origem: 'MANUAL' },
      { id: uid(), company_id: cid, tipo: 'DESPESA', descricao: `Pró-labore Sócios — ${label}`, valor: 15000, valor_pago: 0, vencimento: ymDate(year, month0, 25), competencia: comp, status: 'PENDENTE', forma_pagamento: 'PIX', account_id: accounts['4.1.02'], cost_center_id: costCenters.ADM, origem: 'MANUAL' },
    );
  }
  await prisma.bizTransaction.createMany({ data: txRows });

  // 3 Metas de Caixa com juros compostos
  const g1 = await cashGoals.createGoal(demoCtx, {
    nome: 'Reserva de Emergência (6 meses)',
    descricao: 'Fôlego operacional completo para cobrir folha, impostos e ferramentas.',
    valor_meta: 240000, aporte_mensal: 9000, taxa_mensal_percent: 0.92, prazo_meses: 16, bank_account_id: banks.reserva, cor: '#10B981',
  });
  await cashGoals.addEntry(demoCtx, g1.id, { tipo: 'APORTE', valor: 75000, data: '2026-07-10', observacoes: 'Aporte inicial reserva CDB' });
  await cashGoals.addEntry(demoCtx, g1.id, { tipo: 'APORTE', valor: 40000, data: '2026-12-18', observacoes: 'Excedente lucro líquido Q4' });

  const g2 = await cashGoals.createGoal(demoCtx, {
    nome: 'Fundo 13º Salário e Impostos',
    descricao: 'Provisão mensal para não pressionar o caixa no fim do ano.',
    valor_meta: 65000, aporte_mensal: 5500, taxa_mensal_percent: 0.85, prazo_meses: 12, bank_account_id: banks.corrente, cor: '#7C3AED',
  });
  await cashGoals.addEntry(demoCtx, g2.id, { tipo: 'APORTE', valor: 28000, data: '2026-11-28', observacoes: 'Provisão acumulada' });

  const g3 = await cashGoals.createGoal(demoCtx, {
    nome: 'Expansão & Novo Escritório',
    descricao: 'Investimento para estúdio de gravação próprio e novos equipamentos.',
    valor_meta: 150000, aporte_mensal: 6000, taxa_mensal_percent: 0.95, prazo_meses: 20, bank_account_id: banks.reserva, cor: '#0EA5E9',
  });
  await cashGoals.addEntry(demoCtx, g3.id, { tipo: 'APORTE', valor: 22000, data: '2026-10-15', observacoes: 'Início fundo expansão' });

  return {
    company_id: cid,
    nome: srv.nome_fantasia,
    cnpj: CNPJ_SERVICOS,
    modulo_locadora: false,
    clientes: clients.length,
    fornecedores: suppliers.length,
    produtos: products.length,
    contratos: contracts.length,
    mrr_estimado: mrrEstimado,
    arr_estimado: round2(mrrEstimado * 12),
    propostas: 6,
    colaboradores: teamMembers.length,
    apontamentos_horas: timeEntries.length,
    meses_historico: 24,
    lancamentos: txRows.length,
  };
}

async function run(ctx, { target = 'all' } = {}) {
  if (ctx?.papel !== 'OWNER') {
    throw forbidden('Apenas o proprietário (OWNER) pode criar empresas de demonstração/tutorial.');
  }
  const mode = String(target || 'all').toLowerCase();
  const out = { ok: true, target: mode, protected_company_id: ctx.companyId };
  if (mode === 'locadora' || mode === 'all') {
    out.locadora = await seedLocadoraTutorial(ctx);
  }
  if (mode === 'servicos' || mode === 'all') {
    out.servicos = await seedServicosTutorial(ctx);
  }
  return out;
}

module.exports = { run, CNPJ_LOCADORA, CNPJ_SERVICOS };
