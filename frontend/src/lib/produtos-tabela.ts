import type { CaracteristicasProduto, Categoria, CategoriaAtributo, Produto } from "@borracharia/shared";
import { formatarValor } from "./produto-atributos";
import type { ColunaDados } from "./tabela-planilha";

/** Regras puras da tabela de produtos: busca e colunas próprias de cada tipo. */

const semAcento = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Onde a busca procura: nome, código e medida, esta também só com os números ("1757013" acha "175/70 R13"). */
const textoDeBusca = (p: Produto): string => semAcento([p.nome, p.codigo, p.medida, p.medida?.replace(/\D/g, "")].filter(Boolean).join(" "));

/** Busca (todas as palavras, em qualquer ordem, sem diferenciar caixa/acento) e "abaixo do mínimo" (mesma regra da API). */
export function filtrarProdutos<T extends Produto>(produtos: readonly T[], f: { q: string; abaixoMinimo?: boolean }): T[] {
  const palavras = semAcento(f.q).split(/\s+/).filter(Boolean);
  return produtos.filter((p) => {
    if (f.abaixoMinimo && p.saldo > p.estoqueMinimo) return false;
    if (palavras.length === 0) return true;
    const texto = textoDeBusca(p);
    return palavras.every((t) => texto.includes(t));
  });
}

/** Chave da coluna de um atributo (o prefixo evita bater com as colunas fixas). */
export const chaveAtributo = (chave: string): string => `attr:${chave}`;

export type ColunaProduto<T extends CaracteristicasProduto = Produto> = ColunaDados<T> & { sufixo?: string; alinhamento?: "direita" };

/** Colunas do meio da tabela: as próprias da aba ou, em "Todos" (nulo), só a categoria. */
export const colunasDaAba = <T extends CaracteristicasProduto = Produto>(categorias: readonly Categoria[] | null): Array<ColunaProduto<T>> =>
  (categorias ? colunasDasCategorias<T>(categorias) : [{ chave: "categoria", rotulo: "Categoria", tipo: "texto", valor: (p) => p.categoria }]);

/**
 * Colunas próprias das categorias de uma aba: Medida (quando há largura e aro), Tipo (quando a aba junta
 * categorias) e um atributo por chave. Valor de atributo oculto na categoria do produto não aparece.
 * Serve a qualquer linha com as características do produto (Produtos, venda e Análises).
 */
export function colunasDasCategorias<T extends CaracteristicasProduto = Produto>(categorias: readonly Categoria[]): Array<ColunaProduto<T>> {
  const porCategoria = new Map(categorias.map((c) => [c.id, new Map(c.atributos.filter((a) => a.ativo).map((a) => [a.chave, a]))]));
  const porChave = new Map<string, CategoriaAtributo[]>();
  for (const defs of porCategoria.values()) for (const a of defs.values()) porChave.set(a.chave, [...(porChave.get(a.chave) ?? []), a]);

  const colunas: Array<ColunaProduto<T>> = [];
  if (porChave.has("largura") && porChave.has("aro")) {
    colunas.push({
      chave: "medida", rotulo: "Medida", tipo: "texto", valor: (p) => p.medida,
      ordem: (p) => {
        const { aro, largura, perfil } = p.atributos;
        return typeof aro === "number" && typeof largura === "number" ? aro * 1_000_000 + largura * 1000 + (typeof perfil === "number" ? perfil : 0) : null;
      },
    });
  }
  if (categorias.length > 1) colunas.push({ chave: "tipo", rotulo: "Tipo", tipo: "texto", valor: (p) => p.categoria });

  for (const [chave, defs] of porChave) {
    const primeira = defs[0];
    if (!primeira) continue;
    // Unidades diferentes entre as categorias: a unidade vai em cada célula, não na coluna.
    const mesmaUnidade = defs.every((d) => d.sufixo === primeira.sufixo);
    const numerica = defs.every((d) => d.tipo === "numero");
    const bruto = (p: T) => (porCategoria.get(p.categoriaId)?.has(chave) ? p.atributos[chave] : null);
    colunas.push({
      chave: chaveAtributo(chave),
      rotulo: primeira.rotulo,
      // "texto" de propósito: o filtro vira lista de valores (60 A, 70 A…), igual à tabela das Análises.
      tipo: "texto",
      valor: (p) => {
        const texto = formatarValor(bruto(p));
        return texto === null || mesmaUnidade ? texto : `${texto}${porCategoria.get(p.categoriaId)?.get(chave)?.sufixo ?? ""}`;
      },
      ...(numerica ? { alinhamento: "direita" as const, ordem: (p: T) => { const v = bruto(p); return typeof v === "number" ? v : null; } } : {}),
      ...(mesmaUnidade && primeira.sufixo ? { sufixo: primeira.sufixo } : {}),
    });
  }
  return colunas;
}
