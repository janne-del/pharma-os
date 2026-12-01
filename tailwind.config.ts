import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { 50: "#ecfdf5", 100: "#d1fae5", 200: "#a7f3d0", 300: "#6ee7b7", 400: "#34d399", 500: "#10b981", 600: "#059669", 700: "#047857", 800: "#065f46", 900: "#064e3b", 950: "#022c22" },
        ink: { 50: "#f7f8f8", 100: "#eef0f0", 200: "#dfe3e2", 300: "#c4cbca", 400: "#98a3a1", 500: "#6b7775", 600: "#4f5a58", 700: "#3c4544", 800: "#262d2c", 900: "#1a1f1e", 950: "#0f1312" },
        surface: "#f6f8f7",
      },
      fontFamily: { sans: ["var(--font-sans)", "system-ui", "sans-serif"] },
      boxShadow: { card: "0 1px 2px rgba(16,24,40,.04), 0 1px 3px rgba(16,24,40,.06)", pop: "0 10px 30px -10px rgba(16,24,40,.25)" },
      borderRadius: { xl: "0.875rem" },
      keyframes: { in: { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "none" } } },
      animation: { in: "in .16s ease-out" },
    },
  },
  plugins: [],
} satisfies Config;
