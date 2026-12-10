/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F6F5F0',
        surface: '#FFFFFF',
        line: '#E2E0D8',
        ink: {
          DEFAULT: '#1C1C19',
          muted: '#57554E',
        },
        brand: {
          DEFAULT: '#1F4D3A',
          hover: '#163A2B',
          tint: '#EBF2EE',
          border: '#BDD4C8',
        },
        warn: {
          DEFAULT: '#8A5A12',
          tint: '#FDF5E6',
          border: '#E5CFA3',
        },
        danger: {
          DEFAULT: '#9A2B2B',
          tint: '#FCEEEE',
          border: '#E8BCBC',
        },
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
