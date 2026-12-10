/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F5F0E6',
        surface: '#FFFDF8',
        border: '#E1D8C5',
        ink: '#2B2118',
        'ink-muted': '#6B5B4B',
        moss: '#3F5D3A',
        'moss-dark': '#324A2E',
        'moss-tint': '#E4EBDC',
        soil: '#6B4A2F',
        'soil-dark': '#543823',
        'soil-tint': '#F0E4D3',
        sand: '#C9A97A',
        ochre: '#A56A1B',
        'ochre-tint': '#F6E8CF',
        brick: '#A3402E',
        'brick-tint': '#F5DDD6',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans Devanagari', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      animation: {
        'pulse-fast': 'pulse 1.6s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
