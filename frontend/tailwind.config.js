/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F8FAF8',
        surface: '#FFFFFF',
        border: '#DDE5DF',
        ink: '#1A241E',
        'ink-muted': '#5B6B61',
        moss: '#2E5E44',
        'moss-dark': '#224833',
        'moss-tint': '#EBF2EE',
        soil: '#2E5E44',
        'soil-dark': '#224833',
        'soil-tint': '#F2F6F3',
        sand: '#9FB8A9',
        ochre: '#436652',
        'ochre-tint': '#EFF5F1',
        brick: '#1E3D2C',
        'brick-tint': '#E3EDE7',
      },
      fontFamily: {
        heading: ['Poppins', 'Noto Sans Devanagari', 'sans-serif'],
        sans: ['Noto Sans', 'Noto Sans Devanagari', 'sans-serif'],
      },
      animation: {
        'pulse-fast': 'pulse 1.6s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
