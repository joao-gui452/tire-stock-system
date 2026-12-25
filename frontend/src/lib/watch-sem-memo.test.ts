import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL("../", import.meta.url));

/** Variáveis vindas de `watch(...)` que aparecem nas dependências de um hook (useMemo, useCallback, useEffect). */
function watchEmDependencias(codigo: string): string[] {
  const observadas = [...codigo.matchAll(/const\s+(\w+)\s*=\s*(?:\w+\.)?watch\(/g)].flatMap((m) => m[1] ?? []);
  const dependencias = [...codigo.matchAll(/,\s*\[([^[\]]*)\],?\s*\)/g)].flatMap((m) => (m[1] ?? "").split(",").map((d) => d.trim()));
  return observadas.filter((v) => dependencias.includes(v));
}

/**
 * O react-hook-form altera listas e objetos no lugar: `watch("itens")` pode devolver a mesma referência com
 * valores novos, e um hook que dependa dela não roda de novo (foi assim que o total da venda ficou parado).
 */
describe("watch() fora das dependências de hooks", () => {
  it("o detector pega o padrão e deixa passar o cálculo direto", () => {
    expect(watchEmDependencias('const itens = watch("itens");\nconst r = useMemo(\n  () => somar(itens),\n  [itens],\n);')).toEqual(["itens"]);
    expect(watchEmDependencias('const itens = watch("itens");\nconst r = somar(itens);\nconst t = useMemo(() => f(x), [x]);')).toEqual([]);
  });

  it("nenhuma tela usa o padrão", () => {
    const arquivos = readdirSync(RAIZ, { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && d.name.endsWith(".tsx"))
      .map((d) => join(d.parentPath, d.name));
    expect(arquivos.length).toBeGreaterThan(0);
    expect(arquivos.flatMap((a) => watchEmDependencias(readFileSync(a, "utf8")).map((v) => `${relative(RAIZ, a)}: ${v}`))).toEqual([]);
  });
});
