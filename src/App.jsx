import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig, PUBLIC_PAGES } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate, useLocation } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

// Route guard component
const ProtectedRoute = ({ children, pageName }) => {
  const { isAuthenticated, isLoadingAuth, isLoadingPublicSettings } = useAuth();
  const isPublic = PUBLIC_PAGES.includes(pageName);

  if (isPublic) return children;

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-gradient-to-br from-slate-50 via-white to-emerald-50">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center mx-auto shadow-2xl shadow-emerald-500/30 mb-4">
            <span className="text-white font-black text-2xl">F</span>
          </div>
          <div className="w-8 h-8 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mt-4"></div>
          <p className="text-slate-500 text-sm mt-4">Carregando Freedom...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/Login" replace />;
  }

  return children;
};

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();
  const location = useLocation();
  const currentPath = location.pathname.replace('/', '') || mainPageKey;
  const isPublicPage = PUBLIC_PAGES.includes(currentPath);

  // For public pages, don't check auth
  if (isPublicPage) {
    return (
      <Routes>
        <Route path="/" element={
          <LayoutWrapper currentPageName={mainPageKey}>
            <MainPage />
          </LayoutWrapper>
        } />
        {Object.entries(Pages).map(([path, Page]) => (
          <Route
            key={path}
            path={`/${path}`}
            element={
              <LayoutWrapper currentPageName={path}>
                <Page />
              </LayoutWrapper>
            }
          />
        ))}
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    );
  }

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-gradient-to-br from-slate-50 via-white to-emerald-50">
        <div className="text-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center mx-auto shadow-2xl shadow-emerald-500/30 mb-4">
            <span className="text-white font-black text-2xl">F</span>
          </div>
          <div className="w-8 h-8 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin mx-auto mt-4"></div>
          <p className="text-slate-500 text-sm mt-4">Carregando Freedom...</p>
        </div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to our custom login page instead of Base44's
      return <Navigate to="/Login" replace />;
    }
  }

  // Render the main app
  return (
    <Routes>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            PUBLIC_PAGES.includes(path) ? (
              <LayoutWrapper currentPageName={path}>
                <Page />
              </LayoutWrapper>
            ) : (
              <ProtectedRoute pageName={path}>
                <LayoutWrapper currentPageName={path}>
                  <Page />
                </LayoutWrapper>
              </ProtectedRoute>
            )
          }
        />
      ))}
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};


import React, { Suspense, lazy } from 'react';
import { ThemeProvider } from 'next-themes';
import GtmInjector from '@/components/GtmInjector';
import AIAssistant from '@/components/AIAssistant';

// Módulo Freedom Empresas (carregado sob demanda)
const BizApp = lazy(() => import('@/business/BizApp'));
const PublicProposal = lazy(() => import('@/business/pages/PublicProposal'));
const RentClientPortal = lazy(() => import('@/business/rent/pages/ClientPortal'));
const isBizPath = (p) => p.toLowerCase().startsWith('/empresas') || p.startsWith('/proposta/') || p.startsWith('/portal-locacao/');

const RouteFallback = () => <div className="min-h-screen" />;

function RootRoutes() {
  const location = useLocation();
  if (location.pathname.startsWith('/portal-locacao/')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes><Route path="/portal-locacao/:token" element={<RentClientPortal />} /></Routes>
      </Suspense>
    );
  }
  if (location.pathname.startsWith('/proposta/')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes><Route path="/proposta/:token" element={<PublicProposal />} /></Routes>
      </Suspense>
    );
  }
  if (location.pathname.toLowerCase().startsWith('/empresas')) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/empresas/*" element={<ProtectedRoute pageName="Empresas"><BizApp /></ProtectedRoute>} />
          <Route path="/Empresas/*" element={<Navigate to="/empresas" replace />} />
        </Routes>
      </Suspense>
    );
  }
  return <AuthenticatedApp />;
}

// O assistente de vendas não aparece no módulo Empresas nem nas propostas públicas
function AssistantGate() {
  const location = useLocation();
  return isBizPath(location.pathname) ? null : <AIAssistant />;
}

function App() {

  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
      <AuthProvider>
        <QueryClientProvider client={queryClientInstance}>
          <Router>
            <GtmInjector />
            <AssistantGate />
            <NavigationTracker />
            <RootRoutes />
          </Router>
          <Toaster />
        </QueryClientProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
