import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Randvy design — emerald palette + warm neutrals
        primary: {
          DEFAULT: 'rgb(var(--color-primary) / <alpha-value>)',
          50: 'rgb(var(--color-primary-soft) / <alpha-value>)',
          100: '#c6e9d6',
          200: '#9be8c6',
          300: '#6dd6a8',
          400: '#3fc089',
          500: '#15a06a',
          600: '#0c8a5c',
          700: 'rgb(var(--color-primary-strong) / <alpha-value>)',
          800: '#08503a',
          900: '#063d2c',
          container: '#0a6b49',
          light: '#c6e9d6',
        },
        secondary: {
          DEFAULT: '#46544e',
          container: '#c6e9d6',
        },
        surface: {
          DEFAULT: 'rgb(var(--color-background) / <alpha-value>)',
          dim: 'rgb(var(--color-surface-dim) / <alpha-value>)',
          low: 'rgb(var(--color-surface-low) / <alpha-value>)',
          card: 'rgb(var(--color-surface) / <alpha-value>)',
          high: 'rgb(var(--color-surface-high) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--color-text-primary) / <alpha-value>)',
          mid: 'rgb(var(--color-text-secondary) / <alpha-value>)',
          dim: 'rgb(var(--color-text-muted) / <alpha-value>)',
        },
        border: {
          DEFAULT: 'rgb(var(--color-border) / <alpha-value>)',
          soft: 'rgb(var(--color-border) / <alpha-value>)',
        },
        success: '#16a34a',
        warning: '#F59E0B',
        danger: 'rgb(var(--color-danger) / <alpha-value>)',
        star: '#f5a623',
      },
      fontFamily: {
        sans: ['var(--font-jakarta)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '16px',
        xl: '24px',
        '2xl': '32px',
      },
      boxShadow: {
        soft: '0 2px 8px rgba(8, 40, 28, 0.06)',
        card: '0 4px 20px -6px rgba(8, 40, 28, 0.12)',
        lift: '0 12px 40px -12px rgba(8, 40, 28, 0.25)',
      },
      maxWidth: {
        container: '1280px',
      },
      keyframes: {
        // Hero arka planı: yavaşça süzülen ışık lekeleri
        'blob-drift': {
          '0%, 100%': { transform: 'translate(0px, 0px) scale(1)' },
          '33%': { transform: 'translate(24px, -28px) scale(1.06)' },
          '66%': { transform: 'translate(-22px, 18px) scale(0.96)' },
        },
        // Nokta dokusunun hafif diyagonal kayması (tek karo = sonsuz döngü)
        'grid-pan': {
          '0%': { backgroundPosition: '0px 0px' },
          '100%': { backgroundPosition: '28px 28px' },
        },
        // Yumuşak giriş (skeleton / kart reveal)
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        // Soldan kayan mobil drawer
        'slide-in-left': {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        // Hero'da dönen kategori kelimesi — alttan süzülerek girer
        'word-in': {
          '0%': { opacity: '0', transform: 'translateY(0.55em)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'blob-drift': 'blob-drift 16s ease-in-out infinite',
        'grid-pan': 'grid-pan 9s linear infinite',
        'fade-in': 'fade-in 0.4s ease-out both',
        'slide-in-left': 'slide-in-left 0.25s cubic-bezier(0.32,0.72,0,1)',
        'word-in': 'word-in 0.45s cubic-bezier(0.22,1,0.36,1) both',
      },
    },
  },
  plugins: [],
};

export default config;
