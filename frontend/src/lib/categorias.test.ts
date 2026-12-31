import { describe, expect, it } from "vitest";
import type { Categoria, CategoriaAtributo } from "@borracharia/shared";
import { atributoChaveSchema } from "@borracharia/shared";
import { acharAba, formDaCategoria, gerarChave, montarAbas, montarCriacao, montarEdicao, normalizarUnidade, novaColuna } from "./categorias";

const attr = (chave: string, extra: Partial<CategoriaAtributo> = {}): CategoriaAtributo => ({
  id: `id-${chave}`, chave, rotulo: chave, tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ordem: 1, ativo: true, ...extra,
});
const cat = (id: string, nome: string, extra: Partial<Categoria> = {}): Categoria => ({
  id, nome, grupo: null, ordem: 1, ativa: true, totalProdutos: 0, atributos: [], ...extra,
});

describe("gerarChave", () => {
  it("tira acento e usa snake_case", () => {
    expect(gerarChave("Aplicação")).toBe("aplicacao");
    expect(gerarChave("  Tensão (V) ")).toBe("tensao_v");
  });
  it("não repete chave já usada", () => {
    expect(gerarChave("Cor", ["cor"])).toBe("cor_2");
    expect(gerarChave("Cor", ["cor", "cor_2"])).toBe("cor_3");
  });
  it("sempre respeita a regra da API", () => {
    const longo = "a".repeat(60);
    for (const r of ["", "???", "12 volts", longo, `${"a".repeat(39)} b`, "Ω", "_x_"]) {
      expect(atributoChaveSchema.safeParse(gerarChave(r)).success, r).toBe(true);
    }
    const repetida = gerarChave(longo, [gerarChave(longo)]);
    expect(repetida).toHaveLength(40);
    expect(repetida.endsWith("_2")).toBe(true);
  });
});

describe("abas", () => {
  const pneu = cat("p", "Pneu", { grupo: "Pneus" });
  const remold = cat("r", "Pneu remold", { grupo: "pneus " });
  const bateria = cat("b", "Bateria");
  it("junta por grupo, mantém a ordem e esconde categoria oculta", () => {
    const abas = montarAbas([pneu, bateria, remold, cat("x", "Velha", { ativa: false })]);
    expect(abas.map((a) => [a.id, a.rotulo, a.categorias.length])).toEqual([["p", "Pneus", 2], ["b", "Bateria", 1]]);
  });
  it("acha a aba por qualquer categoria dela; desconhecida ou ausente = Todos", () => {
    const abas = montarAbas([pneu, remold, bateria]);
    expect(acharAba(abas, "r")?.id).toBe("p");
    expect(acharAba(abas, "nada")).toBeNull();
    expect(acharAba(abas, null)).toBeNull();
  });
});

it("normalizarUnidade separa letra e cola símbolo", () => {
  expect([" mm ", "A", "%", '"', "  "].map(normalizarUnidade)).toEqual([" mm", " A", "%", '"', null]);
});

describe("montarCriacao", () => {
  it("gera chaves únicas e só manda opções em lista", () => {
    const r = montarCriacao({
      nome: "Filtro", grupo: " ", motivo: "novo tipo",
      colunas: [
        { ...novaColuna("1"), rotulo: "Aplicação", tipo: "lista", opcoes: "Óleo\n\n Ar \nAr", unidade: "mm" },
        { ...novaColuna("2"), rotulo: "aplicacao", tipo: "numero", unidade: "mm", opcoes: "resto" },
      ],
    });
    expect(r).toEqual({ ok: true, dados: {
      nome: "Filtro", grupo: null, motivo: "novo tipo",
      atributos: [
        { chave: "aplicacao", rotulo: "Aplicação", tipo: "lista", opcoes: ["Óleo", "Ar"], sufixo: null, obrigatorio: false, cobrar: true },
        { chave: "aplicacao_2", rotulo: "aplicacao", tipo: "numero", opcoes: null, sufixo: " mm", obrigatorio: false, cobrar: true },
      ],
    } });
  });
  it("aponta o erro no campo certo", () => {
    const r = montarCriacao({ nome: "", grupo: "x", motivo: "a", colunas: [{ ...novaColuna("c1") }, { ...novaColuna("c2"), rotulo: "Uso", tipo: "lista" }] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.erros).sort()).toEqual(["c1.rotulo", "c2.opcoes", "grupo", "motivo", "nome"]);
  });
});

describe("montarEdicao", () => {
  const antes = cat("b", "Bateria", { atributos: [attr("amperagem", { tipo: "numero", sufixo: " A" }), attr("marca")] });
  it("sem mudança não manda nada", () => {
    expect(montarEdicao(antes, { ...formDaCategoria(antes), motivo: "teste" })).toEqual({ ok: false, erros: { geral: "Nada foi alterado" } });
  });
  it("manda só o que mudou, com chave nova sem repetir nem as ocultas", () => {
    const comOculta = { ...antes, atributos: [...antes.atributos, attr("cor", { ativo: false })] };
    const form = formDaCategoria(comOculta);
    form.nome = "Baterias";
    form.motivo = "ajuste";
    form.colunas = [...form.colunas.map((c) => (c.chave === "marca" ? { ...c, ativo: false } : c)), { ...novaColuna("n"), rotulo: "Cor" }];
    const r = montarEdicao(comOculta, form);
    expect(r).toEqual({ ok: true, dados: {
      nome: "Baterias", motivo: "ajuste",
      atributos: [{ chave: "marca", ativo: false }],
      novosAtributos: [{ chave: "cor_2", rotulo: "Cor", tipo: "texto", opcoes: null, sufixo: null, obrigatorio: false, cobrar: true }],
    } });
  });
  it("passar uma coluna para opcional manda só isso", () => {
    const form = formDaCategoria(antes);
    form.motivo = "ajuste";
    form.colunas = form.colunas.map((c) => (c.chave === "marca" ? { ...c, cobrar: false } : c));
    expect(montarEdicao(antes, form)).toEqual({ ok: true, dados: { motivo: "ajuste", atributos: [{ chave: "marca", cobrar: false }] } });
  });
  it("erro em coluna editada aponta para ela, não para a posição na lista enviada", () => {
    const form = formDaCategoria(antes);
    form.motivo = "ajuste";
    form.colunas = form.colunas.map((c) => (c.chave === "marca" ? { ...c, rotulo: "" } : c));
    const r = montarEdicao(antes, form);
    expect(r.ok ? {} : Object.keys(r.erros)).toEqual(["id-marca.rotulo"]);
  });
});
