import React from 'react';

export type IconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'bell'
  | 'speaker'
  | 'globe'
  | 'chevron-down'
  | 'menu'
  | 'close'
  | 'sliders'
  | 'info'
  | 'user'
  | 'check-box'
  | 'square-box'
  | 'alert'
  | 'sprout'
  | 'send'
  | 'refresh'
  | 'external';

interface IconProps {
  name: IconName;
  className?: string;
}

export const Icon: React.FC<IconProps> = ({ name, className = 'h-4 w-4' }) => {
  const base = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    className,
  };

  switch (name) {
    case 'arrow-left':
      return (
        <svg {...base}>
          <path d="M19 12H5" />
          <path d="M12 19l-7-7 7-7" />
        </svg>
      );
    case 'arrow-right':
      return (
        <svg {...base}>
          <path d="M5 12h14" />
          <path d="M12 5l7 7-7 7" />
        </svg>
      );
    case 'bell':
      return (
        <svg {...base}>
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
      );
    case 'speaker':
      return (
        <svg {...base}>
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
      );
    case 'globe':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8" />
          <path d="M3.6 15h16.8" />
          <path d="M12 3a14.5 14.5 0 0 0 0 18 14.5 14.5 0 0 0 0-18" />
        </svg>
      );
    case 'chevron-down':
      return (
        <svg {...base}>
          <path d="M6 9l6 6 6-6" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...base}>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
        </svg>
      );
    case 'close':
      return (
        <svg {...base}>
          <path d="M18 6L6 18" />
          <path d="M6 6l12 12" />
        </svg>
      );
    case 'sliders':
      return (
        <svg {...base}>
          <path d="M4 6h16" />
          <path d="M4 12h16" />
          <path d="M4 18h16" />
          <circle cx="9" cy="6" r="2" fill="currentColor" />
          <circle cx="15" cy="12" r="2" fill="currentColor" />
          <circle cx="11" cy="18" r="2" fill="currentColor" />
        </svg>
      );
    case 'info':
      return (
        <svg {...base}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
      );
    case 'user':
      return (
        <svg {...base}>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      );
    case 'check-box':
      return (
        <svg {...base}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M8 12l3 3 5-6" />
        </svg>
      );
    case 'square-box':
      return (
        <svg {...base}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...base}>
          <path d="M12 3L2 20h20L12 3z" />
          <path d="M12 9v5" />
          <path d="M12 17h.01" />
        </svg>
      );
    case 'sprout':
      return (
        <svg {...base}>
          <path d="M12 21v-9" />
          <path d="M12 12C12 7 7 5 4 5c0 4 2 7 8 7z" />
          <path d="M12 14c0-4 4-6 8-6 0 4-2 6-8 6z" />
        </svg>
      );
    case 'send':
      return (
        <svg {...base}>
          <path d="M22 2L11 13" />
          <path d="M22 2l-7 20-4-9-9-4 20-7z" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...base}>
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
      );
    case 'external':
      return (
        <svg {...base}>
          <path d="M14 5h5v5" />
          <path d="M10 14L19 5" />
          <path d="M19 14v5H5V5h5" />
        </svg>
      );
  }
};

