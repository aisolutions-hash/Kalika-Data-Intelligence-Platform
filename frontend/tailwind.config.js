/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F6F8FC',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#111A2E',
          soft: '#2C3852',
          muted: '#6C7893',
          faint: '#98A3B9',
        },
        line: {
          DEFAULT: '#E9EDF4',
          soft: '#F1F4F9',
        },
        brand: {
          DEFAULT: '#3E4FCB',
          deep: '#111A2E',
          blue: '#3B82F6',
          violet: '#8B5CF6',
          sky: '#EAF0FF',
        },
        positive: {
          DEFAULT: '#16A34A',
          soft: '#E7F7ED',
        },
        caution: {
          DEFAULT: '#D97706',
          soft: '#FEF3E2',
        },
        negative: {
          DEFAULT: '#E05252',
          soft: '#FDECEC',
        },
        chart: {
          indigo: '#4F5BD5',
          blue: '#3B82F6',
          violet: '#8B5CF6',
          teal: '#14B8A6',
          amber: '#F59E0B',
          rose: '#EC4899',
          slate: '#94A3B8',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      fontSize: {
        '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      },
      borderRadius: {
        card: '18px',
        control: '10px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(17, 26, 46, 0.03), 0 8px 24px -18px rgba(17, 26, 46, 0.22)',
        'card-hover': '0 2px 6px rgba(17, 26, 46, 0.05), 0 18px 36px -22px rgba(17, 26, 46, 0.32)',
        popover: '0 12px 40px -12px rgba(17, 26, 46, 0.22)',
      },
      keyframes: {
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        'soft-pulse': {
          '0%, 100%': { opacity: '1', transform: 'scale(1)' },
          '50%': { opacity: '0.55', transform: 'scale(0.85)' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.8s linear infinite',
        'soft-pulse': 'soft-pulse 2.4s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
