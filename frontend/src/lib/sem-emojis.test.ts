import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL("../../../", import.meta.url));
const PASTAS = ["frontend/src", "backend/src", "packages/shared/src"];

/**
 * Emojis e símbolos usados como ícone (U+2600 a U+27BF inclui os sinais de certo e de X).
 * Setas (U+2190 a U+21FF) e os símbolos de marca são texto comum, a não ser com o seletor de emoji (U+FE0F).
 */
const EMOJI = /(?![\u2190-\u21FF\u00A9\u00AE\u2122])\p{Extended_Pictographic}|\p{Emoji_Presentation}|[\u2600-\u27BF\uFE0F\u20E3]/u;

describe("sem emojis no código", () => {
  it("o padrão pega emojis e deixa passar texto comum", () => {
    for (const s of ["\u{1F44D}", "\u26A0", "\u2705", "\u2715", "\u2194\uFE0F"]) expect(s).toMatch(EMOJI);
    expect("Óleo 5W30 · 2 × R$ 10,00 → 20 ▲ ▼ ↕ ▾ …").not.toMatch(EMOJI);
  });

  it.each(PASTAS)("%s não tem emoji (use lucide-react ou texto)", (pasta) => {
    const arquivos = readdirSync(join(RAIZ, pasta), { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && /\.(tsx?|css)$/.test(d.name))
      .map((d) => join(d.parentPath, d.name));
    expect(arquivos.length).toBeGreaterThan(0);
    const achados = arquivos.flatMap((arquivo) =>
      readFileSync(arquivo, "utf8").split("\n").flatMap((linha, i) =>
        EMOJI.test(linha) ? [`${relative(RAIZ, arquivo)}:${i + 1}: ${linha.trim()}`] : []));
    expect(achados).toEqual([]);
  });
});
