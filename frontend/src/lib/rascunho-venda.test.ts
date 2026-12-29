import { describe, expect, it } from "vitest";
import { RASCUNHO_VAZIO, apagarRascunho, guardarRascunho, lerRascunho, type RascunhoVenda } from "./rascunho-venda";

function memoria() {
  const dados = new Map<string, string>();
  return { dados, abrir: () => ({ getItem: (k: string) => dados.get(k) ?? null, setItem: (k: string, v: string) => void dados.set(k, v), removeItem: (k: string) => void dados.delete(k) }) };
}
const venda: RascunhoVenda = {
  itens: [{ produtoId: "3f0c1b8e-5a0e-4c39-9a51-0d8f7a1f2b11", nome: "Pneu", quantidade: 2, preco: "280", motivo: "à vista", tabelaVista: 300 }],
  cliente: { id: "7d9a2c44-1f7b-4a86-8a6e-3b1c5d2e9f22", nome: "João" }, semResposta: false,
};

describe("rascunho da venda", () => {
  it("volta igual para o mesmo usuário e nunca para outro", () => {
    const { abrir } = memoria();
    guardarRascunho(abrir, "ana", venda);
    expect(lerRascunho(abrir, "ana")).toEqual(venda);
    expect(lerRascunho(abrir, "bia")).toEqual(RASCUNHO_VAZIO);
  });
  it("venda vazia não deixa nada guardado; só com cliente, deixa", () => {
    const { abrir, dados } = memoria();
    guardarRascunho(abrir, "ana", { ...venda, itens: [] });
    expect(dados.size).toBe(1);
    guardarRascunho(abrir, "ana", RASCUNHO_VAZIO);
    expect(dados.size).toBe(0);
  });
  it("apagar tira só a de quem saiu", () => {
    const { abrir } = memoria();
    for (const u of ["ana", "bia"]) guardarRascunho(abrir, u, venda);
    apagarRascunho(abrir, "ana");
    expect([lerRascunho(abrir, "ana").itens.length, lerRascunho(abrir, "bia").itens.length]).toEqual([0, 1]);
  });
  it("conteúdo estragado ou armazenamento bloqueado viram venda vazia", () => {
    const { abrir, dados } = memoria();
    for (const ruim of ["{", "[]", '{"itens":[{"produtoId":"x"}]}']) {
      dados.set("borracharia:venda:ana", ruim);
      expect(lerRascunho(abrir, "ana"), ruim).toEqual(RASCUNHO_VAZIO);
    }
    const bloqueado = () => { throw new Error("SecurityError"); };
    expect(lerRascunho(bloqueado, "ana")).toEqual(RASCUNHO_VAZIO);
    expect(() => guardarRascunho(bloqueado, "ana", venda)).not.toThrow();
  });
});
