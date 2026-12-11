/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#F7FAF4',
        surface: '#FFFFFF',
        border: '#DCE7D3',
        ink: '#163621',
        'ink-muted': '#4E6454',
        moss: '#356B3D',
        'moss-dark': '#27542E',
        'moss-tint': '#DCEFD4',
        soil: '#1B4327',
        'soil-dark': '#13311C',
        'soil-tint': '#EFF7E8',
        sand: '#7CB359',
        ochre: '#8F6518',
        'ochre-tint': '#FDF6E3',
        brick: '#A83B2D',
        'brick-tint': '#FCECE8',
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
