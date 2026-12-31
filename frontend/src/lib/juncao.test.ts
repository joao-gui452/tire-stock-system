import { describe, expect, it } from "vitest";
import { descreverJuncao, FORM_JUNCAO, montarDesfazer, montarJuncao, precoConvertido, type FormJuncao } from "./juncao";

const fica = { id: "00000000-0000-4000-8000-000000000001", nome: "Garrafa", saldo: 5, precoTabela: 30, custo: 20 };
const sai = { id: "00000000-0000-4000-8000-000000000002", nome: "Caixa", saldo: -3, precoTabela: 410, custo: null };
const visto = { fica: 5, sai: -3 };
const montar = (f: Partial<FormJuncao>) => montarJuncao({ ...FORM_JUNCAO, contada: "40", motivo: "Mesmo produto", ...f }, fica, sai, visto);

describe("juntar cadastros", () => {
  it("nunca presume a contagem, e aponta cada campo que falta", () => {
    expect(montar({ contada: "", motivo: "" })).toEqual({ erros: { contada: "Conte na prateleira e escreva a quantidade", motivo: "Informe o motivo" } });
    expect(montar({ contada: "2,5" })).toMatchObject({ erros: { contada: expect.stringContaining("número inteiro") } });
    expect(montar({ contada: "-1" })).toHaveProperty("erros.contada");
    expect(montar({ contada: "0" })).toMatchObject({ pedido: { quantidadeContada: 0 } });
    for (const outroFator of ["", "0", "1,5", "1001"]) expect(montar({ fator: "outro", outroFator })).toHaveProperty("erros.fator");
    expect(montar({ preco: "outro", outroPreco: "" })).toHaveProperty("erros.preco");
  });

  it("preço: só vai no pedido quando muda, e o do que sai é convertido pelo fator", () => {
    expect(montar({})).toEqual({ pedido: { saiId: sai.id, fator: 1, quantidadeContada: 40, estoqueVisto: visto, motivo: "Mesmo produto" } });
    expect(montar({ fator: "12", preco: "sai" })).toMatchObject({ pedido: { fator: 12, precoTabela: 34.17 } });
    expect(montar({ fator: "outro", outroFator: "6", preco: "outro", outroPreco: "32,90" })).toMatchObject({ pedido: { fator: 6, precoTabela: 32.9 } });
    expect(montar({ preco: "outro", outroPreco: "30" })).not.toHaveProperty("pedido.precoTabela");
    expect(precoConvertido(null, 12)).toBeNull();
  });

  it("a confirmação diz os números de antes e depois", () => {
    const r = montar({ fator: "12", preco: "sai" });
    const texto = "pedido" in r ? descreverJuncao(r.pedido, fica, sai).join("\n") : "";
    expect(texto).toContain('O estoque de "Caixa" vai de -3 para 0.');
    expect(texto).toContain('O estoque de "Garrafa" vai de 5 para 40. É a quantidade que você contou.');
    expect(texto).toContain("cada uma vale 12 unidades");
    expect(texto.replace(/\u00A0/g, " ")).toContain("vai de R$ 30,00 para R$ 34,17");
  });

  it("desfazer pede a contagem dos dois", () => {
    expect(montarDesfazer({ fica: "", sai: "2", motivo: "Eram diferentes" }, 9)).toEqual({ erros: { fica: "Conte na prateleira e escreva a quantidade" } });
    expect(montarDesfazer({ fica: "7", sai: "2", motivo: " Eram diferentes " }, 9)).toEqual({ pedido: { contada: { fica: 7, sai: 2 }, estoqueVisto: 9, motivo: "Eram diferentes" } });
  });
});
