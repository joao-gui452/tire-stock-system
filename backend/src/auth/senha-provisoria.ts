import { CODIGOS_SENHA } from "@borracharia/shared";
import { env } from "../config/env.js";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroAplicacao, ErroConflito, ErroNaoAutenticado, ErroValidacao } from "../lib/erros.js";
import { emitirRefresh, estadoDaSenha, revogarTodas, type UsuarioDaSessao } from "./refresh-token.js";
import { conferirSenha, hashSenha, marcaDaSenha, senhaNovaSchema } from "./senha.js";

/** Até quando vale uma senha provisória criada agora (valor para `senha_provisoria_expira_em`). */
export const validadeProvisoria = () => sql`now() + make_interval(hours => ${env.SENHA_PROVISORIA_HORAS})`;

export const erroSenhaProvisoria = () => new ErroAplicacao(CODIGOS_SENHA.provisoria, "Crie sua senha para começar a usar o sistema", 403);
export const erroSenhaExpirada = () =>
  new ErroAplicacao(CODIGOS_SENHA.expirada, "Sua senha provisória venceu. Peça uma nova para quem cuida do sistema.", 403);

/**
 * Troca a provisória pela definitiva, uma vez só, e abre a sessão nova. `marca` é a do token de quem pediu.
 *
 * A linha do usuário fica travada do começo ao fim: de dois pedidos ao mesmo tempo só um passa, e uma sessão
 * antiga não consegue trocar a provisória nova que o servidor acabou de gerar.
 */
export async function criarSenhaDefinitiva(usuarioId: string, marca: string, senha: string): Promise<{ usuario: UsuarioDaSessao; token: string }> {
  // A regra do servidor é a do formulário mais a recusa da senha de exemplo, que o navegador não conhece.
  const nova = senhaNovaSchema.safeParse(senha);
  if (!nova.success) throw new ErroValidacao(nova.error.issues[0]?.message ?? "Senha inválida");

  return sql.begin(async (tx: Tx) => {
    const [u] = await tx<(UsuarioDaSessao & { ativo: boolean })[]>`
      SELECT id, nome, email, papel, senha_hash, ativo, ${estadoDaSenha()} FROM usuario WHERE id = ${usuarioId} FOR UPDATE
    `;
    if (!u?.ativo || marcaDaSenha(u.senhaHash) !== marca) throw new ErroNaoAutenticado("Sessão encerrada");
    if (!u.senhaProvisoria) throw new ErroConflito("Sua senha já foi criada. Para trocar, fale com quem cuida do sistema.");
    if (u.senhaExpirada) throw erroSenhaExpirada();
    if (await conferirSenha(senha, u.senhaHash)) throw new ErroValidacao("Escolha uma senha diferente da provisória");

    const senhaHash = await hashSenha(senha);
    await tx`UPDATE usuario SET senha_hash = ${senhaHash}, senha_provisoria_expira_em = NULL WHERE id = ${u.id}`;
    await revogarTodas(tx, u.id);
    await registrarAuditoria(tx, {
      usuarioId: u.id, entidade: "usuario", entidadeId: u.id, acao: "TROCAR_SENHA",
      antes: { senhaProvisoria: true }, depois: { senhaProvisoria: false }, motivo: "Primeiro acesso",
    });
    const { ativo: _ativo, ...usuario } = u;
    return { usuario: { ...usuario, senhaHash, senhaProvisoria: false }, token: await emitirRefresh(u.id, tx) };
  }) as Promise<{ usuario: UsuarioDaSessao; token: string }>;
}
