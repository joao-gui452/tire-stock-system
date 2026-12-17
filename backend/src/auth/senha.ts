import bcrypt from "bcryptjs";
import { env } from "../config/env.js";

export const hashSenha = (senha: string): Promise<string> => bcrypt.hash(senha, env.BCRYPT_COST);
export const conferirSenha = (senha: string, hash: string): Promise<boolean> => bcrypt.compare(senha, hash);

// Hash fixo para igualar o tempo de resposta quando o e-mail não existe (anti-enumeração).
export const HASH_FALSO = bcrypt.hashSync("senha-inexistente", 10);
