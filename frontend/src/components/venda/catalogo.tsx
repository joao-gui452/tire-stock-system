"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import type { Categoria, Produto } from "@borracharia/shared";
import { AbasProdutos } from "@/components/produtos/abas";
import { BuscaProdutos, filtroRapido } from "@/components/produtos/filtros-topo";
import { TabelaPlanilha } from "@/components/tabela-planilha";
import { Botao } from "@/components/ui";
import { CartaoCatalogo } from "@/components/venda/cartao";
import { colunasDoCatalogo, type LinhaCatalogo } from "@/components/venda/colunas";
import { acharAba, montarAbas, produtosDaAba } from "@/lib/categorias";
import { trocarParametros } from "@/lib/parametros-url";
import { filtrarProdutos } from "@/lib/produtos-tabela";
import { useVenda } from "@/store/venda-store";

const { somar, tirar } = useVenda.getState();
const chaveLinha = (p: LinhaCatalogo) => p.id;

/** Todos os produtos à mão: abas por categoria, busca e filtros; tocar numa linha põe um na venda. */
export function CatalogoVenda({ produtos, categorias }: { produtos: readonly Produto[]; categorias: readonly Categoria[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const itens = useVenda((s) => s.itens);
  const [q, setQ] = useState(params.get("q") ?? "");
  const tabela = useRef<HTMLDivElement>(null);

  const comZerados = params.get("zerados") === "1";
  const porId = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const abas = useMemo(() => montarAbas(categorias), [categorias]);
  const aba = acharAba(abas, params.get("tipo"));
  const colunas = useMemo(() => colunasDoCatalogo(aba?.categorias ?? null), [aba]);

  const achados = useMemo(() => filtrarProdutos(produtos, { q }), [produtos, q]);
  // Só a linha que está na venda vira um objeto novo: a tabela não redesenha as outras a cada toque.
  const comVenda = useMemo<readonly LinhaCatalogo[]>(() => {
    const naVenda = new Map(itens.map((i) => [i.produtoId, i.quantidade ?? 0]));
    return achados.flatMap((p) => {
      const n = naVenda.get(p.id);
      if (n !== undefined) return [{ ...p, naVenda: n }];
      return p.saldo > 0 || comZerados ? [p] : [];
    });
  }, [achados, itens, comZerados]);
  const linhas = useMemo(() => produtosDaAba(comVenda, aba), [comVenda, aba]);

  const mudarBusca = (texto: string) => { setQ(texto); trocarParametros({ q: texto.trim() || null }); };

  function aoTeclarBusca(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const [unico, outro] = linhas;
    if (e.key === "Enter" && unico && !outro) {
      somar(unico);
      e.currentTarget.select(); // pronto para o próximo produto
      return;
    }
    const linha = tabela.current?.querySelector<HTMLElement>("tbody tr[tabindex='0']");
    if (linha) linha.focus();
    else if (e.key === "Enter") e.currentTarget.blur(); // celular: fecha o teclado e mostra a lista
  }

  function aoTeclarLinha(p: LinhaCatalogo, e: KeyboardEvent) {
    if (e.key === "Enter" || e.key === " " || e.key === "+") somar(p);
    else if (e.key === "-" || e.key === "Delete" || e.key === "Backspace") tirar(p.id);
    else return;
    e.preventDefault();
  }

  const escondidos = comZerados ? 0 : produtosDaAba(achados, aba).filter((p) => p.saldo <= 0).length;
  const emOutras = aba ? comVenda.length : 0;

  return (
    <>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
        <Botao variante="fantasma" className="-ml-2 min-h-11 px-3" onClick={() => router.push("/vendas")} aria-label="Voltar"><ArrowLeft aria-hidden className="size-5" /></Botao>
        <h1 className="-ml-2 mr-auto text-xl font-bold md:mr-1">Nova venda</h1>
        <button type="button" aria-pressed={!comZerados} onClick={() => trocarParametros({ zerados: comZerados ? null : "1" })} className={`${filtroRapido(!comZerados)} md:order-last`}>{comZerados ? null : <Check aria-hidden className="size-4" />}Só com estoque</button>
        <BuscaProdutos valor={q} onMudar={mudarBusca} onTeclar={aoTeclarBusca} />
      </div>

      <div ref={tabela} className="-mx-4 flex min-h-0 flex-1 flex-col border-y border-neutral-200 bg-white md:mx-0 md:overflow-hidden md:rounded-xl md:border">
        <AbasProdutos abas={abas} aba={aba} produtos={comVenda} onEscolher={(a) => trocarParametros({ tipo: a?.id ?? null })} />
        <div className="min-h-0 flex-1">
          <TabelaPlanilha
            key={aba?.id ?? "todos"}
            linhas={linhas}
            colunas={colunas}
            chaveLinha={chaveLinha}
            itens={{ singular: "produto", plural: "produtos" }}
            aoTocarLinha={somar}
            aoTeclarLinha={aoTeclarLinha}
            cartao={(p) => <CartaoCatalogo p={p} categoria={porId.get(p.categoriaId)} />}
            vazio={linhas.length > 0 ? undefined : (
              <NadaAqui texto={`Nenhum produto${q.trim() ? ` com "${q.trim()}"` : comZerados ? "" : " com estoque"}${aba ? ` em ${aba.rotulo}` : ""}.`}>
                {emOutras > 0 ? <Botao variante="secundario" onClick={() => trocarParametros({ tipo: null })}>Ver {emOutras} em todas as categorias</Botao> : null}
                {escondidos > 0 ? <Botao variante="secundario" onClick={() => trocarParametros({ zerados: "1" })}>Mostrar {escondidos} sem estoque</Botao> : null}
              </NadaAqui>
            )}
          />
        </div>
      </div>
    </>
  );
}

function NadaAqui({ texto, children }: { texto: string; children: ReactNode }) {
  return <span className="flex flex-col items-center gap-3"><span>{texto}</span>{children}</span>;
}
