"use client";

import { useMemo, useState } from "react";
import Link from "@/components/link";
import { Plus } from "lucide-react";
import { CampoData } from "@/components/campo-data";
import { Botao, Campo, Carregando, Cartao, Selo, useSurgir } from "@/components/ui";
import { useVendas } from "@/hooks/use-vendas";
import { ATALHOS_PERIODO, atalhoAtivo, periodoDoAtalho, type AtalhoPeriodo } from "@/lib/calendario";
import { cn, formatarData, formatarDataHora, formatarMoeda } from "@/lib/utils";
import { dataLocalISO } from "@/lib/venda-calculos";
import { useAuthStore } from "@/store/auth-store";

export default function VendasPage() {
  const ehDono = useAuthStore((s) => s.usuario?.papel === "DONO");
  const hoje = dataLocalISO();
  const [de, setDe] = useState(hoje);
  const [ate, setAte] = useState(hoje);
  const intervaloValido = de !== "" && ate !== "" && de <= ate;
  // Enquanto a data está incompleta (""), segue o último período válido; sem filtro, a lista traria todas as vendas.
  const [periodo, setPeriodo] = useState({ de, ate });
  if (intervaloValido && (periodo.de !== de || periodo.ate !== ate)) setPeriodo({ de, ate });

  const [atalhoTocado, setAtalhoTocado] = useState<AtalhoPeriodo | null>(null);
  const ativo = atalhoAtivo({ de, ate }, hoje, atalhoTocado);
  const aplicarAtalho = (id: AtalhoPeriodo): void => {
    const p = periodoDoAtalho(id, hoje);
    setAtalhoTocado(id);
    setDe(p.de);
    setAte(p.ate);
  };

  const { data, isLoading, isError } = useVendas(periodo);
  const surgir = useSurgir(isLoading);

  // Canceladas aparecem na lista, mas não entram nos totais.
  const totais = useMemo(() => {
    const validas = (data ?? []).filter((v) => v.status === "CONCLUIDA");
    return {
      quantidade: validas.length,
      faturamento: validas.reduce((s, v) => s + v.total, 0),
      lucro: validas.reduce((s, v) => s + (v.lucro ?? 0), 0),
    };
  }, [data]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Vendas</h1>
        <Link href="/vendas/nova"><Botao><Plus className="size-5" /> Nova venda</Botao></Link>
      </div>

      <div className="space-y-2 xl:flex xl:items-start xl:gap-4 xl:space-y-0">
        <div className="grid grid-cols-2 gap-2 md:w-96">
          <Campo rotulo="De"><CampoData titulo="Data inicial" valor={de} max={ate || undefined} onChange={setDe} /></Campo>
          <Campo rotulo="Até"><CampoData titulo="Data final" valor={ate} min={de || undefined} onChange={setAte} /></Campo>
        </div>
        {/* xl:pt-7 = altura do rótulo dos campos, para os botões alinharem com as caixas de data. */}
        <div role="group" aria-label="Atalhos de período" className="grid grid-cols-4 gap-2 md:flex xl:pt-7">
          {ATALHOS_PERIODO.map((a) => (
            <Botao
              key={a.id}
              variante="secundario"
              aria-pressed={a.id === ativo}
              onClick={() => aplicarAtalho(a.id)}
              className={cn("whitespace-nowrap px-1 text-sm md:px-4", a.id === ativo && "border-marca bg-marca-claro text-marca-escuro active:bg-marca-claro")}
            >
              {a.rotulo}
            </Botao>
          ))}
        </div>
      </div>
      {!intervaloValido ? <p className="text-sm font-medium text-red-600">Escolha um período válido (a data inicial não pode passar da final). Mostrando de {formatarData(periodo.de)} a {formatarData(periodo.ate)}.</p> : null}

      <div className={ehDono ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
        <Cartao className="p-3"><p className="text-xs text-neutral-500">Vendas</p><p className="text-xl font-extrabold">{totais.quantidade}</p></Cartao>
        <Cartao className="p-3"><p className="text-xs text-neutral-500">Faturamento</p><p className="text-lg font-extrabold">{formatarMoeda(totais.faturamento)}</p></Cartao>
        {ehDono ? <Cartao className="p-3"><p className="text-xs text-neutral-500">Lucro</p><p className="text-lg font-extrabold text-emerald-700">{formatarMoeda(totais.lucro)}</p></Cartao> : null}
      </div>

      {isLoading ? <Carregando linhas={5} /> : null}
      {isError ? <p className="text-red-600">Não foi possível carregar as vendas.</p> : null}
      {data?.length === 0 ? <p className="py-8 text-center text-neutral-500">Nenhuma venda no período.</p> : null}

      <ul className={cn("grid gap-2 md:grid-cols-2", surgir)}>
        {data?.map((v) => (
          <li key={v.id}>
            <Link href={`/vendas/${v.id}`}>
              <Cartao className="flex min-h-20 items-center justify-between gap-3 toque active:bg-neutral-100">
                <div className="min-w-0">
                  <p className="font-semibold">Venda #{v.numero}{v.clienteNome ? ` · ${v.clienteNome}` : ""}</p>
                  <p className="text-xs text-neutral-500">{formatarDataHora(v.criadoEm)} · {v.qtdItens} item(ns){v.usuarioNome ? ` · ${v.usuarioNome}` : ""}</p>
                  {v.itensSemCusto > 0 ? <div className="mt-1"><Selo tom="alerta">Lucro incompleto (item sem custo)</Selo></div> : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className={v.status === "CANCELADA" ? "text-lg font-bold text-neutral-500 line-through" : "text-lg font-extrabold"}>{formatarMoeda(v.total)}</p>
                  {v.status === "CANCELADA" ? <Selo tom="perigo">Cancelada</Selo> : null}
                </div>
              </Cartao>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
