import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SiteLanguageProvider } from './components/common/GlobalLanguageTranslator';
import { RescueCascadeModal } from './components/dispatch/RescueCascadeModal';
import { AssumptionsModal } from './components/judge/AssumptionsModal';
import { CrisisSimulatorBar } from './components/judge/CrisisSimulatorBar';
import { DemoFooterBar } from './components/judge/DemoFooterBar';
import { FarmerSidebar } from './components/layout/FarmerSidebar';
import { ProviderSidebar } from './components/layout/ProviderSidebar';
import { LotDigitalTwinDrawer } from './components/twin/LotDigitalTwinDrawer';
import { ShelfZeroProvider, useShelfZeroContext } from './context/ShelfZeroContext';
import { getRoleHomeRoute } from './components/auth/DemoExplorerPanel';
import { PublicHomePage } from './pages/PublicHomePage';
import { FarmerLoginPage } from './pages/FarmerLoginPage';

// Lazy-loaded workspaces so public landing & initial auth paint stay ultra-fast
const AiAdvisorPage = lazy(() => import('./pages/AiAdvisorPage').then((m) => ({ default: m.AiAdvisorPage })));
const AggregatorPage = lazy(() => import('./pages/AggregatorPage').then((m) => ({ default: m.AggregatorPage })));
const CollectivesPage = lazy(() => import('./pages/CollectivesPage').then((m) => ({ default: m.CollectivesPage })));
const CommandCenter = lazy(() => import('./pages/CommandCenter').then((m) => ({ default: m.CommandCenter })));
const DecisionsPage = lazy(() => import('./pages/DecisionsPage').then((m) => ({ default: m.DecisionsPage })));
const DigitalTwinPage = lazy(() => import('./pages/DigitalTwinPage').then((m) => ({ default: m.DigitalTwinPage })));
const DispatchPage = lazy(() => import('./pages/DispatchPage').then((m) => ({ default: m.DispatchPage })));
const FarmerHomePage = lazy(() => import('./pages/FarmerHomePage').then((m) => ({ default: m.FarmerHomePage })));
const FarmerLitePage = lazy(() => import('./pages/FarmerLitePage').then((m) => ({ default: m.FarmerLitePage })));
const LotIntelligencePage = lazy(() => import('./pages/LotIntelligencePage').then((m) => ({ default: m.LotIntelligencePage })));
const MarketMatchingPage = lazy(() => import('./pages/MarketMatchingPage').then((m) => ({ default: m.MarketMatchingPage })));
const NotificationsGovernancePage = lazy(() => import('./pages/NotificationsGovernancePage').then((m) => ({ default: m.NotificationsGovernancePage })));
const OperationalAnalyticsPage = lazy(() => import('./pages/OperationalAnalyticsPage').then((m) => ({ default: m.OperationalAnalyticsPage })));
const AggregatorListingsPage = lazy(() => import('./pages/provider/AggregatorListingsPage').then((m) => ({ default: m.AggregatorListingsPage })));
const AggregatorStockPage = lazy(() => import('./pages/provider/AggregatorStockPage').then((m) => ({ default: m.AggregatorStockPage })));
const BuyerPortalPage = lazy(() => import('./pages/provider/BuyerPortalPage').then((m) => ({ default: m.BuyerPortalPage })));
const StorageBookingsPage = lazy(() => import('./pages/provider/StorageBookingsPage').then((m) => ({ default: m.StorageBookingsPage })));
const StorageDetailsPage = lazy(() => import('./pages/provider/StorageDetailsPage').then((m) => ({ default: m.StorageDetailsPage })));
const TransporterBookingsPage = lazy(() => import('./pages/provider/TransporterBookingsPage').then((m) => ({ default: m.TransporterBookingsPage })));
const TransporterTripsPage = lazy(() => import('./pages/provider/TransporterTripsPage').then((m) => ({ default: m.TransporterTripsPage })));
const PublicVerifyPage = lazy(() => import('./pages/PublicVerifyPage').then((m) => ({ default: m.PublicVerifyPage })));
const QrPassportPage = lazy(() => import('./pages/QrPassportPage').then((m) => ({ default: m.QrPassportPage })));
const RescueNetworkPage = lazy(() => import('./pages/RescueNetworkPage').then((m) => ({ default: m.RescueNetworkPage })));
const SellTogetherPage = lazy(() => import('./pages/SellTogetherPage').then((m) => ({ default: m.SellTogetherPage })));
const SimulatorSandboxPage = lazy(() => import('./pages/SimulatorSandboxPage').then((m) => ({ default: m.SimulatorSandboxPage })));
const StoragePage = lazy(() => import('./pages/StoragePage').then((m) => ({ default: m.StoragePage })));
const TransportPage = lazy(() => import('./pages/TransportPage').then((m) => ({ default: m.TransportPage })));
const VerifyPage = lazy(() => import('./pages/VerifyPage').then((m) => ({ default: m.VerifyPage })));
const WeatherIntelligencePage = lazy(() => import('./pages/WeatherIntelligencePage').then((m) => ({ default: m.WeatherIntelligencePage })));

const RouteFallback: React.FC = () => (
  <div className="w-full space-y-4 p-6">
    <div className="skeleton-bar h-8 w-56" />
    <div className="skeleton-bar h-4 w-80" />
    <div className="skeleton-bar h-48 w-full" />
  </div>
);

const ShelfZeroShell: React.FC = () => {
  const location = useLocation();
  const { error, productRole, loginModalOpen, authChecking, authConfig, authSession } =
    useShelfZeroContext();
  const isFarmerMode = productRole === 'farmer';
  const isProviderMode =
    productRole === 'aggregator' ||
    productRole === 'buyer' ||
    productRole === 'storage' ||
    productRole === 'transport';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isPublicVerifyRoute = location.pathname.startsWith('/public/verify');
  const isAuthShellActive =
    !isPublicVerifyRoute &&
    location.pathname !== '/' &&
    location.pathname !== '/login' &&
    !authChecking &&
    !loginModalOpen &&
    Boolean(authConfig?.demo_mode_enabled || authSession);
  const activeTheme: 'light' | 'dark' =
    isAuthShellActive && productRole === 'operator' ? 'dark' : 'light';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', activeTheme);
  }, [activeTheme]);

  if (isPublicVerifyRoute) {
    return (
      <div data-theme="light" className="min-h-screen bg-bg text-ink">
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/public/verify" element={<PublicVerifyPage />} />
            <Route path="/public/verify/:lotId" element={<PublicVerifyPage />} />
          </Routes>
        </Suspense>
      </div>
    );
  }

  if (location.pathname === '/') {
    return (
      <div data-theme="light" className="min-h-screen bg-bg text-ink">
        <PublicHomePage />
      </div>
    );
  }

  if (location.pathname === '/login') {
    return (
      <div data-theme="light" className="min-h-screen bg-bg text-ink">
        <FarmerLoginPage />
      </div>
    );
  }

  if (authChecking) {
    return (
      <div data-theme="light" className="flex min-h-screen items-center justify-center bg-bg text-ink">
        <div className="rounded-lg border border-border bg-surface px-6 py-4 text-sm font-semibold text-moss shadow-sm">
          ShelfZero...
        </div>
      </div>
    );
  }

  if (loginModalOpen || (!authConfig?.demo_mode_enabled && !authSession)) {
    return (
      <div data-theme="light" className="min-h-screen bg-bg text-ink">
        <FarmerLoginPage />
      </div>
    );
  }

  return (
    <div
      data-theme={activeTheme}
      className="flex min-h-screen flex-col bg-bg text-ink transition-colors duration-200"
    >
      {/* Persistent Top Bar */}
      <CrisisSimulatorBar
        onToggleMobileMenu={
          isFarmerMode || isProviderMode ? () => setMobileMenuOpen((v) => !v) : undefined
        }
      />

      {error && (
        <div
          role="status"
          className="border-b border-ochre bg-ochre-tint px-4 py-2.5 text-center text-base font-medium text-ink"
        >
          Connection notice: retrying automatically...
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex flex-1">
        {isFarmerMode && (
          <FarmerSidebar
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />
        )}
        {isProviderMode && (
          <ProviderSidebar
            mobileOpen={mobileMenuOpen}
            onCloseMobile={() => setMobileMenuOpen(false)}
          />
        )}
        <main key={`${productRole}-${location.pathname}`} className={`sz-animate-enter min-w-0 flex-1 overflow-x-hidden ${isFarmerMode ? 'pb-24 lg:pb-12' : 'pb-12'}`}>
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<PublicHomePage />} />
            <Route path="/farmer" element={isFarmerMode ? <FarmerHomePage /> : <FarmerLitePage />} />
            <Route path="/aggregator" element={<AggregatorPage />} />
            <Route path="/agg/listings" element={<AggregatorListingsPage />} />
            <Route path="/agg/stock" element={<AggregatorStockPage />} />
            <Route path="/buyer" element={<BuyerPortalPage />} />
            <Route path="/store/details" element={<StorageDetailsPage />} />
            <Route path="/store/bookings" element={<StorageBookingsPage />} />
            <Route path="/transport" element={isFarmerMode ? <Navigate to="/dispatch" replace /> : <TransportPage />} />
            <Route path="/transport/trips" element={<TransporterTripsPage />} />
            <Route path="/transport/bookings" element={<TransporterBookingsPage />} />
            <Route path="/command" element={<CommandCenter />} />
            <Route path="/decisions" element={<DecisionsPage />} />
            <Route path="/storage" element={<StoragePage />} />
            <Route path="/dispatch" element={<DispatchPage />} />
            <Route path="/impact" element={<VerifyPage />} />
            <Route path="/verify" element={<VerifyPage />} />
            <Route path="/passport" element={<QrPassportPage />} />
            <Route path="/passport/:lotId" element={<QrPassportPage />} />
            <Route path="/intelligence" element={<LotIntelligencePage />} />
            <Route path="/intelligence/:lotId" element={<LotIntelligencePage />} />
            <Route path="/matching" element={<MarketMatchingPage />} />
            <Route path="/collectives" element={<CollectivesPage />} />
            <Route path="/together" element={<SellTogetherPage />} />
            <Route path="/rescue" element={<RescueNetworkPage />} />
            <Route path="/twin" element={<DigitalTwinPage />} />
            <Route path="/weather" element={<WeatherIntelligencePage />} />
            <Route path="/notifications" element={<NotificationsGovernancePage />} />
            <Route path="/simulator" element={<SimulatorSandboxPage />} />
            <Route path="/analytics" element={<OperationalAnalyticsPage />} />
            <Route path="/advisor" element={<AiAdvisorPage />} />
            <Route path="/public/verify" element={<PublicVerifyPage />} />
            <Route path="/public/verify/:lotId" element={<PublicVerifyPage />} />
            <Route path="*" element={<Navigate to={authSession ? getRoleHomeRoute(productRole) : '/'} replace />} />
          </Routes>
          </Suspense>
        </main>
      </div>

      {/* Subtle Footer with Demo Simulator */}
      <DemoFooterBar />

      {/* Global Interactive Overlays (No Page Reload) */}
      <LotDigitalTwinDrawer />
      <RescueCascadeModal />
      <AssumptionsModal />
    </div>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <ShelfZeroProvider>
      <SiteLanguageProvider>
        <ShelfZeroShell />
      </SiteLanguageProvider>
    </ShelfZeroProvider>
  </BrowserRouter>
);

export default App;
