import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { COR_DA_BARRA } from "@/lib/paleta";
import { Providers } from "@/lib/providers";
import { CONSULTA_ESCURO, scriptInicialTema } from "@/lib/tema";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Borracharia", template: "%s · Borracharia" },
  description: "Estoque, vendas e análises da borracharia",
  applicationName: "Borracharia",
  appleWebApp: { capable: true, title: "Borracharia", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Vale até o script do tema rodar (ou se o JavaScript estiver desligado).
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: COR_DA_BARRA.claro },
    { media: CONSULTA_ESCURO, color: COR_DA_BARRA.escuro },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // O nonce libera o script do tema na CSP (src/middleware.ts). Ler o cabeçalho também torna as páginas dinâmicas,
  // e isso é necessário: numa página gerada no build os scripts do Next sairiam sem o nonce e seriam bloqueados.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    // O script abaixo põe a classe do tema antes do React: a diferença no <html> é esperada.
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: scriptInicialTema() }} />
      </head>
      <body>
        <noscript>
          <p className="bg-amber-100 p-4 text-center text-sm font-medium text-amber-800">Este sistema precisa do JavaScript. Ative-o nas configurações do navegador e recarregue a página.</p>
        </noscript>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
