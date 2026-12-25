import { describe, expect, it } from "vitest";
import { z } from "zod";
import { categoriaInputSchema, clienteInputSchema, compraConfirmarSchema, loginSchema, mensagemInputSchema, motivoSchema, movimentoLoteSchema, produtoInputSchema, vendaInputSchema } from "./index.js";

const mensagens = (schema: z.ZodTypeAny, dado: unknown): string[] => {
  const r = schema.safeParse(dado);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const INGLES = /\b(invalid|must|required|expected|received|string|number|should|contain|least|most|unrecognized|array|input)\b/i;
const ID = "00000000-0000-4000-8000-000000000000";

describe("mensagens de validação em português", () => {
  it("login vazio e e-mail torto", () => {
    expect(mensagens(loginSchema, { email: "", senha: "" })).toEqual(["Informe o e-mail", "Preencha este campo"]);
    expect(mensagens(loginSchema, { email: "a@b", senha: "x" })).toEqual(["Informe um e-mail válido"]);
    expect(mensagens(loginSchema, {})).toEqual(["Preencha este campo", "Preencha este campo"]);
  });

  it("mensagem escrita no schema continua valendo", () => {
    expect(mensagens(motivoSchema, "ab")).toEqual(["Motivo deve ter ao menos 3 caracteres"]);
    expect(mensagens(motivoSchema, undefined)).toEqual(["Informe o motivo"]);
  });

  it("textos de tamanho, faixa e casas decimais", () => {
    expect(mensagens(z.string().max(300), "x".repeat(301))).toEqual(["Use no máximo 300 caracteres"]);
    expect(mensagens(z.number().max(1_000_000), 2_000_000)).toEqual(["O valor deve ser no máximo 1.000.000"]);
    expect(mensagens(z.number().positive(), 0)).toEqual(["O valor deve ser maior que 0"]);
    expect(mensagens(z.number().multipleOf(0.01), 1.005)).toEqual(["Use no máximo 2 casas decimais"]);
    expect(mensagens(z.number().int(), 1.5)).toEqual(["Use um número inteiro"]);
    expect(mensagens(z.number(), NaN)).toEqual(["Informe um número"]);
    expect(mensagens(z.array(z.string()).min(1), [])).toEqual(["Inclua ao menos 1 item"]);
  });

  it.each<[string, z.ZodTypeAny, unknown[]]>([
    ["login", loginSchema, [{}, { email: 1, senha: "x".repeat(201) }]],
    ["cliente", clienteInputSchema, [{ nome: "" }, { nome: "x".repeat(121), telefone: "1", observacao: "x".repeat(301) }]],
    ["produto", produtoInputSchema, [{}, { nome: "a", categoria: "", codigo: "x".repeat(31), veiculo: "Navio", unidade: "kg", custo: -1, precoTabela: 1e9, estoqueMinimo: NaN }, { nome: "ab", categoria: "Pneu", custo: 1.001, estoqueMinimo: 1.5 }]],
    ["venda", vendaInputSchema, [{}, { itens: [] }, { clienteId: "x", itens: [{ produtoId: "x", quantidade: 0, precoUnitario: Infinity, motivoPreco: "a" }] }]],
    ["compra", compraConfirmarSchema, [{}, { motivo: "abc", itens: [] }, { motivo: "x".repeat(301), itens: [{ produtoId: ID, quantidade: 0, custoUnitario: -1 }] }]],
    ["movimento", movimentoLoteSchema, [{ motivo: "abc", itens: [{ produtoId: ID, tipo: "X", quantidade: 1e9 }] }]],
    ["categoria", categoriaInputSchema, [{ nome: "x".repeat(61), grupo: "a", motivo: "", atributos: [{ chave: "a", rotulo: "x".repeat(41), tipo: "x" }] }]],
    ["assistente", mensagemInputSchema, [{ texto: "" }, { texto: "x".repeat(4001), imagemTipo: "x" }]],
  ])("%s não mostra nada em inglês", (_nome, schema, dados) => {
    for (const dado of dados) {
      const achadas = mensagens(schema, dado);
      expect(achadas.length).toBeGreaterThan(0);
      for (const m of achadas) expect(m).not.toMatch(INGLES);
    }
  });
});
