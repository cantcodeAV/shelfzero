import React, { useState } from 'react';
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
import { AiAdvisorPage } from './pages/AiAdvisorPage';
import { AggregatorPage } from './pages/AggregatorPage';
import { CollectivesPage } from './pages/CollectivesPage';
import { CommandCenter } from './pages/CommandCenter';
import { DecisionsPage } from './pages/DecisionsPage';
import { DigitalTwinPage } from './pages/DigitalTwinPage';
import { DispatchPage } from './pages/DispatchPage';
import { FarmerHomePage } from './pages/FarmerHomePage';
import { FarmerLitePage } from './pages/FarmerLitePage';
import { FarmerLoginPage } from './pages/FarmerLoginPage';
import { LotIntelligencePage } from './pages/LotIntelligencePage';
import { MarketMatchingPage } from './pages/MarketMatchingPage';
import { NotificationsGovernancePage } from './pages/NotificationsGovernancePage';
import { OperationalAnalyticsPage } from './pages/OperationalAnalyticsPage';
import { AggregatorListingsPage } from './pages/provider/AggregatorListingsPage';
import { AggregatorStockPage } from './pages/provider/AggregatorStockPage';
import { BuyerPortalPage } from './pages/provider/BuyerPortalPage';
import { StorageBookingsPage } from './pages/provider/StorageBookingsPage';
import { StorageDetailsPage } from './pages/provider/StorageDetailsPage';
import { TransporterBookingsPage } from './pages/provider/TransporterBookingsPage';
import { TransporterTripsPage } from './pages/provider/TransporterTripsPage';
import { PublicVerifyPage } from './pages/PublicVerifyPage';
import { PublicHomePage } from './pages/PublicHomePage';
import { getRoleHomeRoute } from './components/auth/DemoExplorerPanel';
import { QrPassportPage } from './pages/QrPassportPage';
import { RescueNetworkPage } from './pages/RescueNetworkPage';
import { SimulatorSandboxPage } from './pages/SimulatorSandboxPage';
import { StoragePage } from './pages/StoragePage';
import { TransportPage } from './pages/TransportPage';
import { VerifyPage } from './pages/VerifyPage';
import { WeatherIntelligencePage } from './pages/WeatherIntelligencePage';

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
  if (isPublicVerifyRoute) {
    return (
      <div data-theme="light" className="min-h-screen bg-bg text-ink">
        <Routes>
          <Route path="/public/verify" element={<PublicVerifyPage />} />
          <Route path="/public/verify/:lotId" element={<PublicVerifyPage />} />
        </Routes>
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
      data-theme={productRole === 'operator' ? 'dark' : 'light'}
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
          <Routes>
            <Route path="/" element={<PublicHomePage />} />
            <Route path="/farmer" element={isFarmerMode ? <FarmerHomePage /> : <FarmerLitePage />} />
            <Route path="/aggregator" element={<AggregatorPage />} />
            <Route path="/agg/listings" element={<AggregatorListingsPage />} />
            <Route path="/agg/stock" element={<AggregatorStockPage />} />
            <Route path="/buyer" element={<BuyerPortalPage />} />
            <Route path="/store/details" element={<StorageDetailsPage />} />
            <Route path="/store/bookings" element={<StorageBookingsPage />} />
            <Route path="/transport" element={<TransportPage />} />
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
