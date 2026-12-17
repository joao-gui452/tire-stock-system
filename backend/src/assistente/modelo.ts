import { ESFORCO_ANALISE, ESFORCO_RAPIDO } from "./config.js";

export interface ModelosConfig {
  rapido: string;
  analise: string;
}

export interface EscolhaModelo {
  modelo: string;
  esforco: typeof ESFORCO_RAPIDO | typeof ESFORCO_ANALISE;
  motivo: "analitica" | "imagem" | "rotina";
}

/** Perguntas que pedem comparação, causa ou visão de conjunto vão para o modelo de análise. */
const PADRAO_ANALITICO =
  /\b(analis[ae]r?|an[aá]lise|margem|lucr\w*|compar\w*|tend[eê]ncia|desempenho|por ?qu[eê]|relat[oó]rio|evolu\w*|giro|rentab\w*|estrat[eé]gia|vale a pena|resum\w* d[ao]s? (m[eê]s|semana))\b/i;

export function escolherModelo(texto: string, temImagem: boolean, modelos: ModelosConfig): EscolhaModelo {
  if (temImagem) return { modelo: modelos.analise, esforco: ESFORCO_ANALISE, motivo: "imagem" };
  if (PADRAO_ANALITICO.test(texto)) return { modelo: modelos.analise, esforco: ESFORCO_ANALISE, motivo: "analitica" };
  return { modelo: modelos.rapido, esforco: ESFORCO_RAPIDO, motivo: "rotina" };
}
