import { describe, expect, it } from "vitest";
import { construirPlano } from "./plano.js";
import type { MovimentoBruto, PlanilhaBruta } from "./tipos.js";

const mov = (linha: number, produto: string, over: Partial<MovimentoBruto> = {}): MovimentoBruto => ({
  linha, produto, preco: null, lucroGasto: null, data: 46000 + linha, quantidade: 1, entradaSaida: "Entrada", ...over,
});

const vazia = (p: Partial<PlanilhaBruta>): PlanilhaBruta => ({ produtos: [], movimentos: [], estoque: [], ...p });

describe("construirPlano", () => {
  it("mescla duplicatas, limpa placeholders e normaliza veículo", () => {
    const plano = construirPlano(vazia({
      produtos: [
        { linha: 2, nome: "Câmara de ar 14", tipo: "carro ", custo: "x", preco: 40 },
        { linha: 3, nome: "camara de AR 14", tipo: null, custo: 25, preco: null },
      ],
    }));
    expect(plano.produtos).toHaveLength(1);
    expect(plano.produtos[0]).toMatchObject({ nome: "Câmara de ar 14", categoria: "Câmara de ar", veiculo: "Carro", custo: 25, precoTabela: 40 });
    expect(plano.relatorio.duplicatas).toEqual([{ nome: "Câmara de ar 14", linhas: [2, 3] }]);
    expect(plano.relatorio.precosDescartados).toEqual([{ produto: "Câmara de ar 14", campo: "custo", valor: "x", motivo: "placeholder" }]);
  });

  it("converte entradas e saídas com sinal e preço", () => {
    const plano = construirPlano(vazia({
      produtos: [{ linha: 2, nome: "Bateria Moura 60A", tipo: "Carro", custo: 200, preco: 250 }],
      movimentos: [
        mov(4, "Bateria Moura 60A", { quantidade: 5, lucroGasto: -190.5 }),
        mov(5, "bateria moura 60a", { quantidade: 2, entradaSaida: "Saída", preco: 250 }),
      ],
    }));
    expect(plano.movimentos.map((m) => [m.tipo, m.quantidade, m.precoUnitario])).toEqual([
      ["COMPRA", 5, 190.5],
      ["VENDA", -2, 250],
    ]);
  });

  it("descarta movimentos inválidos com motivo e ignora linhas vazias", () => {
    const plano = construirPlano(vazia({
      produtos: [{ linha: 2, nome: "A", tipo: null, custo: null, preco: null }],
      movimentos: [
        mov(4, "A", { entradaSaida: null }),
        mov(5, "A", { quantidade: "#N/A" }),
        mov(6, "A", { data: "#N/A" }),
        mov(7, "A", { quantidade: 3 }),
        mov(8, ""),
      ],
    }));
    expect(plano.relatorio.movimentosLidos).toBe(4);
    expect(plano.movimentos).toHaveLength(1);
    expect(plano.relatorio.movimentosDescartados.map((d) => d.motivo)).toEqual(["sem Entrada/Saída", "quantidade inválida", "data inválida"]);
  });

  it("cria produto que só aparece nos movimentos", () => {
    const plano = construirPlano(vazia({ movimentos: [mov(4, "Câmara de ar 17", { quantidade: 2 })] }));
    expect(plano.produtos[0]).toMatchObject({ categoria: "Câmara de ar", soNosMovimentos: true, custo: null });
    expect(plano.relatorio.produtosSoNosMovimentos).toEqual(["Câmara de ar 17"]);
  });

  it("avisa saldo negativo e divergência com a aba Estoque", () => {
    const plano = construirPlano(vazia({
      produtos: [{ linha: 2, nome: "A", tipo: null, custo: null, preco: null }],
      movimentos: [mov(4, "A", { entradaSaida: "Saída", quantidade: 2, data: 46000 }), mov(5, "A", { quantidade: 5, data: 46001 })],
      estoque: [{ linha: 5, produto: "A", quantidade: 10 }],
    }));
    expect(plano.relatorio.saldoNegativoNoHistorico).toEqual([{ produto: "A", menorSaldo: -2 }]);
    expect(plano.relatorio.divergenciasEstoque).toEqual([{ produto: "A", planilha: 10, calculado: 3 }]);
  });
});
