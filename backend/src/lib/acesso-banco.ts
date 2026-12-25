import type postgres from "postgres";

/** Livros que só crescem. O trigger já impede alterar; sem a permissão, nem desligar o trigger a API consegue. */
export const TABELAS_SO_INSERCAO = ["movimento_estoque", "auditoria", "venda_item", "compra", "compra_item"] as const;
/** Pode mudar de estado (cancelar, encerrar), mas nunca ser apagada. */
const TABELAS_SEM_DELETE = ["venda", "produto", "cliente", "usuario", "fornecedor", "nota_fiscal", "nota_fiscal_item"] as const;
const TABELA_DE_MIGRATIONS = "pgmigrations";

/**
 * Cria (ou atualiza) o usuário do banco com que a API trabalha: lê e grava dados, mas não é dono de nada, então
 * não apaga tabela, não desliga trigger e não reescreve o livro-razão, mesmo que a API seja invadida.
 *
 * Roda depois de CADA migration, com o usuário dono: tabela nova recebe a permissão comum sozinha. Uma tabela
 * nova que também deva ser só de inserção precisa entrar em TABELAS_SO_INSERCAO.
 */
export async function concederAcessoApi(sql: postgres.Sql, { usuario, senha }: { usuario: string; senha: string }): Promise<void> {
  await sql.begin(async (tx) => {
    const papel = tx(usuario);
    const [existe] = await tx`SELECT 1 FROM pg_roles WHERE rolname = ${usuario}`;
    if (!existe) await tx`CREATE ROLE ${papel} LOGIN`;
    // ALTER ROLE não aceita parâmetro; format(%L) é o próprio Postgres escapando a senha.
    const [comando] = await tx<{ texto: string }[]>`
      SELECT format('ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L', ${usuario}::text, ${senha}::text) AS texto
    `;
    if (!comando) throw new Error("format() não retornou o comando");
    await tx.unsafe(comando.texto);

    await tx`REVOKE CREATE ON SCHEMA public FROM PUBLIC`;
    await tx`GRANT USAGE ON SCHEMA public TO ${papel}`;
    await tx`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${papel}`;
    await tx`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${papel}`;
    await tx`GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${papel}`;
    await tx`REVOKE UPDATE, DELETE ON ${tx(TABELAS_SO_INSERCAO)} FROM ${papel}`;
    await tx`REVOKE DELETE ON ${tx(TABELAS_SEM_DELETE)} FROM ${papel}`;
    await tx`REVOKE ALL ON ${tx(TABELA_DE_MIGRATIONS)} FROM ${papel}`;
  });
}
