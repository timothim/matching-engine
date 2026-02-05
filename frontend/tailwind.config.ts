import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Trading colors
        bid: {
          DEFAULT: "#22c55e",
          light: "#4ade80",
          dark: "#16a34a",
          bg: "rgba(34, 197, 94, 0.1)",
        },
        ask: {
          DEFAULT: "#ef4444",
          light: "#f87171",
          dark: "#dc2626",
          bg: "rgba(239, 68, 68, 0.1)",
        },
        // Dark theme
        surface: {
          DEFAULT: "#1a1a2e",
          light: "#25253a",
          dark: "#12121f",
        },
      },
      fontFamily: {
        mono: ["JetBrains Mono", "Menlo", "Monaco", "Consolas", "monospace"],
      },
      animation: {
        "flash-green": "flash-green 0.5s ease-out",
        "flash-red": "flash-red 0.5s ease-out",
      },
      keyframes: {
        "flash-green": {
          "0%": { backgroundColor: "rgba(34, 197, 94, 0.3)" },
          "100%": { backgroundColor: "transparent" },
        },
        "flash-red": {
          "0%": { backgroundColor: "rgba(239, 68, 68, 0.3)" },
          "100%": { backgroundColor: "transparent" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
