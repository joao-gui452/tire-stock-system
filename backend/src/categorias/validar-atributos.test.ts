import { describe, expect, it } from "vitest";
import { validarAtributosProduto, atributoEntradaSchema, categoriaInputSchema } from "@borracharia/shared";

const defs = [
  { chave: "amperagem", rotulo: "Amperagem", tipo: "numero" as const, opcoes: null, obrigatorio: true, ativo: true },
  { chave: "marca", rotulo: "Marca", tipo: "texto" as const, opcoes: null, obrigatorio: false, ativo: true },
  { chave: "uso", rotulo: "Uso", tipo: "lista" as const, opcoes: ["Carro", "Moto"], obrigatorio: false, ativo: true },
  { chave: "antigo", rotulo: "Antigo", tipo: "texto" as const, opcoes: null, obrigatorio: false, ativo: false },
];
const validar = (a: Record<string, string | number | null>, exigir = true) =>
  validarAtributosProduto(defs, a, { categoria: "Bateria", exigirObrigatorios: exigir });

describe("validarAtributosProduto", () => {
  it("aceita valores válidos e descarta null/vazio", () => {
    expect(validar({ amperagem: 60, marca: " Moura ", uso: "Carro" })).toEqual({ valores: { amperagem: 60, marca: "Moura", uso: "Carro" }, naoSeAplica: [], erros: [] });
    expect(validar({ amperagem: 60, marca: null, uso: "" }).valores).toEqual({ amperagem: 60 });
  });
  it("número precisa ser número", () => {
    expect(validar({ amperagem: "60" }).erros).toEqual(["Amperagem deve ser um número"]);
    expect(validar({ amperagem: -1 }).erros[0]).toContain("entre 0 e");
  });
  it("lista só aceita opção existente", () => {
    expect(validar({ amperagem: 1, uso: "Caminhão" }).erros[0]).toBe('Uso: "Caminhão" não é uma opção válida (Carro, Moto)');
  });
  it("chave inexistente ou oculta é erro", () => {
    expect(validar({ amperagem: 1, cor: "azul" }).erros).toEqual(['O atributo "cor" não existe na categoria "Bateria"']);
    expect(validar({ amperagem: 1, antigo: "x" }).erros).toHaveLength(1);
  });
  it("obrigatório só é exigido quando pedido", () => {
    expect(validar({}).erros).toEqual(['Amperagem é obrigatório para a categoria "Bateria"']);
    expect(validar({}, false).erros).toEqual([]);
  });
});

describe("não se aplica", () => {
  const marcar = (a: Record<string, string | number | null>, naoSeAplica: string[]) => validarAtributosProduto(defs, a, { categoria: "Bateria", exigirObrigatorios: true, naoSeAplica });
  it("dispensa até o obrigatório e não repete", () => {
    expect(marcar({}, ["amperagem", "amperagem"])).toEqual({ valores: {}, naoSeAplica: ["amperagem"], erros: [] });
  });
  it("só chave visível da categoria e sem valor", () => {
    expect(marcar({ amperagem: 1 }, ["cor"]).erros).toEqual(['O atributo "cor" não existe na categoria "Bateria"']);
    expect(marcar({ amperagem: 1 }, ["antigo"]).erros).toHaveLength(1);
    expect(marcar({ amperagem: 60 }, ["amperagem"]).erros).toEqual(['Amperagem está com valor: apague o valor antes de marcar "Não se aplica"']);
  });
});

describe("schemas de categoria", () => {
  it("característica nasce cobrada, e a opcional não pode ser obrigatória", () => {
    const a = { chave: "cor", rotulo: "Cor", tipo: "texto" };
    expect(atributoEntradaSchema.parse(a).cobrar).toBe(true);
    expect(atributoEntradaSchema.safeParse({ ...a, cobrar: false }).success).toBe(true);
    expect(atributoEntradaSchema.safeParse({ ...a, cobrar: false, obrigatorio: true }).success).toBe(false);
  });
  it("lista exige opções e os outros tipos não aceitam", () => {
    expect(atributoEntradaSchema.safeParse({ chave: "uso", rotulo: "Uso", tipo: "lista" }).success).toBe(false);
    expect(atributoEntradaSchema.safeParse({ chave: "uso", rotulo: "Uso", tipo: "texto", opcoes: ["a"] }).success).toBe(false);
    expect(atributoEntradaSchema.safeParse({ chave: "uso", rotulo: "Uso", tipo: "lista", opcoes: ["a"] }).success).toBe(true);
  });
  it("chave estável em minúsculas e sem repetição", () => {
    expect(atributoEntradaSchema.safeParse({ chave: "Aro", rotulo: "Aro", tipo: "numero" }).success).toBe(false);
    const a = { chave: "aro", rotulo: "Aro", tipo: "numero" };
    expect(categoriaInputSchema.safeParse({ nome: "Acessório", atributos: [a, a], motivo: "teste" }).success).toBe(false);
  });
  it("motivo é obrigatório", () => {
    expect(categoriaInputSchema.safeParse({ nome: "Acessório", motivo: "ab" }).success).toBe(false);
  });
});
