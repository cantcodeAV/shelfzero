import React, { useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SiteLanguageProvider } from './components/common/GlobalLanguageTranslator';
import { RescueCascadeModal } from './components/dispatch/RescueCascadeModal';
import { AssumptionsModal } from './components/judge/AssumptionsModal';
import { CrisisSimulatorBar } from './components/judge/CrisisSimulatorBar';
import { DemoFooterBar } from './components/judge/DemoFooterBar';
import { FarmerSidebar } from './components/layout/FarmerSidebar';
import { ProviderSidebar } from './components/layout/ProviderSidebar';
import { LotDigitalTwinDrawer } from './components/twin/LotDigitalTwinDrawer';
import { ShelfZeroProvider, useShelfZeroContext } from './context/ShelfZeroContext';
import { AggregatorPage } from './pages/AggregatorPage';
import { CommandCenter } from './pages/CommandCenter';
import { DecisionsPage } from './pages/DecisionsPage';
import { DispatchPage } from './pages/DispatchPage';
import { FarmerHomePage } from './pages/FarmerHomePage';
import { FarmerLitePage } from './pages/FarmerLitePage';
import { FarmerLoginPage } from './pages/FarmerLoginPage';
import { AggregatorListingsPage } from './pages/provider/AggregatorListingsPage';
import { AggregatorStockPage } from './pages/provider/AggregatorStockPage';
import { StorageBookingsPage } from './pages/provider/StorageBookingsPage';
import { StorageDetailsPage } from './pages/provider/StorageDetailsPage';
import { TransporterBookingsPage } from './pages/provider/TransporterBookingsPage';
import { TransporterTripsPage } from './pages/provider/TransporterTripsPage';
import { QrPassportPage } from './pages/QrPassportPage';
import { StoragePage } from './pages/StoragePage';
import { TransportPage } from './pages/TransportPage';
import { VerifyPage } from './pages/VerifyPage';

const ShelfZeroShell: React.FC = () => {
  const { error, productRole, loginModalOpen, authChecking } = useShelfZeroContext();
  const isFarmerMode = productRole === 'farmer';
  const isProviderMode =
    productRole === 'aggregator' || productRole === 'storage' || productRole === 'transport';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const roleHomeElement =
    productRole === 'farmer' ? (
      <FarmerHomePage />
    ) : productRole === 'aggregator' ? (
      <AggregatorListingsPage />
    ) : productRole === 'storage' ? (
      <StorageDetailsPage />
    ) : productRole === 'transport' ? (
      <TransporterTripsPage />
    ) : (
      <CommandCenter />
    );

  if (isFarmerMode && authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-ink">
        <div className="rounded-lg border border-border bg-surface px-6 py-4 text-sm font-semibold text-[#1E4D2B] shadow-sm">
          ShelfZero...
        </div>
      </div>
    );
  }

  if (isFarmerMode && loginModalOpen) {
    return <FarmerLoginPage />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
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
        <main className="min-w-0 flex-1 overflow-x-hidden pb-12">
          <Routes>
            {/* Role-specific Home on '/' while preserving all direct routes */}
            <Route path="/" element={roleHomeElement} />
            <Route path="/aggregator" element={<AggregatorPage />} />
            <Route path="/agg/listings" element={<AggregatorListingsPage />} />
            <Route path="/agg/stock" element={<AggregatorStockPage />} />
            <Route path="/store/details" element={<StorageDetailsPage />} />
            <Route path="/store/bookings" element={<StorageBookingsPage />} />
            <Route path="/transport" element={<TransportPage />} />
            <Route path="/transport/trips" element={<TransporterTripsPage />} />
            <Route path="/transport/bookings" element={<TransporterBookingsPage />} />
            <Route path="/command" element={<CommandCenter />} />
            <Route path="/farmer" element={isFarmerMode ? <Navigate to="/" replace /> : <FarmerLitePage />} />
            <Route path="/dispatch" element={<DispatchPage />} />
            <Route path="/decisions" element={<DecisionsPage />} />
            <Route path="/storage" element={<StoragePage />} />
            <Route path="/impact" element={<VerifyPage />} />
            <Route path="/verify" element={<VerifyPage />} />
            <Route path="/passport" element={<QrPassportPage />} />
            <Route path="/passport/:lotId" element={<QrPassportPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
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
