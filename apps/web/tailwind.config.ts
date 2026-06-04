import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Randvy design — emerald palette + warm neutrals
        primary: {
          DEFAULT: '#0c8a5c',
          50: '#e8f6ef',
          100: '#c6e9d6',
          200: '#9be8c6',
          300: '#6dd6a8',
          400: '#3fc089',
          500: '#15a06a',
          600: '#0c8a5c',
          700: '#0a6b49',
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
          DEFAULT: '#f4f7f5',
          dim: '#e7ece9',
          low: '#f4f7f5',
          card: '#ffffff',
          high: '#e7ece9',
        },
        ink: {
          DEFAULT: '#15211d',
          mid: '#46544e',
          dim: '#717f79',
        },
        border: {
          DEFAULT: '#e7ece9',
          soft: '#e7ece9',
        },
        success: '#16a34a',
        warning: '#F59E0B',
        danger: '#ba1a1a',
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
    },
  },
  plugins: [],
};

export default config;
