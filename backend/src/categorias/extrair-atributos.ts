import { chaveNome } from "../importacao/normalizar.js";

/** Valor de um atributo de produto: número, texto ou ausente (null). */
export type ValorAtributo = string | number | null;
export type Atributos = Record<string, string | number>;

const pegar = (re: RegExp, nome: string): string | null => re.exec(nome)?.[1] ?? null;

/** Medida de pneu: 175/70 R13 = largura 175 mm, perfil 70 %, aro 13". */
export interface Medida {
  largura: number;
  perfil: number | null;
  aro: number;
}

/**
 * Lê a medida do nome. Aceita "1757013" (formato da planilha), "175/70 R13" e "185R14".
 * Devolve null se o nome não parece um pneu com medida (ex.: "Aro 15 liga").
 */
export function extrairMedida(nome: string): Medida | null {
  const barra = /(\d{3})\s*\/\s*(\d{2})\s*R\s*(\d{2})/i.exec(nome);
  if (barra) return { largura: Number(barra[1]), perfil: Number(barra[2]), aro: Number(barra[3]) };
  const compacta = /\b(\d{3})(\d{2})(\d{2})\b/.exec(nome);
  if (compacta) return { largura: Number(compacta[1]), perfil: Number(compacta[2]), aro: Number(compacta[3]) };
  const semPerfil = /\b(\d{3})\s*R\s*(\d{2})\b/i.exec(nome);
  if (semPerfil) return { largura: Number(semPerfil[1]), perfil: null, aro: Number(semPerfil[2]) };
  return null;
}

/** "175/70 R13" (ou "185 R14" sem perfil); null se faltar largura ou aro. */
export function formatarMedida(atributos: Readonly<Record<string, string | number | null | undefined>>): string | null {
  const { largura, perfil, aro } = atributos;
  if (largura == null || aro == null) return null;
  return perfil == null ? `${largura} R${aro}` : `${largura}/${perfil} R${aro}`;
}

function paraPneu(nome: string): Atributos {
  const m = extrairMedida(nome);
  if (!m) return {};
  return m.perfil === null ? { largura: m.largura, aro: m.aro } : { largura: m.largura, perfil: m.perfil, aro: m.aro };
}

function paraBateria(nome: string): Atributos {
  const amperagem = pegar(/\b(\d{2,3})\s*A(?:h)?\b/i, nome);
  const marca = pegar(/^Bateria\s+(\S+)/i, nome);
  return { ...(amperagem ? { amperagem: Number(amperagem) } : {}), ...(marca ? { marca } : {}) };
}

function paraOleo(nome: string): Atributos {
  // "5W30", "5w-30" e "5W-30" viram "5W-30"; "W80" fica como está.
  const m = /\b(\d{1,2})\s*W\s*-?\s*(\d{2})\b/i.exec(nome);
  if (m) return { viscosidade: `${m[1]}W-${m[2]}` };
  const w = pegar(/\b(W\d{2})\b/i, nome);
  return w ? { viscosidade: w.toUpperCase() } : {};
}

function paraCamara(nome: string): Atributos {
  const aro = pegar(/^Câmara de ar\s+(\d{2})\b/i, nome);
  const aplicacao = /\bmoto\b|\b(MG|RG|MJ)-\d{2}\b/i.test(nome) ? "Moto" : "Carro";
  return { ...(aro ? { aro: Number(aro) } : {}), aplicacao };
}

function paraRoda(nome: string): Atributos {
  const aro = pegar(/\bAro\s+(\d{2})\b/i, nome);
  return aro ? { aro: Number(aro) } : {};
}

const REGRAS: Record<string, (nome: string) => Atributos> = {
  pneu: paraPneu,
  "pneu remold": paraPneu,
  bateria: paraBateria,
  oleo: paraOleo,
  "camara de ar": paraCamara,
  roda: paraRoda,
};

/**
 * Atributos deduzidos do nome para as categorias padrão (usado no backfill da migration 007
 * e na importação da planilha). Categorias criadas depois não têm regra: devolve {}.
 * Valores que o nome não informa ficam ausentes.
 */
export function extrairAtributos(categoria: string, nome: string): Atributos {
  return REGRAS[chaveNome(categoria)]?.(nome) ?? {};
}
