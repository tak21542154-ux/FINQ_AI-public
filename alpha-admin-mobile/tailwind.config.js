/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        alpha: {
          red: '#c01535',
          bg: '#f5f7fb',
          card: '#ffffff',
          text: '#333333',
          muted: '#888888',
        },
      },
    },
  },
  plugins: [],
}
