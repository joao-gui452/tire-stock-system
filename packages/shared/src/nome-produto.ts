import type { AtributosProduto } from "./schemas.js";

/** Nome de produto sugerido pelas características (docs/CARACTERISTICAS.md, seção 3). Funções puras. */

type Valores = Readonly<AtributosProduto>;

/** O que a função precisa saber de cada característica: a unidade e, para categorias sem modelo, a ordem. */
export interface DefinicaoParaNome {
  chave: string;
  sufixo: string | null;
  ativo: boolean;
}

const NOME_MAX = 120;

/** "175/70 R13" (ou "185 R14" sem perfil); null se faltar largura ou aro. */
export function formatarMedida(atributos: Readonly<Record<string, string | number | null | undefined>>): string | null {
  const { largura, perfil, aro } = atributos;
  if (largura == null || aro == null) return null;
  return perfil == null ? `${largura} R${aro}` : `${largura}/${perfil} R${aro}`;
}

/** Mesma conta do índice único do banco: caixa e espaços das pontas não diferenciam dois nomes. */
export const mesmoNomeDeProduto = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

const semAcento = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Lê as características de um produto já como texto; "" quando não há valor. */
class Leitor {
  private readonly sufixos: ReadonlyMap<string, string>;
  constructor(private readonly atributos: Valores, definicoes: readonly DefinicaoParaNome[]) {
    this.sufixos = new Map(definicoes.map((d) => [d.chave, d.sufixo ?? ""]));
  }
  /** Primeira das chaves que tiver valor. */
  texto(...chaves: string[]): string {
    for (const chave of chaves) {
      const valor = this.atributos[chave];
      if (valor === null || valor === undefined) continue;
      const texto = String(valor).trim();
      if (texto !== "") return typeof valor === "number" ? texto.replace(".", ",") : texto;
    }
    return "";
  }
  /** Como no meio de uma frase: "Semissintético" vira "semissintético". Só para opções de lista. */
  opcao(chave: string): string {
    return this.texto(chave).toLowerCase();
  }
  /** Com a unidade da característica ou, se ela não tiver, a do modelo. */
  medido(chave: string, unidade: string): string {
    const texto = this.texto(chave);
    return texto && `${texto}${this.sufixos.get(chave) || unidade}`;
  }
}

/** Partes do nome na ordem; null = falta o que identifica o produto. As vazias somem. */
type Modelo = (v: Leitor, atributos: Valores, codigo: string) => string[] | null;

const LINHA = ["modelo_ou_linha", "modelo", "linha"] as const;

const pneu = (final: string): Modelo => (v, atributos) => {
  const medida = formatarMedida(atributos);
  return medida ? ["Pneu", medida, v.texto("marca"), v.texto(...LINHA), final] : null;
};

/** Os tipos de Filtro e de Fluidos e sprays viram o começo do nome; tipo criado depois entra como está. */
const FLUIDOS: Record<string, string> = { radiador: "Fluido de radiador", limpeza: "Produto de limpeza" };

/** "Hidráulico" e não "direção hidráulica": é assim que o balcão procura, e a busca não acharia um pelo outro. */
const usoNoNome = (uso: string): string => (semAcento(uso) === "direcao hidraulica" ? "hidráulico" : uso);

const MODELOS: Record<string, Modelo> = {
  pneu: pneu(""),
  "pneu remold": pneu("Remold"),
  "camara de ar": (v) => {
    const aro = v.texto("aro");
    const ate = v.texto("serve_ate_o_aro");
    return aro ? ["Câmara de ar aro", ate && ate !== aro ? `${aro}/${ate}` : aro, v.opcao("aplicacao"), v.texto("modelo_ou_medida", "modelo"), v.texto("bico")] : null;
  },
  bateria: (v) => {
    const polo = v.opcao("polo_positivo");
    const amperagem = v.medido("amperagem", " A").replace(/\s+/g, "");
    return amperagem ? ["Bateria", v.texto("marca"), amperagem, polo && `polo ${polo}`] : null;
  },
  oleo: (v) => {
    const partes = [usoNoNome(v.opcao("uso")), v.texto("viscosidade")];
    return partes.some(Boolean) ? ["Óleo", ...partes, v.opcao("tipo"), v.texto("marca"), v.medido("volume", " L")] : null;
  },
  // Com o código no fim: muitos filtros só diferem por ele.
  filtro: (v, _atributos, codigo) => {
    const tipo = v.opcao("tipo");
    return tipo ? ["Filtro de", tipo, v.opcao("formato"), v.texto("serve_em"), v.texto("marca"), codigo] : null;
  },
  "fluidos e sprays": (v) => {
    const tipo = v.texto("tipo");
    return tipo ? [FLUIDOS[semAcento(tipo)] ?? tipo, v.texto("especificacao"), v.texto("marca"), v.medido("volume", " ml")] : null;
  },
  roda: (v) => {
    const aro = v.texto("aro");
    return aro ? ["Roda aro", aro, v.opcao("material"), v.texto("furacao")] : null;
  },
};

/** Categoria criada pela loja: o nome dela seguido das características, na ordem do cadastro. */
function generico(categoria: string, v: Leitor, definicoes: readonly DefinicaoParaNome[]): string[] | null {
  const partes = definicoes.filter((d) => d.ativo).map((d) => v.medido(d.chave, "")).filter(Boolean);
  return partes.length > 0 ? [categoria, ...partes] : null;
}

/**
 * Monta o nome pelas características já preenchidas; null se falta o que identifica o produto (a medida do pneu, o
 * aro, a viscosidade…). É só uma sugestão: não grava nada, e quem chama confere se o nome já existe.
 */
export function sugerirNome({ categoria, atributos, codigo = null, definicoes = [] }: { categoria: string; atributos: Valores; codigo?: string | null; definicoes?: readonly DefinicaoParaNome[] }): string | null {
  const v = new Leitor(atributos, definicoes);
  const modelo = MODELOS[semAcento(categoria)];
  const partes = modelo ? modelo(v, atributos, codigo?.trim() ?? "") : generico(categoria.trim(), v, definicoes);
  if (!partes) return null;
  const nome = partes.filter(Boolean).join(" ").replace(/\s+/g, " ");
  // Cortar no meio daria um nome errado: melhor não sugerir.
  return nome.length <= NOME_MAX ? nome : null;
}
