/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff8ff',
          100: '#dbeefe',
          200: '#bfe3fe',
          300: '#93d1fd',
          400: '#60b5fa',
          500: '#3b95f6',
          600: '#2576eb',
          700: '#1d60d8',
          800: '#1e4faf',
          900: '#1e448a',
        }
      }
    },
  },
  plugins: [],
}
