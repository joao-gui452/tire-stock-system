/** Só para testes de integração: conferem o banco antes de apagar qualquer coisa e criam dados fictícios. */
import bcrypt from "bcryptjs";
import type { Papel } from "@borracharia/shared";

export const temBanco = Boolean(process.env["TEST_DATABASE_URL"]);
export const ORIGEM = "http://localhost:3000";
export const SENHA_TESTE = "senha-ficticia-1";

export async function limparBanco(): Promise<void> {
  const nome = new URL(process.env["TEST_DATABASE_URL"] ?? "postgres://x/x").pathname.slice(1);
  if (!/teste|_f\d+|descartavel/i.test(nome)) throw new Error(`Recusando TRUNCATE no banco "${nome}": use um banco de teste`);
  const { sql } = await import("./lib/db.js");
  await sql`TRUNCATE produto_fornecedor_apelido, nota_fiscal_item, nota_fiscal, proposta_ia, mensagem, conversa, consumo_ia, auditoria, compra_item, compra, movimento_estoque, venda_item, venda, cliente, produto, fornecedor, refresh_token, usuario RESTART IDENTITY CASCADE`;
}

export async function criarUsuario(email: string, papel: Papel): Promise<string> {
  const { sql } = await import("./lib/db.js");
  const [u] = await sql<{ id: string }[]>`
    INSERT INTO usuario (nome, email, senha_hash, papel) VALUES (${`Teste ${papel}`}, ${email}, ${await bcrypt.hash(SENHA_TESTE, 10)}, ${papel}) RETURNING id
  `;
  if (!u) throw new Error("INSERT de usuário não retornou linha");
  return u.id;
}
