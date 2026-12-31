import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import './biz.css';
import { BizProvider, useBiz } from './BizContext';
import BizLayout from './BizLayout';
import Onboarding from './pages/Onboarding';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Registry, { CLIENTS, SUPPLIERS } from './pages/Registry';
import Products from './pages/Products';
import { ProposalList, ProposalEditor } from './pages/Proposals';
import { ContractList, ContractDetail } from './pages/Contracts';
import Reports from './pages/Reports';
import Team from './pages/Team';
import CashGoals from './pages/CashGoals';
import CfoAdvisor from './pages/CfoAdvisor';
import Settings from './pages/Settings';
import { Loading, ErrorBox, Panel, Button } from './components/ui';

// Módulo Freedom Rent (carregado sob demanda)
const RentDashboard = lazy(() => import('./rent/pages/RentDashboard'));
const Fleet = lazy(() => import('./rent/pages/Fleet'));
const AvailabilityPage = lazy(() => import('./rent/pages/AvailabilityReservations').then((m) => ({ default: m.AvailabilityPage })));
const ReservationsPage = lazy(() => import('./rent/pages/AvailabilityReservations').then((m) => ({ default: m.ReservationsPage })));
const RentalsFunnel = lazy(() => import('./rent/pages/RentalsFunnel'));
const RentContracts = lazy(() => import('./rent/pages/RentContracts'));
const DeliveriesPage = lazy(() => import('./rent/pages/DeliveriesInspections').then((m) => ({ default: m.DeliveriesPage })));
const InspectionsPage = lazy(() => import('./rent/pages/DeliveriesInspections').then((m) => ({ default: m.InspectionsPage })));
const RentClients = lazy(() => import('./rent/pages/RentClients'));
const WorkshopPage = lazy(() => import('./rent/pages/WorkshopMaintenance').then((m) => ({ default: m.WorkshopPage })));
const MaintenancePage = lazy(() => import('./rent/pages/WorkshopMaintenance').then((m) => ({ default: m.MaintenancePage })));
const TiresPage = lazy(() => import('./rent/pages/TiresDocsFinesClaims').then((m) => ({ default: m.TiresPage })));
const DocumentsPage = lazy(() => import('./rent/pages/TiresDocsFinesClaims').then((m) => ({ default: m.DocumentsPage })));
const FinesPage = lazy(() => import('./rent/pages/TiresDocsFinesClaims').then((m) => ({ default: m.FinesPage })));
const ClaimsPage = lazy(() => import('./rent/pages/TiresDocsFinesClaims').then((m) => ({ default: m.ClaimsPage })));
const FleetFinancePage = lazy(() => import('./rent/pages/FleetFinanceProfitability').then((m) => ({ default: m.FleetFinancePage })));
const ProfitabilityPage = lazy(() => import('./rent/pages/FleetFinanceProfitability').then((m) => ({ default: m.ProfitabilityPage })));
const DemobilizationPage = lazy(() => import('./rent/pages/FleetFinanceProfitability').then((m) => ({ default: m.DemobilizationPage })));
const RentReportsAiPage = lazy(() => import('./rent/pages/FleetFinanceProfitability').then((m) => ({ default: m.RentReportsAiPage })));
const RentSettings = lazy(() => import('./rent/pages/RentSettings'));

function ModuleGuard({ moduleCode, children }) {
  const { hasModule, company } = useBiz();
  if (!hasModule(moduleCode)) {
    return (
      <Panel title="Módulo não ativado nesta empresa">
        <div className="py-8 text-center space-y-3 max-w-md mx-auto">
          <Lock className="w-10 h-10 mx-auto text-[var(--muted)]" />
          <p className="text-sm text-[var(--ink-2)]">
            O módulo <b>Gestão de Locadoras de Veículos (Freedom Rent)</b> está desativado para <b>{company?.nome_fantasia || company?.razao_social}</b>.
          </p>
          <p className="text-xs text-[var(--muted)]">
            Os dados existentes permanecem preservados. Um administrador pode ativá-lo na seção Módulos Contratados em Configurações.
          </p>
          <Link to="/empresas/configuracoes?aba=modulos">
            <Button>Gerenciar Módulos Contratados</Button>
          </Link>
        </div>
      </Panel>
    );
  }
  return <Suspense fallback={<Loading label="Carregando módulo Freedom Rent…" />}>{children}</Suspense>;
}

function Shell() {
  const { companies, loading, error, can, papel } = useBiz();
  if (loading) return <div className="biz min-h-screen"><Loading label="Carregando empresas…" /></div>;
  if (error) return <div className="biz min-h-screen p-8"><ErrorBox error={error} /></div>;
  if (!companies.length) return <Onboarding first />;
  if (papel === 'COLABORADOR') {
    return (
      <BizLayout>
        <Routes>
          <Route path="receber" element={<Transactions tipo="RECEITA" key="r" />} />
          <Route path="pagar" element={<Transactions tipo="DESPESA" key="p" />} />
          <Route path="*" element={<Navigate to="/empresas/pagar" replace />} />
        </Routes>
      </BizLayout>
    );
  }
  return (
    <Routes>
      <Route path="nova" element={<Onboarding />} />
      <Route path="*" element={
        <BizLayout>
          <Routes>
            <Route index element={can('relatorios:read') ? <Dashboard /> : <Navigate to="propostas" replace />} />
            <Route path="receber" element={<Transactions tipo="RECEITA" key="r" />} />
            <Route path="pagar" element={<Transactions tipo="DESPESA" key="p" />} />
            <Route path="reservas" element={<CashGoals />} />
            <Route path="clientes" element={<Registry config={CLIENTS} key="c" />} />
            <Route path="fornecedores" element={<Registry config={SUPPLIERS} key="f" />} />
            <Route path="produtos" element={<Products />} />
            <Route path="propostas" element={<ProposalList />} />
            <Route path="propostas/:id" element={<ProposalEditor />} />
            <Route path="contratos" element={<ContractList />} />
            <Route path="contratos/:id" element={<ContractDetail />} />
            <Route path="relatorios" element={<Reports />} />
            <Route path="consultor-ia" element={can('relatorios:read') ? <CfoAdvisor /> : <Navigate to="/empresas" replace />} />
            <Route path="equipe" element={<Team />} />
            <Route path="configuracoes" element={<Settings />} />

            {/* Submenus Freedom Rent (protegidos por ModuleGuard) */}
            <Route path="locadora" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentDashboard /></ModuleGuard>} />
            <Route path="locadora/frota" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><Fleet /></ModuleGuard>} />
            <Route path="locadora/disponibilidade" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><AvailabilityPage /></ModuleGuard>} />
            <Route path="locadora/reservas" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><ReservationsPage /></ModuleGuard>} />
            <Route path="locadora/locacoes" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentalsFunnel /></ModuleGuard>} />
            <Route path="locadora/contratos" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentContracts /></ModuleGuard>} />
            <Route path="locadora/entregas" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><DeliveriesPage /></ModuleGuard>} />
            <Route path="locadora/clientes" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentClients /></ModuleGuard>} />
            <Route path="locadora/vistorias" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><InspectionsPage /></ModuleGuard>} />
            <Route path="locadora/oficina" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><WorkshopPage /></ModuleGuard>} />
            <Route path="locadora/manutencoes" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><MaintenancePage /></ModuleGuard>} />
            <Route path="locadora/pneus" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><TiresPage /></ModuleGuard>} />
            <Route path="locadora/documentacao" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><DocumentsPage /></ModuleGuard>} />
            <Route path="locadora/multas" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><FinesPage /></ModuleGuard>} />
            <Route path="locadora/sinistros" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><ClaimsPage /></ModuleGuard>} />
            <Route path="locadora/financeiro" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><FleetFinancePage /></ModuleGuard>} />
            <Route path="locadora/rentabilidade" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><ProfitabilityPage /></ModuleGuard>} />
            <Route path="locadora/desmobilizacao" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><DemobilizationPage /></ModuleGuard>} />
            <Route path="locadora/relatorios" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentReportsAiPage /></ModuleGuard>} />
            <Route path="locadora/configuracoes" element={<ModuleGuard moduleCode="LOCADORA_VEICULOS"><RentSettings /></ModuleGuard>} />

            <Route path="*" element={<Navigate to="/empresas" replace />} />
          </Routes>
        </BizLayout>
      } />
    </Routes>
  );
}

export default function BizApp() {
  return <BizProvider><Shell /></BizProvider>;
}
