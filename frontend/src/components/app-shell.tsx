"use client";

import Link from "@/components/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Bot, ChevronRight, ClipboardList, FileText, History, Home, LogOut, MoreHorizontal, Package, PackagePlus, Receipt, Settings, ShoppingBasket, ShoppingCart, Users, Warehouse, type LucideIcon } from "lucide-react";
import { LembreteAoSair } from "@/components/produtos/barra-pendencias";
import { TransicaoTelas } from "@/components/transicao-telas";
import { useSair } from "@/hooks/use-sair";
import { ATALHOS_CELULAR, ITEM_CONFIGURACOES, MENU, grupoDoItem, itemAtivo, itensDoMenu, menuDoPapel, secoesDaFolha, type GrupoMenu, type ItemMenu } from "@/lib/menu";
import { lerGrupos, salvarGrupo } from "@/lib/menu-grupos";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";

type IdMenu = (typeof MENU)[number]["id"] | Extract<(typeof MENU)[number], { tipo: "grupo" }>["itens"][number]["id"] | (typeof ITEM_CONFIGURACOES)["id"];

const ICONES: Record<IdMenu, LucideIcon> = {
  inicio: Home,
  vendas: ShoppingCart,
  "nova-venda": Receipt,
  "historico-vendas": History,
  estoque: Warehouse,
  produtos: Package,
  "cadastros-incompletos": ClipboardList,
  entrada: PackagePlus,
  "notas-fiscais": FileText,
  comprar: ShoppingBasket,
  clientes: Users,
  analises: BarChart3,
  assistente: Bot,
  configuracoes: Settings,
};
const icones: Partial<Record<string, LucideIcon>> = ICONES;

function Icone({ id, className }: { id: string; className: string }) {
  const Desenho = icones[id];
  return Desenho ? <Desenho aria-hidden className={cn("shrink-0", className)} /> : null;
}

export function AppShell({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const senhaProvisoria = useAuthStore((s) => s.usuario?.senhaProvisoria);
  const router = useRouter();
  const sair = useSair();

  useEffect(() => {
    if (status === "anonimo") router.replace("/login");
    else if (senhaProvisoria) router.replace("/criar-senha"); // a API também recusa tudo até a senha ser criada
  }, [status, senhaProvisoria, router]);

  if (status !== "autenticado" || senhaProvisoria) {
    return <div className="grid min-h-dvh place-items-center text-neutral-500">Carregando…</div>;
  }

  // Os menus leem a URL (useSearchParams): o Suspense próprio evita que a página inteira dependa dela.
  return (
    <div className="min-h-dvh md:flex">
      <Suspense fallback={<div className="hidden w-60 shrink-0 md:block" />}><MenuLateral onSair={sair} /></Suspense>
      {/* Tela de tabela (`data-tela-larga`) usa a largura toda; texto e formulário param em 5xl para não esticar. */}
      {/* Sem Suspense em volta: ao voltar, o React mostraria o fallback (tela vazia) no lugar da tela antiga. */}
      <TransicaoTelas className="mx-auto w-full min-w-0 max-w-5xl flex-1 has-[[data-tela-larga]]:max-w-[110rem] p-4 pb-[calc(var(--nav-h,4.25rem)+1.5rem)] md:p-8 md:pb-8">{children}</TransicaoTelas>
      <Suspense fallback={null}><MenuCelular onSair={sair} /></Suspense>
      <LembreteAoSair />
    </div>
  );
}

/** Menu que o papel pode ver e o item da página atual. */
function useMenu() {
  const papel = useAuthStore((s) => s.usuario?.papel);
  const pathname = usePathname();
  const params = useSearchParams();
  const menu = useMemo(() => menuDoPapel(MENU, papel), [papel]);
  const atalho = itemAtivo(ATALHOS_CELULAR, pathname, params);
  return { menu, ativo: itemAtivo([...itensDoMenu(menu), ITEM_CONFIGURACOES], pathname, params), atalho };
}

/** Navegação lateral (desktop). Só monta com a sessão aberta, ou seja, nunca no HTML do servidor. */
function MenuLateral({ onSair }: { onSair: () => void }) {
  const usuario = useAuthStore((s) => s.usuario);
  const { menu, ativo } = useMenu();
  const grupoAtivo = grupoDoItem(menu, ativo?.id);
  const [abertos, setAbertos] = useState(lerGrupos);
  const [grupoVisto, setGrupoVisto] = useState<string | null>(null);

  // Ao entrar em outro grupo ele abre sozinho; depois disso a pessoa pode fechá-lo. Ajustado durante a
  // renderização (e não em efeito) para já aparecer aberto, sem piscar.
  if (grupoVisto !== grupoAtivo) {
    setGrupoVisto(grupoAtivo);
    if (grupoAtivo) setAbertos((a) => ({ ...a, [grupoAtivo]: true }));
  }

  function alternar(id: string) {
    const aberto = !abertos[id];
    setAbertos((a) => ({ ...a, [id]: aberto }));
    salvarGrupo(id, aberto);
  }

  return (
    <aside data-menu-lateral className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-neutral-200 bg-white p-4 md:flex">
      <p className="mb-6 text-xl font-extrabold text-marca">Borracharia</p>
      <nav aria-label="Menu principal" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        <ul className="flex flex-col gap-1">
          {menu.map((e) => (
            <li key={e.id}>
              {e.tipo === "grupo"
                ? <GrupoLateral grupo={e} ativo={ativo} aberto={abertos[e.id] ?? false} onAlternar={() => alternar(e.id)} />
                : <LinhaMenu item={e} ativo={e.id === ativo?.id} />}
            </li>
          ))}
        </ul>
      </nav>
      <div className="border-t pt-3 text-sm">
        <p className="px-3 font-medium">{usuario?.nome}</p>
        <p className="mb-2 px-3 text-xs text-neutral-500">{usuario?.papel === "DONO" ? "Dono" : "Funcionário"}</p>
        <LinhaMenu item={ITEM_CONFIGURACOES} ativo={ativo?.id === ITEM_CONFIGURACOES.id} />
        <button onClick={onSair} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 font-medium text-neutral-700 hover:bg-neutral-100"><LogOut className="size-5" /> Sair</button>
      </div>
    </aside>
  );
}

function GrupoLateral({ grupo, ativo, aberto, onAlternar }: { grupo: GrupoMenu; ativo: ItemMenu | null; aberto: boolean; onAlternar: () => void }) {
  const idLista = `submenu-${grupo.id}`;
  const contemAtivo = grupo.itens.some((i) => i.id === ativo?.id);
  return (
    <>
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={idLista}
        onClick={onAlternar}
        // Fechado, o grupo da página atual fica marcado para a pessoa não perder onde está.
        className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-medium", contemAtivo && !aberto ? "bg-marca-claro text-marca-escuro" : "text-neutral-700 hover:bg-neutral-100")}
      >
        <Icone id={grupo.id} className="size-5" />
        <span className="flex-1">{grupo.rotulo}</span>
        <ChevronRight aria-hidden className={cn("size-4 shrink-0 transition-transform duration-rapida ease-suave motion-reduce:transition-none", aberto && "rotate-90")} />
      </button>
      {/* `invisible` tira os subitens recolhidos do teclado e do leitor de tela. */}
      <div id={idLista} className={cn("grid transition-[grid-template-rows,opacity,visibility] duration-rapida ease-suave motion-reduce:transition-none", aberto ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0")}>
        <ul aria-label={grupo.rotulo} className="ml-4 min-h-0 overflow-hidden border-l border-neutral-200 pl-2">
          {grupo.itens.map((i) => <li key={i.id} className="pt-1"><LinhaMenu item={i} ativo={i.id === ativo?.id} compacta /></li>)}
        </ul>
      </div>
    </>
  );
}

function LinhaMenu({ item, ativo, compacta = false, onNavegar }: { item: ItemMenu; ativo: boolean; compacta?: boolean; onNavegar?: () => void }) {
  const base = cn("toque flex items-center rounded-xl px-3 font-medium", compacta ? "min-h-11 gap-1 text-sm" : "min-h-12 gap-3");
  const conteudo = <>{compacta ? null : <Icone id={item.id} className="size-5" />}<span className="min-w-0 flex-1">{item.rotulo}</span></>;
  if (item.tipo === "em-breve") {
    return (
      <span role="link" aria-disabled="true" className={cn(base, "cursor-default text-neutral-500")}>
        {conteudo}
        <span className={cn("shrink-0 whitespace-nowrap rounded-full bg-neutral-100 py-0.5 font-semibold text-neutral-600", compacta ? "px-1.5 text-[10px]" : "px-2 text-[11px]")}>Em breve</span>
      </span>
    );
  }
  return (
    <Link href={item.href} onClick={onNavegar} aria-current={ativo ? "page" : undefined} className={cn(base, ativo ? "bg-marca-claro text-marca-escuro" : "text-neutral-700 hover:bg-neutral-100 active:bg-neutral-200")}>
      {conteudo}
    </Link>
  );
}

/** Barra inferior e folha "Mais" (celular). */
function MenuCelular({ onSair }: { onSair: () => void }) {
  const { menu, ativo, atalho } = useMenu();
  const [mais, setMais] = useState<"fechado" | "aberto" | "fechando">("fechado");
  const maisAberto = mais === "aberto";
  /** Navegou: some na hora, e só a troca de tela anima. */
  const fechar = () => setMais("fechado");
  /** Desistiu do menu: ele volta para o botão. */
  const recolher = () => setMais((m) => (m === "aberto" ? "fechando" : m));
  const classeBotao = (aceso: boolean) => cn("toque flex min-h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-medium active:bg-neutral-100", aceso ? "text-marca" : "text-neutral-500");

  return (
    <>
      {mais !== "fechado" && (
        <div className={cn("fixed inset-0 z-30 md:hidden", !maisAberto && "pointer-events-none")} onClick={recolher}>
          <div
            id="menu-mais"
            onAnimationEnd={(e) => { if (e.target === e.currentTarget && mais === "fechando") fechar(); }}
            className={cn("pb-seguro absolute inset-x-0 bottom-[var(--nav-h,4.25rem)] max-h-[calc(100dvh-var(--nav-h,4.25rem)-env(safe-area-inset-top)-1rem)] overflow-y-auto overscroll-contain rounded-t-2xl border-t border-neutral-200 bg-white p-3 shadow-lg", maisAberto ? "zoom-menu" : "zoom-menu-fecha")}
            onClick={(e) => e.stopPropagation()}
          >
            {secoesDaFolha(menu, ATALHOS_CELULAR).map((s) => (
              <section key={s.id} aria-labelledby={`mais-${s.id}`} className="mb-2">
                <h2 id={`mais-${s.id}`} className="px-3 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">{s.titulo}</h2>
                <ul className="grid gap-1">
                  {s.itens.map((i) => <li key={i.id}><LinhaMenu item={i} ativo={i.id === ativo?.id} onNavegar={fechar} /></li>)}
                </ul>
              </section>
            ))}
            <div className="border-t border-neutral-200 pt-2">
              <LinhaMenu item={ITEM_CONFIGURACOES} ativo={ativo?.id === ITEM_CONFIGURACOES.id} onNavegar={fechar} />
              <button onClick={onSair} className="flex min-h-12 w-full items-center gap-3 px-3 font-medium text-neutral-700"><LogOut className="size-5" /> Sair</button>
            </div>
          </div>
        </div>
      )}
      <nav data-barra-inferior aria-label="Atalhos" className="pb-seguro fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-neutral-200 bg-white md:hidden" style={{ ["--nav-h" as string]: "4.25rem" }}>
        {ATALHOS_CELULAR.map((a) => (
          <Link key={a.id} href={a.href} onClick={fechar} aria-current={a.id === atalho?.id ? "page" : undefined} className={classeBotao(a.id === atalho?.id)}>
            <Icone id={a.id} className="size-6" /> {a.rotulo}
          </Link>
        ))}
        <button onClick={() => (maisAberto ? recolher() : setMais("aberto"))} aria-expanded={maisAberto} aria-controls={maisAberto ? "menu-mais" : undefined} className={classeBotao(maisAberto || (!atalho && ativo !== null))}>
          <MoreHorizontal className="size-6" /> Mais
        </button>
      </nav>
    </>
  );
}
