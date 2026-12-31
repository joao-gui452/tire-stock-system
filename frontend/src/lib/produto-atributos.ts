import {
  validarAtributosProduto,
  type AtributosProduto, type Categoria, type CategoriaAtributo, type Produto, type ProdutoInput, type ProdutoPatch,
} from "@borracharia/shared";

/** Regras puras dos atributos de um produto: mostrar, editar em campos de texto e montar o pedido da API. */

/** Valor de cada campo do formulário (sempre texto; "" = sem valor). */
export type CamposAtributos = Record<string, string>;
type Valores = Record<string, string | number>;

const numeroBr = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 6, useGrouping: false });

/** Valor sem a unidade, com vírgula decimal; null se vazio. */
export function formatarValor(valor: string | number | null | undefined): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  return typeof valor === "number" ? numeroBr.format(valor) : valor;
}

const visiveis = (definicoes: readonly CategoriaAtributo[]): CategoriaAtributo[] => definicoes.filter((d) => d.ativo);

/** Atributos visíveis que têm valor, prontos para exibir (com a unidade). */
export function atributosParaExibir(definicoes: readonly CategoriaAtributo[], atributos: AtributosProduto): Array<{ chave: string; rotulo: string; texto: string }> {
  return visiveis(definicoes).flatMap((d) => {
    const valor = formatarValor(atributos[d.chave]);
    return valor === null ? [] : [{ chave: d.chave, rotulo: d.rotulo, texto: `${valor}${d.sufixo ?? ""}` }];
  });
}

/**
 * Um campo de texto por atributo visível da categoria. Ao trocar de categoria, passa pelos campos atuais:
 * o que a nova categoria também tem é mantido (Pneu → Pneu remold guarda a medida), o resto é descartado.
 */
export function camposDaCategoria(definicoes: readonly CategoriaAtributo[], atuais: AtributosProduto): CamposAtributos {
  return Object.fromEntries(visiveis(definicoes).map((d) => {
    const valor = formatarValor(atuais[d.chave]) ?? "";
    const serve = d.tipo === "lista" ? (d.opcoes ?? []).includes(valor) : d.tipo !== "numero" || typeof lerCampo(d, valor) === "number";
    return [d.chave, serve ? valor : ""];
  }));
}

function lerCampo(def: CategoriaAtributo, texto: string | undefined): string | number | null {
  const t = (texto ?? "").trim();
  if (t === "") return null;
  // Número inválido segue como texto para a validação apontar o erro, em vez de sumir em silêncio.
  return def.tipo === "numero" && /^-?\d+([.,]\d+)?$/.test(t) ? Number(t.replace(",", ".")) : t;
}

/** Marcas de "não se aplica" que valem na categoria: ao trocar de categoria, as que ela não tem somem. */
export const marcasDaCategoria = (definicoes: readonly CategoriaAtributo[], marcadas: readonly string[]): string[] =>
  visiveis(definicoes).map((d) => d.chave).filter((chave) => marcadas.includes(chave));

/**
 * `atributos` como a API espera: todos os visíveis com valor (o PATCH substitui o conjunto inteiro),
 * número como number, vazio ou dispensado (`marcadas`) omitido e nunca uma chave oculta ou de outra categoria
 * (o servidor rejeita).
 */
export function montarAtributos(definicoes: readonly CategoriaAtributo[], campos: Readonly<Record<string, string | undefined>>, marcadas: readonly string[] = []): Valores {
  return Object.fromEntries(visiveis(definicoes).filter((d) => !marcadas.includes(d.chave)).flatMap((d) => {
    const valor = lerCampo(d, campos[d.chave]);
    return valor === null ? [] : [[d.chave, valor]];
  }));
}

/** Mesma regra do servidor (`validarAtributosProduto`), aplicada campo a campo para saber onde mostrar o erro. */
export function errosDosAtributos(categoria: Categoria, atributos: Valores, exigirObrigatorios: boolean, marcadas: readonly string[] = []): Record<string, string> {
  return Object.fromEntries(visiveis(categoria.atributos).flatMap((d) => {
    const { erros } = validarAtributosProduto([d], { [d.chave]: atributos[d.chave] ?? null }, {
      categoria: categoria.nome, exigirObrigatorios, naoSeAplica: marcadas.filter((chave) => chave === d.chave),
    });
    return erros[0] ? [[d.chave, erros[0]]] : [];
  }));
}

/**
 * Os atributos precisam ir no pedido? Sim se mudou a categoria, algum valor visível ou alguma marca de "não se aplica". Quando não vão, o
 * servidor também não cobra os obrigatórios: dá para mudar o preço de um produto antigo incompleto.
 */
export function mudouAtributos(antes: Produto, dados: Pick<ProdutoInput, "categoria" | "atributosNa">, atributos: Valores, definicoes: readonly CategoriaAtributo[]): boolean {
  if (dados.categoria !== antes.categoria) return true;
  return visiveis(definicoes).some((d) => (antes.atributos[d.chave] ?? null) !== (atributos[d.chave] ?? null)
    || antes.atributosNa.includes(d.chave) !== dados.atributosNa.includes(d.chave));
}

/** Só os campos alterados; null se nada mudou. `dados.atributos` já deve vir de `montarAtributos` e `atributosNa`, de `marcasDaCategoria`. */
export function montarPatch(antes: Produto, dados: ProdutoInput, atributosMudaram: boolean, motivo: string): ProdutoPatch | null {
  const { atributos, atributosNa, ...resto } = dados;
  const chaves = (Object.keys(resto) as Array<keyof typeof resto>).filter((k) => resto[k] !== antes[k]);
  if (chaves.length === 0 && !atributosMudaram) return null;
  return { ...Object.fromEntries(chaves.map((k) => [k, resto[k]])), ...(atributosMudaram ? { atributos, atributosNa } : {}), motivo };
}
