/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './src/**/*.{js,jsx,ts,tsx}'],
  darkMode: 'class',
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        primary: '#0c8a5c',
        'primary-light': '#e8f6ef',
        secondary: '#46544e',
        surface: '#f4f7f5',
        border: '#e7ece9',
        'text-primary': '#15211d',
        'text-secondary': '#46544e',
        'text-tertiary': '#717f79',
      },
    },
  },
  plugins: [],
};
