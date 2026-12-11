import React from 'react';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { DispatchPage } from './DispatchPage';

export const DecisionsPage: React.FC = () => (
  <div className="space-y-4">
    <div className="px-4 pt-4">
      <RealDataIntelligencePanel />
    </div>
    <div className="px-4">
      <AvailabilityChart />
    </div>
    <DispatchPage />
  </div>
);
