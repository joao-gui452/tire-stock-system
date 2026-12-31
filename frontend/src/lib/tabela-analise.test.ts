import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo, MargemProduto } from "@borracharia/shared";
import { montarAbas, produtosDaAba } from "./categorias";
import { colunasDaAba } from "./produtos-tabela";
import { abasComLinhas, ordenarColunas, totalizar } from "./tabela-analise";
import { FILTROS_VAZIOS, filtrar, ordenar, valoresDaColuna, type ColunaDados, type Filtros } from "./tabela-planilha";

const attr = (chave: string, tipo: CategoriaAtributo["tipo"], extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({
  id: chave, chave, rotulo: chave, tipo, opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra,
});
const cat = (nome: string, atributos: CategoriaAtributo[], extra: Partial<Categoria> = {}): Categoria => ({
  id: nome, nome, grupo: null, ordem: 1, ativa: true, totalProdutos: 0, atributos, ...extra,
});
const MEDIDA = [attr("aro", "numero", { sufixo: '"' }), attr("largura", "numero", { sufixo: " mm" }), attr("perfil", "numero", { sufixo: "%" })];
const CATEGORIAS: Categoria[] = [
  cat("Pneu", MEDIDA, { grupo: "Pneus" }),
  cat("Bateria", [attr("amperagem", "numero", { sufixo: " A" }), attr("marca", "texto")]),
  cat("Pneu remold", MEDIDA, { grupo: "Pneus" }),
  cat("Óleo", [attr("viscosidade", "texto")]),
  cat("Roda", [attr("aro", "numero")]),
  cat("Filtro", [attr("tipo_filtro", "lista", { opcoes: ["Óleo", "Ar"] }), attr("serve_em", "texto"), attr("rosca", "numero", { sufixo: " mm" })]),
];

function prod(nome: string, categoria: string, atributos: MargemProduto["atributos"], r: Partial<MargemProduto> = {}): MargemProduto {
  return {
    produtoId: nome, nome, categoria, categoriaId: categoria, atributos, atributosNa: [], medida: null, semCusto: false,
    unidades: 1, receita: 100, lucro: 20, margem: 0.2, receitaSemCusto: 0, ...r,
  };
}

/** Mesmos números do teste de antes da mudança. Os nomes contradizem as características de propósito. */
const PRODUTOS: MargemProduto[] = [
  prod("Pneu Kordiak", "Pneu", { largura: 175, perfil: 70, aro: 13 }, { medida: "175/70 R13", lucro: 300, receita: 900, unidades: 6, margem: 0.33 }),
  prod("Pneu Kordiak recuperado", "Pneu remold", { largura: 175, perfil: 70, aro: 13 }, { medida: "175/70 R13", lucro: 100, receita: 400, unidades: 4, margem: 0.25 }),
  prod("Pneu 1757013", "Pneu", { largura: 205, perfil: 65, aro: 15 }, { medida: "205/65 R15", lucro: 500, receita: 1500, unidades: 3, margem: 0.4 }),
  prod("Bateria Fulgor 45A", "Bateria", { amperagem: 60, marca: "Nortec" }, { lucro: 150, receita: 600, unidades: 2, margem: 0.25 }),
  prod("Bateria cem", "Bateria", { amperagem: 100, marca: "Fulgor" }, { lucro: 250, receita: 1000, unidades: 2, margem: 0.25 }),
  prod("Óleo sintético", "Óleo", { viscosidade: "5W-30" }, { lucro: 50, receita: 200, unidades: 10, margem: null, receitaSemCusto: 200 }),
];
const FILTROS = [
  prod("F1", "Filtro", { tipo_filtro: "Ar", serve_em: "Hatch", rosca: 9.5 }),
  prod("F2", "Filtro", { tipo_filtro: "Óleo", serve_em: "Carreta", rosca: 20 }),
  prod("F3", "Filtro", { tipo_filtro: "Óleo" }),
];

const abaDe = (rotulo: string, produtos: readonly MargemProduto[]) => {
  const aba = abasComLinhas(CATEGORIAS, produtos).find((a) => a.rotulo === rotulo);
  if (!aba) throw new Error(`sem a aba ${rotulo}`);
  return aba;
};
const tabela = (rotulo: string, produtos: readonly MargemProduto[]) => {
  const aba = abaDe(rotulo, produtos);
  return { linhas: produtosDaAba(produtos, aba), colunas: colunasDaAba<MargemProduto>(aba.categorias) };
};
const celulas = (l: MargemProduto | undefined, colunas: ReadonlyArray<ColunaDados<MargemProduto>>) =>
  Object.fromEntries(colunas.map((c) => [c.chave, l ? c.valor(l) : undefined]));

describe("abas das análises", () => {
  it("seguem a ordem de Produtos, juntam o grupo e só mostram as que têm linhas", () => {
    expect(abasComLinhas(CATEGORIAS, PRODUTOS).map((a) => a.rotulo)).toEqual(["Pneus", "Bateria", "Óleo"]);
    expect(abaDe("Pneus", PRODUTOS)).toEqual(montarAbas(CATEGORIAS)[0]);
  });
  it("categoria criada pelo dono aparece sozinha; a oculta fica só no resumo", () => {
    const todos = [...PRODUTOS, ...FILTROS];
    expect(abasComLinhas(CATEGORIAS, todos).map((a) => a.rotulo)).toEqual(["Pneus", "Bateria", "Óleo", "Filtro"]);
    const comOculta = CATEGORIAS.map((c) => (c.nome === "Filtro" ? { ...c, ativa: false } : c));
    expect(abasComLinhas(comOculta, todos).map((a) => a.rotulo)).toEqual(["Pneus", "Bateria", "Óleo"]);
    expect(produtosDaAba(todos, null)).toHaveLength(9);
  });
});

describe("colunas das análises", () => {
  it("valores vêm das características, nunca do nome", () => {
    const pneus = tabela("Pneus", PRODUTOS);
    expect(celulas(pneus.linhas[2], pneus.colunas)).toEqual({ medida: "205/65 R15", tipo: "Pneu", "attr:aro": "15", "attr:largura": "205", "attr:perfil": "65" });
    expect(celulas(pneus.linhas[1], pneus.colunas)).toMatchObject({ tipo: "Pneu remold" });
    const baterias = tabela("Bateria", PRODUTOS);
    expect(celulas(baterias.linhas[0], baterias.colunas)).toEqual({ "attr:amperagem": "60", "attr:marca": "Nortec" });
  });
  it("medida ou categoria junto do nome, depois os números, depois o resto", () => {
    const c = (chave: string) => ({ chave });
    const ordem = (proprias: string[]) => ordenarColunas(c("nome"), proprias.map(c), [c("lucro")]).map((x) => x.chave);
    expect(ordem(["medida", "tipo", "attr:aro"])).toEqual(["nome", "medida", "lucro", "tipo", "attr:aro"]);
    expect(ordem(["categoria"])).toEqual(["nome", "categoria", "lucro"]);
  });
  it("filtra por número, texto e lista, e ordena número como número", () => {
    const { linhas, colunas } = tabela("Filtro", FILTROS);
    const nomes = (valores: Filtros["valores"]) => filtrar(linhas, colunas, { ...FILTROS_VAZIOS, valores }).map((l) => l.nome);
    expect(nomes({ "attr:rosca": ["9,5"] })).toEqual(["F1"]);
    expect(nomes({ "attr:serve_em": ["Carreta"] })).toEqual(["F2"]);
    expect(nomes({ "attr:tipo_filtro": ["Óleo"] })).toEqual(["F2", "F3"]);
    expect(nomes({ "attr:tipo_filtro": ["Óleo"], "attr:rosca": [""] })).toEqual(["F3"]);
    const rosca = colunas.find((c) => c.chave === "attr:rosca");
    if (!rosca) throw new Error("sem a coluna rosca");
    expect(valoresDaColuna(linhas, rosca)).toEqual(["9,5", "20", ""]);
    expect(ordenar(linhas, rosca, "desc").map((l) => l.nome)).toEqual(["F2", "F1", "F3"]);
  });
});

describe("totalizar", () => {
  it("totais ignoram receita sem custo na margem", () => {
    const t = totalizar(PRODUTOS);
    expect(t).toMatchObject({ linhas: 6, unidades: 27, receita: 4600, lucro: 1350 });
    expect(t.margem).toBeCloseTo(1350 / 4400, 5);
  });
  it("as abas somam o mesmo que o resumo", () => {
    const partes = abasComLinhas(CATEGORIAS, PRODUTOS).map((a) => totalizar(produtosDaAba(PRODUTOS, a)));
    expect(partes.map((p) => [p.linhas, p.unidades, p.receita, p.lucro])).toEqual([[3, 13, 2800, 900], [2, 4, 1600, 400], [1, 10, 200, 50]]);
  });
});
