import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        // Mobile theme paralel — teal palette
        primary: {
          DEFAULT: '#00535b',
          50: '#e6f3f4',
          100: '#9ff0fb',
          200: '#82d3de',
          300: '#5fb8c4',
          400: '#3a99a6',
          500: '#006d77',
          600: '#00535b',
          700: '#01544f',
          800: '#013f3b',
          900: '#012e2a',
          container: '#006d77',
          light: '#9ff0fb',
        },
        secondary: {
          DEFAULT: '#725950',
          container: '#fddbd0',
        },
        surface: {
          DEFAULT: '#fbf8ff',
          dim: '#d7d8f4',
          low: '#f4f2ff',
          card: '#ffffff',
          high: '#e6e6ff',
        },
        ink: {
          DEFAULT: '#181a2e',
          mid: '#3e494a',
          dim: '#6f797a',
        },
        border: {
          DEFAULT: '#bec8ca',
          soft: 'rgba(190, 200, 202, 0.4)',
        },
        success: '#2d6a4f',
        warning: '#F59E0B',
        danger: '#ba1a1a',
        star: '#FFB800',
      },
      fontFamily: {
        sans: ['var(--font-hanken)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '16px',
        xl: '24px',
        '2xl': '32px',
      },
      boxShadow: {
        soft: '0 2px 8px rgba(0, 109, 119, 0.06)',
        card: '0 6px 16px rgba(0, 109, 119, 0.08)',
        lift: '0 12px 32px rgba(0, 109, 119, 0.10)',
      },
      maxWidth: {
        container: '1280px',
      },
    },
  },
  plugins: [],
};

export default config;
