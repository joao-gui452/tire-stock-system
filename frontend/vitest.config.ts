import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// O tsconfig deixa o JSX para o Next transformar; nos testes quem faz isso é o Vite. O atalho "@/" é o mesmo de lá.
export default defineConfig({
  esbuild: { jsx: "automatic" },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
});
