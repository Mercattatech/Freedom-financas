// Suíte completa de testes de integração Freedom Rent (Seções 17 e 40 — Suítes 1 a 21)
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const prisma = require('../../db');
const { can } = require('../../lib/permissions');

const API = 'http://127.0.0.1:3001/api';

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    console.error(`  ✘ ${name}:`, e.message);
    throw e;
  }
}

async function api(path, { method = 'GET', token, companyId, body, headers = {} } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(!isForm && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(companyId && { 'x-company-id': companyId }),
      ...headers,
    },
    body: body !== undefined ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  let data = null;
  const ct = res.headers.get('content-type') || '';
  if (ct.includes('application/json')) {
    try { data = await res.json(); } catch { /* noop */ }
  } else {
    try { data = await res.text(); } catch { /* noop */ }
  }
  return { status: res.status, data };
}

async function main() {
  console.log('🧪 Iniciando suíte completa de integração e segurança Freedom Rent (21 suítes)...');
  let token;
  let driveId;
  let studioId;

  await test('1. Login superadmin demo local (demo@mercattafreedom.local)', async () => {
    const r = await api('/auth/login', {
      method: 'POST',
      body: { email: 'demo@mercattafreedom.local', password: 'Freedom@2026' },
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.access_token);
    token = r.data.access_token;
  });

  await test('2. Empresas demonstrativas (Mercatta Drive ativa + Mercatta Studio sem módulo)', async () => {
    const r = await api('/biz/companies', { token });
    assert.equal(r.status, 200);
    const drive = r.data.find((c) => c.nome_fantasia === 'Mercatta Drive Locadora');
    const studio = r.data.find((c) => c.nome_fantasia === 'Mercatta Studio Digital');
    assert.ok(drive && drive.modulos_ativos.includes('LOCADORA_VEICULOS'));
    assert.ok(studio && !studio.modulos_ativos.includes('LOCADORA_VEICULOS'));
    driveId = drive.id;
    studioId = studio.id;
  });

  await test('3. Isolamento modular e multiempresa (403 em empresa sem módulo + Freedom Empresas preservado)', async () => {
    const deniedDash = await api('/biz/rent/dashboard', { token, companyId: studioId });
    assert.equal(deniedDash.status, 403);
    const deniedVeh = await api('/biz/rent/vehicles', { token, companyId: studioId });
    assert.equal(deniedVeh.status, 403);
    const studioDash = await api('/biz/reports/dashboard', { token, companyId: studioId });
    assert.equal(studioDash.status, 200);
    const studioTx = await api('/biz/transactions', { token, companyId: studioId });
    assert.equal(studioTx.status, 200);
    assert.ok(studioTx.data.items.length >= 1);
  });

  await test('4. Desativação segura (suspende automações, preserva dados/pendências) e reativação', async () => {
    const needConfirm = await api('/biz/modules/LOCADORA_VEICULOS/toggle', {
      method: 'POST', token, companyId: driveId, body: { ativo: false },
    });
    assert.equal(needConfirm.status, 400);
    assert.equal(needConfirm.data.details.requires_confirmation, true);

    const deact = await api('/biz/modules/LOCADORA_VEICULOS/toggle', {
      method: 'POST', token, companyId: driveId, body: { ativo: false, confirmar_com_contratos_ativos: true, motivo: 'Teste desativação' },
    });
    assert.equal(deact.status, 200);
    assert.equal(deact.data.dados_preservados, true);
    assert.equal(deact.data.pendente_encerramento, true);

    const blocked = await api('/biz/rent/vehicles', { token, companyId: driveId });
    assert.equal(blocked.status, 403);

    const pend = await api('/biz/modules/LOCADORA_VEICULOS/pending-closures', { token, companyId: driveId });
    assert.equal(pend.status, 200);
    assert.ok(pend.data.contratos_pendentes.length > 0);

    const react = await api('/biz/modules/LOCADORA_VEICULOS/toggle', {
      method: 'POST', token, companyId: driveId, body: { ativo: true, motivo: 'Teste reativação' },
    });
    assert.equal(react.status, 200);

    const vehs = await api('/biz/rent/vehicles', { token, companyId: driveId });
    assert.equal(vehs.status, 200);
    assert.equal(vehs.data.length, 30);

    const hist = await api('/biz/modules/history?module_code=LOCADORA_VEICULOS', { token, companyId: driveId });
    assert.equal(hist.status, 200);
    assert.ok(hist.data.length >= 2);
  });

  await test('5. Matriz RBAC Freedom Rent (papéis específicos por função)', async () => {
    assert.equal(can('OWNER', 'rent:config:write'), true);
    assert.equal(can('OFICINA', 'rent:workshop:write'), true);
    assert.equal(can('OFICINA', 'rent:finance:write'), false);
    assert.equal(can('MULTAS', 'rent:fines:write'), true);
    assert.equal(can('VISTORIADOR', 'rent:ops:write'), true);
    assert.equal(can('CLIENTE_CORPORATIVO', 'rent:portal:read'), true);
    assert.equal(can('CLIENTE_CORPORATIVO', 'rent:fleet:write'), false);
    assert.equal(can('AUDITOR', 'rent:read'), true);
    assert.equal(can('COLABORADOR', 'rent:read'), false);
  });

  let createdVehicleId;
  await test('6. Frota: criação, transição de status válida/inválida e importação CSV sem duplicidade', async () => {
    const branches = await api('/biz/rent/branches', { token, companyId: driveId });
    const cats = await api('/biz/rent/categories', { token, companyId: driveId });
    const created = await api('/biz/rent/vehicles', {
      method: 'POST', token, companyId: driveId,
      body: { placa: 'TST9A99', marca: 'Fiat', modelo: 'Cronos', km_atual: 1000, branch_id: branches.data[0].id, category_id: cats.data[0].id, valor_aquisicao: 88000 },
    });
    assert.equal(created.status, 201);
    createdVehicleId = created.data.id;

    const invalidTrans = await api(`/biz/rent/vehicles/${createdVehicleId}/status`, {
      method: 'POST', token, companyId: driveId, body: { status_novo: 'VENDIDO' },
    });
    assert.equal(invalidTrans.status, 400);

    const validTrans = await api(`/biz/rent/vehicles/${createdVehicleId}/status`, {
      method: 'POST', token, companyId: driveId, body: { status_novo: 'EM_PREPARACAO', motivo: 'Preparo teste' },
    });
    assert.equal(validTrans.status, 200);
    await api(`/biz/rent/vehicles/${createdVehicleId}/status`, {
      method: 'POST', token, companyId: driveId, body: { status_novo: 'DISPONIVEL', motivo: 'Pronto' },
    });

    const imp = await api('/biz/rent/vehicles/import', {
      method: 'POST', token, companyId: driveId,
      body: { rows: [{ placa: 'TST9A99', marca: 'Fiat', modelo: 'Cronos' }, { placa: 'TST9B88', marca: 'VW', modelo: 'Gol', km_atual: 500 }] },
    });
    assert.equal(imp.status, 201);
    assert.equal(imp.data.importados, 1);
    assert.equal(imp.data.duplicados_ignorados, 1);
  });

  await test('7. Quilometragem: avanço, bloqueio regressivo e correção auditada', async () => {
    const up = await api(`/biz/rent/vehicles/${createdVehicleId}/mileage`, {
      method: 'POST', token, companyId: driveId, body: { km_novo: 1500, origem: 'MANUAL' },
    });
    assert.equal(up.status, 200);
    assert.equal(up.data.vehicle.km_atual, 1500);

    const regrBlocked = await api(`/biz/rent/vehicles/${createdVehicleId}/mileage`, {
      method: 'POST', token, companyId: driveId, body: { km_novo: 1200, origem: 'MANUAL' },
    });
    assert.equal(regrBlocked.status, 400);

    const regrAuth = await api(`/biz/rent/vehicles/${createdVehicleId}/mileage`, {
      method: 'POST', token, companyId: driveId,
      body: { km_novo: 1400, origem: 'CORRECAO', correcao_autorizada: true, justificativa: 'Erro de digitação no lançamento anterior' },
    });
    assert.equal(regrAuth.status, 200);
    assert.equal(regrAuth.data.vehicle.km_atual, 1400);
  });

  await test('8. Reservas e prevenção de conflito de alocação (409)', async () => {
    const clients = await api('/biz/rent/clients', { token, companyId: driveId });
    const start = new Date(Date.now() + 20 * 86400000).toISOString();
    const end = new Date(Date.now() + 25 * 86400000).toISOString();

    const r1 = await api('/biz/rent/reservations', {
      method: 'POST', token, companyId: driveId,
      body: { client_id: clients.data[0].id, vehicle_id: createdVehicleId, data_retirada: start, data_devolucao: end, modalidade: 'DIARIA', valor_previsto: 600 },
    });
    assert.equal(r1.status, 201);

    const r2 = await api('/biz/rent/reservations', {
      method: 'POST', token, companyId: driveId,
      body: { client_id: clients.data[1].id, vehicle_id: createdVehicleId, data_retirada: start, data_devolucao: end, modalidade: 'DIARIA', valor_previsto: 600 },
    });
    assert.equal(r2.status, 409);

    await api(`/biz/rent/reservations/${r1.data.id}/status`, {
      method: 'POST', token, companyId: driveId, body: { status: 'CANCELADA' },
    });
  });

  let testRentalId;
  await test('9. Contratos: assinatura demo, imutabilidade pós-assinatura e aditivo v2', async () => {
    const clients = await api('/biz/rent/clients', { token, companyId: driveId });
    const cValid = clients.data.find((c) => !c.restricao_ativa && (!c.cnh_validade || new Date(c.cnh_validade) > new Date()));
    const r = await api('/biz/rent/rentals', {
      method: 'POST', token, companyId: driveId,
      body: {
        client_id: cValid.id,
        vehicle_id: createdVehicleId,
        modalidade: 'DIARIA',
        data_inicio: new Date(Date.now() - 3600000).toISOString(),
        data_fim_prevista: new Date(Date.now() + 3 * 86400000).toISOString(),
        valor_tarifa: 450,
        valor_caucao: 1000,
        km_franquia: 300,
        valor_km_excedente: 1.5,
      },
    });
    assert.equal(r.status, 201);
    testRentalId = r.data.id;

    const sign = await api(`/biz/rent/rentals/${testRentalId}/sign`, { method: 'POST', token, companyId: driveId, body: {} });
    assert.equal(sign.status, 200);
    assert.equal(sign.data.contrato_assinado, true);

    const overwrite = await api(`/biz/rent/rentals/${testRentalId}`, {
      method: 'PUT', token, companyId: driveId, body: { contrato_texto: 'SOBRESCRITA INDEVIDA' },
    });
    assert.equal(overwrite.status, 400);

    const add = await api(`/biz/rent/rentals/${testRentalId}/addendums`, {
      method: 'POST', token, companyId: driveId, body: { tipo: 'PRORROGACAO', descricao: 'Prorrogação +1 dia' },
    });
    assert.equal(add.status, 200);
    assert.equal(add.data.versao, 2);
  });

  await test('10. Funil, entrega, devolução com cálculo de excedentes, conferência e vistorias', async () => {
    const stage = await api(`/biz/rent/rentals/${testRentalId}/stage`, {
      method: 'POST', token, companyId: driveId, body: { etapa_funil: 10 },
    });
    assert.equal(stage.status, 200);

    const deliv = await api(`/biz/rent/rentals/${testRentalId}/deliver`, {
      method: 'POST', token, companyId: driveId, body: { km_saida: 1400, combustivel_saida: 'CHEIO' },
    });
    assert.equal(deliv.status, 200);
    assert.equal(deliv.data.rental.status, 'ATIVA');

    const ret = await api(`/biz/rent/rentals/${testRentalId}/return`, {
      method: 'POST', token, companyId: driveId,
      body: { km_retorno: 1900, combustivel_retorno: '1/2', valor_avarias: 150, confirmar_cobrancas: false },
    });
    assert.equal(ret.status, 200);
    assert.equal(ret.data.cobrancas.km_excedente, 200);
    assert.equal(ret.data.cobrancas.valor_km_excedente, 300);
    assert.ok(ret.data.cobrancas.total_adicional > 450);

    const conf = await api(`/biz/rent/rentals/${testRentalId}/confirm-charges`, {
      method: 'POST', token, companyId: driveId,
    });
    assert.equal(conf.status, 200);
    assert.equal(conf.data.cobrancas_confirmadas, true);

    const cmp = await api(`/biz/rent/rentals/${testRentalId}/inspections/compare`, { token, companyId: driveId });
    assert.equal(cmp.status, 200);
    assert.equal(cmp.data.km_percorrido, 500);
  });

  await test('11. Oficina, múltiplos orçamentos, aprovação, manutenção preventiva e downtime', async () => {
    const sups = await api('/biz/suppliers', { token, companyId: driveId });
    const wo = await api('/biz/rent/work-orders', {
      method: 'POST', token, companyId: driveId,
      body: { vehicle_id: createdVehicleId, tipo: 'CORRETIVA', descricao_problema: 'Revisão pós-avaria', custo_pecas: 200, custo_mao_obra: 150 },
    });
    assert.equal(wo.status, 201);

    const q1 = await api(`/biz/rent/work-orders/${wo.data.id}/quotes`, {
      method: 'POST', token, companyId: driveId,
      body: { supplier_id: sups.data[0].id, valor_pecas: 220, valor_mao_obra: 180, prazo_dias: 1 },
    });
    assert.equal(q1.status, 200);

    const dec = await api(`/biz/rent/work-orders/${wo.data.id}/quotes/0/decide`, {
      method: 'POST', token, companyId: driveId, body: { decisao: 'APROVADO' },
    });
    assert.equal(dec.status, 200);
    assert.equal(dec.data.status, 'APROVADA');

    const fin = await api(`/biz/rent/work-orders/${wo.data.id}/stage`, {
      method: 'POST', token, companyId: driveId, body: { etapa: 12, status: 'LIBERADO', horas_imobilizacao: 10 },
    });
    assert.equal(fin.status, 200);
    assert.ok(fin.data.transaction_id);

    const due = await api('/biz/rent/maintenance/due', { token, companyId: driveId });
    assert.equal(due.status, 200);
    const down = await api('/biz/rent/maintenance/downtime', { token, companyId: driveId });
    assert.equal(down.status, 200);
    assert.ok(down.data.resumo.total_os >= 1);
  });

  await test('12. Multas (cruzamento automático + financeiro), Documentos e Sinistros', async () => {
    const fine = await api('/biz/rent/fines', {
      method: 'POST', token, companyId: driveId,
      body: {
        vehicle_id: createdVehicleId,
        auto_infracao: `AIT-TST-${Date.now()}`,
        orgao_autuador: 'CET-SP',
        descricao: 'Teste infração durante locação',
        data_infracao: new Date(Date.now() - 1800000).toISOString(),
        valor: 195.23,
      },
    });
    assert.equal(fine.status, 201);
    assert.equal(fine.data.rental_id, testRentalId);

    const finAdv = await api(`/biz/rent/fines/${fine.data.id}/stage`, {
      method: 'POST', token, companyId: driveId, body: { etapa: 10, lancar_financeiro: true },
    });
    assert.equal(finAdv.status, 200);
    assert.ok(finAdv.data.transaction_pagar_id);
    assert.ok(finAdv.data.transaction_receber_id);
  });

  await test('13. Dashboard (23 KPIs + 6 taxas), Financeiro, Rentabilidade, Desmobilização & IA', async () => {
    const dash = await api('/biz/rent/dashboard', { token, companyId: driveId });
    assert.equal(dash.status, 200);
    assert.ok(dash.data.kpis.frota_total >= 30);

    const fin = await api('/biz/rent/finance', { token, companyId: driveId });
    assert.equal(fin.status, 200);
    const pendingTx = fin.data.items.find((t) => t.status === 'PENDENTE' && t.rent_categoria !== 'CAUCAO');
    if (pendingTx) {
      const pay = await api(`/biz/rent/finance/transactions/${pendingTx.id}/pay-demo`, {
        method: 'POST', token, companyId: driveId, body: {},
      });
      assert.equal(pay.status, 200);
      assert.equal(pay.data.status, 'PAGO');
    }

    const prof = await api('/biz/rent/profitability', { token, companyId: driveId });
    assert.equal(prof.status, 200);
    assert.ok(prof.data.formulas.receita_liquida);

    const demob = await api('/biz/rent/demobilization/candidates', { token, companyId: driveId });
    assert.equal(demob.status, 200);

    const ai = await api('/biz/rent/ai/insights', { token, companyId: driveId });
    assert.equal(ai.status, 200);
    assert.equal(ai.data.ai_real_configurada, false);
  });

  await test('14. Automações (21 eventos), Caixa de Saída Demo e Serpro/Senatran', async () => {
    const autos = await api('/biz/rent/automations', { token, companyId: driveId });
    assert.equal(autos.status, 200);
    assert.equal(autos.data.length, 21);

    const sim = await api('/biz/rent/automations/LOCACAO_INICIADA/test', {
      method: 'POST', token, companyId: driveId, body: {},
    });
    assert.equal(sim.status, 200);
    assert.equal(sim.data.modo, 'DEMONSTRATIVO_LOCAL');

    const serpro = await api('/biz/rent/integrations/SERPRO/sync-demo', {
      method: 'POST', token, companyId: driveId, body: { placa: 'MER1A01' },
    });
    assert.equal(serpro.status, 200);
    assert.equal(serpro.data.status, 'DEMONSTRATIVO');
  });

  await test('15. Ciclo completo de cauções (recebimento, devolução parcial/integral, aplicação e DRE limpa)', async () => {
    const dreBefore = await api('/biz/reports/dre', { token, companyId: driveId });
    const balBefore = await api('/biz/reports/balances', { token, companyId: driveId });
    const revBefore = dreBefore.data.indicadores.receita_bruta;
    const cashBefore = balBefore.data.total;

    // Receber caução de 1000 em testRentalId -> DRE NÃO sobe, saldo de caixa sobe +1000
    const rec = await api(`/biz/rent/rentals/${testRentalId}/deposit/receive`, {
      method: 'POST', token, companyId: driveId, body: { valor: 1000 },
    });
    assert.equal(rec.status, 200);
    assert.equal(rec.data.caucao_resumo.retida, 1000);

    const dreAfterRec = await api('/biz/reports/dre', { token, companyId: driveId });
    const balAfterRec = await api('/biz/reports/balances', { token, companyId: driveId });
    assert.equal(dreAfterRec.data.indicadores.receita_bruta, revBefore, 'Caução recebida NÃO pode inflar receita bruta da DRE');
    assert.equal(Math.round((balAfterRec.data.total - cashBefore) * 100), 100000, 'Saldo bancário deve refletir entrada da caução');

    // Devolução parcial de 400 -> despesa operacional NÃO sobe, caixa cai -400
    const refPart = await api(`/biz/rent/rentals/${testRentalId}/deposit/refund`, {
      method: 'POST', token, companyId: driveId, body: { tipo: 'PARCIAL', valor: 400, motivo: 'Restituição parcial teste' },
    });
    assert.equal(refPart.status, 200);
    assert.equal(refPart.data.caucao_resumo.retida, 600);

    const dreAfterRef = await api('/biz/reports/dre', { token, companyId: driveId });
    const balAfterRef = await api('/biz/reports/balances', { token, companyId: driveId });
    assert.equal(dreAfterRef.data.indicadores.ebitda, dreAfterRec.data.indicadores.ebitda, 'Devolução de caução não altera EBITDA operacional');
    assert.equal(Math.round((balAfterRef.data.total - cashBefore) * 100), 60000);

    // Utilizar 300 da caução para quitar AVARIA -> receita bruta sobe +300, saldo retido cai para 300, saldo bancário NÃO duplica!
    const applyDep = await api(`/biz/rent/rentals/${testRentalId}/deposit/apply`, {
      method: 'POST', token, companyId: driveId, body: { valor: 300, categoria_destino: 'AVARIA', motivo: 'Compensação para-choque' },
    });
    assert.equal(applyDep.status, 200);
    assert.equal(applyDep.data.caucao_resumo.retida, 300);

    const dreAfterApply = await api('/biz/reports/dre', { token, companyId: driveId });
    const balAfterApply = await api('/biz/reports/balances', { token, companyId: driveId });
    assert.equal(Math.round((dreAfterApply.data.indicadores.receita_bruta - revBefore) * 100), 30000, 'Somente caução aplicada a obrigação vira receita');
    assert.equal(Math.round((balAfterApply.data.total - cashBefore) * 100), 60000, 'Aplicação de caução não pode duplicar entrada bancária');

    // Devolução integral do saldo restante (300)
    const refRest = await api(`/biz/rent/rentals/${testRentalId}/deposit/refund`, {
      method: 'POST', token, companyId: driveId, body: { tipo: 'INTEGRAL', motivo: 'Encerramento caução' },
    });
    assert.equal(refRest.status, 200);
    assert.equal(refRest.data.caucao_resumo.retida, 0);
  });

  await test('16. Motor centralizado de fórmulas, 6 taxas de ocupação e deduplicação de entregas', async () => {
    const dash = await api('/biz/rent/dashboard', { token, companyId: driveId });
    const t = dash.data.ocupacao.taxas;
    assert.ok(t.ocupacao_frota_total >= 0);
    assert.ok(t.ocupacao_frota_operacional >= 0);
    assert.ok(t.taxa_disponibilidade >= 0);
    assert.ok(t.taxa_indisponibilidade >= 0);
    assert.ok(t.taxa_imobilizacao_manutencao >= 0);
    assert.ok(t.ocupacao_historica_veiculos_dia >= 0);
    assert.ok(dash.data.entregas_detalhe);

    // Veículo 28 (sem log recente no seed) deve reportar INDISPONIVEL quando sem medição na janela
    const prof = await api('/biz/rent/profitability', { token, companyId: driveId });
    const vNoKm = prof.data.veiculos.find((v) => v.km_periodo_status === 'INDISPONIVEL');
    assert.ok(vNoKm, 'Deve sinalizar veículo sem medição de km na janela como INDISPONIVEL');
    assert.equal(vNoKm.custo_por_km, null);

    // Verificar dias produtivos não contam dias futuros
    const dossier = await api(`/biz/rent/vehicles/${createdVehicleId}`, { token, companyId: driveId });
    assert.equal(dossier.status, 200);
    assert.ok(dossier.data.resumo_financeiro.depreciacao_acumulada >= 0);
  });

  await test('17. Governança de módulos (OWNER bloqueado 403, GERENTE_FILIAL escopado, ATENDENTE e Cross-Tenant)', async () => {
    const pwdHash = await bcrypt.hash('Teste@2026', 10);
    const branches = await api('/biz/rent/branches', { token, companyId: driveId });
    const branch1 = branches.data[0].id;
    const branch2 = branches.data[1].id;
    const vehs = await api('/biz/rent/vehicles', { token, companyId: driveId });
    const vehB2 = vehs.data.find((v) => v.branch_id === branch2);

    const tmpEmailOwner = `owner.tst.${Date.now()}@local.test`;
    const tmpEmailBranch = `gerente.tst.${Date.now()}@local.test`;
    const tmpEmailAtend = `atend.tst.${Date.now()}@local.test`;

    const uOwner = await prisma.user.create({ data: { email: tmpEmailOwner, password: pwdHash, is_verified: true, role: 'user', full_name: 'Owner Comum' } });
    const uBranch = await prisma.user.create({ data: { email: tmpEmailBranch, password: pwdHash, is_verified: true, role: 'user', full_name: 'Gerente Filial 1' } });
    const uAtend = await prisma.user.create({ data: { email: tmpEmailAtend, password: pwdHash, is_verified: true, role: 'user', full_name: 'Atendente' } });

    try {
      await prisma.bizCompanyMember.createMany({
        data: [
          { company_id: driveId, user_id: uOwner.id, email: tmpEmailOwner, papel: 'OWNER', ativo: true },
          { company_id: driveId, user_id: uBranch.id, email: tmpEmailBranch, papel: 'GERENTE_FILIAL', branch_id: branch1, ativo: true },
          { company_id: driveId, user_id: uAtend.id, email: tmpEmailAtend, papel: 'ATENDENTE', ativo: true },
        ],
      });

      const tokOwner = (await api('/auth/login', { method: 'POST', body: { email: tmpEmailOwner, password: 'Teste@2026' } })).data.access_token;
      const tokBranch = (await api('/auth/login', { method: 'POST', body: { email: tmpEmailBranch, password: 'Teste@2026' } })).data.access_token;
      const tokAtend = (await api('/auth/login', { method: 'POST', body: { email: tmpEmailAtend, password: 'Teste@2026' } })).data.access_token;

      // OWNER não pode ativar/desativar módulo nem alterar limites gratuitamente
      const meOwner = await api('/biz/me', { token: tokOwner, companyId: driveId });
      assert.equal(meOwner.data.is_platform_admin, false);
      const ownerToggle = await api('/biz/modules/LOCADORA_VEICULOS/toggle', { method: 'POST', token: tokOwner, companyId: driveId, body: { ativo: false } });
      assert.equal(ownerToggle.status, 403);
      const ownerLimits = await api('/biz/modules/LOCADORA_VEICULOS/limits', { method: 'PUT', token: tokOwner, companyId: driveId, body: { limite_veiculos: 9999 } });
      assert.equal(ownerLimits.status, 403);

      // GERENTE_FILIAL só enxerga veículos da sua filial
      const branchVehs = await api('/biz/rent/vehicles', { token: tokBranch, companyId: driveId });
      assert.equal(branchVehs.status, 200);
      assert.ok(branchVehs.data.every((v) => v.branch_id === branch1));
      if (vehB2) {
        const crossBranch = await api(`/biz/rent/vehicles/${vehB2.id}`, { token: tokBranch, companyId: driveId });
        assert.equal(crossBranch.status, 404);
      }

      // ATENDENTE não pode configurar políticas ou desmobilizar frota, mas lê frota
      const atendRead = await api('/biz/rent/vehicles', { token: tokAtend, companyId: driveId });
      assert.equal(atendRead.status, 200);
      const atendCfg = await api('/biz/rent/config', { method: 'PUT', token: tokAtend, companyId: driveId, body: {} });
      assert.equal(atendCfg.status, 403);

      // Cross-tenant ID tampering: dono comum tentando acessar Studio (onde não é membro) -> 403
      const crossTenant = await api('/biz/transactions', { token: tokOwner, companyId: studioId });
      assert.equal(crossTenant.status, 403);
    } finally {
      await prisma.bizCompanyMember.deleteMany({ where: { user_id: { in: [uOwner.id, uBranch.id, uAtend.id] } } });
      await prisma.user.deleteMany({ where: { id: { in: [uOwner.id, uBranch.id, uAtend.id] } } });
    }
  });

  await test('18. Portal do Cliente Seguro (JWT, CPF errado 401, PJ isolado, PDFs e revogação)', async () => {
    const noJwt = await api('/biz/rent-portal/mercatta-drive-cliente-demo');
    assert.equal(noJwt.status, 401);

    const info = await api('/biz/rent-portal/mercatta-drive-cliente-demo/info');
    assert.equal(info.status, 200);
    assert.equal(info.data.auth_required, true);

    const wrongAuth = await api('/biz/rent-portal/mercatta-drive-cliente-demo/auth', {
      method: 'POST', body: { documento: '00000000000' },
    });
    assert.equal(wrongAuth.status, 401);

    const authPF = await api('/biz/rent-portal/mercatta-drive-cliente-demo/auth', {
      method: 'POST', body: { documento: '32165498701' },
    });
    assert.equal(authPF.status, 200);
    const jwtPF = authPF.data.access_token;

    const pPF = await api('/biz/rent-portal/mercatta-drive-cliente-demo', { headers: { Authorization: `Bearer ${jwtPF}` } });
    assert.equal(pPF.status, 200);
    assert.equal(pPF.data.cliente.corporativo, false);

    const reqPost = await api('/biz/rent-portal/mercatta-drive-cliente-demo/requests', {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwtPF}` },
      body: { tipo: 'RENOVACAO', descricao: 'Renovar por mais 7 dias' },
    });
    assert.equal(reqPost.status, 201);

    // Portal PJ + download de contrato PDF + isolamento de veículos
    const authPJ = await api('/biz/rent-portal/mercatta-drive-corp-demo/auth', {
      method: 'POST', body: { documento: '12345678000190' },
    });
    assert.equal(authPJ.status, 200);
    const jwtPJ = authPJ.data.access_token;
    const pPJ = await api('/biz/rent-portal/mercatta-drive-corp-demo', { headers: { Authorization: `Bearer ${jwtPJ}` } });
    assert.equal(pPJ.status, 200);
    assert.equal(pPJ.data.cliente.corporativo, true);
    assert.ok(pPJ.data.frota_corporativa.length >= 1);

    const docCt = await api(`/biz/rent-portal/mercatta-drive-corp-demo/contracts/${pPJ.data.locacoes[0].id}/document`, {
      headers: { Authorization: `Bearer ${jwtPJ}` },
    });
    assert.equal(docCt.status, 200);
    assert.equal(docCt.data.tipo, 'CONTRATO');

    // Revogação invalida JWT imediatamente
    const clientPFId = pPF.data.cliente.id;
    const rev = await api(`/biz/rent/clients/${clientPFId}/portal-token`, { method: 'DELETE', token, companyId: driveId });
    assert.equal(rev.status, 200);
    const afterRev = await api('/biz/rent-portal/mercatta-drive-cliente-demo', { headers: { Authorization: `Bearer ${jwtPF}` } });
    assert.equal(afterRev.status, 401);

    // Restaura token demo PF para o Playwright conseguir testar a tela
    await prisma.bizClient.update({
      where: { id: clientPFId },
      data: { portal_token: 'mercatta-drive-cliente-demo', portal_token_revoked_at: null, portal_token_expires_at: new Date(Date.now() + 60 * 86400000) },
    });
  });

  await test('19. Uploads isolados por empresa (MIME inválido 400 e leitura cross-tenant bloqueada)', async () => {
    const fdBad = new FormData();
    fdBad.append('folder', 'inspections');
    fdBad.append('file', new Blob(['texto'], { type: 'text/plain' }), 'malicioso.txt');
    const badRes = await api('/biz/rent/uploads', { method: 'POST', token, companyId: driveId, body: fdBad });
    assert.equal(badRes.status, 400);

    // PNG mínimo 1x1 válido
    const pngBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    const fdOk = new FormData();
    fdOk.append('folder', 'inspections');
    fdOk.append('file', new Blob([pngBytes], { type: 'image/png' }), 'vistoria.png');
    const upRes = await api('/biz/rent/uploads', { method: 'POST', token, companyId: driveId, body: fdOk });
    assert.equal(upRes.status, 201);
    assert.ok(upRes.data.url.startsWith('/api/biz/rent/uploads/inspections/'));

    const filePath = upRes.data.url.replace('/api', '');
    const ownRead = await api(filePath, { token, companyId: driveId });
    assert.equal(ownRead.status, 200);

    // Tentativa de leitura em outra empresa (Studio) deve ser bloqueada (403 módulo ou 404 arquivo fora do tenant)
    const crossRead = await api(filePath, { token, companyId: studioId });
    assert.ok([403, 404].includes(crossRead.status));
  });

  await test('20. CSV Import Preview, novos CRUDs (OS/Sinistro/Categoria) e paginação server-side', async () => {
    const prev = await api('/biz/rent/vehicles/import/preview', {
      method: 'POST',
      token,
      companyId: driveId,
      body: { csv: 'placa,marca,modelo,km_atual\nTST9A99,Fiat,Cronos,1000\nNEW1X23,Chevrolet,Onix,500\nINVALIDA,,SemMarca,0' },
    });
    assert.equal(prev.status, 200);
    assert.equal(prev.data.resumo.duplicados, 1);
    assert.equal(prev.data.resumo.validos, 1);
    assert.equal(prev.data.resumo.erros, 1);

    const pagedVeh = await api('/biz/rent/vehicles?paginated=1&page=1&limit=5', { token, companyId: driveId });
    assert.equal(pagedVeh.status, 200);
    assert.equal(pagedVeh.data.items.length, 5);
    assert.ok(pagedVeh.data.pagination.total >= 30);

    const claims = await api('/biz/rent/claims', { token, companyId: driveId });
    const updClaim = await api(`/biz/rent/claims/${claims.data[0].id}`, {
      method: 'PUT', token, companyId: driveId, body: { boletim_ocorrencia: 'BO-ATUALIZADO-999' },
    });
    assert.equal(updClaim.status, 200);
    assert.equal(updClaim.data.boletim_ocorrencia, 'BO-ATUALIZADO-999');

    const wos = await api('/biz/rent/work-orders', { token, companyId: driveId });
    const updWo = await api(`/biz/rent/work-orders/${wos.data[0].id}`, {
      method: 'PUT', token, companyId: driveId, body: { diagnostico: 'Diagnóstico técnico revisado' },
    });
    assert.equal(updWo.status, 200);
    assert.equal(updWo.data.diagnostico, 'Diagnóstico técnico revisado');

    const cats = await api('/biz/rent/categories', { token, companyId: driveId });
    const delCat = await api(`/biz/rent/categories/${cats.data[0].id}`, { method: 'DELETE', token, companyId: driveId });
    assert.equal(delCat.status, 200);
    assert.equal(delCat.data.inativada, true);
    await api(`/biz/rent/categories/${cats.data[0].id}`, { method: 'PUT', token, companyId: driveId, body: { ativo: true } });
  });

  await test('21. Concorrência: duas reservas simultâneas no mesmo veículo e período (apenas 1 passa)', async () => {
    const clients = await api('/biz/rent/clients', { token, companyId: driveId });
    const s = new Date(Date.now() + 45 * 86400000).toISOString();
    const e = new Date(Date.now() + 50 * 86400000).toISOString();
    const payload = { client_id: clients.data[0].id, vehicle_id: createdVehicleId, data_retirada: s, data_devolucao: e, modalidade: 'DIARIA', valor_previsto: 500 };

    const [r1, r2] = await Promise.all([
      api('/biz/rent/reservations', { method: 'POST', token, companyId: driveId, body: payload }),
      api('/biz/rent/reservations', { method: 'POST', token, companyId: driveId, body: { ...payload, client_id: clients.data[1].id } }),
    ]);
    const okCount = [r1, r2].filter((r) => r.status === 201).length;
    const conflictCount = [r1, r2].filter((r) => r.status !== 201).length;
    assert.equal(okCount, 1, `Esperado exatamente 1 sucesso, obtido ${r1.status} e ${r2.status}`);
    assert.equal(conflictCount, 1);
  });

  await test('22. Admin do App vs Cliente: autoativação bloqueada (403) e painel Admin controla módulos', async () => {
    const bcrypt = require('bcryptjs');
    const pwdHash = await bcrypt.hash('Teste@2026', 6);
    const emailCli = `cli.mod.${Date.now()}@local.test`;
    const uCli = await prisma.user.create({ data: { email: emailCli, password: pwdHash, is_verified: true, role: 'user', full_name: 'Cliente Normal' } });
    try {
      const tokCli = (await api('/auth/login', { method: 'POST', body: { email: emailCli, password: 'Teste@2026' } })).data.access_token;

      // 1) Cliente normal tentando autoativar LOCADORA_VEICULOS ao criar empresa -> 403
      const selfMod = await api('/biz/companies', {
        method: 'POST',
        token: tokCli,
        body: { razao_social: 'Tentativa Cliente Rent Ltda', modulos: ['LOCADORA_VEICULOS'] },
      });
      assert.equal(selfMod.status, 403);

      // 2) Cliente normal tentando acessar rotas /admin/clientes -> 403
      const cliAdmList = await api('/admin/clientes/empresas', { token: tokCli });
      assert.equal(cliAdmList.status, 403);
      const cliAdmToggle = await api(`/admin/clientes/empresas/${studioId}/modulos/LOCADORA_VEICULOS/toggle`, {
        method: 'POST',
        token: tokCli,
        body: { ativo: true },
      });
      assert.equal(cliAdmToggle.status, 403);

      // 3) Admin do App ativando, editando limites e desativando via /admin/clientes/empresas/:id/modulos
      const admList = await api('/admin/clientes/empresas', { token });
      assert.equal(admList.status, 200);
      assert.ok(Array.isArray(admList.data) && admList.data.length >= 2);

      const admOn = await api(`/admin/clientes/empresas/${studioId}/modulos/LOCADORA_VEICULOS/toggle`, {
        method: 'POST',
        token,
        body: { ativo: true, motivo: 'Teste Admin do App' },
      });
      assert.equal(admOn.status, 200);
      assert.equal(admOn.data.module.ativo, true);

      const admLim = await api(`/admin/clientes/empresas/${studioId}/modulos/LOCADORA_VEICULOS/limits`, {
        method: 'PUT',
        token,
        body: { limite_veiculos: 25, limite_usuarios: 8, limite_filiais: 2 },
      });
      assert.equal(admLim.status, 200);
      assert.equal(admLim.data.limite_veiculos, 25);

      const admOff = await api(`/admin/clientes/empresas/${studioId}/modulos/LOCADORA_VEICULOS/toggle`, {
        method: 'POST',
        token,
        body: { ativo: false, motivo: 'Restaurar estado demo' },
      });
      assert.equal(admOff.status, 200);
      assert.equal(admOff.data.module.ativo, false);
    } finally {
      await prisma.user.deleteMany({ where: { id: uCli.id } });
    }
  });

  await prisma.$disconnect();
  console.log(`\n🎉 ${passed} suíte(s) de verificação e segurança concluídas com 100% de sucesso!`);
}

main().catch(async (err) => {
  console.error('❌ Falha na suíte de integração:', err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
