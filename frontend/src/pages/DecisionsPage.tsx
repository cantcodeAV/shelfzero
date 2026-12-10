import React from 'react';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
import { DispatchPage } from './DispatchPage';

export const DecisionsPage: React.FC = () => (
  <div className="space-y-4">
    <div className="px-4 pt-4">
      <AvailabilityChart />
    </div>
    <DispatchPage />
  </div>
);
