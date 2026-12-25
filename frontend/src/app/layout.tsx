import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { Providers } from "@/lib/providers";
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
  themeColor: "#e8590c",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Torna as páginas dinâmicas, e isso é necessário: numa página gerada no build os scripts do Next sairiam sem
  // o nonce do pedido e a CSP (src/middleware.ts) os bloquearia. Um <script> em linha aqui também precisa dele:
  //   const nonce = (await headers()).get("x-nonce") ?? undefined;
  //   <script nonce={nonce} suppressHydrationWarning ... />
  await headers();
  return (
    <html lang="pt-BR">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
