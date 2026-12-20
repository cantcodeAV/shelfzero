import React, { useState } from 'react';
import type { CropType } from '../../types/shelfzero';

interface CropVisualProps {
  crop: CropType | string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  loading?: 'lazy' | 'eager';
}

const SIZE_MAP = {
  sm: 'h-12 w-12',
  md: 'h-16 w-16',
  lg: 'h-24 w-full',
};

/**
 * Editorial crop media tile.
 * Uses studio crop photography for tomato, onion & potato (with graceful SVG fallback).
 */
export const CropVisual: React.FC<CropVisualProps> = ({ crop, size = 'md', className = '', loading = 'eager' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const c = crop.toLowerCase();

  const photoUrl =
    c === 'tomato'
      ? '/images/tomato.jpg'
      : c === 'onion'
        ? '/images/onion.jpg'
        : c === 'potato'
          ? '/images/potato.jpg'
          : null;

  if (photoUrl && !imgFailed) {
    return (
      <div
        className={`shrink-0 overflow-hidden rounded-md border border-border/70 bg-soil-tint ${SIZE_MAP[size]} ${className}`}
      >
        <img
          src={photoUrl}
          alt={crop}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          loading={loading}
          decoding="sync"
        />
      </div>
    );
  }

  return (
    <div
      className={`flex shrink-0 items-center justify-center rounded-md border border-border/70 bg-soil-tint ${SIZE_MAP[size]} ${className}`}
    >
      {c === 'tomato' ? (
        <svg viewBox="0 0 64 48" className="h-10 w-12" aria-hidden="true">
          <circle cx="23" cy="28" r="12" fill="#D93829" />
          <circle cx="19" cy="24" r="3" fill="#F27D72" opacity="0.7" />
          <circle cx="40" cy="27" r="13" fill="#E34434" />
          <path d="M23 16c-2-4-5-5-7-4 3 2 4 4 5 5M23 16c2-4 5-5 7-4-3 2-4 4-5 5M23 16v-5" stroke="#1D5E35" strokeWidth="2.4" strokeLinecap="round" fill="none" />
          <path d="M40 14c-2-4-5-5-7-4 3 2 4 4 5 5M40 14c2-4 5-5 7-4-3 2-4 4-5 5M40 14v-5" stroke="#1D5E35" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        </svg>
      ) : c === 'onion' ? (
        <svg viewBox="0 0 64 48" className="h-10 w-12" aria-hidden="true">
          <path d="M24 14c0-4 2-7 3-9 0 3 1 6 1 9 5 2 10 8 10 15 0 8-6 14-14 14S10 37 10 29c0-7 5-13 14-15z" fill="#9E3F64" />
          <path d="M42 18c0-3 1.5-5 2.5-7 0 2.5 1 5 1 7 4 2 8 6.5 8 12 0 6.5-5 11.5-11.5 11.5S31 36.5 31 30c0-5.5 4-10 11-12z" fill="#B8537A" />
        </svg>
      ) : (
        <svg viewBox="0 0 64 48" className="h-10 w-12" aria-hidden="true">
          <ellipse cx="26" cy="29" rx="15" ry="11" fill="#C99E67" />
          <ellipse cx="42" cy="24" rx="13" ry="10" fill="#B58750" />
          <circle cx="22" cy="26" r="1.5" fill="#7D5830" />
          <circle cx="30" cy="31" r="1.3" fill="#7D5830" />
          <circle cx="44" cy="23" r="1.4" fill="#7D5830" />
        </svg>
      )}
    </div>
  );
};
