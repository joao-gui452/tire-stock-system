import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import { CURVA, duracoesTailwind, variaveisDeMovimento } from "./src/lib/movimento";
import { CLASSE_ESCURO, cor, escala, variaveisDoTema } from "./src/lib/paleta";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  // As cores já trocam sozinhas pela paleta; `dark:` fica só para exceções e segue a mesma classe do <html>.
  darkMode: ["selector", `.${CLASSE_ESCURO}`],
  theme: {
    extend: {
      colors: {
        marca: { DEFAULT: cor("marca"), escuro: cor("marca-escuro"), claro: cor("marca-claro") },
        fundo: cor("fundo"),
        neutral: escala("neutral"),
        red: escala("red"),
        amber: escala("amber"),
        emerald: escala("emerald"),
      },
      // Fundos que não podem seguir a cor de texto de mesmo nome: cartões e botões com texto branco.
      backgroundColor: {
        white: cor("superficie"),
        veu: cor("veu"),
        marca: { DEFAULT: cor("fundo-marca"), escuro: cor("fundo-marca-escuro") },
        red: { 600: cor("fundo-red-600"), 700: cor("fundo-red-700") },
        neutral: { 300: cor("fundo-neutral-300") },
      },
      borderColor: { DEFAULT: cor("linha").replace("<alpha-value>", "1") },
      transitionDuration: duracoesTailwind(),
      transitionTimingFunction: CURVA,
      spacing: { "nav-inferior": "4.25rem" },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ":root": { colorScheme: "light", ...variaveisDoTema("claro"), ...variaveisDeMovimento() },
        [`:root.${CLASSE_ESCURO}`]: { colorScheme: "dark", ...variaveisDoTema("escuro") },
      });
    }),
  ],
};

export default config;
