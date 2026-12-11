import React from 'react';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { DispatchPage } from './DispatchPage';

export const DecisionsPage: React.FC = () => (
  <div className="mx-auto max-w-[1440px] space-y-6">
    <div className="px-5 pt-5 sm:px-6 sm:pt-6">
      <RealDataIntelligencePanel />
    </div>
    <div className="px-5 sm:px-6">
      <AvailabilityChart />
    </div>
    <DispatchPage />
  </div>
);
