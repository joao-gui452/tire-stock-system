import type { UsuarioSessao } from "@borracharia/shared";

/** Estrutura do menu e regra de "item ativo". Módulo puro: quem desenha é o `app-shell`. */
interface ItemBase { id: string; rotulo: string; /** Expõe custo ou lucro: só o dono vê. */ soDono?: true }
export interface ItemLink extends ItemBase { tipo: "link"; href: string }
/** Tela planejada que ainda não existe: aparece com "Em breve" e não navega. */
export interface ItemEmBreve extends ItemBase { tipo: "em-breve" }
export type ItemMenu = ItemLink | ItemEmBreve;
export interface GrupoMenu { tipo: "grupo"; id: string; rotulo: string; itens: readonly ItemMenu[] }
export type EntradaMenu = ItemMenu | GrupoMenu;

export const MENU = [
  { tipo: "link", id: "inicio", rotulo: "Início", href: "/" },
  {
    tipo: "grupo", id: "vendas", rotulo: "Vendas", itens: [
      { tipo: "link", id: "nova-venda", rotulo: "Nova venda", href: "/vendas/nova" },
      { tipo: "link", id: "historico-vendas", rotulo: "Histórico de vendas", href: "/vendas" },
    ],
  },
  {
    tipo: "grupo", id: "estoque", rotulo: "Estoque", itens: [
      { tipo: "link", id: "produtos", rotulo: "Produtos", href: "/produtos" },
      { tipo: "link", id: "abaixo-minimo", rotulo: "Abaixo do mínimo", href: "/produtos?abaixoMinimo=1" },
      { tipo: "link", id: "cadastros-incompletos", rotulo: "Cadastros incompletos", href: "/produtos/incompletos", soDono: true },
      { tipo: "link", id: "entrada", rotulo: "Entrada de mercadoria", href: "/estoque/entrada" },
      { tipo: "link", id: "notas-fiscais", rotulo: "Notas fiscais", href: "/estoque/notas-fiscais", soDono: true },
      { tipo: "link", id: "comprar", rotulo: "O que comprar", href: "/comprar", soDono: true },
    ],
  },
  { tipo: "link", id: "clientes", rotulo: "Clientes", href: "/clientes" },
  { tipo: "link", id: "analises", rotulo: "Análises", href: "/analises", soDono: true },
  { tipo: "link", id: "assistente", rotulo: "Assistente", href: "/assistente" },
] as const satisfies readonly EntradaMenu[];

/** Fica fora do MENU: aparece junto do Sair, no rodapé do menu lateral e no fim da folha "Mais". */
export const ITEM_CONFIGURACOES = { tipo: "link", id: "configuracoes", rotulo: "Configurações", href: "/configuracoes" } as const satisfies ItemLink;

/** Barra inferior do celular (a 5ª posição é o botão "Mais"). Rótulos curtos, que cabem em 360px. */
export const ATALHOS_CELULAR = [
  { tipo: "link", id: "inicio", rotulo: "Início", href: "/" },
  { tipo: "link", id: "vendas", rotulo: "Vendas", href: "/vendas" },
  { tipo: "link", id: "assistente", rotulo: "Assistente", href: "/assistente" },
  { tipo: "link", id: "produtos", rotulo: "Produtos", href: "/produtos" },
] as const satisfies readonly ItemLink[];

/** Remove o que o papel não pode ver; grupo que ficou sem filhos some junto. */
export function menuDoPapel(menu: readonly EntradaMenu[], papel: UsuarioSessao["papel"] | undefined): EntradaMenu[] {
  const visivel = (i: ItemMenu) => !i.soDono || papel === "DONO";
  return menu.flatMap((e): EntradaMenu[] => {
    if (e.tipo !== "grupo") return visivel(e) ? [e] : [];
    const itens = e.itens.filter(visivel);
    return itens.length > 0 ? [{ ...e, itens }] : [];
  });
}

export const itensDoMenu = (menu: readonly EntradaMenu[]): ItemMenu[] => menu.flatMap((e) => (e.tipo === "grupo" ? e.itens : [e]));

/**
 * Item da página atual: vence o destino mais específico, então só um acende.
 * - Destino sem parâmetros vale para a própria tela e as de dentro (/vendas acende em /vendas/123).
 * - Destino com parâmetros é um filtro da lista: exige a tela exata e os parâmetros presentes.
 */
export function itemAtivo<T extends ItemMenu>(itens: readonly T[], pathname: string, params: Pick<URLSearchParams, "get">): T | null {
  let melhor: { item: T; caminho: number; filtros: number } | null = null;
  for (const item of itens) {
    if (item.tipo !== "link") continue;
    const [caminho = "/", consulta = ""] = item.href.split("?");
    const filtros = [...new URLSearchParams(consulta)];
    const dentro = filtros.length === 0 && caminho !== "/" && pathname.startsWith(`${caminho}/`);
    if (pathname !== caminho && !dentro) continue;
    if (!filtros.every(([nome, valor]) => params.get(nome) === valor)) continue;
    if (!melhor || caminho.length > melhor.caminho || (caminho.length === melhor.caminho && filtros.length > melhor.filtros)) {
      melhor = { item, caminho: caminho.length, filtros: filtros.length };
    }
  }
  return melhor?.item ?? null;
}

export function grupoDoItem(menu: readonly EntradaMenu[], itemId: string | undefined): string | null {
  return menu.find((e) => e.tipo === "grupo" && e.itens.some((i) => i.id === itemId))?.id ?? null;
}

export interface SecaoMenu { id: string; titulo: string; itens: ItemMenu[] }

/** Folha "Mais": o que não está na barra, por grupo; itens soltos ficam juntos em "Outros". */
export function secoesDaFolha(menu: readonly EntradaMenu[], atalhos: readonly ItemLink[]): SecaoMenu[] {
  const naBarra = new Set(atalhos.map((a) => a.href));
  const foraDaBarra = (i: ItemMenu) => i.tipo !== "link" || !naBarra.has(i.href);
  const secoes: SecaoMenu[] = menu.flatMap((e) => (e.tipo === "grupo" ? [{ id: e.id, titulo: e.rotulo, itens: e.itens.filter(foraDaBarra) }] : []));
  secoes.push({ id: "outros", titulo: "Outros", itens: menu.flatMap((e) => (e.tipo !== "grupo" && foraDaBarra(e) ? [e] : [])) });
  return secoes.filter((s) => s.itens.length > 0);
}
