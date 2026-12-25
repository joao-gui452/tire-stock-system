import { describe, expect, it } from "vitest";
import { ATALHOS_CELULAR, ITEM_CONFIGURACOES, MENU, grupoDoItem, itemAtivo, itensDoMenu, menuDoPapel, secoesDaFolha, type EntradaMenu } from "./menu";

const ativoEm = (url: string, itens = itensDoMenu(MENU)) => {
  const u = new URL(url, "http://loja");
  return itemAtivo(itens, u.pathname, u.searchParams)?.id ?? null;
};

describe("itemAtivo", () => {
  it.each([
    ["/", "inicio"],
    ["/vendas", "historico-vendas"],
    ["/vendas/nova", "nova-venda"],
    ["/vendas/123", "historico-vendas"],
    ["/produtos", "produtos"],
    ["/produtos?tipo=pneu", "produtos"],
    ["/produtos?abaixoMinimo=1", "produtos"],
    ["/produtos/incompletos", "cadastros-incompletos"],
    ["/produtos/incompletos?tipo=pneu", "cadastros-incompletos"],
    ["/produtos/novo", "produtos"],
    ["/produtos/123", "produtos"],
    ["/produtos/123?abaixoMinimo=1", "produtos"],
    ["/estoque/entrada", "entrada"],
    ["/estoque/notas-fiscais", "notas-fiscais"],
    ["/estoque/notas-fiscais/123", "notas-fiscais"],
    ["/comprar", "comprar"],
    ["/clientes/123", "clientes"],
    ["/analises", "analises"],
    ["/assistente", "assistente"],
    ["/vendas-antigas", null],
    ["/desconhecida", null],
  ])("%s acende %s", (url, id) => expect(ativoEm(url)).toBe(id));

  it("na barra do celular, o atalho vale para tudo que está dentro dele", () => {
    expect(ativoEm("/vendas/nova", [...ATALHOS_CELULAR])).toBe("vendas");
    expect(ativoEm("/produtos?abaixoMinimo=1", [...ATALHOS_CELULAR])).toBe("produtos");
    expect(ativoEm("/estoque/entrada", [...ATALHOS_CELULAR])).toBeNull();
  });
});

describe("Configurações", () => {
  it("acende só na própria tela, e nenhum atalho da barra acende junto", () => {
    const itens = [...itensDoMenu(MENU), ITEM_CONFIGURACOES];
    expect(ativoEm("/configuracoes", itens)).toBe("configuracoes");
    expect(ativoEm("/", itens)).toBe("inicio");
    expect(ativoEm("/configuracoes", [...ATALHOS_CELULAR])).toBeNull();
  });
});

describe("menuDoPapel", () => {
  const ids = (papel: "DONO" | "FUNCIONARIO" | undefined) => itensDoMenu(menuDoPapel(MENU, papel)).map((i) => i.id);

  it("dono vê tudo", () => expect(ids("DONO")).toEqual(itensDoMenu(MENU).map((i) => i.id)));
  it("funcionário (ou papel desconhecido) não vê notas fiscais, compras, análises nem cadastros incompletos", () => {
    const esperado = itensDoMenu(MENU).map((i) => i.id).filter((id) => !["notas-fiscais", "comprar", "analises", "cadastros-incompletos"].includes(id));
    expect(ids("FUNCIONARIO")).toEqual(esperado);
    expect(ids(undefined)).toEqual(esperado);
  });
  it("grupo sem filhos visíveis some", () => {
    const menu: EntradaMenu[] = [{ tipo: "grupo", id: "g", rotulo: "G", itens: [{ tipo: "link", id: "a", rotulo: "A", href: "/a", soDono: true }] }];
    expect(menuDoPapel(menu, "FUNCIONARIO")).toEqual([]);
    expect(menuDoPapel(menu, "DONO")).toHaveLength(1);
  });
});

it("destino com parâmetros é um filtro: só acende na tela exata e com eles presentes", () => {
  const itens = [{ tipo: "link", id: "lista", rotulo: "Lista", href: "/lista" }, { tipo: "link", id: "filtro", rotulo: "Filtro", href: "/lista?f=1" }] as const;
  const ativo = (url: string) => { const u = new URL(url, "http://loja"); return itemAtivo(itens, u.pathname, u.searchParams)?.id; };
  expect(["/lista", "/lista?f=1", "/lista?a=2&f=1", "/lista?f=0", "/lista/1?f=1"].map(ativo)).toEqual(["lista", "filtro", "filtro", "lista", "lista"]);
});

describe("grupoDoItem", () => {
  it("acha o grupo do subitem; item solto não tem grupo", () => {
    expect(grupoDoItem(MENU, "produtos")).toBe("estoque");
    expect(grupoDoItem(MENU, "clientes")).toBeNull();
    expect(grupoDoItem(MENU, undefined)).toBeNull();
  });
});

describe("celular", () => {
  it.each(["DONO", "FUNCIONARIO"] as const)("%s alcança todo o menu pela barra ou pela folha, sem repetir", (papel) => {
    const menu = menuDoPapel(MENU, papel);
    const destinos = (itens: ReturnType<typeof itensDoMenu>) => itens.map((i) => (i.tipo === "link" ? i.href : i.id));
    const folha = secoesDaFolha(menu, ATALHOS_CELULAR).flatMap((s) => s.itens);
    expect([...destinos([...ATALHOS_CELULAR]), ...destinos(folha)].sort()).toEqual(destinos(itensDoMenu(menu)).sort());
  });
  it("agrupa por título e junta os itens soltos em Outros", () => {
    expect(secoesDaFolha(MENU, ATALHOS_CELULAR).map((s) => [s.titulo, s.itens.map((i) => i.id)])).toEqual([
      ["Vendas", ["nova-venda"]],
      ["Estoque", ["cadastros-incompletos", "entrada", "notas-fiscais", "comprar"]],
      ["Outros", ["clientes", "analises"]],
    ]);
  });
});
