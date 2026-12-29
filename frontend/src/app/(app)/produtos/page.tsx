"use client";

import { Carregando } from "@/components/ui";
import { Suspense } from "react";
import { TelaProdutos } from "@/components/produtos/tela-produtos";

export default function ProdutosPage() {
  return <Suspense fallback={<Carregando linhas={6} />}><TelaProdutos /></Suspense>;
}
