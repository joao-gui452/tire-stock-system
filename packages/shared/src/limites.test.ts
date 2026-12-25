import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { listaLimitada, registroLimitado } from "./limites.js";
import { compraConfirmarSchema } from "./compras.js";
import { atributosProdutoSchema, movimentoLoteSchema, produtoLoteSchema } from "./schemas.js";
import { vendaInputSchema } from "./vendas.js";

const GIGANTE = Array.from({ length: 50_000 }, () => ({}));

describe("listaLimitada", () => {
  it("acima do máximo, recusa sem olhar nenhum item", () => {
    const olhar = vi.fn(() => true);
    const r = listaLimitada(z.custom(olhar), { max: 3 }).safeParse([1, 2, 3, 4]);
    expect(r.error?.issues.map((i) => i.message)).toEqual(["No máximo 3 itens"]);
    expect(olhar).not.toHaveBeenCalled();
  });

  it("dentro do limite, continua apontando o item errado, o tipo errado e o mínimo", () => {
    const s = listaLimitada(z.number(), { min: 1, max: 3, mensagemMin: "Vazia" });
    expect(s.parse([1, 2, 3])).toEqual([1, 2, 3]);
    expect(s.safeParse([1, "x"]).error?.issues[0]?.path).toEqual([1]);
    expect(s.safeParse([]).error?.issues[0]?.message).toBe("Vazia");
    expect(s.safeParse(undefined).success).toBe(false);
    expect(s.safeParse({ length: 1 }).success).toBe(false);
  });
});

describe("registroLimitado", () => {
  it("limita a quantidade e o tamanho das chaves sem olhar os valores", () => {
    const olhar = vi.fn(() => true);
    const s = registroLimitado(z.custom(olhar), { max: 2, chaveMax: 5 });
    expect(s.safeParse({ a: 1, b: 1, c: 1 }).success).toBe(false);
    expect(s.safeParse({ abcdef: 1 }).success).toBe(false);
    expect(olhar).not.toHaveBeenCalled();
    expect(s.safeParse({ a: 1, b: 1 }).success).toBe(true);
    expect(s.safeParse(null).success).toBe(false);
  });
});

describe("pedidos que chegam de fora", () => {
  it.each([
    ["venda", vendaInputSchema, { itens: GIGANTE }],
    ["compra", compraConfirmarSchema, { motivo: "Teste", itens: GIGANTE }],
    ["movimento", movimentoLoteSchema, { motivo: "Teste", itens: GIGANTE }],
    ["produtos em lote", produtoLoteSchema, { motivo: "Teste", itens: GIGANTE }],
    ["atributos", atributosProdutoSchema, Object.fromEntries(GIGANTE.map((v, i) => [`k${i}`, v]))],
  ])("%s com 50 mil itens errados gera poucos erros", (_nome, schema, corpo) => {
    expect(schema.safeParse(corpo).error?.issues.length).toBeLessThan(5);
  });

  it("nenhum schema usa z.array(...).max(...): o máximo ali não protege", () => {
    const pasta = new URL(".", import.meta.url);
    const errados = readdirSync(pasta).filter((f) => f.endsWith(".ts") && !/limites|test/.test(f))
      .filter((f) => /z\s*\.array\([^\n]*\)\s*(\.min\([^)]*\)\s*)?\.max\(/.test(readFileSync(new URL(f, pasta), "utf8")));
    expect(errados).toEqual([]);
  });
});
