import {
  ehNaoSeAplica, NAO_SE_APLICA, produtoInputSchema, validarAtributosProduto,
  type Categoria, type CategoriaAtributo, type Produto, type ProdutoLote, type ProdutoLoteDetalhes, type ProdutoLoteItem, type ValorOuNa,
} from "@borracharia/shared";
import { formatarMoeda } from "./numeros";
import { formatarValor } from "./produto-atributos";
import { chaveAtributo } from "./produtos-tabela";
import { TEXTO_NAO_SE_APLICA, type EntradaCelula } from "./tabela-planilha";

/** Regras puras do preenchimento de produtos na própria tabela: ler o que foi digitado, guardar o que mudou e montar o pedido. */

// ─── Campos editáveis ──────────────────────────────────────────────────

type TipoCampo = "dinheiro" | "inteiro" | "numero" | "texto" | "lista";
export interface CampoEditavel {
  /** A mesma chave da coluna da tabela (custo, preco, minimo ou attr:<chave>). */
  chave: string;
  rotulo: string;
  tipo: TipoCampo;
  /** Só nos atributos da categoria. */
  definicao?: CategoriaAtributo;
}

const FIXOS: Record<string, CampoEditavel & { campo: "custo" | "precoTabela" | "estoqueMinimo" }> = {
  custo: { chave: "custo", rotulo: "Custo", tipo: "dinheiro", campo: "custo" },
  preco: { chave: "preco", rotulo: "Preço", tipo: "dinheiro", campo: "precoTabela" },
  minimo: { chave: "minimo", rotulo: "Mínimo", tipo: "inteiro", campo: "estoqueMinimo" },
};

/** Campo que a coluna edita neste produto; null se não é editável (nome, estoque, atributo de outra categoria). */
export function campoDaColuna(chave: string, categoria: Categoria | undefined): CampoEditavel | null {
  const fixo = Object.hasOwn(FIXOS, chave) ? FIXOS[chave] : undefined;
  if (fixo) return fixo;
  const definicao = categoria?.atributos.find((a) => a.ativo && chaveAtributo(a.chave) === chave);
  return definicao ? { chave, rotulo: definicao.rotulo, tipo: definicao.tipo, definicao } : null;
}

const mesmoValor = (a: ValorOuNa, b: ValorOuNa): boolean => a === b || (ehNaoSeAplica(a) && ehNaoSeAplica(b));

export function valorGravado(p: Produto, campo: CampoEditavel): ValorOuNa {
  if (campo.definicao && p.atributosNa.includes(campo.definicao.chave)) return NAO_SE_APLICA;
  if (campo.definicao) return p.atributos[campo.definicao.chave] ?? null;
  const fixo = FIXOS[campo.chave];
  return fixo ? p[fixo.campo] : null;
}

const semMilhar = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });

/** Dinheiro para dentro de um campo de digitação: "1234,50". */
export const textoDinheiro = (valor: number): string => semMilhar.format(valor);

/** Valor como aparece dentro do campo de digitação. */
export function textoDoValor(campo: CampoEditavel, valor: ValorOuNa): string {
  if (ehNaoSeAplica(valor)) return "";
  if (campo.tipo === "dinheiro" && typeof valor === "number") return textoDinheiro(valor);
  return formatarValor(valor) ?? "";
}

/** Valor como aparece na célula, com R$ ou a unidade; "" se vazio. */
export function mostrarValor(campo: CampoEditavel, valor: ValorOuNa): string {
  if (ehNaoSeAplica(valor)) return TEXTO_NAO_SE_APLICA;
  if (campo.tipo === "dinheiro" && typeof valor === "number") return formatarMoeda(valor);
  const texto = formatarValor(valor);
  return texto === null ? "" : `${texto}${campo.definicao?.sufixo ?? ""}`;
}

/**
 * Lê um número escrito como no Brasil: "1.234,56", "R$ 12,5", "1.234" (mil) e também "12.5".
 * null = vazio; undefined = não é número (nunca adivinha: "1,234.56" é recusado).
 */
export function lerNumero(texto: string): number | null | undefined {
  const t = texto.replace(/R\$|\s/g, "");
  if (t === "") return null;
  if (/^-?(\d+|[1-9]\d{0,2}(\.\d{3})+),\d*$/.test(t)) return Number(t.replaceAll(".", "").replace(",", "."));
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) return Number(t.replaceAll(".", ""));
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}

/** Converte o texto digitado e confere com as mesmas regras do servidor. */
export function interpretar(campo: CampoEditavel, texto: EntradaCelula, categoria: Categoria | undefined): { valor: ValorOuNa; erro: string | null } {
  if (ehNaoSeAplica(texto)) return { valor: NAO_SE_APLICA, erro: campo.definicao ? null : `${campo.rotulo} não pode ser dispensado` };
  const numerico = campo.tipo !== "texto" && campo.tipo !== "lista";
  const valor = numerico ? lerNumero(texto) : texto.trim() || null;
  if (valor === undefined) return { valor: null, erro: campo.tipo === "dinheiro" ? "Digite um valor, como 1.234,56" : "Digite um número" };
  if (campo.definicao) {
    const { erros } = validarAtributosProduto([campo.definicao], { [campo.definicao.chave]: valor }, { categoria: categoria?.nome ?? "", exigirObrigatorios: true });
    return { valor, erro: erros[0] ?? null };
  }
  const { custo, estoqueMinimo } = produtoInputSchema.shape;
  const r = campo.tipo === "inteiro" ? estoqueMinimo.removeDefault().safeParse(valor) : custo.safeParse(valor);
  return { valor, erro: r.success ? null : r.error.issues[0]?.message ?? "Valor inválido" };
}

// ─── Alterações pendentes ──────────────────────────────────────────────

export interface CelulaPendente {
  campo: CampoEditavel;
  /** Valor gravado quando a pessoa começou a editar: o servidor recusa se ele mudou desde então. */
  de: ValorOuNa;
  para: ValorOuNa;
  /** O que foi digitado (com erro, é o que a pessoa volta a ver para corrigir). */
  texto: string;
  erro: string | null;
  /** Outra pessoa gravou `atual` enquanto esta editava. */
  conflito?: { atual: ValorOuNa };
}
export interface ProdutoPendente { nome: string; celulas: Readonly<Record<string, CelulaPendente>> }
export type Pendencias = Readonly<Record<string, ProdutoPendente>>;

/** Uma célula editável como deve aparecer: com a alteração pendente, se houver, ou o valor gravado. */
export function situacaoDaCelula(p: Produto, pendente: ProdutoPendente | undefined, campo: CampoEditavel) {
  const c = pendente?.celulas[campo.chave];
  const gravado = valorGravado(p, campo);
  const invalida = c?.erro != null && !c.conflito;
  // Só o que é cobrado pede preenchimento: o Tab pula o opcional.
  const cobrado = campo.definicao?.cobrar ?? true;
  const dispensada = ehNaoSeAplica(c && !invalida ? c.para : gravado);
  const entrada: EntradaCelula = dispensada ? NAO_SE_APLICA : c ? c.texto : textoDoValor(campo, gravado);
  return {
    tipo: campo.tipo === "texto" || campo.tipo === "lista" ? campo.tipo : ("numero" as const),
    opcoes: campo.definicao?.opcoes ?? [],
    entrada,
    mostrar: c ? (invalida ? c.texto : mostrarValor(campo, c.para)) : mostrarValor(campo, gravado),
    falta: c ? invalida : cobrado && mostrarValor(campo, gravado).trim() === "",
    podeDispensar: campo.definicao !== undefined,
    alterada: c ? { antes: mostrarValor(campo, c.de) } : null,
    erro: c?.erro ?? null,
  };
}

function comCelulas(pendencias: Pendencias, id: string, nome: string, celulas: Record<string, CelulaPendente>): Pendencias {
  const { [id]: _anterior, ...outros } = pendencias;
  return Object.keys(celulas).length > 0 ? { ...outros, [id]: { nome, celulas } } : outros;
}

/** Guarda o que foi feito numa célula. Voltar ao valor gravado tira a célula das pendências. */
export function editarCelula(pendencias: Pendencias, p: Produto, campo: CampoEditavel, texto: EntradaCelula, categoria: Categoria | undefined): { pendencias: Pendencias; erro: string | null } {
  const celulas = { ...pendencias[p.id]?.celulas };
  const antes = celulas[campo.chave];
  // Quem corrige a célula depois do aviso de conflito já viu o valor novo: ele passa a ser a base.
  const de = antes?.conflito ? antes.conflito.atual : antes ? antes.de : valorGravado(p, campo);
  const { valor, erro } = interpretar(campo, texto, categoria);
  if (!erro && mesmoValor(valor, de)) delete celulas[campo.chave];
  else celulas[campo.chave] = { campo, de, para: valor, texto: ehNaoSeAplica(texto) ? "" : texto, erro };
  return { pendencias: comCelulas(pendencias, p.id, p.nome, celulas), erro };
}

export interface Problema { produto: string; rotulo: string; mensagem: string }
export interface ResumoPendencias { produtos: number; erros: Problema[]; conflitos: Problema[] }

export function resumirPendencias(pendencias: Pendencias): ResumoPendencias {
  const produtos = Object.values(pendencias);
  const comErro = produtos.flatMap((p) => Object.values(p.celulas).flatMap((c) =>
    (c.erro ? [{ conflito: c.conflito !== undefined, problema: { produto: p.nome, rotulo: c.campo.rotulo, mensagem: c.erro } }] : [])));
  return {
    produtos: produtos.length,
    erros: comErro.filter((x) => !x.conflito).map((x) => x.problema),
    conflitos: comErro.filter((x) => x.conflito).map((x) => x.problema),
  };
}

/** Pedido da API. Só chamar sem erros nem conflitos (`resumirPendencias`). */
export function montarLote(pendencias: Pendencias, motivo: string): ProdutoLote {
  const itens = Object.entries(pendencias).map(([id, p]): ProdutoLoteItem => {
    const celulas = Object.values(p.celulas);
    const fixos = celulas.flatMap((c) => { const f = FIXOS[c.campo.chave]; return f ? [[f.campo, { de: c.de, para: c.para }]] : []; });
    const atributos = celulas.flatMap((c) => (c.campo.definicao ? [[c.campo.definicao.chave, { de: c.de, para: c.para }]] : []));
    return { id, ...Object.fromEntries(fixos), ...(atributos.length > 0 ? { atributos: Object.fromEntries(atributos) } : {}) };
  });
  return { motivo, itens };
}

const CHAVE_DO_CAMPO = new Map(Object.values(FIXOS).map((f) => [f.campo as string, f.chave]));

/** Marca nas células o que o servidor recusou (valor inválido ou mudado por outra pessoa). */
export function marcarRecusas(pendencias: Pendencias, { conflitos = [], invalidos = [] }: ProdutoLoteDetalhes): Pendencias {
  const novas = new Map(Object.entries(pendencias).map(([id, p]) => [id, { ...p, celulas: { ...p.celulas } }]));
  const marcar = (id: string, campo: string | null, mudar: (c: CelulaPendente) => CelulaPendente) => {
    const p = novas.get(id);
    if (!p) return;
    for (const chave of campo === null ? Object.keys(p.celulas) : [CHAVE_DO_CAMPO.get(campo) ?? campo]) {
      const celula = p.celulas[chave];
      if (celula) p.celulas[chave] = mudar(celula);
    }
  };
  for (const { id, campo, mensagem } of invalidos) marcar(id, campo, (c) => ({ ...c, erro: mensagem }));
  for (const { id, campo, atual } of conflitos) {
    marcar(id, campo, (c) => ({ ...c, conflito: { atual }, erro: `Outra pessoa mudou para ${mostrarValor(c.campo, atual) || "vazio"}` }));
  }
  return Object.fromEntries(novas);
}

function mapearCelulas(pendencias: Pendencias, mudar: (c: CelulaPendente, id: string) => CelulaPendente | null): Pendencias {
  return Object.entries(pendencias).reduce<Pendencias>((r, [id, p]) => {
    const celulas = Object.fromEntries(Object.entries(p.celulas).flatMap(([chave, c]) => { const nova = mudar(c, id); return nova ? [[chave, nova]] : []; }));
    return comCelulas(r, id, p.nome, celulas);
  }, {});
}

/** Depois de um conflito: "meus" grava por cima do valor novo; "sistema" desiste das células em conflito. */
export function resolverConflitos(pendencias: Pendencias, ficarCom: "meus" | "sistema"): Pendencias {
  return mapearCelulas(pendencias, ({ conflito, ...c }) => {
    if (!conflito) return c;
    return ficarCom === "sistema" || mesmoValor(conflito.atual, c.para) ? null : { ...c, de: conflito.atual, erro: null };
  });
}

/** Tira o que acabou de ser salvo. O que a pessoa mudou enquanto salvava continua pendente, partindo do valor salvo. */
export function tirarSalvas(pendencias: Pendencias, enviadas: Pendencias): Pendencias {
  return mapearCelulas(pendencias, (c, id) => {
    const enviada = enviadas[id]?.celulas[c.campo.chave];
    if (!enviada) return c;
    return enviada === c || mesmoValor(enviada.para, c.para) ? null : { ...c, de: enviada.para };
  });
}
