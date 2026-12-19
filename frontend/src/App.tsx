import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SiteLanguageProvider } from './components/common/GlobalLanguageTranslator';
import { RescueCascadeModal } from './components/dispatch/RescueCascadeModal';
import { AssumptionsModal } from './components/judge/AssumptionsModal';
import { HelpDrawer } from './components/help/HelpDrawer';
import { LeafMark } from './components/layout/Brand';
import { BottomNav, SideNav } from './components/layout/SideNav';
import { TopBar } from './components/layout/TopBar';
import { ROLE_NAV } from './components/layout/nav';
import { Icon } from './components/ui/Icon';
import { LotDigitalTwinDrawer } from './components/twin/LotDigitalTwinDrawer';
import { ShelfZeroProvider, useShelfZeroContext } from './context/ShelfZeroContext';
import { l3, useWords } from './lib/words';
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
const HomePage = lazy(() => import('./pages/farmer/HomePage').then((m) => ({ default: m.HomePage })));
const AddHarvestPage = lazy(() => import('./pages/farmer/AddHarvestPage').then((m) => ({ default: m.AddHarvestPage })));
const CropPage = lazy(() => import('./pages/farmer/CropPage').then((m) => ({ default: m.CropPage })));
const MoneyPage = lazy(() => import('./pages/farmer/MoneyPage').then((m) => ({ default: m.MoneyPage })));
const RecordPage = lazy(() => import('./pages/farmer/RecordPage').then((m) => ({ default: m.RecordPage })));
const SavePage = lazy(() => import('./pages/farmer/SavePage').then((m) => ({ default: m.SavePage })));
const HealthPage = lazy(() => import('./pages/farmer/HealthPage').then((m) => ({ default: m.HealthPage })));
const WeatherPage = lazy(() => import('./pages/farmer/WeatherPage').then((m) => ({ default: m.WeatherPage })));
const MessagesPage = lazy(() => import('./pages/farmer/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const WaitPage = lazy(() => import('./pages/farmer/WaitPage').then((m) => ({ default: m.WaitPage })));
const AskPage = lazy(() => import('./pages/farmer/AskPage').then((m) => ({ default: m.AskPage })));
const GroupsPage = lazy(() => import('./pages/farmer/GroupsPage').then((m) => ({ default: m.GroupsPage })));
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
const ServicesPage = lazy(() => import('./pages/ServicesPage').then((m) => ({ default: m.ServicesPage })));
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
  /** Farmers get the simple page. Every full page stays one link away (?full=1). */
  const simple = isFarmerMode && new URLSearchParams(location.search).get('full') !== '1';
  const { w } = useWords();
  const [helpOpen, setHelpOpen] = useState(false);
  const [darkScreen, setDarkScreen] = useState(() => window.localStorage.getItem('shelfzero_dark_screen') === '1');
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const toggleDarkScreen = () => {
    window.localStorage.setItem('shelfzero_dark_screen', darkScreen ? '0' : '1');
    setDarkScreen(!darkScreen);
  };

  const isPublicVerifyRoute = location.pathname.startsWith('/public/verify');
  const isAuthShellActive =
    !isPublicVerifyRoute &&
    location.pathname !== '/' &&
    location.pathname !== '/login' &&
    !authChecking &&
    !loginModalOpen &&
    Boolean(authConfig?.demo_mode_enabled || authSession);
  const activeTheme: 'light' | 'dark' =
    isAuthShellActive && productRole === 'operator' && darkScreen ? 'dark' : 'light';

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
        <LeafMark className="h-12 w-12 animate-pulse" />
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
      <TopBar
        onOpenHelp={() => setHelpOpen(true)}
        darkScreen={darkScreen}
        onToggleDarkScreen={productRole === 'operator' ? toggleDarkScreen : undefined}
      />

      {error && (
        <div role="status" className="flex items-center justify-center gap-2 bg-ochre-tint px-4 py-2.5 text-sm font-semibold text-ink">
          <Icon name="refresh" className="h-5 w-5 shrink-0 text-ochre" />
          {w(l3('No connection. Trying again...', 'इंटरनेट नाही. पुन्हा प्रयत्न करत आहोत...', 'इंटरनेट नहीं है। फिर कोशिश कर रहे हैं...'))}
        </div>
      )}

      <div className="flex flex-1">
        <SideNav />
        <main key={`${productRole}-${location.pathname}`} className="sz-animate-enter min-w-0 flex-1 overflow-x-clip pb-28 lg:pb-16">
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<PublicHomePage />} />
            <Route path="/farmer" element={isFarmerMode ? <HomePage /> : <FarmerLitePage />} />
            <Route path="/add" element={isFarmerMode ? <AddHarvestPage /> : <Navigate to="/" replace />} />
            <Route path="/crop/:lotId" element={<CropPage />} />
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
            <Route path="/passport" element={simple ? <MoneyPage /> : <QrPassportPage />} />
            <Route path="/passport/:lotId" element={simple ? <RecordPage /> : <QrPassportPage />} />
            <Route path="/intelligence" element={simple ? <HealthPage /> : <LotIntelligencePage />} />
            <Route path="/intelligence/:lotId" element={simple ? <HealthPage /> : <LotIntelligencePage />} />
            <Route path="/matching" element={<MarketMatchingPage />} />
            <Route path="/collectives" element={simple ? <GroupsPage /> : <CollectivesPage />} />
            <Route path="/together" element={<SellTogetherPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/rescue" element={simple ? <SavePage /> : <RescueNetworkPage />} />
            <Route path="/twin" element={<DigitalTwinPage />} />
            <Route path="/weather" element={simple ? <WeatherPage /> : <WeatherIntelligencePage />} />
            <Route path="/notifications" element={simple ? <MessagesPage /> : <NotificationsGovernancePage />} />
            <Route path="/simulator" element={simple ? <WaitPage /> : <SimulatorSandboxPage />} />
            <Route path="/analytics" element={<OperationalAnalyticsPage />} />
            <Route path="/advisor" element={simple ? <AskPage /> : <AiAdvisorPage />} />
            <Route path="/public/verify" element={<PublicVerifyPage />} />
            <Route path="/public/verify/:lotId" element={<PublicVerifyPage />} />
            <Route path="*" element={<Navigate to={authSession ? ROLE_NAV[productRole].home : '/'} replace />} />
          </Routes>
          </Suspense>
        </main>
      </div>

      <BottomNav onOpenHelp={() => setHelpOpen(true)} />
      <HelpDrawer open={helpOpen} onClose={closeHelp} />
      <LotDigitalTwinDrawer />
      {!isFarmerMode && <RescueCascadeModal />}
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
