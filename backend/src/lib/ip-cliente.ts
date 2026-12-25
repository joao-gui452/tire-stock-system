/**
 * De quem é a requisição? Atrás de um proxy (Traefik), o IP da conexão é o do proxy, e o do cliente vem
 * num cabeçalho. Cabeçalho qualquer um escreve: só vale quando quem está do outro lado da conexão é um
 * proxy nosso (PROXIES_CONFIAVEIS). Sem isso, trocar o cabeçalho a cada tentativa zera o limite de login.
 */
import { BlockList, isIP } from "node:net";
import type { FastifyRequest } from "fastify";

export interface RedeConfiavel {
  endereco: string;
  prefixo: number;
  familia: "ipv4" | "ipv6";
}

/** "172.18.0.0/16" ou "10.0.0.1". Devolve null se inválido ou se abranger a internet inteira (/0). */
export function lerRede(texto: string): RedeConfiavel | null {
  const [endereco = "", prefixoTexto, ...resto] = texto.split("/");
  const versao = isIP(endereco);
  if (versao === 0 || resto.length > 0) return null;
  const maximo = versao === 4 ? 32 : 128;
  if (prefixoTexto !== undefined && !/^\d{1,3}$/.test(prefixoTexto)) return null;
  const prefixo = prefixoTexto === undefined ? maximo : Number(prefixoTexto);
  if (prefixo < 1 || prefixo > maximo) return null;
  return { endereco, prefixo, familia: versao === 4 ? "ipv4" : "ipv6" };
}

/** Node entrega IPv4 como "::ffff:1.2.3.4" quando escuta em IPv6. */
const semPrefixoMapeado = (ip: string): string => ip.replace(/^::ffff:(?=\d+\.)/i, "");

export function criarVerificadorDeProxy(redes: readonly RedeConfiavel[]): (ip: string) => boolean {
  const lista = new BlockList();
  for (const r of redes) lista.addSubnet(r.endereco, r.prefixo, r.familia);
  return (ip) => {
    const limpo = semPrefixoMapeado(ip);
    const versao = isIP(limpo);
    return versao !== 0 && lista.check(limpo, versao === 4 ? "ipv4" : "ipv6");
  };
}

/** Uma casa recebe um /64 inteiro em IPv6: contar por endereço daria um limite novo a cada tentativa. */
function agruparIpv6(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [inicio = "", fim] = ip.toLowerCase().split("%")[0]?.split("::") ?? [];
  const esquerda = inicio ? inicio.split(":") : [];
  const direita = fim ? fim.split(":") : [];
  const zeros = fim === undefined ? 0 : 8 - esquerda.length - direita.length;
  const grupos = [...esquerda, ...Array<string>(Math.max(zeros, 0)).fill("0"), ...direita];
  return `${grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * Chave de limite de requisições por cliente. `cabecalho` (ex.: cf-connecting-ip, que a Cloudflare
 * sobrescreve na borda) só é lido se a conexão veio de um proxy confiável; senão vale o `request.ip`,
 * que o Fastify calcula com a mesma lista de proxies.
 */
export function criarChaveDoCliente(ehProxy: (ip: string) => boolean, cabecalho: string | undefined): (request: FastifyRequest) => string {
  return (request) => {
    const valor = cabecalho ? request.headers[cabecalho] : undefined;
    const conexao = request.socket.remoteAddress;
    const doCabecalho = typeof valor === "string" && conexao && ehProxy(conexao) && isIP(valor.trim()) !== 0 ? valor.trim() : null;
    return agruparIpv6(semPrefixoMapeado(doCabecalho ?? request.ip));
  };
}
