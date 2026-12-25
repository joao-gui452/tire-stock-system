import { assinarAcesso } from "../auth/jwt.js";
import { marcaDaSenha } from "../auth/senha.js";

/**
 * Só para testes: token de acesso válido para um usuário já existente no banco de teste.
 * `senhaHash` precisa ser o que está gravado na linha do usuário (nos testes de integração, "x").
 */
export const signAcessoParaTeste = (id: string, papel: "DONO" | "FUNCIONARIO", nome: string, senhaHash = "x"): string =>
  assinarAcesso({ sub: id, papel, nome, marca: marcaDaSenha(senhaHash) });
