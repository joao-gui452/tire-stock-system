import { assinarAcesso } from "../auth/jwt.js";

/** Só para testes: token de acesso válido para um usuário já existente no banco de teste. */
export const signAcessoParaTeste = (id: string, papel: "DONO" | "FUNCIONARIO", nome: string): string => assinarAcesso({ sub: id, papel, nome });
