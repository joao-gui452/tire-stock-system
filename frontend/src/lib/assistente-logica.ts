import { propostaSchema, type Papel, type Proposta, type TipoProposta } from "@borracharia/shared";

/** Limite do que enviamos à API (base64 ≈ 4/3 do binário; o schema aceita até 8 MB de texto). */
export const IMAGEM_MAX_BYTES = 1_500_000;
export const IMAGEM_LADO_MAX_PX = 1600;
export const IMAGEM_QUALIDADE_INICIAL = 0.85;
export const IMAGEM_QUALIDADE_MIN = 0.4;
export const IMAGEM_PASSO_QUALIDADE = 0.1;

export const SUGESTOES_RAPIDAS = ["O que preciso comprar?", "Quanto lucrei esta semana?", "Quem sumiu?"] as const;

export const ROTULO_PROPOSTA: Record<TipoProposta, string> = {
  LANCAR_COMPRA: "Lançar compra",
  AJUSTAR_ESTOQUE: "Ajustar estoque",
  ALTERAR_PRECO: "Alterar preço",
};

/** Mudar preço de tabela é decisão do dono (mesma regra da edição de produto). */
export function podeConfirmarProposta(tipo: TipoProposta, papel: Papel | undefined): boolean {
  if (!papel) return false;
  return tipo === "ALTERAR_PRECO" ? papel === "DONO" : true;
}

/** Só propostas pendentes aceitam toque; as demais ficam travadas. */
export const propostaAberta = (p: Pick<Proposta, "status">): boolean => p.status === "PENDENTE";

/** Remove o prefixo `data:...;base64,` que o FileReader/canvas adicionam. */
export function limparBase64(dataUrl: string): string {
  const i = dataUrl.indexOf("base64,");
  return i >= 0 ? dataUrl.slice(i + "base64,".length) : dataUrl;
}

/** Tamanho em bytes do binário representado por uma string base64. */
export function bytesDoBase64(base64: string): number {
  const limpo = base64.replace(/=+$/, "");
  return Math.floor((limpo.length * 3) / 4);
}

/** Reduz mantendo proporção para que o maior lado não passe de `max`; nunca amplia. */
export function dimensoesAlvo(largura: number, altura: number, max = IMAGEM_LADO_MAX_PX): { largura: number; altura: number } {
  const maior = Math.max(largura, altura);
  if (maior <= max) return { largura, altura };
  const fator = max / maior;
  return { largura: Math.round(largura * fator), altura: Math.round(altura * fator) };
}

/** Próxima qualidade JPEG a tentar, ou null se já chegou ao piso. */
export function proximaQualidade(atual: number): number | null {
  const prox = Number((atual - IMAGEM_PASSO_QUALIDADE).toFixed(2));
  return prox >= IMAGEM_QUALIDADE_MIN ? prox : null;
}

export interface EntradaMensagem {
  conversaId: string | null;
  texto: string;
  imagemBase64?: string | null;
  imagemTipo?: "image/jpeg" | "image/png" | "image/webp" | null;
}

/** Monta o corpo do POST /assistente/mensagens; imagem e tipo andam sempre juntos. */
export function montarPayloadMensagem(e: EntradaMensagem) {
  const temImagem = Boolean(e.imagemBase64 && e.imagemTipo);
  return {
    conversaId: e.conversaId,
    texto: e.texto.trim(),
    imagemBase64: temImagem ? (e.imagemBase64 ?? null) : null,
    imagemTipo: temImagem ? (e.imagemTipo ?? null) : null,
  };
}

export const podeEnviar = (texto: string, enviando: boolean): boolean => !enviando && texto.trim().length > 0;

/**
 * A API pode devolver a proposta atualizada ou `{ proposta, resultado }`. Aceitamos as duas formas
 * e devolvemos só o que a tela precisa; formato desconhecido vira null (tela mostra aviso genérico).
 */
export function extrairResultadoProposta(dados: unknown): { proposta: Proposta | null; mensagem: string | null } {
  const direto = propostaSchema.safeParse(dados);
  if (direto.success) return { proposta: direto.data, mensagem: null };
  if (dados && typeof dados === "object") {
    const o = dados as { proposta?: unknown; resultado?: unknown };
    const p = propostaSchema.safeParse(o.proposta);
    return { proposta: p.success ? p.data : null, mensagem: typeof o.resultado === "string" ? o.resultado : null };
  }
  return { proposta: null, mensagem: null };
}

/** Fração do limite diário já gasta (0–1+); limite 0 = sem limite definido. */
export function fracaoGasto(gastoUsd: number, limiteUsd: number): number {
  return limiteUsd > 0 ? gastoUsd / limiteUsd : 0;
}
