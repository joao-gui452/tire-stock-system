import { semAcento } from "@borracharia/shared";

/** Regras puras da lista de escolha (src/components/ui/selecao.tsx). */
export interface Opcao<V extends string = string> {
  valor: V;
  rotulo: string;
}

/** Acima disso a lista ganha um campo de busca. */
const OPCOES_PARA_BUSCA = 8;
export const precisaDeBusca = (total: number): boolean => total > OPCOES_PARA_BUSCA;

/** Opções simples, em que o valor guardado é o próprio texto. */
export const opcoesDeTexto = <V extends string>(valores: readonly V[]): Opcao<V>[] => valores.map((v) => ({ valor: v, rotulo: v }));

/** Busca sem diferenciar acento nem caixa. A opção vazia ("Não informado") só aparece sem busca. */
export function filtrarOpcoes<V extends string>(opcoes: readonly Opcao<V>[], busca: string): readonly Opcao<V>[] {
  const termo = semAcento(busca.trim());
  return termo ? opcoes.filter((o) => o.valor !== "" && semAcento(o.rotulo).includes(termo)) : opcoes;
}

/** Para onde a tecla leva a partir de `atual` (-1 = nenhuma); null quando a tecla não anda na lista. Para nas pontas. */
export function moverNaLista(atual: number, tecla: string, total: number): number | null {
  if (total === 0) return null;
  switch (tecla) {
    case "ArrowDown": return Math.min(atual + 1, total - 1);
    case "ArrowUp": return atual < 0 ? total - 1 : Math.max(atual - 1, 0);
    case "Home": return 0;
    case "End": return total - 1;
    default: return null;
  }
}

/**
 * Digitar com a lista aberta pula para a opção que começa com o texto. A mesma letra repetida anda entre as que
 * começam com ela. Devolve -1 se nenhuma serve.
 */
export function acharPorDigitacao(opcoes: readonly Opcao[], digitado: string, atual: number): number {
  const texto = semAcento(digitado);
  if (!texto) return -1;
  const repetida = [...texto].every((c) => c === texto[0]);
  const termo = repetida ? texto.slice(0, 1) : texto;
  const inicio = repetida ? atual + 1 : Math.max(atual, 0);
  for (let i = 0; i < opcoes.length; i++) {
    const indice = (inicio + i) % opcoes.length;
    if (semAcento(opcoes[indice]?.rotulo ?? "").startsWith(termo)) return indice;
  }
  return -1;
}
