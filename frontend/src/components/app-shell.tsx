"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BarChart3, Home, LogOut, Bot, MoreHorizontal, Package, PackagePlus, ShoppingBasket, ShoppingCart, Users } from "lucide-react";
import { api } from "@/lib/api-client";
import { SeletorTema } from "@/components/seletor-tema";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

// `principal` = aparece direto na barra do celular; os demais ficam em "Mais" (barra não lota).
const ITENS = [
  { href: "/", rotulo: "Início", Icone: Home, soDono: false, principal: true },
  { href: "/vendas", rotulo: "Vendas", Icone: ShoppingCart, soDono: false, principal: true },
  { href: "/assistente", rotulo: "Assistente", Icone: Bot, soDono: false, principal: true },
  { href: "/produtos", rotulo: "Produtos", Icone: Package, soDono: false, principal: true },
  { href: "/estoque/entrada", rotulo: "Entrada", Icone: PackagePlus, soDono: false, principal: false },
  { href: "/clientes", rotulo: "Clientes", Icone: Users, soDono: false, principal: false },
  { href: "/comprar", rotulo: "Comprar", Icone: ShoppingBasket, soDono: true, principal: false },
  { href: "/analises", rotulo: "Análises", Icone: BarChart3, soDono: true, principal: false },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { status, usuario, limparSessao } = useAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  const [maisAberto, setMaisAberto] = useState(false);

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

  // Análises e sugestões de compra expõem custo e lucro: só o dono.
  const itens = ITENS.filter((i) => !i.soDono || usuario?.papel === "DONO");
  const principais = itens.filter((i) => i.principal);
  const secundarios = itens.filter((i) => !i.principal);
  const ativo = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="min-h-dvh md:flex">
      {/* Navegação lateral (desktop) */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-neutral-200 bg-white p-4 md:flex">
        <p className="mb-6 text-xl font-extrabold text-marca">Borracharia</p>
        <nav className="flex flex-1 flex-col gap-1">
          {itens.map(({ href, rotulo, Icone }) => (
            <Link key={href} href={href} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium", ativo(href) ? "bg-marca-claro text-marca-escuro" : "text-neutral-700 hover:bg-neutral-100")}>
              <Icone className="size-5" /> {rotulo}
            </Link>
          ))}
        </nav>
        <div className="border-t pt-3 text-sm">
          <p className="font-medium">{usuario?.nome}</p>
          <p className="mb-2 text-xs text-neutral-500">{usuario?.papel === "DONO" ? "Dono" : "Funcionário"}</p>
          <SeletorTema className="mb-2" />
          <button onClick={sair} className="flex min-h-10 items-center gap-2 text-neutral-600 hover:text-neutral-900"><LogOut className="size-4" /> Sair</button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-[calc(var(--nav-h,4.25rem)+1.5rem)] md:p-8 md:pb-8">{children}</main>

      {/* Navegação inferior (celular) */}
      {maisAberto && (
        <div className="fixed inset-0 z-30 md:hidden" onClick={() => setMaisAberto(false)}>
          <div className="zoom-menu pb-seguro absolute inset-x-0 bottom-[var(--nav-h,4.25rem)] grid gap-1 rounded-t-2xl border-t border-neutral-200 bg-white p-3 shadow-lg" onClick={(e) => e.stopPropagation()}>
            {secundarios.map(({ href, rotulo, Icone }) => (
              <Link key={href} href={href} onClick={() => setMaisAberto(false)} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium", ativo(href) ? "bg-marca-claro text-marca-escuro" : "text-neutral-700")}>
                <Icone className="size-5" /> {rotulo}
              </Link>
            ))}
            <SeletorTema className="my-1" />
            <button onClick={sair} className="flex min-h-12 items-center gap-3 rounded-xl px-3 font-medium text-neutral-700"><LogOut className="size-5" /> Sair</button>
          </div>
        </div>
      )}
      <nav className="pb-seguro fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-neutral-200 bg-white md:hidden" style={{ ["--nav-h" as string]: "4.25rem" }}>
        {principais.map(({ href, rotulo, Icone }) => (
          <Link key={href} href={href} onClick={() => setMaisAberto(false)} className={cn("flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", ativo(href) ? "text-marca" : "text-neutral-500")}>
            <Icone className="size-6" /> {rotulo}
          </Link>
        ))}
        <button onClick={() => setMaisAberto((v) => !v)} aria-expanded={maisAberto} className={cn("flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", secundarios.some((i) => ativo(i.href)) || maisAberto ? "text-marca" : "text-neutral-500")}>
          <MoreHorizontal className="size-6" /> Mais
        </button>
      </nav>
    </div>
  );
}
