import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SiteLanguageProvider } from './components/common/GlobalLanguageTranslator';
import { RescueCascadeModal } from './components/dispatch/RescueCascadeModal';
import { AssumptionsModal } from './components/judge/AssumptionsModal';
import { CrisisSimulatorBar } from './components/judge/CrisisSimulatorBar';
import { DemoFooterBar } from './components/judge/DemoFooterBar';
import { LotDigitalTwinDrawer } from './components/twin/LotDigitalTwinDrawer';
import { ShelfZeroProvider, useShelfZeroContext } from './context/ShelfZeroContext';
import { CommandCenter } from './pages/CommandCenter';
import { DecisionsPage } from './pages/DecisionsPage';
import { DispatchPage } from './pages/DispatchPage';
import { FarmerLitePage } from './pages/FarmerLitePage';
import { QrPassportPage } from './pages/QrPassportPage';
import { StoragePage } from './pages/StoragePage';
import { VerifyPage } from './pages/VerifyPage';

const ShelfZeroShell: React.FC = () => {
  const { error } = useShelfZeroContext();

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      {/* Persistent Top Bar */}
      <CrisisSimulatorBar />

      {error && (
        <div
          role="status"
          className="border-b border-ochre bg-ochre-tint px-4 py-2.5 text-center text-base font-medium text-ink"
        >
          Connection notice: retrying automatically...
        </div>
      )}

      {/* Main Viewport (Full Width, Top Navigation in Header) */}
      <div className="flex flex-1 flex-col">
        <main className="min-w-0 flex-1 overflow-x-hidden pb-12">
          <Routes>
            {/* Blueprint + Original Spec Route Parity */}
            <Route path="/" element={<CommandCenter />} />
            <Route path="/command" element={<CommandCenter />} />
            <Route path="/farmer" element={<FarmerLitePage />} />
            <Route path="/dispatch" element={<DispatchPage />} />
            <Route path="/decisions" element={<DecisionsPage />} />
            <Route path="/storage" element={<StoragePage />} />
            <Route path="/impact" element={<VerifyPage />} />
            <Route path="/verify" element={<VerifyPage />} />
            <Route path="/passport" element={<Navigate to="/passport/LOT-NSK-104" replace />} />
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
