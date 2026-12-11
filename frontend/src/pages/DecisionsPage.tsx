import React from 'react';
import { AvailabilityChart } from '../components/twin/AvailabilityChart';
import { RealDataIntelligencePanel } from '../components/twin/RealDataIntelligencePanel';
import { DispatchPage } from './DispatchPage';

export const DecisionsPage: React.FC = () => (
  <div className="w-full space-y-4 p-4 sm:p-5">
    <div className="border-b border-border pb-2.5">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-soil">
        Market Prices &amp; Shared Transport
      </h1>
      <p className="mt-1 text-base text-ink-muted">
        Compare live Maharashtra market prices, 7-day supply outlook, best storage options, and shared trucks
      </p>
    </div>
    <RealDataIntelligencePanel mode="market" />
    <AvailabilityChart />
    <div className="-mx-4 sm:-mx-5">
      <DispatchPage />
    </div>
  </div>
);
