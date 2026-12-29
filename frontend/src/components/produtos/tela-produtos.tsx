"use client";

import { useMemo, useState } from "react";
import Link from "@/components/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CircleCheck, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { LOTE_PRODUTOS_MAX } from "@borracharia/shared";
import { CategoriaFolha } from "@/components/categoria-folha";
import { AbasProdutos } from "@/components/produtos/abas";
import { BarraPendencias } from "@/components/produtos/barra-pendencias";
import { CartaoProduto } from "@/components/produtos/cartao";
import { COLUNA_FALTAS, montarColunas } from "@/components/produtos/colunas";
import { FolhaCompletar, type Completando } from "@/components/produtos/folha-completar";
import { TabelaPlanilha } from "@/components/tabela-planilha";
import { Carregando, Input, useSurgir } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { useProdutos } from "@/hooks/use-produtos";
import { hrefCompletar, produtosIncompletos } from "@/lib/cadastros-incompletos";
import { acharAba, montarAbas, produtosDaAba, type Aba } from "@/lib/categorias";
import { campoDaColuna } from "@/lib/edicao-produtos";
import { comFaltas, comPendencias, type LinhaProduto } from "@/lib/linhas-produto";
import { trocarParametros } from "@/lib/parametros-url";
import { filtrarProdutos } from "@/lib/produtos-tabela";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/store/auth-store";
import { usePendencias } from "@/store/pendencias-store";

const BOTAO_NOVO = "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-marca px-4 text-sm font-semibold text-white outline-none active:bg-marca-escuro focus-visible:ring-2 focus-visible:ring-marca focus-visible:ring-offset-2 focus-visible:ring-offset-fundo";
const filtroRapido = (ativo: boolean) => cn(
  "inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-marca",
  ativo ? "border-marca bg-marca-claro text-marca-escuro" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50",
);

/**
 * Lista de produtos e, com `incompletos`, a de cadastros incompletos: a mesma tela com outro recorte, então a
 * pessoa vai de uma para a outra sem perder busca, categoria nem o que digitou e ainda não salvou.
 */
export function TelaProdutos({ incompletos = false }: { incompletos?: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const produtos = useProdutos();
  const categorias = useCategorias();
  const { pendencias, editar } = usePendencias();
  // A busca fica na URL: depois de abrir um produto a pessoa volta ao mesmo ponto.
  const [q, setQ] = useState(params.get("q") ?? "");
  const [folha, setFolha] = useState<{ aberta: boolean; editar: Aba | null }>({ aberta: false, editar: null });
  const [completar, setCompletar] = useState<{ aberta: boolean; atual: Completando | null }>({ aberta: false, atual: null });

  const abaixoMinimo = params.get("abaixoMinimo") === "1";
  const consulta = params.toString();
  const porId = useMemo(() => new Map((categorias.data ?? []).map((c) => [c.id, c])), [categorias.data]);
  const abas = useMemo(() => montarAbas(categorias.data ?? []), [categorias.data]);
  const aba = acharAba(abas, params.get("tipo"));

  const todos = useMemo(() => comFaltas(produtos.data ?? [], porId), [produtos.data, porId]);
  const recorte = useMemo<readonly LinhaProduto[]>(() => (incompletos ? produtosIncompletos(todos, categorias.data ?? []) : todos), [incompletos, todos, categorias.data]);
  const filtrados = useMemo(() => filtrarProdutos(recorte, { q, abaixoMinimo }), [recorte, q, abaixoMinimo]);
  const linhas = useMemo(() => comPendencias(produtosDaAba(filtrados, aba), pendencias), [filtrados, aba, pendencias]);
  const colunas = useMemo(() => {
    const href = (id: string) => (incompletos ? hrefCompletar(id, consulta) : `/produtos/${id}${consulta ? `?${consulta}` : ""}`);
    return montarColunas({ categorias: aba?.categorias ?? null, porId, ehDono, incompletos, href: (p) => href(p.id) });
  }, [aba, porId, ehDono, incompletos, consulta]);

  const href = (p: LinhaProduto) => (incompletos ? hrefCompletar(p.id, consulta) : `/produtos/${p.id}${consulta ? `?${consulta}` : ""}`);
  const totalBaixo = useMemo(() => filtrarProdutos(recorte, { q: "", abaixoMinimo: true }).length, [recorte]);
  const totalIncompletos = useMemo(() => todos.filter((p) => p.faltas.length > 0).length, [todos]);
  const carregou = produtos.data !== undefined && categorias.data !== undefined;
  const surgir = useSurgir(!carregou);
  // Nada na aba mesmo sem busca nem filtro: convida a cadastrar (ou comemora) em vez de mostrar uma tabela vazia.
  const semNada = carregou && produtosDaAba(recorte, aba).length === 0;
  const hrefNovo = `/produtos/novo${aba ? `?tipo=${aba.id}` : ""}`;
  const faltasIniciais = params.getAll("falta");

  function aoEditar(p: LinhaProduto, chave: string, texto: string): string | null {
    const categoria = porId.get(p.categoriaId);
    const campo = campoDaColuna(chave, categoria);
    if (!campo) return null;
    if (!pendencias[p.id] && Object.keys(pendencias).length >= LOTE_PRODUTOS_MAX) {
      const aviso = `Salve antes de continuar: são até ${LOTE_PRODUTOS_MAX} produtos por vez`;
      toast.error(aviso);
      return aviso;
    }
    return editar(p, campo, texto, categoria);
  }

  function outraTela(): string {
    const p = new URLSearchParams(consulta);
    p.delete("falta");
    return `${incompletos ? "/produtos" : "/produtos/incompletos"}${p.size > 0 ? `?${p.toString()}` : ""}`;
  }

  return (
    // Computador: altura da tela menos o espaçamento do AppShell, e só a tabela rola. Celular: a página rola.
    <div data-tela-larga className="flex flex-col gap-3 md:h-[calc(100dvh-4rem)] md:min-h-[28rem]">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="mr-auto text-xl font-bold md:mr-1">
          {incompletos ? "Cadastros incompletos" : "Produtos"} {carregou ? <span className="text-base font-normal tabular-nums text-neutral-500">{recorte.length}</span> : null}
        </h1>
        {ehDono && !incompletos ? <Link href={hrefNovo} className={cn(BOTAO_NOVO, "md:order-last")}><Plus aria-hidden className="size-4" /> Novo produto</Link> : null}
        <div className="relative w-full md:mr-auto md:w-auto md:min-w-52 md:max-w-md md:flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-neutral-500" />
          <Input className="min-h-11 pl-9" type="search" aria-label="Buscar por nome ou código" placeholder="Nome ou código" value={q} onChange={(e) => { setQ(e.target.value); trocarParametros({ q: e.target.value.trim() || null }); }} />
        </div>
        <div role="group" aria-label="Filtros rápidos" className="flex w-full gap-2 md:w-auto">
          <button type="button" aria-pressed={abaixoMinimo} onClick={() => trocarParametros({ abaixoMinimo: abaixoMinimo ? null : "1" })} className={filtroRapido(abaixoMinimo)}>
            Abaixo do mínimo {carregou ? <span className="font-normal tabular-nums">{totalBaixo}</span> : null}
          </button>
          {ehDono ? (
            <Link href={outraTela()} aria-label={incompletos ? "Incompletos, ligado: ver todos os produtos" : "Ver só os cadastros incompletos"} className={filtroRapido(incompletos)}>
              Incompletos {carregou ? <span className="font-normal tabular-nums">{totalIncompletos}</span> : null}
            </Link>
          ) : null}
        </div>
      </div>

      {produtos.isLoading || categorias.isLoading ? <Carregando linhas={6} /> : null}
      {produtos.isError || categorias.isError ? <p className="text-red-600">Não foi possível carregar os produtos.</p> : null}
      {carregou ? (
        <div className={cn("-mx-4 flex min-h-0 flex-1 flex-col border-y border-neutral-200 bg-white md:mx-0 md:overflow-hidden md:rounded-xl md:border", surgir)}>
          <AbasProdutos
            abas={abas}
            aba={aba}
            produtos={filtrados}
            onEscolher={(a) => trocarParametros({ tipo: a?.id ?? null, falta: null })}
            onEditar={ehDono && !incompletos ? (a) => setFolha({ aberta: true, editar: a }) : undefined}
            onNova={ehDono && !incompletos ? () => setFolha({ aberta: true, editar: null }) : undefined}
          />
          <div className="min-h-0 flex-1">
            {semNada ? (
              incompletos
                ? <TudoPreenchido aba={aba} />
                : <ConviteCadastro aba={aba} hrefNovo={ehDono ? hrefNovo : null} />
            ) : (
              <TabelaPlanilha
                key={aba?.id ?? "todos"}
                linhas={linhas}
                colunas={colunas}
                chaveLinha={(p) => p.id}
                itens={{ singular: "produto", plural: "produtos" }}
                vazio="Nenhum produto encontrado."
                filtrosIniciais={{ valores: incompletos && faltasIniciais.length > 0 ? { [COLUNA_FALTAS]: faltasIniciais } : {}, faixas: {} }}
                {...(incompletos ? { aoMudarFiltros: (f) => trocarParametros({ falta: f.valores[COLUNA_FALTAS] ?? null }) } : {})}
                {...(ehDono ? { aoEditar } : { aoTocarLinha: (p: LinhaProduto) => router.push(href(p)) })}
                cartao={(p, fila) => (
                  <CartaoProduto p={p} categoria={porId.get(p.categoriaId)} href={href(p)} aoCompletar={ehDono && p.faltas.length > 0 ? () => setCompletar({ aberta: true, atual: { produto: p, fila } }) : undefined} />
                )}
              />
            )}
          </div>
          {ehDono ? <BarraPendencias /> : null}
        </div>
      ) : null}

      {ehDono ? (
        <>
          <FolhaCompletar
            aberta={completar.aberta}
            completando={completar.atual}
            porId={porId}
            href={href}
            aoEditar={aoEditar}
            onTrocar={(atual) => setCompletar({ aberta: true, atual })}
            onFechar={() => setCompletar((c) => ({ ...c, aberta: false }))}
          />
          <CategoriaFolha
            aberta={folha.aberta}
            categorias={folha.editar?.categorias ?? null}
            grupos={[...new Set((categorias.data ?? []).flatMap((c) => c.grupo ?? []))]}
            onFechar={() => setFolha((f) => ({ ...f, aberta: false }))}
            onSalva={(c) => {
              setFolha((f) => ({ ...f, aberta: false }));
              trocarParametros({ tipo: c.id });
            }}
          />
        </>
      ) : null}
    </div>
  );
}

function TudoPreenchido({ aba }: { aba: Aba | null }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center">
      <CircleCheck aria-hidden className="size-8 text-emerald-600" />
      <p className="text-lg font-semibold">{aba ? `Tudo preenchido em ${aba.rotulo}` : "Todos os cadastros estão preenchidos"}</p>
    </div>
  );
}

function ConviteCadastro({ aba, hrefNovo }: { aba: Aba | null; hrefNovo: string | null }) {
  const colunas = [...new Set((aba?.categorias ?? []).flatMap((c) => c.atributos.filter((a) => a.ativo).map((a) => a.rotulo)))];
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 overflow-y-auto p-10 text-center">
      <p className="text-lg font-semibold">{aba ? `Nenhum produto em ${aba.rotulo} ainda` : "Nenhum produto cadastrado ainda"}</p>
      {colunas.length > 0 ? <p className="text-sm text-neutral-500">Colunas desta categoria: {colunas.join(", ")}</p> : null}
      {hrefNovo ? <Link href={hrefNovo} className={BOTAO_NOVO}><Plus aria-hidden className="size-4" /> Cadastrar o primeiro produto</Link> : null}
    </div>
  );
}
