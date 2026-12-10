import React from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom';
import { ShelfZeroProvider, useShelfZeroContext } from './context/ShelfZeroContext';
import { CommandCenter } from './pages/CommandCenter';
import { DecisionsPage } from './pages/DecisionsPage';
import { DispatchPage } from './pages/DispatchPage';
import { FarmerLitePage } from './pages/FarmerLitePage';
import { StoragePage } from './pages/StoragePage';
import { VerifyPage } from './pages/VerifyPage';

const HeadlessShell: React.FC = () => {
  const { wsStatus, virtualMode, role, error } = useShelfZeroContext();

  return (
    <div>
      <header>
        <strong>ShelfZero (Headless Foundation — UI/UX Pending)</strong> | WS: {wsStatus} | Mode:{' '}
        {virtualMode ? 'Virtual' : 'ESP32'} | Role: {role}
        <nav>
          <Link to="/command">Command</Link> | <Link to="/decisions">Decisions</Link> |{' '}
          <Link to="/dispatch">Dispatch</Link> | <Link to="/storage">Storage</Link> |{' '}
          <Link to="/verify">Verify</Link> | <Link to="/farmer">Farmer Lite</Link>
        </nav>
        {error && <p role="alert">Error: {error}</p>}
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Navigate to="/command" replace />} />
          <Route path="/command" element={<CommandCenter />} />
          <Route path="/decisions" element={<DecisionsPage />} />
          <Route path="/dispatch" element={<DispatchPage />} />
          <Route path="/storage" element={<StoragePage />} />
          <Route path="/verify" element={<VerifyPage />} />
          <Route path="/farmer" element={<FarmerLitePage />} />
        </Routes>
      </main>
    </div>
  );
};

export const App: React.FC = () => (
  <BrowserRouter>
    <ShelfZeroProvider>
      <HeadlessShell />
    </ShelfZeroProvider>
  </BrowserRouter>
);

export default App;
