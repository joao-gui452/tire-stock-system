import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        marca: { DEFAULT: "#e8590c", escuro: "#c2410c", claro: "#fff4ec" },
        fundo: "#f6f6f4",
      },
      spacing: { "nav-inferior": "4.25rem" },
    },
  },
  plugins: [],
};

export default config;
