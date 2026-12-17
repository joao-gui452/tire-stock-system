"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Home, LogOut, Package, PackagePlus, ShoppingCart } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

const ITENS = [
  { href: "/", rotulo: "Início", Icone: Home },
  { href: "/vendas", rotulo: "Vendas", Icone: ShoppingCart },
  { href: "/estoque/entrada", rotulo: "Entrada", Icone: PackagePlus },
  { href: "/produtos", rotulo: "Produtos", Icone: Package },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { status, usuario, limparSessao } = useAuthStore();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === "anonimo") router.replace("/login");
  }, [status, router]);

  if (status !== "autenticado") {
    return <div className="grid min-h-dvh place-items-center text-neutral-500">Carregando…</div>;
  }

  async function sair() {
    await api.post("/auth/logout").catch(() => undefined);
    limparSessao();
    router.replace("/login");
  }

  const ativo = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-dvh md:flex">
      {/* Navegação lateral (desktop) */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-neutral-200 bg-white p-4 md:flex">
        <p className="mb-6 text-xl font-extrabold text-marca">Borracharia</p>
        <nav className="flex flex-1 flex-col gap-1">
          {ITENS.map(({ href, rotulo, Icone }) => (
            <Link key={href} href={href} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium", ativo(href) ? "bg-marca-claro text-marca-escuro" : "text-neutral-700 hover:bg-neutral-100")}>
              <Icone className="size-5" /> {rotulo}
            </Link>
          ))}
        </nav>
        <div className="border-t pt-3 text-sm">
          <p className="font-medium">{usuario?.nome}</p>
          <p className="mb-2 text-xs text-neutral-500">{usuario?.papel === "DONO" ? "Dono" : "Funcionário"}</p>
          <button onClick={sair} className="flex min-h-10 items-center gap-2 text-neutral-600 hover:text-neutral-900"><LogOut className="size-4" /> Sair</button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-[calc(var(--nav-h,4.25rem)+1.5rem)] md:p-8 md:pb-8">{children}</main>

      {/* Navegação inferior (celular) */}
      <nav className="pb-seguro fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-neutral-200 bg-white md:hidden" style={{ ["--nav-h" as string]: "4.25rem" }}>
        {ITENS.map(({ href, rotulo, Icone }) => (
          <Link key={href} href={href} className={cn("flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium", ativo(href) ? "text-marca" : "text-neutral-500")}>
            <Icone className="size-6" /> {rotulo}
          </Link>
        ))}
        <button onClick={sair} className="flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-medium text-neutral-500">
          <LogOut className="size-6" /> Sair
        </button>
      </nav>
    </div>
  );
}
