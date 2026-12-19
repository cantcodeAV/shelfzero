import React from 'react';

const BODY: Record<string, { fill: string; leaf: string }> = {
  tomato: { fill: '#f5351f', leaf: '#6fae33' },
  onion: { fill: '#b04a78', leaf: '#6fae33' },
  potato: { fill: '#cfa062', leaf: '#8a6a3a' },
};

interface CropFaceProps {
  crop?: string;
  className?: string;
}

/** The little crop characters from the landing page. Pip is the tomato. */
export const CropFace: React.FC<CropFaceProps> = ({ crop = 'tomato', className = 'h-10 w-10' }) => {
  const c = crop.toLowerCase();
  const { fill, leaf } = BODY[c] ?? BODY.tomato;
  return (
    <svg viewBox="17 18 30 30" className={className} aria-hidden="true">
      <CropFaceShape crop={c} fill={fill} leaf={leaf} />
    </svg>
  );
};

/** Raw shapes on a 64 x 64 board, centred at 32, 34. */
export const CropFaceShape: React.FC<{ crop: string; fill?: string; leaf?: string }> = ({ crop, fill, leaf }) => {
  const body = BODY[crop] ?? BODY.tomato;
  const f = fill ?? body.fill;
  const l = leaf ?? body.leaf;
  return (
    <>
      {crop === 'onion' ? (
        <>
          <path d="M32 20c-1 3-2 4-5 5.5-5 2.3-8 5.5-8 9.5 0 6.2 5.8 10.5 13 10.5S45 41.2 45 35c0-4-3-7.2-8-9.5-3-1.5-4-2.5-5-5.5z" fill={f} />
          <path d="M32 21c0-2 1.5-3.5 3.5-3.5" stroke={l} strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      ) : crop === 'potato' ? (
        <>
          <ellipse cx="32" cy="34" rx="13.5" ry="10.8" fill={f} transform="rotate(-8 32 34)" />
          <circle cx="23.5" cy="30" r="1" fill={l} />
          <circle cx="41" cy="39" r="1" fill={l} />
          <circle cx="38" cy="27" r=".9" fill={l} />
        </>
      ) : (
        <>
          <ellipse cx="32" cy="34" rx="13" ry="11.5" fill={f} />
          <path d="M32 24c-3-4-7-4-9-2 3 2 6 3 9 2Zm0 0c3-4 7-4 9-2-3 2-6 3-9 2Z" fill={l} />
        </>
      )}
      <ellipse cx="28" cy="33.5" rx="1.6" ry="2.6" fill="#22152b" />
      <ellipse cx="36" cy="33.5" rx="1.6" ry="2.6" fill="#22152b" />
    </>
  );
};
