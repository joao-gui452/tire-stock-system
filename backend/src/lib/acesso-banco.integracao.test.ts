import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { limparBanco, temBanco } from "../teste-banco.js";
import { concederAcessoApi, TABELAS_SO_INSERCAO } from "./acesso-banco.js";

const USUARIO = "borracharia_api_teste";
const SENHA = "senha_ficticia_do_teste_0001";

describe.skipIf(!temBanco)("usuário limitado do banco", () => {
  const url = new URL(process.env["TEST_DATABASE_URL"] ?? "postgres://x/x");
  const dono = postgres(url.href, { max: 1, onnotice: () => undefined });
  url.username = USUARIO;
  url.password = SENHA;
  const api = postgres(url.href, { max: 1 });
  const NEGADO = { code: "42501" };

  beforeAll(async () => {
    await limparBanco();
    await concederAcessoApi(dono, { usuario: USUARIO, senha: SENHA });
    await concederAcessoApi(dono, { usuario: USUARIO, senha: SENHA }); // roda a cada deploy: precisa poder repetir
  });
  afterAll(async () => {
    await api.end();
    await dono`DROP OWNED BY ${dono(USUARIO)}`;
    await dono`DROP ROLE ${dono(USUARIO)}`;
    await dono.end();
  });

  it("faz o trabalho normal da API", async () => {
    const [p] = await api<{ id: string }[]>`INSERT INTO produto (nome, categoria) VALUES ('Produto teste', 'Outros') RETURNING id`;
    await api`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo) VALUES (${p?.id ?? ""}, 'INVENTARIO', 3, 'Teste')`;
    await api`UPDATE produto SET custo = 1 WHERE id = ${p?.id ?? ""}`;
    expect((await api`SELECT saldo FROM saldo_estoque WHERE produto_id = ${p?.id ?? ""}`)[0]).toEqual({ saldo: 3 });
    await api.begin((tx) => tx`SELECT id FROM produto FOR UPDATE`);
  });

  it("consegue juntar produtos e ler as vendas pela view recriada", async () => {
    const [a, b] = await api<{ id: string }[]>`INSERT INTO produto (nome, categoria) VALUES ('Repetido A', 'Outros'), ('Repetido B', 'Outros') RETURNING id`;
    await api`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo) VALUES (${b?.id ?? ""}, 'VENDA', -1, 24, 'Histórico')`;
    await api`UPDATE produto SET ativo = false, juntado_em = ${a?.id ?? ""}, fator_juncao = 12 WHERE id = ${b?.id ?? ""}`;
    await api`UPDATE produto_fornecedor_apelido SET produto_id = ${a?.id ?? ""} WHERE produto_id = ${b?.id ?? ""}`;
    expect(await api`SELECT produto_id, quantidade, preco_cobrado::float8 AS preco FROM venda_linha`).toEqual([{ produto_id: a?.id, quantidade: 12, preco: 2 }]);
    await expect(api`UPDATE produto SET ativo = true WHERE id = ${b?.id ?? ""}`).rejects.toMatchObject({ code: "23514" });
  });

  it("consegue trocar a senha provisória", async () => {
    const [u] = await api<{ id: string }[]>`INSERT INTO usuario (nome, email, senha_hash, papel, senha_provisoria_expira_em) VALUES ('Teste', 'troca@teste.local', 'x', 'DONO', now()) RETURNING id`;
    const id = u?.id ?? "";
    await api.begin(async (tx) => {
      await tx`SELECT senha_provisoria_expira_em FROM usuario WHERE id = ${id} FOR UPDATE`;
      await tx`UPDATE usuario SET senha_hash = 'y', senha_provisoria_expira_em = NULL WHERE id = ${id}`;
      await tx`INSERT INTO refresh_token (usuario_id, token_hash, expira_em) VALUES (${id}, 'x', now())`;
      await tx`UPDATE refresh_token SET revogado_em = now() WHERE usuario_id = ${id}`;
      await tx`INSERT INTO auditoria (usuario_id, entidade, entidade_id, acao, motivo) VALUES (${id}, 'usuario', ${id}, 'TROCAR_SENHA', 'Primeiro acesso')`;
    });
  });

  it.each(TABELAS_SO_INSERCAO)("não altera, não apaga e não esvazia %s", async (t) => {
    await expect(api`DELETE FROM ${api(t)}`).rejects.toMatchObject(NEGADO);
    await expect(api`UPDATE ${api(t)} SET id = id`).rejects.toMatchObject(NEGADO);
    await expect(api`TRUNCATE ${api(t)}`).rejects.toMatchObject(NEGADO);
  });

  it("não desliga a trava, não apaga tabela, não cria nada e não mexe nas migrations", async () => {
    await expect(api`ALTER TABLE movimento_estoque DISABLE TRIGGER trg_movimento_imutavel`).rejects.toMatchObject(NEGADO);
    await expect(api`DROP TABLE movimento_estoque`).rejects.toMatchObject(NEGADO);
    await expect(api`CREATE TABLE intrusa (id int)`).rejects.toMatchObject(NEGADO);
    await expect(api`SELECT * FROM pgmigrations`).rejects.toMatchObject(NEGADO);
    await expect(api`DELETE FROM usuario`).rejects.toMatchObject(NEGADO);
  });
});
