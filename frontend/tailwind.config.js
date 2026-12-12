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
      borderRadius: {
        none: '0px',
        sm: '14px',
        DEFAULT: '14px',
        md: '12px',
        lg: '18px',
        xl: '22px',
        full: '9999px',
      },
      fontFamily: {
        heading: ['Poppins', 'Noto Sans Devanagari', 'sans-serif'],
        sans: ['Noto Sans', 'Noto Sans Devanagari', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
