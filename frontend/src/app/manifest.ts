import type { MetadataRoute } from "next";
import { COR_DA_BARRA, PALETA } from "@/lib/paleta";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Borracharia — Estoque e Vendas",
    short_name: "Borracharia",
    description: "Controle de estoque, vendas e análises",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    // O manifest só aceita uma cor (tela de abertura do app instalado); com o app aberto vale a <meta> do tema.
    background_color: PALETA.fundo.claro,
    theme_color: COR_DA_BARRA.claro,
    lang: "pt-BR",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
