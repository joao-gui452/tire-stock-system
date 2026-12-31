"use client";

import { useState } from "react";
import type { MargemCategoria, MargemProduto } from "@borracharia/shared";
import { CampoData } from "@/components/campo-data";
import { PopupZoom } from "@/components/popup-zoom";
import { TabelaAnalise } from "@/components/tabela-analise";
import { ChevronRight } from "lucide-react";
import { IconeSemCusto, LegendaSemCusto } from "@/components/icone-sem-custo";
import { Botao, Carregando, Selo } from "@/components/ui";
import { TabelaCategorias, TabelaDescontos, TabelaParados } from "@/components/tabelas-paineis";
import { useDescontos, useGiro, useMargem, useResumo } from "@/hooks/use-analises";
import { useCategorias } from "@/hooks/use-categorias";
import { cn, formatarData, formatarMoeda, formatarPercentual } from "@/lib/utils";
import type { Metrica } from "@/lib/tabela-analise";
import { dataLocalISO } from "@/lib/venda-calculos";
import { useAuthStore } from "@/store/auth-store";

const ATALHOS = [
  { rotulo: "7 dias", dias: 7 },
  { rotulo: "30 dias", dias: 30 },
  { rotulo: "90 dias", dias: 90 },
] as const;
const PADRAO_DIAS = 30;
const TOP_PRODUTOS = 15;
const TOP_PARADOS = 5;
const TITULO_METRICA: Record<Metrica, string> = {
  faturamento: "Faturamento por produto",
  lucro: "Lucro por produto",
  margem: "Margem por produto",
  vendas: "Vendas por produto",
};

/** Cartão de indicador que abre a tabela detalhada (o popup nasce do próprio cartão). */
function CartaoIndicador({ rotulo, metrica, aoAbrir, children }: { rotulo: string; metrica: Metrica; aoAbrir: (m: Metrica, origem: DOMRect) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => aoAbrir(metrica, e.currentTarget.getBoundingClientRect())}
      aria-label={`${rotulo}: ver detalhes por produto`}
      className="rounded-2xl border border-neutral-200 bg-white p-3 text-left shadow-sm transition active:scale-[0.98] motion-reduce:active:scale-100 active:bg-neutral-50 md:hover:border-marca"
    >
      <p className="flex items-center justify-between text-xs text-neutral-500">{rotulo}<ChevronRight aria-hidden className="size-4 shrink-0" /></p>
      {children}
    </button>
  );
}

const CLASSE_CARTAO = "rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm";

/** Painel inteiro clicável: o popup com a tabela nasce dele (mesma affordance dos indicadores). */
function Painel({ rotulo, aoAbrir, children }: { rotulo: string; aoAbrir: (origem: DOMRect) => void; children: React.ReactNode }) {
  return (
    <div className="relative">
      <button
        type="button"
        onClick={(e) => aoAbrir(e.currentTarget.getBoundingClientRect())}
        aria-label={`${rotulo}: ver tabela com filtros`}
        className={cn(CLASSE_CARTAO, "block min-h-14 w-full text-left transition active:scale-[0.99] motion-reduce:active:scale-100 active:bg-neutral-50 md:hover:border-marca")}
      >
        <ChevronRight aria-hidden className="pointer-events-none absolute right-4 top-4 size-4 text-neutral-500" />
        {children}
      </button>
    </div>
  );
}

type Detalhe =
  | { tipo: "metrica"; metrica: Metrica }
  | { tipo: "descontos" }
  | { tipo: "categorias" }
  | { tipo: "produtos" }
  | { tipo: "parados" };

function tituloDoDetalhe(d: Detalhe): string {
  switch (d.tipo) {
    case "metrica": return TITULO_METRICA[d.metrica];
    case "descontos": return "Descontos dados";
    case "categorias": return "Lucro por categoria";
    case "produtos": return "Produtos que mais dão lucro";
    case "parados": return "Dinheiro parado";
  }
}

function dataHaDias(dias: number): string {
  const d = new Date();
  d.setDate(d.getDate() - (dias - 1));
  return dataLocalISO(d);
}

/** Barra horizontal em CSS: largura proporcional ao maior valor da lista. */
function Barra({ valor, maximo, tom }: { valor: number; maximo: number; tom: string }) {
  const pct = maximo > 0 ? Math.max(0, Math.min(100, (valor / maximo) * 100)) : 0;
  return (
    <div className="h-2 w-full rounded-full bg-neutral-100" role="presentation">
      <div className={cn("h-2 rounded-full", tom)} style={{ width: `${pct}%` }} />
    </div>
  );
}

function LinhaMargem({ nome, semCusto = false, linha, maximo }: { nome: string; semCusto?: boolean; linha: MargemCategoria | MargemProduto; maximo: number }) {
  return (
    <li className="space-y-1 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1 font-medium"><span className="truncate">{nome}</span>{semCusto ? <IconeSemCusto /> : null}</span>
        <span className="shrink-0 text-sm">
          <b className="text-emerald-700">{formatarMoeda(linha.lucro)}</b>
          <span className="text-neutral-500"> · margem {formatarPercentual(linha.margem)}</span>
        </span>
      </div>
      <Barra valor={linha.lucro} maximo={maximo} tom="bg-emerald-500" />
      <p className="text-xs text-neutral-500">
        {linha.unidades} un · receita {formatarMoeda(linha.receita)}
        {linha.receitaSemCusto > 0 ? <> · <span className="text-amber-700">{formatarMoeda(linha.receitaSemCusto)} sem custo</span></> : null}
      </p>
    </li>
  );
}

export default function AnalisesPage() {
  const dono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const [de, setDe] = useState(() => dataHaDias(PADRAO_DIAS));
  const [ate, setAte] = useState(() => dataLocalISO());
  const valido = de !== "" && ate !== "" && de <= ate;
  // Digitar a data passa por valores incompletos (""): enquanto isso, segue o último período válido
  // em vez de consultar o período padrão da API.
  const [periodo, setPeriodo] = useState({ de, ate });
  if (valido && (periodo.de !== de || periodo.ate !== ate)) setPeriodo({ de, ate });

  const [detalhe, setDetalhe] = useState<{ conteudo: Detalhe; origem: DOMRect } | null>(null);

  const resumo = useResumo(periodo, dono);
  const margem = useMargem(periodo, dono);
  const giro = useGiro(periodo, dono);
  const categorias = useCategorias();
  const descontos = useDescontos(periodo, dono && detalhe?.conteudo.tipo === "descontos");

  if (!dono) return <p className="py-8 text-center text-neutral-500">Apenas o dono vê as análises.</p>;

  const r = resumo.data;
  const abrir = (conteudo: Detalhe, origem: DOMRect) => setDetalhe({ conteudo, origem });
  const produtosPorCategoria: Record<string, number> = {};
  for (const p of margem.data?.porProduto ?? []) produtosPorCategoria[p.categoria] = (produtosPorCategoria[p.categoria] ?? 0) + 1;
  const maxCat = Math.max(0, ...(margem.data?.porCategoria ?? []).map((c) => c.lucro));
  const produtos = (margem.data?.porProduto ?? []).slice(0, TOP_PRODUTOS);
  const maxProd = Math.max(0, ...produtos.map((p) => p.lucro));
  const parados = (giro.data?.itens ?? []).filter((i) => i.parado).slice(0, TOP_PARADOS);

  const carregando = (erro: boolean) => <p className="p-6 text-center text-neutral-500">{erro ? "Não foi possível carregar a tabela." : "Carregando…"}</p>;
  const conteudoDoDetalhe = (d: Detalhe) => {
    switch (d.tipo) {
      case "metrica":
      case "produtos":
        return margem.data && categorias.data
          ? <TabelaAnalise produtos={margem.data.porProduto} categorias={categorias.data} metrica={d.tipo === "produtos" ? "lucro" : d.metrica} />
          : carregando(margem.isError || categorias.isError);
      case "categorias":
        return margem.data ? <TabelaCategorias categorias={margem.data.porCategoria} produtosPorCategoria={produtosPorCategoria} /> : carregando(margem.isError);
      case "descontos":
        return descontos.data && categorias.data ? <TabelaDescontos linhas={descontos.data.itens} categorias={categorias.data} /> : carregando(descontos.isError || categorias.isError);
      case "parados":
        return giro.data && categorias.data ? <TabelaParados itens={giro.data.itens} categorias={categorias.data} /> : carregando(giro.isError || categorias.isError);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Análises</h1>

      <div className="flex flex-wrap items-end gap-2">
        {ATALHOS.map((a) => (
          <Botao key={a.dias} variante="secundario" className="min-h-12 flex-1" onClick={() => { setDe(dataHaDias(a.dias)); setAte(dataLocalISO()); }}>
            {a.rotulo}
          </Botao>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 md:w-96">
        <CampoData aria-label="De" titulo="Data inicial" valor={de} max={ate || undefined} onChange={setDe} />
        <CampoData aria-label="Até" titulo="Data final" valor={ate} min={de || undefined} onChange={setAte} />
      </div>
      {!valido ? <p className="text-sm font-medium text-red-600">Escolha um período válido. Mostrando de {formatarData(periodo.de)} a {formatarData(periodo.ate)}.</p> : null}
      {resumo.isError || margem.isError || giro.isError ? <p className="text-red-600">Não foi possível carregar todas as análises.</p> : null}

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <CartaoIndicador rotulo="Faturamento" metrica="faturamento" aoAbrir={(m, o) => abrir({ tipo: "metrica", metrica: m }, o)}><p className="text-xl font-extrabold">{r ? formatarMoeda(r.faturamento) : "…"}</p></CartaoIndicador>
        <CartaoIndicador rotulo="Lucro" metrica="lucro" aoAbrir={(m, o) => abrir({ tipo: "metrica", metrica: m }, o)}><p className="text-xl font-extrabold text-emerald-700">{r ? formatarMoeda(r.lucro) : "…"}</p></CartaoIndicador>
        <CartaoIndicador rotulo="Margem" metrica="margem" aoAbrir={(m, o) => abrir({ tipo: "metrica", metrica: m }, o)}><p className="text-xl font-extrabold">{r ? formatarPercentual(r.margem) : "…"}</p></CartaoIndicador>
        <CartaoIndicador rotulo="Vendas · ticket médio" metrica="vendas" aoAbrir={(m, o) => abrir({ tipo: "metrica", metrica: m }, o)}><p className="text-xl font-extrabold">{r ? `${r.vendas} · ${formatarMoeda(r.ticketMedio)}` : "…"}</p></CartaoIndicador>
      </div>
      <p className="text-xs text-neutral-500">Toque em um indicador ou painel para ver a tabela com filtros.</p>

      {r ? (
        <Painel rotulo="Descontos dados" aoAbrir={(o) => abrir({ tipo: "descontos" }, o)}>
          <h2 className="font-bold">Descontos dados</h2>
          <p className="text-2xl font-extrabold text-red-700">{formatarMoeda(r.descontoTotal)}</p>
          {r.acrescimoTotal > 0 ? <p className="text-sm text-neutral-500">Acréscimos: {formatarMoeda(r.acrescimoTotal)}</p> : null}
          {r.topMotivosDesconto.length === 0 ? <p className="text-sm text-neutral-500">Nenhum desconto no período.</p> : (
            <ul className="mt-2 divide-y text-sm">
              {r.topMotivosDesconto.map((m) => (
                <li key={m.motivo} className="flex items-center justify-between gap-2 py-2">
                  <span className="min-w-0 truncate">{m.motivo}</span>
                  <span className="shrink-0 text-neutral-600">{m.vezes}× · {formatarMoeda(m.valor)}</span>
                </li>
              ))}
            </ul>
          )}
          {r.vendasCanceladas > 0 ? <p className="mt-2 text-xs text-neutral-500">{r.vendasCanceladas} venda(s) cancelada(s) no período (fora dos totais).</p> : null}
        </Painel>
      ) : null}

      <Painel rotulo="Lucro por categoria" aoAbrir={(o) => abrir({ tipo: "categorias" }, o)}>
        <h2 className="font-bold">Lucro por categoria</h2>
        {margem.isLoading ? <Carregando /> : null}
        {margem.data && margem.data.porCategoria.length === 0 ? <p className="text-neutral-500">Sem vendas no período.</p> : null}
        <ul className="divide-y">
          {margem.data?.porCategoria.map((c) => <LinhaMargem key={c.categoria} nome={c.categoria} linha={c} maximo={maxCat} />)}
        </ul>
      </Painel>

      <Painel rotulo="Produtos que mais dão lucro" aoAbrir={(o) => abrir({ tipo: "produtos" }, o)}>
        <h2 className="font-bold">Produtos que mais dão lucro</h2>
        <ul className="divide-y">
          {produtos.map((p) => (
            <LinhaMargem key={p.produtoId} nome={p.nome} semCusto={p.semCusto} linha={p} maximo={maxProd} />
          ))}
        </ul>
        <p className="mt-2 text-xs text-neutral-500"><LegendaSemCusto>tem venda sem custo cadastrado. Vendas do histórico importado usam o custo atual do produto.</LegendaSemCusto></p>
      </Painel>

      <Painel rotulo="Dinheiro parado" aoAbrir={(o) => abrir({ tipo: "parados" }, o)}>
        <div className="flex items-center justify-between gap-2 pr-5">
          <h2 className="font-bold">Dinheiro parado</h2>
          <Selo tom="alerta">{giro.data ? formatarMoeda(giro.data.totalCapitalParado) : "…"}</Selo>
        </div>
        <p className="text-sm text-neutral-500">Produtos com estoque que não venderam no período.</p>
        {parados.length === 0 && giro.data ? <p className="mt-2 text-neutral-500">Nenhum produto parado.</p> : null}
        <ul className="divide-y">
          {parados.map((i) => (
            <li key={i.produtoId} className="flex items-center justify-between gap-2 py-2 text-sm">
              <span className="min-w-0 truncate font-medium">{i.nome}</span>
              <span className="shrink-0 text-neutral-600">{i.saldo} un · {i.capitalParado !== null ? formatarMoeda(i.capitalParado) : "sem custo"}</span>
            </li>
          ))}
        </ul>
      </Painel>

      {detalhe ? (
        <PopupZoom
          origem={detalhe.origem}
          titulo={tituloDoDetalhe(detalhe.conteudo)}
          subtitulo={`Período: ${formatarData(periodo.de)} a ${formatarData(periodo.ate)}`}
          onFechado={() => setDetalhe(null)}
        >
          {conteudoDoDetalhe(detalhe.conteudo)}
        </PopupZoom>
      ) : null}
    </div>
  );
}
