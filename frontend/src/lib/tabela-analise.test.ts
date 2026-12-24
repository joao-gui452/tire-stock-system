import { describe, expect, it } from "vitest";
import type { MargemProduto } from "@borracharia/shared";
import { TIPOS, extrairMedida, formatarMedida, montarLinhas, tipoPorId, totaisPorTipo, totalizar } from "./tabela-analise";

function prod(nome: string, categoria: MargemProduto["categoria"], r: Partial<MargemProduto> = {}): MargemProduto {
  return {
    produtoId: "00000000-0000-4000-8000-000000000000", nome, categoria, semCusto: false,
    unidades: 1, receita: 100, lucro: 20, margem: 0.2, receitaSemCusto: 0, ...r,
  };
}

const PRODUTOS: MargemProduto[] = [
  prod("Pneu 1757013", "Pneu", { lucro: 300, receita: 900, unidades: 6, margem: 0.33 }),
  prod("Pneu 1757013 (Remold)", "Pneu remold", { lucro: 100, receita: 400, unidades: 4, margem: 0.25 }),
  prod("Pneu 2056515", "Pneu", { lucro: 500, receita: 1500, unidades: 3, margem: 0.4 }),
  prod("Bateria Moura 60A", "Bateria", { lucro: 150, receita: 600, unidades: 2, margem: 0.25 }),
  prod("Bateria MaxFor 100A", "Bateria", { lucro: 250, receita: 1000, unidades: 2, margem: 0.25 }),
  prod("Óleo 5W30 Sentético", "Óleo", { lucro: 50, receita: 200, unidades: 10, margem: null, receitaSemCusto: 200 }),
];

describe("extrairMedida", () => {
  it("lê o formato compacto, a barra e o 185R14", () => {
    expect(extrairMedida("Pneu 1757013")).toEqual({ largura: 175, perfil: 70, aro: 13 });
    expect(extrairMedida("Pneu 175/70 R13")).toEqual({ largura: 175, perfil: 70, aro: 13 });
    expect(extrairMedida("Pneu 185R14 (Remold)")).toEqual({ largura: 185, perfil: null, aro: 14 });
  });
  it("devolve null quando não há medida", () => {
    expect(extrairMedida("Aro 15 liga (conjunto)")).toBeNull();
    expect(formatarMedida(null)).toBe("");
  });
});

describe("tipos e atributos", () => {
  it("pneus: medida, aro e tipo novo/remold", () => {
    const l = montarLinhas(PRODUTOS, tipoPorId("pneus"));
    expect(l).toHaveLength(3);
    expect(l[0]?.atributos).toMatchObject({ medida: "175/70 R13", aro: "13", largura: "175", perfil: "70", tipo: "Novo" });
    expect(l[1]?.atributos.tipo).toBe("Remold");
  });
  it("baterias: amperagem e marca; sem misturar pneus", () => {
    const l = montarLinhas(PRODUTOS, tipoPorId("baterias"));
    expect(l.map((x) => x.atributos.amperagem)).toEqual(["60", "100"]);
    expect(l.map((x) => x.atributos.marca)).toEqual(["Moura", "MaxFor"]);
  });
  it("óleos: normaliza a viscosidade", () => {
    expect(montarLinhas(PRODUTOS, tipoPorId("oleos"))[0]?.atributos.viscosidade).toBe("5W-30");
  });
  it("câmaras e rodas: aro", () => {
    const camara = montarLinhas([prod("Câmara de ar 15", "Câmara de ar"), prod("Câmara de ar moto 46017", "Câmara de ar")], tipoPorId("camaras"));
    expect(camara.map((x) => x.atributos.aro)).toEqual(["15", null]);
    expect(camara.map((x) => x.atributos.aplicacao)).toEqual(["Carro", "Moto"]);
    expect(montarLinhas([prod("Aro 14 liga (conjunto)", "Roda")], tipoPorId("rodas"))[0]?.atributos.aro).toBe("14");
  });
  it("resumo junta tudo, sem atributos", () => {
    const l = montarLinhas(PRODUTOS, tipoPorId("resumo"));
    expect(l).toHaveLength(6);
    expect(l[0]?.atributos).toEqual({});
  });
  it("blocos: só tipos com produtos, e o total do resumo soma tudo", () => {
    const blocos = totaisPorTipo(PRODUTOS);
    expect(blocos.map((b) => b.tipo.id)).toEqual(["resumo", "pneus", "baterias", "oleos"]);
    expect(blocos[0]?.totais.lucro).toBe(1350);
    expect(TIPOS.every((t) => t.id === "resumo" || t.categorias.length > 0)).toBe(true);
  });
});

describe("totalizar", () => {
  it("totais ignoram receita sem custo na margem", () => {
    const t = totalizar(PRODUTOS);
    expect(t).toMatchObject({ linhas: 6, unidades: 27, receita: 4600, lucro: 1350 });
    expect(t.margem).toBeCloseTo(1350 / 4400, 5);
  });
});
