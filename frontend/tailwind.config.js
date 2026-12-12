/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F7F5E9',
        surface: '#FCFBF7',
        border: '#E4E2D5',
        ink: '#232B1E',
        'ink-muted': '#5E6656',
        moss: '#3F5531',
        'moss-dark': '#2F4224',
        'moss-tint': '#E3F2DE',
        soil: '#3B4D2E',
        'soil-dark': '#2B3A21',
        'soil-tint': '#EFECE0',
        sand: '#7E9A68',
        ochre: '#9A6B16',
        'ochre-tint': '#FEF3D7',
        brick: '#B84A32',
        'brick-tint': '#FCE8DF',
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
