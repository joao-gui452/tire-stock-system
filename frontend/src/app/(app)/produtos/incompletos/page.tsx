"use client";

import { Carregando } from "@/components/ui";
import { Suspense } from "react";
import { TelaProdutos } from "@/components/produtos/tela-produtos";
import { useAuthStore } from "@/store/auth-store";

export default function IncompletosPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono completa os cadastros de produtos.</p>;
  return <Suspense fallback={<Carregando linhas={6} />}><TelaProdutos incompletos /></Suspense>;
}
