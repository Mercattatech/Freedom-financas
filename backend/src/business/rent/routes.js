// Router REST do módulo Freedom Rent — montado em /api/biz/rent (protegido por requireCompany + requireModule('LOCADORA_VEICULOS'))
const express = require('express');
const multer = require('multer');
const { ah } = require('../lib/errors');
const { requirePerm } = require('../middleware/tenant');
const constants = require('./constants');
const admin = require('./services/admin');
const fleet = require('./services/fleet');
const ops = require('./services/operations');
const maint = require('./services/maintenance');
const analytics = require('./services/analytics');
const eco = require('./services/ecosystem');
const storage = require('./services/storage');

const uploadMem = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

function createRentRouter() {
  const r = express.Router();
  const read = requirePerm('rent:read');
  const fleetW = requirePerm('rent:fleet:write');
  const opsW = requirePerm('rent:ops:write');
  const ctW = requirePerm('rent:contracts:write');
  const wsW = requirePerm('rent:workshop:write');
  const fineW = requirePerm('rent:fines:write');
  const finW = requirePerm('rent:finance:write');
  const cfgW = requirePerm('rent:config:write');

  // Metadados & constantes de domínio
  r.get('/meta', read, (req, res) => res.json(constants));

  // Upload e leitura isolada de anexos por empresa (vistorias, documentos, sinistros, oficina)
  r.post('/uploads', opsW, uploadMem.single('file'), ah(async (req, res) => {
    const saved = await storage.saveBuffer({
      companyId: req.ctx.companyId,
      folder: req.body?.folder || req.query?.folder || 'inspections',
      originalName: req.file?.originalname || 'anexo',
      mimeType: req.file?.mimetype,
      buffer: req.file?.buffer,
    });
    res.status(201).json(saved);
  }));
  r.get('/uploads/:folder/:filename', read, ah(async (req, res) => {
    const file = await storage.readCompanyFile({
      companyId: req.ctx.companyId,
      folder: req.params.folder,
      filename: req.params.filename,
    });
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(file.fullPath);
  }));

  // Dashboard, alertas, relatórios e IA
  r.get('/dashboard', read, ah(async (req, res) => res.json(await analytics.getDashboard(req.ctx, req.query))));
  r.get('/alerts', read, ah(async (req, res) => res.json(await analytics.listAlerts(req.ctx, req.query))));
  r.post('/alerts/refresh', read, ah(async (req, res) => res.json(await analytics.refreshAlerts(req.ctx))));
  r.post('/alerts/:id/resolve', opsW, ah(async (req, res) => res.json(await analytics.resolveAlert(req.ctx, req.params.id, req.body || {}))));
  r.get('/ai/insights', read, ah(async (req, res) => res.json(await analytics.getAiInsights(req.ctx))));

  // Administração da locadora: políticas, filiais/pátios, categorias/tarifas, modelos de contrato
  r.get('/config', read, ah(async (req, res) => res.json(await admin.getConfig(req.ctx))));
  r.put('/config', cfgW, ah(async (req, res) => res.json(await admin.updateConfig(req.ctx, req.body || {}))));

  r.get('/branches', read, ah(async (req, res) => res.json(await admin.listBranches(req.ctx, req.query))));
  r.post('/branches', cfgW, ah(async (req, res) => res.status(201).json(await admin.createBranch(req.ctx, req.body || {}))));
  r.put('/branches/:id', cfgW, ah(async (req, res) => res.json(await admin.updateBranch(req.ctx, req.params.id, req.body || {}))));
  r.delete('/branches/:id', cfgW, ah(async (req, res) => res.json(await admin.removeBranch(req.ctx, req.params.id))));

  r.get('/categories', read, ah(async (req, res) => res.json(await admin.listCategories(req.ctx))));
  r.post('/categories', cfgW, ah(async (req, res) => res.status(201).json(await admin.createCategory(req.ctx, req.body || {}))));
  r.put('/categories/:id', cfgW, ah(async (req, res) => res.json(await admin.updateCategory(req.ctx, req.params.id, req.body || {}))));
  r.delete('/categories/:id', cfgW, ah(async (req, res) => res.json(await admin.removeCategory(req.ctx, req.params.id))));

  r.get('/templates', read, ah(async (req, res) => res.json(await admin.listTemplates(req.ctx))));
  r.post('/templates', ctW, ah(async (req, res) => res.status(201).json(await admin.createTemplate(req.ctx, req.body || {}))));
  r.put('/templates/:id', ctW, ah(async (req, res) => res.json(await admin.updateTemplate(req.ctx, req.params.id, req.body || {}))));
  r.delete('/templates/:id', ctW, ah(async (req, res) => res.json(await admin.removeTemplate(req.ctx, req.params.id))));

  // Frota, status, quilometragem, importação (prévia + confirmação), combustível/pedágios & desmobilização
  r.get('/vehicles', read, ah(async (req, res) => res.json(await fleet.listVehicles(req.ctx, req.query))));
  r.post('/vehicles/import/preview', fleetW, ah(async (req, res) => res.json(await fleet.previewVehiclesImport(req.ctx, req.body))));
  r.post('/vehicles/import', fleetW, ah(async (req, res) => res.status(201).json(await fleet.importVehicles(req.ctx, req.body?.rows || req.body))));
  r.get('/vehicles/:id', read, ah(async (req, res) => res.json(await fleet.getVehicleDossier(req.ctx, req.params.id))));
  r.post('/vehicles', fleetW, ah(async (req, res) => res.status(201).json(await fleet.createVehicle(req.ctx, req.body || {}))));
  r.put('/vehicles/:id', fleetW, ah(async (req, res) => res.json(await fleet.updateVehicle(req.ctx, req.params.id, req.body || {}))));
  r.post('/vehicles/:id/status', fleetW, ah(async (req, res) => res.json(await fleet.changeVehicleStatus(req.ctx, req.params.id, req.body || {}))));
  r.post('/vehicles/:id/mileage', opsW, ah(async (req, res) => res.json(await fleet.recordMileage(req.ctx, req.params.id, req.body || {}))));
  r.post('/vehicles/:id/demobilize', fleetW, ah(async (req, res) => res.json(await fleet.demobilizeVehicle(req.ctx, req.params.id, req.body || {}))));
  r.get('/demobilization/candidates', read, ah(async (req, res) => res.json(await fleet.listDemobilizationCandidates(req.ctx, req.query))));

  r.get('/fuel-tolls', read, ah(async (req, res) => res.json(await fleet.listFuelTolls(req.ctx, req.query))));
  r.post('/fuel-tolls', opsW, ah(async (req, res) => res.status(201).json(await fleet.createFuelToll(req.ctx, req.body || {}))));

  // Clientes, Condutores adicionais & Tokens do Portal
  r.get('/clients', read, ah(async (req, res) => res.json(await ops.listClients(req.ctx, req.query))));
  r.get('/clients/:id', read, ah(async (req, res) => res.json(await ops.getClientDossier(req.ctx, req.params.id))));
  r.post('/clients', opsW, ah(async (req, res) => res.status(201).json(await ops.upsertClient(req.ctx, null, req.body || {}))));
  r.put('/clients/:id', opsW, ah(async (req, res) => res.json(await ops.upsertClient(req.ctx, req.params.id, req.body || {}))));
  r.post('/clients/:id/drivers', opsW, ah(async (req, res) => res.status(201).json(await ops.addDriver(req.ctx, req.params.id, req.body || {}))));
  r.delete('/clients/:id/drivers/:driverId', opsW, ah(async (req, res) => res.json(await ops.removeDriver(req.ctx, req.params.id, req.params.driverId))));
  r.post('/clients/:id/portal-token', opsW, ah(async (req, res) => res.json(await eco.ensurePortalTokenForClient(req.ctx, req.params.id, req.body || {}))));
  r.delete('/clients/:id/portal-token', opsW, ah(async (req, res) => res.json(await eco.revokePortalTokenForClient(req.ctx, req.params.id))));

  // Disponibilidade & Reservas
  r.get('/availability', read, ah(async (req, res) => res.json(await ops.getAvailability(req.ctx, req.query))));
  r.get('/reservations', read, ah(async (req, res) => res.json(await ops.listReservations(req.ctx, req.query))));
  r.post('/reservations', opsW, ah(async (req, res) => res.status(201).json(await ops.createReservation(req.ctx, req.body || {}))));
  r.post('/reservations/:id/status', opsW, ah(async (req, res) => res.json(await ops.updateReservationStatus(req.ctx, req.params.id, req.body || {}))));

  // Locações, Contratos, Cauções & Funil 17 etapas
  r.get('/rentals', read, ah(async (req, res) => res.json(await ops.listRentals(req.ctx, req.query))));
  r.get('/rentals/:id', read, ah(async (req, res) => res.json(await ops.getRental(req.ctx, req.params.id))));
  r.post('/rentals', ctW, ah(async (req, res) => res.status(201).json(await ops.createRental(req.ctx, req.body || {}))));
  r.put('/rentals/:id', ctW, ah(async (req, res) => res.json(await ops.updateRental(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/sign', ctW, ah(async (req, res) => res.json(await ops.signRentalDemo(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/addendums', ctW, ah(async (req, res) => res.json(await ops.createAddendum(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/stage', opsW, ah(async (req, res) => res.json(await ops.moveFunnelStage(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/deliver', opsW, ah(async (req, res) => res.json(await ops.deliverRental(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/return', opsW, ah(async (req, res) => res.json(await ops.returnRental(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/confirm-charges', finW, ah(async (req, res) => res.json(await ops.confirmReturnCharges(req.ctx, req.params.id))));
  r.post('/rentals/:id/deposit/receive', finW, ah(async (req, res) => res.json(await ops.receiveRentalDeposit(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/deposit/refund', finW, ah(async (req, res) => res.json(await ops.refundRentalDeposit(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/deposit/apply', finW, ah(async (req, res) => res.json(await ops.applyRentalDeposit(req.ctx, req.params.id, req.body || {}))));
  r.post('/rentals/:id/deposit/cancel', finW, ah(async (req, res) => res.json(await ops.cancelRentalDeposit(req.ctx, req.params.id, req.body || {}))));
  r.get('/rentals/:id/inspections/compare', read, ah(async (req, res) => res.json(await ops.compareRentalInspections(req.ctx, req.params.id))));

  // Vistorias digitais
  r.get('/inspections', read, ah(async (req, res) => res.json(await ops.listInspections(req.ctx, req.query))));
  r.post('/inspections', opsW, ah(async (req, res) => res.status(201).json(await ops.createInspection(req.ctx, req.body || {}))));

  // Oficina & Manutenção preventiva & Custo do veículo parado
  r.get('/maintenance/plans', read, ah(async (req, res) => res.json(await maint.listMaintenancePlans(req.ctx, req.query))));
  r.post('/maintenance/plans', wsW, ah(async (req, res) => res.status(201).json(await maint.createMaintenancePlan(req.ctx, req.body || {}))));
  r.put('/maintenance/plans/:id', wsW, ah(async (req, res) => res.json(await maint.updateMaintenancePlan(req.ctx, req.params.id, req.body || {}))));
  r.delete('/maintenance/plans/:id', wsW, ah(async (req, res) => res.json(await maint.removeMaintenancePlan(req.ctx, req.params.id))));
  r.get('/maintenance/due', read, ah(async (req, res) => res.json(await maint.getMaintenanceDue(req.ctx, req.query))));
  r.get('/maintenance/downtime', read, ah(async (req, res) => res.json(await maint.getDowntimeAnalytics(req.ctx))));

  r.get('/work-orders', read, ah(async (req, res) => res.json(await maint.listWorkOrders(req.ctx, req.query))));
  r.post('/work-orders', wsW, ah(async (req, res) => res.status(201).json(await maint.createWorkOrder(req.ctx, req.body || {}))));
  r.put('/work-orders/:id', wsW, ah(async (req, res) => res.json(await maint.updateWorkOrder(req.ctx, req.params.id, req.body || {}))));
  r.post('/work-orders/:id/quotes', wsW, ah(async (req, res) => res.json(await maint.addWorkOrderQuote(req.ctx, req.params.id, req.body || {}))));
  r.post('/work-orders/:id/quotes/:quoteIdx/decide', wsW, ah(async (req, res) => res.json(await maint.decideWorkOrderQuote(req.ctx, req.params.id, req.params.quoteIdx, req.body || {}))));
  r.post('/work-orders/:id/stage', wsW, ah(async (req, res) => res.json(await maint.advanceWorkOrder(req.ctx, req.params.id, req.body || {}))));

  // Pneus, Documentos, Multas & Sinistros
  r.get('/tires', read, ah(async (req, res) => res.json(await maint.listTires(req.ctx, req.query))));
  r.post('/tires', wsW, ah(async (req, res) => res.status(201).json(await maint.createTire(req.ctx, req.body || {}))));
  r.post('/tires/:id/move', wsW, ah(async (req, res) => res.json(await maint.moveTire(req.ctx, req.params.id, req.body || {}))));

  r.get('/documents', read, ah(async (req, res) => res.json(await maint.listDocuments(req.ctx, req.query))));
  r.post('/documents', fleetW, ah(async (req, res) => res.status(201).json(await maint.createDocument(req.ctx, req.body || {}))));
  r.post('/documents/:id/pay', finW, ah(async (req, res) => res.json(await maint.payDocument(req.ctx, req.params.id))));

  r.get('/fines', read, ah(async (req, res) => res.json(await maint.listFines(req.ctx, req.query))));
  r.post('/fines', fineW, ah(async (req, res) => res.status(201).json(await maint.createFine(req.ctx, req.body || {}))));
  r.post('/fines/:id/stage', fineW, ah(async (req, res) => res.json(await maint.advanceFine(req.ctx, req.params.id, req.body || {}))));

  r.get('/claims', read, ah(async (req, res) => res.json(await maint.listClaims(req.ctx, req.query))));
  r.post('/claims', opsW, ah(async (req, res) => res.status(201).json(await maint.createClaim(req.ctx, req.body || {}))));
  r.put('/claims/:id', opsW, ah(async (req, res) => res.json(await maint.updateClaim(req.ctx, req.params.id, req.body || {}))));
  r.post('/claims/:id/post-finance', finW, ah(async (req, res) => res.json(await maint.postClaimFinance(req.ctx, req.params.id))));

  // Financeiro da Frota & Rentabilidade
  r.get('/finance', read, ah(async (req, res) => res.json(await analytics.getFleetFinance(req.ctx, req.query))));
  r.post('/finance/transactions/:id/pay-demo', finW, ah(async (req, res) => res.json(await analytics.payTransactionDemo(req.ctx, req.params.id, req.body || {}))));
  r.post('/finance/consolidate-corporate', finW, ah(async (req, res) => res.status(201).json(await analytics.consolidateCorporateBilling(req.ctx, req.body || {}))));
  r.get('/profitability', read, ah(async (req, res) => res.json(await analytics.getProfitability(req.ctx, req.query))));

  // Automações, Caixa de saída demonstrativa & Integrações
  r.get('/automations', read, ah(async (req, res) => res.json(await eco.listAutomations(req.ctx))));
  r.put('/automations/:evento', cfgW, ah(async (req, res) => res.json(await eco.updateAutomation(req.ctx, req.params.evento, req.body || {}))));
  r.post('/automations/:evento/test', opsW, ah(async (req, res) => res.json(await eco.triggerAutomationDemo(req.ctx, req.params.evento, req.body || {}))));
  r.get('/outbox', read, ah(async (req, res) => res.json(await eco.listOutbox(req.ctx, req.query))));

  r.get('/integrations', read, ah(async (req, res) => res.json(await eco.listIntegrations(req.ctx))));
  r.put('/integrations/:provedor', cfgW, ah(async (req, res) => res.json(await eco.saveIntegration(req.ctx, req.params.provedor, req.body || {}))));
  r.post('/integrations/:provedor/sync-demo', cfgW, ah(async (req, res) => res.json(await eco.runDemoIntegrationSync(req.ctx, req.params.provedor, req.body || {}))));
  r.get('/integrations/logs', read, ah(async (req, res) => res.json(await eco.listIntegrationLogs(req.ctx, req.query))));

  // Solicitações vindas do Portal do Cliente
  r.get('/client-requests', read, ah(async (req, res) => {
    const prisma = require('../db');
    res.json(await prisma.rentClientRequest.findMany({
      where: { company_id: req.ctx.companyId },
      include: { client: { select: { id: true, nome: true } }, rental: { select: { id: true, codigo: true } } },
      orderBy: { created_date: 'desc' },
    }));
  }));

  return r;
}

function createRentPortalRouter() {
  const p = express.Router();
  const requirePortalSession = ah(async (req, res, next) => {
    req.portalClient = await eco.verifyPortalSession(req.params.token, req.headers.authorization);
    next();
  });

  // Metadados públicos mínimos (não expõe dados pessoais, contratos ou faturas)
  p.get('/:token/info', ah(async (req, res) => res.json(await eco.getPortalInfo(req.params.token))));
  // Autenticação por CPF/CNPJ ou e-mail do titular -> JWT com expiração 4h
  p.post('/:token/auth', ah(async (req, res) => res.json(await eco.authenticatePortal(req.params.token, req.body || {}))));

  // Rotas autenticadas pela sessão JWT do portal
  p.get('/:token', requirePortalSession, ah(async (req, res) => res.json(await eco.getPortalDataForClient(req.portalClient))));
  p.post('/:token/requests', requirePortalSession, ah(async (req, res) => res.status(201).json(await eco.createPortalRequestForClient(req.portalClient, req.body || {}))));
  p.get('/:token/contracts/:rentalId/document', requirePortalSession, ah(async (req, res) => res.json(await eco.getPortalContractDocument(req.portalClient, req.params.rentalId))));
  p.get('/:token/inspections/:inspectionId/document', requirePortalSession, ah(async (req, res) => res.json(await eco.getPortalInspectionDocument(req.portalClient, req.params.inspectionId))));
  return p;
}

module.exports = { createRentRouter, createRentPortalRouter };
