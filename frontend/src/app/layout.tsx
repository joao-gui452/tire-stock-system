import type { Metadata, Viewport } from "next";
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

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // O script abaixo põe a classe do tema antes do React: a diferença no <html> é esperada.
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptInicialTema() }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
