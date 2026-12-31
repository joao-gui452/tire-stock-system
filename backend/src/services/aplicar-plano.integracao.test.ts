import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Produto } from "@borracharia/shared";
import { lerPlano, type Leva, type Plano, type PlanoEntrada } from "../caracteristicas/plano.js";
import { criarUsuario, limparBanco, temBanco } from "../teste-banco.js";

/** Categorias só deste teste: as padrão não podem mudar para os outros arquivos. */
const [ORIGEM, NOVA] = ["Origem do plano", "Nova do plano"];

describe.skipIf(!temBanco)("comando de características com banco real", () => {
  let sql: typeof import("../lib/db.js").sql;
  let prod: typeof import("./produto.service.js");
  let cat: typeof import("./categoria.service.js");
  let aplicar: typeof import("./aplicar-plano.service.js").aplicarPlano;
  let dono = "";
  let a: Produto;
  let b: Produto;
  let inverso: PlanoEntrada | null = null;

  const def = (chave: string, extra: object = {}) => ({ chave, rotulo: chave, tipo: "texto" as const, opcoes: null, sufixo: null, obrigatorio: false, cobrar: true, ...extra });
  const montar = (p: object): Plano => {
    const r = lerPlano(JSON.stringify({ versao: 1, ...p }));
    if (!r.plano) throw new Error(r.erros.join("\n"));
    return r.plano;
  };
  const rodar = (plano: Plano, leva: Leva, gravar: boolean, extra: object = {}) =>
    aplicar({ plano, leva, gravar, guardarInverso: (i) => { inverso = i; return Promise.resolve(); }, ...extra });
  const problemas = async (p: Promise<unknown>): Promise<string[]> => {
    const e = await p.then(() => null, (err: unknown) => err as { detalhes?: { problemas?: string[] }; mensagem?: string });
    if (!e) throw new Error("deveria ter recusado");
    return e.detalhes?.problemas ?? [e.mensagem ?? String(e)];
  };
  /** Tudo o que o comando poderia ter mudado, inclusive a auditoria. */
  const foto = async () => JSON.stringify([
    await sql`SELECT to_jsonb(p) - 'atualizado_em' AS p FROM produto p ORDER BY id`, await cat.listarCategorias(), await sql`SELECT count(*) FROM auditoria`,
  ]);
  const semAuditoria = async () => JSON.stringify([
    await sql`SELECT to_jsonb(p) - 'atualizado_em' AS p FROM produto p ORDER BY id`,
    (await cat.listarCategorias()).map((c) => ({ ...c, atributos: c.atributos.filter((x) => x.ativo) })),
  ]);
  const apagarCategorias = async () => {
    await sql`DELETE FROM categoria_atributo WHERE categoria_id IN (SELECT id FROM categoria WHERE nome IN ${sql([ORIGEM, NOVA])})`;
    await sql`DELETE FROM categoria WHERE nome IN ${sql([ORIGEM, NOVA])}`;
  };
  const plano = (campos: object = {}) => montar({
    categorias: {
      novas: [{ nome: NOVA, grupo: null, atributos: [def("tipo", { tipo: "lista", opcoes: ["Ar", "Óleo"] }), def("marca", { cobrar: false })] }],
      ajustes: [{ categoria: ORIGEM, novosAtributos: [def("linha")] }],
    },
    levaA: { motivo: "Organizar cadastro", itens: [
      { id: a.id, produto: a.nome, campos: { categoria: { de: ORIGEM, para: NOVA }, codigo: { de: null, para: "AB1" }, atributos: { grau: { de: "5W", para: null }, tipo: { de: null, para: "Ar" } }, ...campos } },
      { id: b.id, produto: b.nome, campos: { atributos: { linha: { de: null, para: "L1" } }, atributos_na: { de: [], para: ["grau"] } } },
    ] },
    levaB: { motivo: "Nomes novos", itens: [
      { id: a.id, produto: a.nome, campos: { nome: { de: "Produto A", para: "Produto B" } } },
      { id: b.id, produto: b.nome, campos: { nome: { de: "Produto B", para: "Produto C" } } },
    ] },
  });

  beforeAll(async () => {
    ({ sql } = await import("../lib/db.js"));
    prod = await import("./produto.service.js");
    cat = await import("./categoria.service.js");
    ({ aplicarPlano: aplicar } = await import("./aplicar-plano.service.js"));
  });
  beforeEach(async () => {
    await limparBanco();
    await apagarCategorias();
    inverso = null;
    dono = await criarUsuario("dono@teste.local", "DONO");
    await criarUsuario("func@teste.local", "FUNCIONARIO");
    await cat.criarCategoria({ nome: ORIGEM, grupo: null, atributos: [def("grau")], motivo: "teste" }, dono);
    const base = { categoria: ORIGEM, codigo: null, atributosNa: [], veiculo: null, unidade: "un" as const, fornecedorId: null, custo: 10, precoTabela: 20, estoqueMinimo: 1 };
    a = await prod.criarProduto({ ...base, nome: "Produto A", atributos: { grau: "5W" } }, dono);
    b = await prod.criarProduto({ ...base, nome: "Produto B", atributos: {} }, dono);
    await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo, origem) VALUES (${a.id}, 'AJUSTE', 7, 'teste', 'sistema'), (${b.id}, 'AJUSTE', 3, 'teste', 'sistema')`;
    await sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, origem) VALUES (${a.id}, 'VENDA', -2, 20, 'teste', 'planilha')`;
  });
  afterAll(async () => {
    await limparBanco();
    await apagarCategorias();
    await sql.end();
  });

  it("a prévia mostra tudo e não grava nada", async () => {
    const antes = await foto();
    const r = await rodar(plano(), "A", false);
    expect(await foto()).toBe(antes);
    expect(inverso).toBeNull();
    expect(r).toMatchObject({ situacao: "PREVIA", usuario: "dono@teste.local", motivo: "Organizar cadastro" });
    expect(r.categorias).toEqual([`Criar "${NOVA}": tipo, marca`, `Alterar "${ORIGEM}": incluir linha`]);
    expect(r.produtos.map((p) => [p.nome, p.mudancas.length])).toEqual([["Produto A", 4], ["Produto B", 2]]);
    expect(r.depois.totais).toEqual(r.antes.totais);
    expect(r.antes.totais).toMatchObject({ produtos: 2, estoque: 8, movimentos: 3, faturamento: "40.00", custo: "20.00" });
  });

  it("grava as duas levas com auditoria, repete sem efeito, e os inversos devolvem tudo", async () => {
    const inicio = await semAuditoria();
    expect((await rodar(plano(), "A", true)).situacao).toBe("GRAVADO");
    const desfazerA = montar(inverso ?? {});
    expect(await prod.obterProduto(a.id)).toMatchObject({ nome: "Produto A", categoria: NOVA, codigo: "AB1", atributos: { tipo: "Ar" }, saldo: 5, custo: 10 });
    expect(await prod.obterProduto(b.id)).toMatchObject({ atributos: { linha: "L1" }, atributosNa: ["grau"], saldo: 3 });
    const log = await sql`SELECT entidade, acao, usuario_id, motivo, antes IS NOT NULL AS tem_antes FROM auditoria WHERE motivo = 'Organizar cadastro' ORDER BY id`;
    expect(log.map((l) => [l["entidade"], l["acao"], l["temAntes"]])).toEqual([["categoria", "CRIAR", false], ["categoria", "ALTERAR", true], ["produto", "ALTERAR", true], ["produto", "ALTERAR", true]]);
    expect(new Set(log.map((l) => l["usuarioId"] as string))).toEqual(new Set([dono]));

    const depoisDeA = await foto();
    expect((await rodar(plano(), "A", true)).situacao).toBe("JA_APLICADO");
    expect(await foto()).toBe(depoisDeA);

    // A recebe o nome que B está largando.
    expect((await rodar(plano(), "B", true, { motivo: "Outro motivo" })).motivo).toBe("Outro motivo");
    const desfazerB = montar(inverso ?? {});
    expect([(await prod.obterProduto(a.id)).nome, (await prod.obterProduto(b.id)).nome]).toEqual(["Produto B", "Produto C"]);

    expect((await rodar(desfazerB, "B", true)).situacao).toBe("GRAVADO");
    const volta = await rodar(desfazerA, "A", true);
    expect(volta.motivo).toBe("Desfazer: Organizar cadastro");
    expect(volta.categorias).toEqual([`Alterar "${ORIGEM}": ocultar linha`, `Apagar "${NOVA}" (vazia)`]);
    expect(await semAuditoria()).toBe(inicio);
    expect((await rodar(desfazerA, "A", true)).situacao).toBe("JA_APLICADO");

    // Aplicar de novo depois de desfazer: a característica oculta volta em vez de dar conflito.
    expect((await rodar(plano(), "A", true)).categorias).toEqual([`Criar "${NOVA}": tipo, marca`, `Alterar "${ORIGEM}": voltar a mostrar linha`]);
  });

  it("desfazer com produto novo na categoria: oculta em vez de apagar", async () => {
    await rodar(plano(), "A", true);
    const desfazer = montar(inverso ?? {});
    await prod.criarProduto({ nome: "Depois", categoria: NOVA, codigo: null, atributos: {}, atributosNa: [], veiculo: null, unidade: "un", fornecedorId: null, custo: null, precoTabela: null, estoqueMinimo: 0 }, dono);
    expect((await rodar(desfazer, "A", true)).categorias).toContain(`Ocultar "${NOVA}" (ainda tem 1 produto(s))`);
    expect((await rodar(plano(), "A", true)).categorias).toContain(`Alterar "${NOVA}": voltar a mostrar a categoria`);
  });

  it("para sem gravar nada: `de` que não bate, produto desativado ou inexistente, todos listados", async () => {
    const p = plano();
    await prod.atualizarProduto(a.id, { codigo: "OUTRO", motivo: "teste" }, dono);
    await prod.desativarProduto(b.id, "teste", dono);
    const antes = await foto();
    expect(await problemas(rodar(p, "A", true))).toEqual(['"Produto A", codigo: o plano esperava vazio, mas está "OUTRO"', expect.stringContaining("está desativado")]);
    expect(await foto()).toBe(antes);
    const item = p.levaA?.itens[0];
    if (item) item.id = "00000000-0000-4000-8000-000000000001";
    expect((await problemas(rodar(p, "A", false)))[0]).toContain("não existe mais");
  });

  it("para sem gravar nada: valor que a tela recusaria, sobra de característica, código repetido e categoria diferente", async () => {
    const antes = await foto();
    expect(await problemas(rodar(plano({ atributos: { grau: { de: "5W", para: null }, tipo: { de: null, para: "Água" } } }), "A", true))).toEqual([expect.stringContaining('"Produto A": tipo: "Água" não é uma opção válida')]);
    expect(await problemas(rodar(plano({ atributos: { tipo: { de: null, para: "Ar" } } }), "A", true))).toEqual([`"Produto A": O atributo "grau" não existe na categoria "${NOVA}"`]);
    expect(await foto()).toBe(antes);

    await prod.atualizarProduto(b.id, { codigo: "AB1", motivo: "teste" }, dono);
    expect(await problemas(rodar(plano(), "A", true))).toEqual(['"Produto A", codigo: "AB1" já é de outro produto: "Produto B"']);
    await cat.criarCategoria({ nome: NOVA, grupo: null, atributos: [def("tipo")], motivo: "teste" }, dono);
    expect((await problemas(rodar(plano(), "A", true)))[0]).toContain(`Categoria "${NOVA}", tipo: já existe com tipo "texto"`);
  });

  it("se o plano inverso não puder ser guardado, nada é gravado", async () => {
    const antes = await foto();
    await expect(rodar(plano(), "A", true, { guardarInverso: () => Promise.reject(new Error("disco cheio")) })).rejects.toThrow("disco cheio");
    expect(await foto()).toBe(antes);
  });

  it("se algo que não podia mudar mudar, desfaz", async () => {
    const antes = await foto();
    // Um gatilho fictício faz o papel de um defeito: mexe no preço junto com o cadastro.
    await sql`CREATE FUNCTION teste_estragar() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.preco_tabela := 1; RETURN NEW; END $$`;
    await sql`CREATE TRIGGER teste_estragar BEFORE UPDATE ON produto FOR EACH ROW EXECUTE FUNCTION teste_estragar()`;
    try {
      expect(await problemas(rodar(plano(), "A", true))).toEqual(['"Produto A": mudou algo além de nome, categoria, código e características', '"Produto B": mudou algo além de nome, categoria, código e características']);
    } finally {
      await sql`DROP TRIGGER teste_estragar ON produto`;
      await sql`DROP FUNCTION teste_estragar`;
    }
    expect(await foto()).toBe(antes);
  });

  it("só dono assina; com dois donos é preciso escolher", async () => {
    expect(await problemas(rodar(plano(), "A", false, { email: "func@teste.local" }))).toEqual(['"func@teste.local" não é um usuário dono ativo']);
    await criarUsuario("dono2@teste.local", "DONO");
    expect((await problemas(rodar(plano(), "A", false)))[0]).toContain("Há mais de um dono");
    expect((await rodar(plano(), "A", false, { email: "dono2@teste.local" })).usuario).toBe("dono2@teste.local");
    expect(await problemas(rodar(montar({}), "B", false, { email: "dono@teste.local" }))).toEqual(["O plano não tem a leva B"]);
  });

  it("venda durante a aplicação não vira diferença; edição do mesmo produto pede para rodar de novo", async () => {
    const vender = () => sql`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, origem) SELECT id, 'VENDA', -1, 20, 'teste', 'planilha' FROM produto WHERE nome = 'Livre'`;
    await prod.criarProduto({ nome: "Livre", categoria: ORIGEM, codigo: null, atributos: {}, atributosNa: [], veiculo: null, unidade: "un", fornecedorId: null, custo: null, precoTabela: null, estoqueMinimo: 0 }, dono);
    const r = await rodar(plano(), "A", true, { guardarInverso: async () => { await vender(); } });
    expect([r.situacao, r.depois.totais.movimentos]).toEqual(["GRAVADO", 3]);

    let soltar = (): void => undefined;
    let travou = (): void => undefined;
    const espera = new Promise<void>((ok) => { soltar = ok; });
    const comTrava = new Promise<void>((ok) => { travou = ok; });
    const outra = sql.begin(async (tx) => { await tx`UPDATE produto SET custo = 99 WHERE id = ${a.id}`; travou(); await espera; });
    await comTrava;
    const tentativa = problemas(rodar(plano(), "B", true));
    await new Promise((ok) => setTimeout(ok, 300));
    soltar();
    await outra;
    expect((await tentativa)[0]).toContain("Alguém está mexendo nos mesmos produtos agora");
  });
});
