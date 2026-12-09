/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        logo: ['"Grand Hotel"', 'cursive'],
      },
      colors: {
        ig: {
          black: '#000000',
          surface: '#121212',
          elevated: '#1c1c1e',
          borderDark: '#262626',
          borderLight: '#dbdbdb',
          blue: '#0095f6',
          blueHover: '#1877f2',
          red: '#ff3040',
          mutedDark: '#a8a8a8',
          mutedLight: '#737373',
        },
      },
      keyframes: {
        heartPop: {
          '0%': { transform: 'scale(0)', opacity: '0' },
          '25%': { transform: 'scale(1.25)', opacity: '1' },
          '50%': { transform: 'scale(0.95)', opacity: '1' },
          '80%': { transform: 'scale(1.05)', opacity: '0.9' },
          '100%': { transform: 'scale(1.3)', opacity: '0' },
        },
        fadeIn: {
          '0%': { opacity: '0', transform: 'translateY(4px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'heart-pop': 'heartPop 0.85s ease-out forwards',
        'fade-in': 'fadeIn 0.2s ease-out forwards',
      },
    },
  },
  plugins: [],
};