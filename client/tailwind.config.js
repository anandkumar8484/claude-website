/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        neel: {
          50: '#EEEDF9',
          100: '#DCDAF3',
          200: '#B6B2E6',
          300: '#8B85D4',
          400: '#625BBF',
          500: '#4640A3',
          600: '#2E2A7A',
          700: '#262264',
          800: '#1D1A4D',
          900: '#141236',
        },
        haldi: {
          50: '#FFF8DB',
          100: '#FEEFB0',
          200: '#FCE27A',
          300: '#F8D23F',
          400: '#F2B705',
          500: '#D69F00',
          600: '#A87A00',
        },
        mehendi: {
          50: '#E7F5EE',
          100: '#C7E8D6',
          400: '#3AA673',
          500: '#1F8A5B',
          600: '#176B47',
        },
        sindoor: {
          50: '#FDECEA',
          100: '#F9CFCB',
          400: '#E8584E',
          500: '#D93B30',
          600: '#B02B22',
        },
        ink: '#1C1B29',
        mist: '#F3F4F8',
        line: '#E3E4EC',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', 'system-ui', 'sans-serif'],
        sans: ['Figtree', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        ticket: '0 1px 0 rgba(28,27,41,0.06), 0 6px 18px -10px rgba(46,42,122,0.35)',
        lift: '0 18px 40px -20px rgba(29,26,77,0.45)',
      },
      keyframes: {
        ring: {
          '0%': { transform: 'scale(0.2)', opacity: '0.9' },
          '100%': { transform: 'scale(1)', opacity: '0' },
        },
        pop: {
          '0%': { transform: 'translateY(8px) scale(0.98)', opacity: '0' },
          '100%': { transform: 'translateY(0) scale(1)', opacity: '1' },
        },
        deal: {
          '0%': { transform: 'translateY(40px) rotate(var(--r, 0deg))', opacity: '0' },
          '100%': { transform: 'translateY(0) rotate(var(--r, 0deg))', opacity: '1' },
        },
      },
      animation: {
        ring: 'ring 2.4s cubic-bezier(0.2, 0.6, 0.3, 1) infinite',
        pop: 'pop 220ms ease-out both',
        deal: 'deal 600ms cubic-bezier(0.2, 0.8, 0.2, 1) both',
      },
    },
  },
  plugins: [],
};
