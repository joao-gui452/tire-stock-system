import type { Fornecedor, FornecedorInput } from "@borracharia/shared";
import { sql, type Tx } from "../lib/db.js";
import { registrarAuditoria } from "../lib/audit.js";
import { ErroNaoEncontrado, mapearViolacaoUnica } from "../lib/erros.js";

export const listarFornecedores = (): Promise<Fornecedor[]> =>
  sql<Fornecedor[]>`SELECT id, nome, contato, prazo_reposicao_dias, ativo FROM fornecedor WHERE ativo ORDER BY nome`;

/** Cadastra dentro de uma transação já aberta (a entrada por nota cria o fornecedor junto com a compra). */
export async function inserirFornecedor(tx: Tx, input: FornecedorInput & { cnpj?: string }, usuarioId: string, motivo: string): Promise<Fornecedor> {
  const [f] = await tx<Fornecedor[]>`
    INSERT INTO fornecedor (nome, contato, prazo_reposicao_dias, cnpj)
    VALUES (${input.nome.trim()}, ${input.contato}, ${input.prazoReposicaoDias}, ${input.cnpj ?? null})
    RETURNING id, nome, contato, prazo_reposicao_dias, ativo
  `;
  if (!f) throw new Error("INSERT de fornecedor não retornou linha");
  await registrarAuditoria(tx, { usuarioId, entidade: "fornecedor", entidadeId: f.id, acao: "CRIAR", depois: input.cnpj ? { ...f, cnpj: input.cnpj } : f, motivo });
  return f;
}

export async function criarFornecedor(input: FornecedorInput, usuarioId: string): Promise<Fornecedor> {
  try {
    return await sql.begin((tx) => inserirFornecedor(tx, input, usuarioId, "Cadastro de fornecedor"));
  } catch (err) {
    return mapearViolacaoUnica(err, { uq_fornecedor_nome: "Já existe um fornecedor com esse nome" });
  }
}

export async function atualizarFornecedor(id: string, input: FornecedorInput, motivo: string, usuarioId: string): Promise<Fornecedor> {
  try {
    return await sql.begin(async (tx) => {
      const [antes] = await tx<Fornecedor[]>`SELECT id, nome, contato, prazo_reposicao_dias, ativo FROM fornecedor WHERE id = ${id} FOR UPDATE`;
      if (!antes) throw new ErroNaoEncontrado("Fornecedor");
      const [depois] = await tx<Fornecedor[]>`
        UPDATE fornecedor SET nome = ${input.nome.trim()}, contato = ${input.contato}, prazo_reposicao_dias = ${input.prazoReposicaoDias}
        WHERE id = ${id} RETURNING id, nome, contato, prazo_reposicao_dias, ativo
      ` as Fornecedor[];
      await registrarAuditoria(tx, { usuarioId, entidade: "fornecedor", entidadeId: id, acao: "ALTERAR", antes, depois, motivo });
      return depois!;
    });
  } catch (err) {
    return mapearViolacaoUnica(err, { uq_fornecedor_nome: "Já existe um fornecedor com esse nome" });
  }
}
