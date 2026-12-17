import { describe, expect, it } from "vitest";
import { ordenarSugestoes, sugerirCompra } from "./sugestao.js";

const base = { estoqueMinimo: 0, prazoDias: 7, folgaDias: 7, prazoDoFornecedor: true };

describe("sugerirCompra", () => {
  it("crítico quando o estoque acaba antes do fornecedor entregar", () => {
    const r = sugerirCompra({ ...base, saldo: 2, vendaDia: 0.8 }); // dura 2,5 dias < prazo 7
    expect(r.urgencia).toBe("CRITICO");
    expect(r.diasEstoque).toBe(2.5);
    // cobre 14 dias: 0,8 × 14 = 11,2 → 12 − 2 = 10
    expect(r.quantidadeSugerida).toBe(10);
    expect(r.motivo).toBe("Vende 0,8/dia; acaba em 3 dias; fornecedor leva 7 dias");
  });

  it("crítico e 'sem estoque' quando zerado e com demanda", () => {
    const r = sugerirCompra({ ...base, saldo: 0, vendaDia: 1 });
    expect(r.urgencia).toBe("CRITICO");
    expect(r.quantidadeSugerida).toBe(14);
    expect(r.motivo).toContain("Sem estoque");
  });

  it("atenção quando dura mais que o prazo, mas menos que prazo + folga", () => {
    const r = sugerirCompra({ ...base, saldo: 10, vendaDia: 1 }); // 10 dias: entre 7 e 14
    expect(r.urgencia).toBe("ATENCAO");
    expect(r.quantidadeSugerida).toBe(4);
  });

  it("ok e quantidade 0 quando o saldo cobre o horizonte", () => {
    const r = sugerirCompra({ ...base, saldo: 20, vendaDia: 1 });
    expect(r.urgencia).toBe("OK");
    expect(r.quantidadeSugerida).toBe(0);
  });

  it("nunca sugere quantidade negativa", () => {
    expect(sugerirCompra({ ...base, saldo: 500, vendaDia: 0.1 }).quantidadeSugerida).toBe(0);
  });

  it("não deixa ruído de ponto flutuante inflar o teto", () => {
    // 0,1 × 30 = 3,0000000000000004: deve sugerir 3, não 4
    const r = sugerirCompra({ ...base, saldo: 0, vendaDia: 0.1, prazoDias: 15, folgaDias: 15 });
    expect(r.quantidadeSugerida).toBe(3);
  });

  it("respeita o estoque mínimo mesmo sem vendas e avisa o motivo", () => {
    const r = sugerirCompra({ ...base, saldo: 1, vendaDia: 0, estoqueMinimo: 4 });
    expect(r.urgencia).toBe("ATENCAO");
    expect(r.quantidadeSugerida).toBe(3);
    expect(r.motivo).toBe("Estoque 1, mínimo 4; sem vendas nos últimos 90 dias");
  });

  it("sem vendas e sem mínimo: ok", () => {
    expect(sugerirCompra({ ...base, saldo: 0, vendaDia: 0 }).urgencia).toBe("OK");
  });

  it("zerado sem vendas e com mínimo é só atenção (não crítico)", () => {
    expect(sugerirCompra({ ...base, saldo: 0, vendaDia: 0, estoqueMinimo: 2 }).urgencia).toBe("ATENCAO");
  });

  it("saldo negativo vira 0 e é avisado", () => {
    const r = sugerirCompra({ ...base, saldo: -3, vendaDia: 1 });
    expect(r.urgencia).toBe("CRITICO");
    expect(r.quantidadeSugerida).toBe(14);
    expect(r.motivo).toContain("Estoque negativo (-3)");
  });

  it("diz 'prazo padrão' quando não há fornecedor", () => {
    const r = sugerirCompra({ ...base, saldo: 1, vendaDia: 1, prazoDoFornecedor: false });
    expect(r.motivo).toContain("prazo padrão 7 dias");
  });
});

describe("ordenarSugestoes", () => {
  const item = (nome: string, urgencia: "CRITICO" | "ATENCAO" | "OK", lucroPotencial: number | null) => ({ nome, urgencia, lucroPotencial });

  it("urgência primeiro, depois lucro (sem lucro por último), depois nome", () => {
    const r = ordenarSugestoes([
      item("B", "ATENCAO", 500),
      item("C", "CRITICO", null),
      item("A", "CRITICO", 100),
      item("D", "CRITICO", 100),
      item("E", "CRITICO", 900),
    ]);
    expect(r.map((i) => i.nome)).toEqual(["E", "A", "D", "C", "B"]);
  });

  it("não altera a lista original", () => {
    const entrada = [item("B", "ATENCAO", 1), item("A", "CRITICO", 1)];
    ordenarSugestoes(entrada);
    expect(entrada[0]?.nome).toBe("B");
  });
});
