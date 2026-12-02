/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      spacing: {
        '4.5': '1.125rem',
        '6.5': '1.625rem',
        '8.5': '2.125rem',
        '15': '3.75rem',
      },
      borderWidth: {
        '3': '3px',
      },
      boxShadow: {
        '2xs': '0 1px 2px 0 rgb(0 0 0 / 0.03)',
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
      },
      colors: {
        scada: {
          canvas: {
            light: '#F6FAFD',
            dark: '#081725',
          },
          panel: {
            light: '#FFFFFF',
            dark: '#0E2437',
          },
          panelHover: {
            light: '#F0F6FC',
            dark: '#143048',
          },
          border: {
            light: '#DCE6F0',
            dark: '#1D3B56',
          },
          navy: '#073A79',
          primary: '#0669D4',
          primaryHover: '#0554AB',
          accent: '#19A7CF',
          cyanGlow: '#34C5DA',
          text: {
            mainLight: '#172B45',
            mainDark: '#E8F3FC',
            mutedLight: '#5A6E85',
            mutedDark: '#8BA2BA',
          },
          status: {
            live: '#18A975',
            stale: '#71849C',
            offline: '#8E9DAE',
            demo: '#8A5CF6',
            warning: '#E6A230',
            alarm: '#EA4D4D',
          },
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace'],
      },
      animation: {
        'pulse-gentle': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'flow-pipe': 'flowAnimation 1.5s linear infinite',
        'ripple-wave': 'rippleWave 4s ease-in-out infinite',
        shake: 'shake 0.35s ease-in-out',
      },
      keyframes: {
        flowAnimation: {
          '0%': { strokeDashoffset: '24' },
          '100%': { strokeDashoffset: '0' },
        },
        rippleWave: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-2px)' },
        },
        shake: {
          '0%, 100%': { transform: 'translateX(0)' },
          '25%': { transform: 'translateX(-4px)' },
          '75%': { transform: 'translateX(4px)' },
        },
      },
    },
  },
  plugins: [],
};
