import { NextResponse, type NextRequest } from "next/server";
import { montarCsp } from "@/lib/csp";
import { env } from "@/lib/env";

/** Cada página sai com um nonce novo. O Next o lê da CSP do pedido e o põe nos scripts dele. */
export function middleware(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const csp = montarCsp({ nonce, apiUrl: env.API_URL, desenvolvimento: process.env.NODE_ENV === "development" });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", csp);
  const resposta = NextResponse.next({ request: { headers } });
  resposta.headers.set("content-security-policy", csp);
  return resposta;
}

/** Só páginas: arquivos estáticos não executam nada por conta própria. */
export const config = { matcher: ["/((?!_next/static|_next/image|icons/|icon|sw.js|manifest.webmanifest|favicon.ico).*)"] };
