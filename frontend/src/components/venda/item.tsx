"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { Trash2 } from "lucide-react";
import { MOTIVO_MAX_CHARS } from "@borracharia/shared";
import { Input } from "@/components/ui";
import { Passos } from "@/components/venda/passos";
import { textoDinheiro } from "@/lib/edicao-produtos";
import { cn, formatarMoeda } from "@/lib/utils";
import { rotuloVariacao, variacaoPreco } from "@/lib/venda-calculos";
import type { LinhaVenda } from "@/lib/venda-itens";
import { useVenda } from "@/store/venda-store";

const QUANTIDADE_DIGITOS = 4;
const CAMPO = "min-h-11 px-2";

/** Enter fecha o teclado do celular; nunca finaliza a venda. */
const concluirCampo = (e: KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); };

/** Item da venda. `cobrar`: já tentou finalizar, então o que falta aparece como erro. */
export function ItemDaVenda({ linha: l, cobrar, emFoco }: { linha: LinhaVenda; cobrar: boolean; emFoco: boolean }) {
  const { mudar, remover, somar, tirar } = useVenda.getState();
  const { item, erros } = l;
  const id = item.produtoId;
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => { if (emFoco) ref.current?.scrollIntoView({ block: "nearest" }); }, [emFoco, item.quantidade]);

  const semTabela = l.precoTabela === null;
  const variacao = l.difere && Number.isFinite(l.precoUnitario) ? variacaoPreco(l.precoTabela, l.precoUnitario) : null;
  const invalido = (erro: string | undefined) => (erro && cobrar ? { "aria-invalid": true } : {});
  const subtotal = Number.isFinite(l.precoUnitario) ? l.precoUnitario * (Number.isFinite(l.quantidade) ? l.quantidade : 0) : null;
  const avisos = cobrar ? [erros.quantidade, erros.preco, erros.motivo].filter((e) => e !== undefined) : [];

  return (
    <li ref={ref} className="space-y-2 px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <p className="line-clamp-2 min-w-0 font-medium leading-snug">{item.nome}</p>
        <p className="shrink-0 font-semibold tabular-nums">{subtotal === null ? <span className="font-normal text-neutral-500">Sem preço</span> : formatarMoeda(subtotal)}</p>
      </div>
      <div className="flex items-center gap-2">
        <Passos nome={item.nome} quantidade={item.quantidade ?? 0} saldo={l.saldo} minimo={1} onTirar={() => tirar(id)} onSomar={() => somar({ id, nome: item.nome, saldo: l.saldo, precoTabela: l.precoTabela, custo: l.custo })}>
          <Input
            aria-label={`Quantidade de ${item.nome}`} {...invalido(erros.quantidade)} {...(l.impedimento ? { "aria-invalid": true } : {})}
            className={cn(CAMPO, "w-11 border-transparent px-0 text-center font-bold tabular-nums", l.impedimento && "border-red-600 text-red-700", cobrar && erros.quantidade && "border-red-600")}
            inputMode="numeric" autoComplete="off" value={item.quantidade ?? ""}
            onChange={(e) => { const n = e.target.value.replace(/\D/g, "").slice(0, QUANTIDADE_DIGITOS); mudar(id, { quantidade: n === "" ? null : Number(n) }); }}
            onFocus={(e) => e.currentTarget.select()} onKeyDown={concluirCampo}
          />
        </Passos>
        <span className="relative min-w-0 flex-1">
          <span aria-hidden className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-sm text-neutral-500">R$</span>
          <Input
            aria-label={`Preço de ${item.nome}`} {...invalido(erros.preco)}
            className={cn(CAMPO, "pl-8 text-right tabular-nums", erros.preco && "border-amber-600", cobrar && erros.preco && "border-red-600")}
            inputMode="decimal" autoComplete="off" maxLength={20} placeholder={semTabela ? "Preço" : ""} value={l.textoPreco}
            onChange={(e) => mudar(id, { preco: e.target.value })}
            onBlur={() => {
              if (Number.isFinite(l.precoUnitario)) { if (item.preco !== null) mudar(id, { preco: textoDinheiro(l.precoUnitario) }); }
              else if (!semTabela && l.textoPreco.trim() === "") mudar(id, { preco: null }); // apagou e saiu: volta ao de tabela
            }}
            onFocus={(e) => e.currentTarget.select()} onKeyDown={concluirCampo}
          />
        </span>
        <button type="button" onClick={() => remover(id)} aria-label={`Remover ${item.nome}`} className="-mr-1 flex size-11 shrink-0 items-center justify-center rounded-xl text-neutral-500 outline-none hover:bg-neutral-100 hover:text-red-700 active:bg-neutral-200 focus-visible:ring-2 focus-visible:ring-marca"><Trash2 aria-hidden className="size-4" /></button>
      </div>

      {l.impedimento ? (
        <p role="alert" className="flex flex-wrap items-center justify-between gap-x-2 text-sm font-medium text-red-700">
          {l.impedimento}
          {l.saldo > 0 ? <button type="button" onClick={() => mudar(id, { quantidade: l.saldo })} className="min-h-11 rounded-lg px-2 font-semibold underline outline-none focus-visible:ring-2 focus-visible:ring-marca">Usar {l.saldo}</button> : null}
        </p>
      ) : null}
      {l.tabelaAntes ? (
        <p className="text-sm text-amber-800">O preço de tabela mudou. Antes: {l.tabelaAntes.valor === null ? "sem preço" : formatarMoeda(l.tabelaAntes.valor)}</p>
      ) : null}
      {l.difere ? (
        <div className="space-y-1.5 rounded-xl bg-amber-50 p-2">
          <p className="text-sm font-medium text-amber-800">{semTabela ? "Sem preço de tabela: diga o preço e o motivo" : <>{variacao === null ? "Preço diferente da tabela" : rotuloVariacao(variacao)} <span className="font-normal">(tabela {formatarMoeda(l.precoTabela)})</span></>}</p>
          <Input
            aria-label={`Motivo do preço de ${item.nome} (obrigatório)`} {...invalido(erros.motivo)}
            className={cn(CAMPO, "px-3", cobrar && erros.motivo && "border-red-600")}
            placeholder="Motivo do preço (obrigatório)" autoComplete="off" maxLength={MOTIVO_MAX_CHARS} value={item.motivo}
            onChange={(e) => mudar(id, { motivo: e.target.value })} onKeyDown={concluirCampo}
          />
        </div>
      ) : null}
      {avisos.length > 0 ? <p role="alert" className="text-sm font-medium text-red-700">{avisos.join(". ")}</p> : null}
    </li>
  );
}
