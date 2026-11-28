/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      keyframes: {
        "scan-line": {
          "0%":   { top: "0%",   opacity: "0.8" },
          "50%":  { opacity: "1" },
          "100%": { top: "100%", opacity: "0.8" },
        },
      },
      animation: {
        "scan-line": "scan-line 2s linear infinite",
      },
    },
  },
  plugins: [
    require('tailwind-scrollbar-hide')
    // ...
  ],
}
