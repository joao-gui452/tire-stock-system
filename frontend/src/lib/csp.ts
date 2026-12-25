/**
 * Política de conteúdo (CSP): diz ao navegador de onde a página pode carregar coisas. Se um dia alguém conseguir
 * injetar um <script>, ele não roda: só rodam os arquivos do próprio site e os scripts com o `nonce` do pedido.
 *
 * - `connect-src`: só o site e a API. É o que impede um script malicioso de mandar dados para fora.
 * - `style-src 'unsafe-inline'`: o React e o sonner escrevem estilos em linha; estilo não executa código.
 * - `frame-ancestors 'none'`: ninguém mostra o sistema dentro de outra página, nem outro subdomínio nosso.
 */
export function montarCsp({ nonce, apiUrl, desenvolvimento }: { nonce: string; apiUrl: string; desenvolvimento: boolean }): string {
  const api = new URL(apiUrl).origin;
  // O `next dev` recarrega módulos com eval e fala por WebSocket; nada disso existe em produção.
  const script = desenvolvimento ? " 'unsafe-eval'" : "";
  const conexao = desenvolvimento ? " ws: http://localhost:*" : "";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'${script}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${api}${conexao}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
