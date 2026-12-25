import { describe, expect, it } from "vitest";
import type { DescontoLinha } from "@borracharia/shared";
import { agruparMotivos, dataBR, percentualDesconto, somar } from "./tabelas-paineis";

const linha = (motivo: string, quantidade: number, precoTabela: number, desconto: number): DescontoLinha => ({
  vendaId: "00000000-0000-4000-8000-000000000001", data: "2026-12-01", produtoId: "00000000-0000-4000-8000-000000000002",
  produto: "P", categoria: "Pneu", motivo, quantidade, precoTabela, precoCobrado: precoTabela - desconto / quantidade, desconto,
});

describe("agruparMotivos", () => {
  it("junta motivos iguais sem diferenciar caixa/espaços e ordena por valor", () => {
    const r = agruparMotivos([linha("Cliente fiel", 2, 100, 20), linha(" cliente FIEL ", 1, 100, 10), linha("Defeito", 1, 200, 50)]);
    expect(r.map((m) => m.motivo)).toEqual(["Defeito", "Cliente fiel"]);
    expect(r[1]).toMatchObject({ vezes: 2, unidades: 3, valor: 30, valorTabela: 300 });
  });
  it("lista vazia", () => expect(agruparMotivos([])).toEqual([]));
});

describe("auxiliares", () => {
  it("percentual de desconto", () => {
    expect(percentualDesconto(30, 300)).toBeCloseTo(0.1);
    expect(percentualDesconto(5, 0)).toBeNull();
  });
  it("soma e data", () => {
    expect(somar([1, 2, 3.5])).toBe(6.5);
    expect(dataBR("2026-12-24")).toBe("24/12/2026");
  });
});
