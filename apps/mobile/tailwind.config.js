/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        primary: '#6C47FF',
        'primary-light': '#EDE9FF',
        secondary: '#FF6B6B',
        surface: '#F8F8FC',
        border: '#EEEEF5',
        'text-primary': '#1A1A2E',
        'text-secondary': '#6B6B8A',
        'text-tertiary': '#B0B0C8',
      },
    },
  },
  plugins: [],
};
