import React from 'react';
import { CropFace } from './CropFace';
import { Listen } from './Listen';

interface PipSaysProps {
  /** One short sentence: what is going on, or what to do now. */
  text: string;
  /** Read aloud instead of the visible text, when more detail helps. */
  spoken?: string;
  crop?: string;
  tone?: 'calm' | 'urgent';
  children?: React.ReactNode;
  className?: string;
}

/** The tomato from the landing page tells the farmer what to do next, in one sentence. */
export const PipSays: React.FC<PipSaysProps> = ({ text, spoken, crop, tone = 'calm', children, className = '' }) => (
  <div className={`flex items-end gap-3 sm:gap-4 ${className}`}>
    <CropFace crop={crop} className="mb-1 h-12 w-12 shrink-0 sm:h-16 sm:w-16" />
    <div
      className={`relative min-w-0 flex-1 rounded-lg rounded-bl-xs border px-4 py-3.5 sm:px-5 ${
        tone === 'urgent' ? 'border-brick/25 bg-brick-tint' : 'border-border bg-surface'
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-semibold text-ink sm:text-lg">{text}</p>
        <Listen text={spoken ?? text} compact />
      </div>
      {children}
    </div>
  </div>
);
