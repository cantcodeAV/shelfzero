import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { RescueCascadeModal } from './components/dispatch/RescueCascadeModal';
import { AssumptionsModal } from './components/judge/AssumptionsModal';
import { CrisisSimulatorBar } from './components/judge/CrisisSimulatorBar';
import { RoleSidebar } from './components/layout/RoleSidebar';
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
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Persistent Top Judge Bar (4 Fault Triggers + Virtual/ESP32 Toggle + Alerts + Assumptions) */}
      <CrisisSimulatorBar />

      {error && (
        <div className="border-b border-rose-500/40 bg-rose-950/60 px-4 py-1.5 text-center text-xs text-rose-200">
          Backend Connection Notice: {error} — retrying automatically...
        </div>
      )}

      {/* Persistent Left Role & Page Sidebar + Main Viewport */}
      <div className="flex flex-1 flex-col lg:flex-row">
        <RoleSidebar />

        <main className="min-w-0 flex-1 overflow-x-hidden">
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
      <ShelfZeroShell />
    </ShelfZeroProvider>
  </BrowserRouter>
);

export default App;
