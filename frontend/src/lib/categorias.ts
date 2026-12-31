import {
  categoriaInputSchema, categoriaPatchSchema,
  type AtributoEdicao, type AtributoEntrada, type Categoria, type CategoriaAtributo, type CategoriaInput, type CategoriaPatch, type TipoAtributo,
} from "@borracharia/shared";

/** Regras puras da tela de categorias: abas, geração de chave e montagem dos pedidos de criar/editar. */

// ─── Abas ──────────────────────────────────────────────────────────────

export interface Aba {
  /** Id da primeira categoria da aba: não muda ao renomear, por isso é o que vai em `?tipo=`. */
  id: string;
  rotulo: string;
  categorias: Categoria[];
}

const normalizarNome = (s: string): string => s.trim().toLocaleLowerCase("pt-BR");

/** Uma aba por `grupo` (ou por categoria, quando não há grupo), na ordem da API. Categorias ocultas ficam fora. */
export function montarAbas(categorias: readonly Categoria[]): Aba[] {
  const abas = new Map<string, Aba>();
  for (const c of categorias) {
    if (!c.ativa) continue;
    const rotulo = c.grupo ?? c.nome;
    const aba = abas.get(normalizarNome(rotulo));
    if (aba) aba.categorias.push(c);
    else abas.set(normalizarNome(rotulo), { id: c.id, rotulo, categorias: [c] });
  }
  return [...abas.values()];
}

/** Aba que contém a categoria `tipo` (valor de `?tipo=`); null = "Todos". */
export function acharAba(abas: readonly Aba[], tipo: string | null): Aba | null {
  return abas.find((a) => a.categorias.some((c) => c.id === tipo)) ?? null;
}

/** Produtos das categorias da aba; aba nula ("Todos") não filtra. */
export function produtosDaAba<T extends { categoriaId: string }>(produtos: readonly T[], aba: Aba | null): readonly T[] {
  if (!aba) return produtos;
  const ids = new Set(aba.categorias.map((c) => c.id));
  return produtos.filter((p) => ids.has(p.categoriaId));
}

// ─── Chave e unidade ───────────────────────────────────────────────────

const CHAVE_MAX = 40;

/** Gera a chave estável de uma coluna a partir do rótulo ("Aplicação" → "aplicacao"), sem repetir as `usadas`. */
export function gerarChave(rotulo: string, usadas: Iterable<string> = []): string {
  const slug = rotulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const comLetra = slug === "" ? "coluna" : /^[a-z]/.test(slug) ? slug : `c_${slug}`;
  const base = comLetra.slice(0, CHAVE_MAX).replace(/_+$/, "");
  const ocupadas = new Set(usadas);
  let chave = base;
  for (let n = 2; ocupadas.has(chave); n++) {
    const fim = `_${n}`;
    chave = `${base.slice(0, CHAVE_MAX - fim.length)}${fim}`;
  }
  return chave;
}

/** Unidade como é guardada: letra ganha espaço antes ("mm" → " mm"); símbolo fica colado ("%", '"'). */
export function normalizarUnidade(texto: string): string | null {
  const u = texto.trim();
  if (u === "") return null;
  return /^\p{L}/u.test(u) ? ` ${u}` : u;
}

// ─── Formulário ────────────────────────────────────────────────────────

export interface ColunaForm {
  /** Id local, só para a tela (React key e mapa de erros). */
  id: string;
  /** Preenchida só nas colunas que já existem na categoria. */
  chave: string | null;
  rotulo: string;
  tipo: TipoAtributo;
  unidade: string;
  /** false = opcional: não conta em Cadastros incompletos. */
  cobrar: boolean;
  obrigatorio: boolean;
  /** Uma opção por linha (só tipo lista). */
  opcoes: string;
  ativo: boolean;
}

export interface CategoriaForm {
  nome: string;
  grupo: string;
  colunas: ColunaForm[];
  motivo: string;
}

export const novaColuna = (id: string): ColunaForm => ({ id, chave: null, rotulo: "", tipo: "texto", unidade: "", cobrar: true, obrigatorio: false, opcoes: "", ativo: true });

export function formDaCategoria(c: Categoria | null): CategoriaForm {
  return {
    nome: c?.nome ?? "",
    grupo: c?.grupo ?? "",
    motivo: "",
    colunas: (c?.atributos ?? []).map((a) => ({
      id: a.id, chave: a.chave, rotulo: a.rotulo, tipo: a.tipo, unidade: a.sufixo?.trim() ?? "",
      cobrar: a.cobrar, obrigatorio: a.obrigatorio, opcoes: (a.opcoes ?? []).join("\n"), ativo: a.ativo,
    })),
  };
}

const lerOpcoes = (texto: string): string[] => [...new Set(texto.split("\n").map((o) => o.trim()).filter(Boolean))];

/** Erros por campo: "nome", "grupo", "motivo", "geral" ou "<id da coluna>.<campo>". */
export type ErrosForm = Record<string, string>;
export type Resultado<T> = { ok: true; dados: T } | { ok: false; erros: ErrosForm };

function montarNovas(colunas: readonly ColunaForm[], existentes: readonly string[]): AtributoEntrada[] {
  const usadas = new Set(existentes);
  return colunas.map((c) => {
    const chave = gerarChave(c.rotulo, usadas);
    usadas.add(chave);
    const lista = c.tipo === "lista";
    return { chave, rotulo: c.rotulo.trim(), tipo: c.tipo, opcoes: lista ? lerOpcoes(c.opcoes) : null, sufixo: lista ? null : normalizarUnidade(c.unidade), cobrar: c.cobrar, obrigatorio: c.obrigatorio };
  });
}

interface Problema { path: ReadonlyArray<string | number>; message: string }

function traduzirErros(problemas: readonly Problema[], colunasPorLista: Record<string, readonly ColunaForm[]>): ErrosForm {
  const erros: ErrosForm = {};
  for (const { path, message } of problemas) {
    const [campo, indice, sub, item] = path;
    const coluna = typeof campo === "string" && typeof indice === "number" ? colunasPorLista[campo]?.[indice] : undefined;
    if (coluna) erros[`${coluna.id}.${String(sub)}`] ??= sub === "opcoes" && item !== undefined ? "Cada opção pode ter até 40 caracteres" : message;
    else if (campo === "grupo") erros.grupo ??= "O grupo deve ter de 2 a 60 caracteres";
    else if (campo === "nome" || campo === "motivo") erros[campo] ??= message;
    else erros.geral ??= message;
  }
  return erros;
}

const grupoOuNulo = (g: string): string | null => g.trim() || null;

export function montarCriacao(form: CategoriaForm): Resultado<CategoriaInput> {
  const r = categoriaInputSchema.safeParse({
    nome: form.nome, grupo: grupoOuNulo(form.grupo), motivo: form.motivo, atributos: montarNovas(form.colunas, []),
  });
  return r.success ? { ok: true, dados: r.data } : { ok: false, erros: traduzirErros(r.error.issues, { atributos: form.colunas }) };
}

/** Só o que mudou numa coluna existente; null se nada mudou. */
function edicaoDaColuna(antes: CategoriaAtributo, c: ColunaForm): AtributoEdicao | null {
  const e: AtributoEdicao = { chave: antes.chave };
  if (c.rotulo.trim() !== antes.rotulo) e.rotulo = c.rotulo.trim();
  if (c.unidade.trim() !== (antes.sufixo?.trim() ?? "")) e.sufixo = normalizarUnidade(c.unidade);
  if (c.obrigatorio !== antes.obrigatorio) e.obrigatorio = c.obrigatorio;
  if (c.cobrar !== antes.cobrar) e.cobrar = c.cobrar;
  if (c.ativo !== antes.ativo) e.ativo = c.ativo;
  if (antes.tipo === "lista") {
    const opcoes = lerOpcoes(c.opcoes);
    if (opcoes.join("\n") !== (antes.opcoes ?? []).join("\n")) e.opcoes = opcoes;
  }
  return Object.keys(e).length > 1 ? e : null;
}

/** Pedido de edição só com o que mudou em relação a `antes`. */
export function montarEdicao(antes: Categoria, form: CategoriaForm): Resultado<CategoriaPatch> {
  const novas = form.colunas.filter((c) => c.chave === null);
  const editadas = form.colunas.flatMap((coluna) => {
    const atual = antes.atributos.find((a) => a.chave === coluna.chave);
    const edicao = atual ? edicaoDaColuna(atual, coluna) : null;
    return edicao ? [{ coluna, edicao }] : [];
  });
  const mudancas = {
    ...(form.nome.trim() !== antes.nome ? { nome: form.nome } : {}),
    ...(grupoOuNulo(form.grupo) !== antes.grupo ? { grupo: grupoOuNulo(form.grupo) } : {}),
    ...(novas.length > 0 ? { novosAtributos: montarNovas(novas, antes.atributos.map((a) => a.chave)) } : {}),
    ...(editadas.length > 0 ? { atributos: editadas.map((e) => e.edicao) } : {}),
  };
  if (Object.keys(mudancas).length === 0) return { ok: false, erros: { geral: "Nada foi alterado" } };
  const r = categoriaPatchSchema.safeParse({ ...mudancas, motivo: form.motivo });
  return r.success
    ? { ok: true, dados: r.data }
    : { ok: false, erros: traduzirErros(r.error.issues, { novosAtributos: novas, atributos: editadas.map((e) => e.coluna) }) };
}
