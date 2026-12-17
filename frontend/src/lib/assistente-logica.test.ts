import { describe, expect, it } from "vitest";
import {
  IMAGEM_MAX_BYTES,
  bytesDoBase64,
  dimensoesAlvo,
  extrairResultadoProposta,
  fracaoGasto,
  limparBase64,
  montarPayloadMensagem,
  podeConfirmarProposta,
  podeEnviar,
  propostaAberta,
  proximaQualidade,
} from "./assistente-logica";

const proposta = {
  id: "11111111-1111-4111-8111-111111111111",
  tipo: "ALTERAR_PRECO",
  titulo: "Reajuste",
  resumo: "Mudar preço",
  payload: { tipo: "ALTERAR_PRECO", motivo: "Reajuste do fornecedor", produtoId: "22222222-2222-4222-8222-222222222222", precoTabela: 410 },
  status: "CONFIRMADA",
  criadaEm: "2026-12-16T10:00:00.000Z",
};

describe("podeConfirmarProposta", () => {
  it("só o dono confirma alteração de preço", () => {
    expect(podeConfirmarProposta("ALTERAR_PRECO", "DONO")).toBe(true);
    expect(podeConfirmarProposta("ALTERAR_PRECO", "FUNCIONARIO")).toBe(false);
  });
  it("funcionário confirma compra e ajuste; sem sessão nada", () => {
    expect(podeConfirmarProposta("LANCAR_COMPRA", "FUNCIONARIO")).toBe(true);
    expect(podeConfirmarProposta("AJUSTAR_ESTOQUE", "FUNCIONARIO")).toBe(true);
    expect(podeConfirmarProposta("LANCAR_COMPRA", undefined)).toBe(false);
  });
});

describe("propostaAberta", () => {
  it("só PENDENTE aceita toque", () => {
    expect(propostaAberta({ status: "PENDENTE" })).toBe(true);
    for (const s of ["CONFIRMADA", "RECUSADA", "EXPIRADA"] as const) expect(propostaAberta({ status: s })).toBe(false);
  });
});

describe("base64 e imagem", () => {
  it("remove o prefixo data URL", () => {
    expect(limparBase64("data:image/jpeg;base64,QUJD")).toBe("QUJD");
    expect(limparBase64("QUJD")).toBe("QUJD");
  });
  it("calcula bytes do binário", () => {
    expect(bytesDoBase64("QUJD")).toBe(3);
    expect(bytesDoBase64("QUI=")).toBe(2);
    expect(bytesDoBase64("Q===".replace("Q===", "QQ=="))).toBe(1);
  });
  it("reduz mantendo proporção e nunca amplia", () => {
    expect(dimensoesAlvo(4000, 2000, 1600)).toEqual({ largura: 1600, altura: 800 });
    expect(dimensoesAlvo(1000, 3200, 1600)).toEqual({ largura: 500, altura: 1600 });
    expect(dimensoesAlvo(800, 600, 1600)).toEqual({ largura: 800, altura: 600 });
  });
  it("qualidade desce em passos e para no piso", () => {
    expect(proximaQualidade(0.85)).toBe(0.75);
    expect(proximaQualidade(0.5)).toBe(0.4);
    expect(proximaQualidade(0.4)).toBeNull();
  });
  it("limite é ~1,5 MB", () => {
    expect(IMAGEM_MAX_BYTES).toBe(1_500_000);
  });
});

describe("montarPayloadMensagem", () => {
  it("apara o texto e zera imagem incompleta", () => {
    expect(montarPayloadMensagem({ conversaId: null, texto: "  oi  ", imagemBase64: "QUJD", imagemTipo: null })).toEqual({
      conversaId: null, texto: "oi", imagemBase64: null, imagemTipo: null,
    });
  });
  it("mantém imagem e tipo juntos", () => {
    expect(montarPayloadMensagem({ conversaId: "c", texto: "nota", imagemBase64: "QUJD", imagemTipo: "image/jpeg" })).toEqual({
      conversaId: "c", texto: "nota", imagemBase64: "QUJD", imagemTipo: "image/jpeg",
    });
  });
});

describe("podeEnviar / fracaoGasto", () => {
  it("bloqueia vazio e envio em andamento", () => {
    expect(podeEnviar("  ", false)).toBe(false);
    expect(podeEnviar("oi", true)).toBe(false);
    expect(podeEnviar("oi", false)).toBe(true);
  });
  it("fração do limite", () => {
    expect(fracaoGasto(1, 4)).toBe(0.25);
    expect(fracaoGasto(1, 0)).toBe(0);
  });
});

describe("extrairResultadoProposta", () => {
  it("aceita a proposta direta", () => {
    expect(extrairResultadoProposta(proposta).proposta?.status).toBe("CONFIRMADA");
  });
  it("aceita { proposta, resultado }", () => {
    const r = extrairResultadoProposta({ proposta, resultado: "Preço alterado" });
    expect(r.proposta?.id).toBe(proposta.id);
    expect(r.mensagem).toBe("Preço alterado");
  });
  it("formato desconhecido não quebra", () => {
    expect(extrairResultadoProposta({ x: 1 })).toEqual({ proposta: null, mensagem: null });
    expect(extrairResultadoProposta(null)).toEqual({ proposta: null, mensagem: null });
  });
});
