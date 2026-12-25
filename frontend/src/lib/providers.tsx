"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { iniciarTema, useTemaStore } from "@/store/tema-store";
import { renovarSessao } from "./api-client";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: true } } }));

  const escuro = useTemaStore((s) => s.escuro);

  useEffect(() => iniciarTema(), []);

  useEffect(() => {
    void renovarSessao(); // recupera a sessão pelo cookie de refresh ao abrir o app
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js");
    }
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <Toaster position="top-center" theme={escuro ? "dark" : "light"} richColors closeButton />
    </QueryClientProvider>
  );
}
