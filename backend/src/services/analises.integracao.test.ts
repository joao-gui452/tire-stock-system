import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ComprarResposta, DescontosResposta, GiroResposta, MargemResposta, ResumoResposta } from "@borracharia/shared";
import { criarUsuario, limparBanco, ORIGEM, SENHA_TESTE, temBanco } from "../teste-banco.js";

const CATEGORIA = "Filtro das análises";

describe.skipIf(!temBanco)("análises com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let app: Awaited<ReturnType<typeof import("../server.js").buildServer>>;
  let token = "";
  const ids: Record<string, string> = {};
  let filtroId = "";

  const pedir = async <T>(url: string, payload?: object): Promise<T> => {
    const r = await app.inject({ method: payload ? "POST" : "GET", url: `/api/v1${url}`, headers: { authorization: `Bearer ${token}`, origin: ORIGEM }, ...(payload ? { payload } : {}) });
    expect(r.statusCode, `${url}: ${r.body}`).toBeLessThan(300);
    return r.json() as T;
  };
  const apagarCategoria = async () => {
    await sql`DELETE FROM categoria_atributo WHERE categoria_id IN (SELECT id FROM categoria WHERE nome = ${CATEGORIA})`;
    await sql`DELETE FROM categoria WHERE nome = ${CATEGORIA}`;
  };
  const tudo = async () => {
    const [margem, giro, resumo, comprar, descontos] = await Promise.all([
      pedir<MargemResposta>("/analises/margem"), pedir<GiroResposta>("/analises/giro"), pedir<ResumoResposta>("/analises/resumo"),
      pedir<ComprarResposta>("/analises/comprar"), pedir<DescontosResposta>("/analises/descontos"),
    ]);
    return { margem, giro, resumo, comprar, descontos };
  };
  /** Só os números: o que nenhuma mudança de cadastro pode alterar. */
  const numeros = ({ margem, giro, resumo, comprar, descontos }: Awaited<ReturnType<typeof tudo>>) => ({
    geral: margem.geral,
    porProduto: margem.porProduto.map((p) => [p.produtoId, p.unidades, p.receita, p.lucro, p.margem, p.receitaSemCusto]),
    resumo,
    giro: [giro.totalCapitalParado, giro.itens.map((i) => [i.produtoId, i.saldo, i.unidadesVendidas, i.giro, i.capitalParado])],
    comprar: comprar.itens.map((i) => [i.produtoId, i.quantidadeSugerida, i.lucroPotencial]).sort(),
    descontos: descontos.totalDesconto,
  });

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    await limparBanco();
    await apagarCategoria();
    await criarUsuario("dono@teste.local", "DONO");
    app = await (await import("../server.js")).buildServer();
    const login = await app.inject({ method: "POST", url: "/api/v1/auth/login", payload: { email: "dono@teste.local", senha: SENHA_TESTE }, headers: { origin: ORIGEM } });
    token = (login.json() as { accessToken: string }).accessToken;

    filtroId = (await pedir<{ id: string }>("/categorias", {
      nome: CATEGORIA, motivo: "Categoria do dono",
      atributos: [{ chave: "tipo_filtro", rotulo: "Tipo", tipo: "lista", opcoes: ["Óleo", "Ar"] }, { chave: "rosca", rotulo: "Rosca", tipo: "numero", sufixo: " mm" }],
    })).id;
    const criar = async (chave: string, produto: object) => {
      const { id } = await pedir<{ id: string }>("/produtos", { estoqueMinimo: 20, ...produto });
      ids[chave] = id;
      await pedir("/estoque/movimentos", { motivo: "Estoque inicial", itens: [{ produtoId: id, tipo: "AJUSTE", quantidade: 10 }] });
    };
    await criar("pneu", { nome: "Pneu Kordiak", categoria: "Pneu", atributos: { largura: 175, perfil: 70, aro: 13 }, custo: 180, precoTabela: 260 });
    await criar("remold", { nome: "Pneu 2056515", categoria: "Pneu remold", atributos: { largura: 185, aro: 14 }, atributosNa: ["perfil"], custo: 90, precoTabela: 150 });
    await criar("filtro", { nome: "Peça A", categoria: CATEGORIA, atributos: { tipo_filtro: "Ar", rosca: 9.5 }, custo: 20, precoTabela: 50 });
    await criar("semCusto", { nome: "Bico", categoria: "Outros", precoTabela: 5 });
    await pedir("/vendas", { itens: [
      { produtoId: ids.pneu, quantidade: 2, precoUnitario: 260 },
      { produtoId: ids.filtro, quantidade: 3, precoUnitario: 45, motivoPreco: "Cliente antigo" },
      { produtoId: ids.semCusto, quantidade: 4, precoUnitario: 5 },
    ] });
  });
  afterAll(async () => {
    await limparBanco();
    await apagarCategoria();
    await app.close();
    await sql.end();
  });

  it("devolvem categoria e características do cadastro, inclusive da categoria criada pelo dono", async () => {
    const { margem, giro, comprar, descontos } = await tudo();
    const filtro = { categoria: CATEGORIA, categoriaId: filtroId, atributos: { tipo_filtro: "Ar", rosca: 9.5 }, atributosNa: [], medida: null };
    expect(margem.porProduto.find((p) => p.produtoId === ids.filtro)).toMatchObject(filtro);
    expect(giro.itens.find((p) => p.produtoId === ids.filtro)).toMatchObject(filtro);
    expect(comprar.itens.find((p) => p.produtoId === ids.filtro)).toMatchObject(filtro);
    expect(descontos.itens).toMatchObject([{ produtoId: ids.filtro, ...filtro }]);
    // O nome diz outra medida: vale a do cadastro.
    expect(giro.itens.find((p) => p.produtoId === ids.remold)).toMatchObject({ categoria: "Pneu remold", medida: "185 R14", atributos: { largura: 185, aro: 14 }, atributosNa: ["perfil"] });
    expect(margem.porProduto.find((p) => p.produtoId === ids.pneu)?.medida).toBe("175/70 R13");
  });

  it("os totais são os das vendas e batem entre si", async () => {
    const { margem, resumo, giro, descontos } = await tudo();
    // 2×260 + 3×45 + 4×5 = 675; lucro 2×80 + 3×25 = 235; margem sem os 20 que não têm custo: 235 / 655.
    expect(margem.geral).toEqual({ unidades: 9, receita: 675, lucro: 235, margem: 0.3588, receitaSemCusto: 20 });
    expect(resumo).toMatchObject({ faturamento: 675, lucro: 235, margem: 0.3588, itensVendidos: 9, vendas: 1, descontoTotal: 15 });
    for (const linhas of [margem.porCategoria, margem.porProduto]) {
      expect(linhas.reduce((s, l) => s + l.receita, 0)).toBe(675);
      expect(linhas.reduce((s, l) => s + l.lucro, 0)).toBe(235);
      expect(linhas.reduce((s, l) => s + l.unidades, 0)).toBe(9);
    }
    expect(giro.totalCapitalParado).toBe(900);
    expect(descontos.totalDesconto).toBe(15);
  });

  it("mudar nome, características ou categoria não mexe em número nenhum", async () => {
    const antes = numeros(await tudo());
    await sql`UPDATE produto SET atributos_na = '{marca}' WHERE id = ${ids.filtro ?? ""}`; // chave que a categoria não tem: não aparece
    expect((await tudo()).margem.porProduto.find((p) => p.produtoId === ids.filtro)?.atributosNa).toEqual([]);
    await sql`UPDATE produto SET nome = 'Sem pista ' || id, atributos = '{}' WHERE id IN ${sql([ids.pneu ?? "", ids.filtro ?? ""])}`;
    await sql`UPDATE produto SET categoria_id = ${filtroId}, atributos = '{"tipo_filtro":"Óleo"}' WHERE id = ${ids.pneu ?? ""}`;
    const depois = await tudo();
    expect(numeros(depois)).toEqual(antes);
    expect(depois.margem.porCategoria.map((c) => c.categoria).sort()).toEqual([CATEGORIA, "Outros"]);
    expect(depois.margem.porProduto.find((p) => p.produtoId === ids.pneu)).toMatchObject({ categoriaId: filtroId, atributos: { tipo_filtro: "Óleo" }, medida: null });
  });
});
