import type { AtributoEntrada, Categoria, CategoriaAtributo, Produto } from "@borracharia/shared";
import type { Campos, ItemPlano, Plano, Valor } from "./plano.js";

/** Contas puras do comando de características: o que falta aplicar, o que não bate e em que ordem gravar. */

export interface Mudanca { campo: string; de: Valor | string[]; para: Valor | string[] }

const mesmaCategoria = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
const iguais = (campo: string, a: Mudanca["de"], b: Mudanca["de"]): boolean => {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x) => b.includes(x));
  return campo === "categoria" ? mesmaCategoria(String(a), String(b)) : a === b;
};

export const mostrar = (v: Mudanca["de"]): string => (Array.isArray(v) ? v.join(", ") || "nenhuma" : v === null ? "vazio" : typeof v === "number" ? String(v) : `"${v}"`);

/** O que o plano pede para um produto, campo a campo. */
export const mudancasDoItem = ({ categoria, codigo, nome, atributos, atributos_na: na }: Campos): Mudanca[] => [
  ...(nome ? [{ campo: "nome", ...nome }] : []),
  ...(categoria ? [{ campo: "categoria", ...categoria }] : []),
  ...(codigo ? [{ campo: "codigo", ...codigo }] : []),
  ...Object.entries(atributos ?? {}).map(([chave, m]) => ({ campo: `atributos.${chave}`, ...m })),
  ...(na ? [{ campo: "atributos_na", ...na }] : []),
];

type Estado = Pick<Produto, "nome" | "categoria" | "codigo" | "atributos" | "atributosNa">;

function valorAtual(p: Estado, campo: string): Mudanca["de"] {
  if (campo === "nome" || campo === "categoria" || campo === "codigo") return p[campo];
  if (campo === "atributos_na") return p.atributosNa;
  return p.atributos[campo.slice("atributos.".length)] ?? null;
}

/**
 * Compara o plano com o cadastro de agora. Ou o plano inteiro ainda está por fazer (todo campo é o `de`), ou já foi
 * feito (todo campo é o `para`). Qualquer mistura é cadastro que mudou depois do plano: vira conflito.
 */
export function conferirItens(itens: readonly ItemPlano[], produtos: ReadonlyMap<string, Produto>): { pendentes: ItemPlano[]; conflitos: string[] } {
  const conflitos: string[] = [];
  const feitos: string[] = [];
  const pendentes: ItemPlano[] = [];
  for (const item of itens) {
    const p = produtos.get(item.id);
    if (!p) {
      conflitos.push(`"${item.produto}" (${item.id}): o produto não existe mais`);
      continue;
    }
    if (!p.ativo) {
      conflitos.push(`"${p.nome}" (${item.id}): o produto está desativado`);
      continue;
    }
    let falta = false;
    for (const { campo, de, para } of mudancasDoItem(item.campos)) {
      if (iguais(campo, de, para)) continue;
      const atual = valorAtual(p, campo);
      const dispensado = campo.startsWith("atributos.") && !item.campos.atributos_na && p.atributosNa.includes(campo.slice("atributos.".length));
      if (dispensado) conflitos.push(`"${p.nome}", ${campo}: está marcado como "não se aplica", e o plano não diz para tirar a marca`);
      else if (iguais(campo, atual, para)) feitos.push(`"${p.nome}", ${campo}: já está com o valor novo (${mostrar(para)}), mas o resto do plano não foi aplicado`);
      else if (iguais(campo, atual, de)) falta = true;
      else conflitos.push(`"${p.nome}", ${campo}: o plano esperava ${mostrar(de)}, mas está ${mostrar(atual)}`);
    }
    if (falta) pendentes.push(item);
  }
  return { pendentes, conflitos: pendentes.length > 0 ? [...conflitos, ...feitos] : conflitos };
}

/** O que mudou de verdade no produto, com `de` e `para` trocados: é o que o plano inverso precisa. */
export function camposInversos(antes: Estado, depois: Estado): Campos {
  const chaves = [...new Set([...Object.keys(antes.atributos), ...Object.keys(depois.atributos)])].filter((k) => antes.atributos[k] !== depois.atributos[k]);
  return {
    ...(antes.nome === depois.nome ? {} : { nome: { de: depois.nome, para: antes.nome } }),
    ...(antes.categoria === depois.categoria ? {} : { categoria: { de: depois.categoria, para: antes.categoria } }),
    ...(antes.codigo === depois.codigo ? {} : { codigo: { de: depois.codigo, para: antes.codigo } }),
    ...(chaves.length === 0 ? {} : { atributos: Object.fromEntries(chaves.map((k) => [k, { de: depois.atributos[k] ?? null, para: antes.atributos[k] ?? null }])) }),
    ...(iguais("atributos_na", antes.atributosNa, depois.atributosNa) ? {} : { atributos_na: { de: depois.atributosNa, para: antes.atributosNa } }),
  };
}

const CHAVES_UNICAS = {
  nome: (v: string) => v.trim().toLowerCase(),
  codigo: (v: string) => v,
} as const;

/**
 * Nome e código são únicos a cada gravação: quem vai receber "X" só pode ser gravado depois de quem está largando
 * "X". Devolve os itens nessa ordem e aponta nome ou código que ficaria repetido.
 */
export function ordenarPorUnicos(itens: readonly ItemPlano[], produtos: ReadonlyMap<string, Produto>): { ordem: ItemPlano[]; conflitos: string[] } {
  const conflitos: string[] = [];
  const doPlano = new Map(itens.map((i) => [i.id, i]));
  const esperaPor = new Map<string, Set<string>>();
  for (const campo of ["nome", "codigo"] as const) {
    const chave = CHAVES_UNICAS[campo];
    const donoAgora = new Map<string, Produto>();
    for (const p of produtos.values()) if (p[campo] !== null) donoAgora.set(chave(p[campo]), p);
    const donoDepois = new Map<string, string>();
    for (const item of itens) {
      const para = item.campos[campo]?.para;
      if (para == null) continue;
      const outroDoPlano = donoDepois.get(chave(para));
      if (outroDoPlano !== undefined) conflitos.push(`"${item.produto}", ${campo}: "${para}" também vai para "${outroDoPlano}"`);
      donoDepois.set(chave(para), item.produto);
      const dono = donoAgora.get(chave(para));
      if (!dono || dono.id === item.id) continue;
      const novoDoDono = doPlano.get(dono.id)?.campos[campo];
      if (novoDoDono && (novoDoDono.para === null || chave(novoDoDono.para) !== chave(para))) esperaPor.set(item.id, (esperaPor.get(item.id) ?? new Set()).add(dono.id));
      else conflitos.push(`"${item.produto}", ${campo}: "${para}" já é de outro produto${dono.ativo ? "" : " (desativado)"}: "${dono.nome}"`);
    }
  }

  const ordem: ItemPlano[] = [];
  const estado = new Map<string, "aberto" | "pronto">();
  const visitar = (item: ItemPlano): void => {
    if (estado.get(item.id) === "pronto") return;
    if (estado.get(item.id) === "aberto") {
      conflitos.push(`"${item.produto}": troca de nome ou código em círculo com outro produto. Separe em dois planos, com um valor provisório no meio`);
      return;
    }
    estado.set(item.id, "aberto");
    for (const id of esperaPor.get(item.id) ?? []) {
      const outro = doPlano.get(id);
      if (outro) visitar(outro);
    }
    estado.set(item.id, "pronto");
    ordem.push(item);
  };
  itens.forEach(visitar);
  return { ordem, conflitos };
}

// ─── Categorias ────────────────────────────────────────────────────────
export type AcaoCategoria =
  | { tipo: "criar"; nova: Plano["categorias"]["novas"][number] }
  | { tipo: "alterar"; categoria: Categoria; novos: AtributoEntrada[]; reexibir: string[]; ocultar: string[]; reativar: boolean }
  | { tipo: "remover"; categoria: Categoria };

export const definicaoDe = ({ chave, rotulo, tipo, opcoes, sufixo, obrigatorio, cobrar }: CategoriaAtributo | AtributoEntrada): AtributoEntrada =>
  ({ chave, rotulo, tipo, opcoes, sufixo, obrigatorio, cobrar });

const PARTES = ["rotulo", "tipo", "opcoes", "sufixo", "obrigatorio", "cobrar"] as const;

/**
 * O que falta fazer nas categorias. Categoria ou característica que já existe igual não é problema (a loja pode tê-la
 * criado pela tela); diferente, sim: o plano não muda definição que já está em uso.
 */
export function conferirCategorias({ novas, ajustes, remover }: Plano["categorias"], atuais: readonly Categoria[]): { acoes: AcaoCategoria[]; conflitos: string[] } {
  const acoes: AcaoCategoria[] = [];
  const conflitos: string[] = [];
  const achar = (nome: string) => atuais.find((c) => mesmaCategoria(c.nome, nome));

  const ajustar = (categoria: Categoria, pedidos: readonly AtributoEntrada[], aOcultar: readonly string[], reativar: boolean): void => {
    const novos: AtributoEntrada[] = [];
    const reexibir: string[] = [];
    for (const a of pedidos) {
      const existe = categoria.atributos.find((x) => x.chave === a.chave);
      if (!existe) {
        novos.push(a);
        continue;
      }
      const diferentes = PARTES.filter((k) => JSON.stringify(existe[k]) !== JSON.stringify(a[k]));
      if (diferentes.length > 0) conflitos.push(`Categoria "${categoria.nome}", ${a.chave}: já existe com ${diferentes.map((k) => `${k} ${JSON.stringify(existe[k])} (o plano diz ${JSON.stringify(a[k])})`).join(", ")}`);
      else if (!existe.ativo) reexibir.push(a.chave);
    }
    const ocultar = aOcultar.filter((chave) => categoria.atributos.some((a) => a.chave === chave && a.ativo));
    if (novos.length + reexibir.length + ocultar.length > 0 || reativar) acoes.push({ tipo: "alterar", categoria, novos, reexibir, ocultar, reativar });
  };

  for (const nova of novas) {
    const existe = achar(nova.nome);
    if (existe) ajustar(existe, nova.atributos, [], !existe.ativa);
    else acoes.push({ tipo: "criar", nova });
  }
  for (const a of ajustes) {
    const existe = achar(a.categoria);
    if (existe) ajustar(existe, a.novosAtributos, a.ocultarAtributos, false);
    else conflitos.push(`Categoria "${a.categoria}": não existe`);
  }
  for (const nome of remover) {
    const existe = achar(nome);
    if (existe?.ativa) acoes.push({ tipo: "remover", categoria: existe });
  }
  return { acoes, conflitos };
}
