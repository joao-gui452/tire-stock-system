import { env } from "../config/env.js";
import { criarChaveDoCliente, criarVerificadorDeProxy } from "./ip-cliente.js";

/** Funções de `ip-cliente.ts` já ligadas à configuração do ambiente. */
export const ehProxyConfiavel = criarVerificadorDeProxy(env.PROXIES_CONFIAVEIS);
export const chaveDoCliente = criarChaveDoCliente(ehProxyConfiavel, env.CABECALHO_IP_CLIENTE);
