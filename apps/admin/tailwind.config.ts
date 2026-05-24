import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        primary: '#6C47FF',
        surface: '#F8F8FC',
        sidebar: '#1A1A2E',
      },
    },
  },
  plugins: [],
};

export default config;
