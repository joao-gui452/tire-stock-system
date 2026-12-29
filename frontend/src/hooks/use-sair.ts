"use client";

import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { useAuthStore } from "@/store/auth-store";
import { descartarVendaDaConta } from "@/store/venda-store";

/** Encerra a sessão no servidor e neste aparelho (com a venda não finalizada); sem conexão, sai mesmo assim. */
export function useSair(): () => Promise<void> {
  const router = useRouter();
  const limparSessao = useAuthStore((s) => s.limparSessao);
  return async () => {
    await api.post("/auth/logout").catch(() => undefined);
    descartarVendaDaConta();
    limparSessao();
    router.replace("/login");
  };
}
