/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--sz-bg) / <alpha-value>)',
        surface: 'rgb(var(--sz-surface) / <alpha-value>)',
        elevated: 'rgb(var(--sz-surface-elevated) / <alpha-value>)',
        border: 'rgb(var(--sz-border) / <alpha-value>)',
        ink: 'rgb(var(--sz-ink) / <alpha-value>)',
        'ink-muted': 'rgb(var(--sz-ink-muted) / <alpha-value>)',
        moss: 'rgb(var(--sz-moss) / <alpha-value>)',
        'moss-dark': 'rgb(var(--sz-moss-dark) / <alpha-value>)',
        'moss-tint': 'rgb(var(--sz-moss-tint) / <alpha-value>)',
        soil: 'rgb(var(--sz-soil) / <alpha-value>)',
        'soil-dark': 'rgb(var(--sz-soil-dark) / <alpha-value>)',
        'soil-tint': 'rgb(var(--sz-soil-tint) / <alpha-value>)',
        sand: 'rgb(var(--sz-sand) / <alpha-value>)',
        ochre: 'rgb(var(--sz-ochre) / <alpha-value>)',
        'ochre-tint': 'rgb(var(--sz-ochre-tint) / <alpha-value>)',
        brick: 'rgb(var(--sz-brick) / <alpha-value>)',
        'brick-tint': 'rgb(var(--sz-brick-tint) / <alpha-value>)',
      },
      borderRadius: {
        none: '0px',
        sm: '12px',
        DEFAULT: '14px',
        md: '10px',
        lg: '16px',
        xl: '20px',
        full: '9999px',
      },
      boxShadow: {
        xs: '0 1px 2px rgba(20, 31, 22, 0.04)',
        sm: '0 1px 3px rgba(20, 31, 22, 0.05), 0 8px 24px -14px rgba(20, 31, 22, 0.12)',
        md: '0 4px 12px rgba(20, 31, 22, 0.07), 0 16px 32px -16px rgba(20, 31, 22, 0.16)',
      },
      fontFamily: {
        heading: ['Plus Jakarta Sans', 'Noto Sans Devanagari', 'sans-serif'],
        sans: ['Inter', 'Noto Sans', 'Noto Sans Devanagari', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
