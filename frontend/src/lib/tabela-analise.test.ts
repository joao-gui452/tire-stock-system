import { describe, expect, it } from "vitest";
import type { MargemProduto } from "@borracharia/shared";
import {
  FILTROS_VAZIOS, GRUPO_PNEUS, extrairMedida, filtrar, formatarMedida, montarLinhas, opcoesMedida, ordenar, totalizar,
} from "./tabela-analise";

function prod(nome: string, categoria: MargemProduto["categoria"], r: Partial<MargemProduto> = {}): MargemProduto {
  return {
    produtoId: "00000000-0000-4000-8000-000000000000", nome, categoria, semCusto: false,
    unidades: 1, receita: 100, lucro: 20, margem: 0.2, receitaSemCusto: 0, ...r,
  };
}

describe("extrairMedida", () => {
  it("lê o formato compacto da planilha", () => {
    expect(extrairMedida("Pneu 1757013")).toEqual({ largura: 175, perfil: 70, aro: 13 });
    expect(extrairMedida("Pneu 2056515 (Remold)")).toEqual({ largura: 205, perfil: 65, aro: 15 });
  });
  it("lê 175/70 R13 e 185R14", () => {
    expect(extrairMedida("Pneu 175/70 R13")).toEqual({ largura: 175, perfil: 70, aro: 13 });
    expect(extrairMedida("Pneu 185R14 (Remold)")).toEqual({ largura: 185, perfil: null, aro: 14 });
  });
  it("devolve null quando não há medida", () => {
    expect(extrairMedida("Aro 15 liga (conjunto)")).toBeNull();
    expect(extrairMedida("Óleo 5W-30 1L")).toBeNull();
  });
  it("formata a medida", () => {
    expect(formatarMedida({ largura: 175, perfil: 70, aro: 13 })).toBe("175/70 R13");
    expect(formatarMedida({ largura: 185, perfil: null, aro: 14 })).toBe("185 R14");
    expect(formatarMedida(null)).toBe("");
  });
});

describe("filtrar / ordenar / totalizar", () => {
  const linhas = montarLinhas([
    prod("Pneu 1757013", "Pneu", { lucro: 300, receita: 900, unidades: 6, margem: 0.33 }),
    prod("Pneu 1757013 (Remold)", "Pneu remold", { lucro: 100, receita: 400, unidades: 4, margem: 0.25 }),
    prod("Pneu 2056515", "Pneu", { lucro: 500, receita: 1500, unidades: 3, margem: 0.4 }),
    prod("Óleo 5W-30 1L", "Óleo", { lucro: 50, receita: 200, unidades: 10, margem: null, receitaSemCusto: 200 }),
  ]);

  it("grupo Pneus junta novos e remold e exclui o resto", () => {
    expect(filtrar(linhas, { ...FILTROS_VAZIOS, categoria: GRUPO_PNEUS })).toHaveLength(3);
  });
  it("filtra por aro e largura (tamanho)", () => {
    const r = filtrar(linhas, { ...FILTROS_VAZIOS, categoria: GRUPO_PNEUS, aro: "13" });
    expect(r.map((l) => l.nome)).toEqual(["Pneu 1757013", "Pneu 1757013 (Remold)"]);
    expect(filtrar(linhas, { ...FILTROS_VAZIOS, largura: "205" })).toHaveLength(1);
  });
  it("busca ignora acento e caixa", () => {
    expect(filtrar(linhas, { ...FILTROS_VAZIOS, texto: "OLEO" })).toHaveLength(1);
  });
  it("mínimos numéricos; margem em %", () => {
    expect(filtrar(linhas, { ...FILTROS_VAZIOS, minLucro: "200" })).toHaveLength(2);
    expect(filtrar(linhas, { ...FILTROS_VAZIOS, minMargem: "30" }).map((l) => l.nome)).toEqual(["Pneu 1757013", "Pneu 2056515"]);
  });
  it("ordena por lucro desc e manda margem vazia para o fim", () => {
    expect(ordenar(linhas, "lucro", "desc")[0]?.nome).toBe("Pneu 2056515");
    expect(ordenar(linhas, "margem", "desc").at(-1)?.nome).toBe("Óleo 5W-30 1L");
    expect(ordenar(linhas, "margem", "asc").at(-1)?.nome).toBe("Óleo 5W-30 1L");
  });
  it("totais ignoram receita sem custo na margem", () => {
    const t = totalizar(linhas);
    expect(t).toMatchObject({ linhas: 4, unidades: 23, receita: 3000, lucro: 950 });
    expect(t.margem).toBeCloseTo(950 / 2800, 5);
  });
  it("opções de tamanho vêm ordenadas e sem repetição", () => {
    expect(opcoesMedida(linhas, "aro")).toEqual(["13", "15"]);
    expect(opcoesMedida(linhas, "largura")).toEqual(["175", "205"]);
  });
});
