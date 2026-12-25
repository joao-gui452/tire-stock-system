"use client";

import { Suspense } from "react";
import { TelaProdutos } from "@/components/produtos/tela-produtos";

export default function ProdutosPage() {
  return <Suspense fallback={<p className="text-neutral-500">Carregando…</p>}><TelaProdutos /></Suspense>;
}
