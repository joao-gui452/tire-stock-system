"use client";

import { useState, type FormEvent } from "react";
import Link from "@/components/link";
import { ChevronRight } from "lucide-react";
import { ehNaoSeAplica, NAO_SE_APLICA, type Categoria } from "@borracharia/shared";
import { CaixaNaoSeAplica } from "@/components/caixa-nao-se-aplica";
import { Botao, Campo, Folha, Input, Select } from "@/components/ui";
import { campoDaColuna, situacaoDaCelula, type CampoEditavel } from "@/lib/edicao-produtos";
import type { LinhaProduto } from "@/lib/linhas-produto";
import { TEXTO_NAO_SE_APLICA, type EntradaCelula } from "@/lib/tabela-planilha";

export interface Completando { produto: LinhaProduto; /** Lista na ordem da tela, para o botão Próximo. */ fila: readonly LinhaProduto[] }

/** Celular: só os campos que faltam num produto. O que for digitado entra nas alterações pendentes, salvas depois num lote só. */
export function FolhaCompletar({ aberta, completando, porId, href, aoEditar, onTrocar, onFechar }: {
  aberta: boolean;
  completando: Completando | null;
  porId: ReadonlyMap<string, Categoria>;
  href: (p: LinhaProduto) => string;
  aoEditar: (p: LinhaProduto, chave: string, entrada: EntradaCelula) => string | null;
  onTrocar: (c: Completando) => void;
  onFechar: () => void;
}) {
  return (
    <Folha aberta={aberta} titulo="Completar cadastro" onFechar={onFechar}>
      {completando ? <Campos key={completando.produto.id} {...completando} porId={porId} href={href} aoEditar={aoEditar} onTrocar={onTrocar} onFechar={onFechar} /> : null}
    </Folha>
  );
}

function Campos({ produto: p, fila, porId, href, aoEditar, onTrocar, onFechar }: Completando & Omit<Parameters<typeof FolhaCompletar>[0], "aberta" | "completando">) {
  // Fotografia da abertura: o campo não some enquanto é preenchido.
  const [campos] = useState(() => p.faltas.flatMap((f) => campoDaColuna(f.chave, porId.get(p.categoriaId)) ?? []));
  const [entradas, setEntradas] = useState<Record<string, EntradaCelula>>(() => Object.fromEntries(campos.map((c) => [c.chave, situacaoDaCelula(p, p.pendente, c).entrada])));
  const [erros, setErros] = useState<Record<string, string>>(() => Object.fromEntries(campos.flatMap((c) => { const e = situacaoDaCelula(p, p.pendente, c).erro; return e ? [[c.chave, e]] : []; })));
  const proximo = fila.slice(fila.findIndex((l) => l.id === p.id) + 1).find((l) => l.faltas.length > 0);

  function guardar(): boolean {
    const novos: Record<string, string> = {};
    for (const c of campos) {
      const lida = entradas[c.chave] ?? "";
      const entrada = ehNaoSeAplica(lida) ? NAO_SE_APLICA : lida.trim();
      const antes = situacaoDaCelula(p, p.pendente, c).entrada;
      // Campo que continua como estava não vira alteração (um obrigatório vazio daria erro à toa).
      if (entrada === (ehNaoSeAplica(antes) ? antes : antes.trim()) && !erros[c.chave]) continue;
      const erro = entrada === "" && !p.pendente?.celulas[c.chave] ? null : aoEditar(p, c.chave, entrada);
      if (erro) novos[c.chave] = erro;
    }
    setErros(novos);
    return Object.keys(novos).length === 0;
  }
  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!guardar()) return;
    if (proximo) onTrocar({ produto: proximo, fila });
    else onFechar();
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-4 pb-4">
      <Link href={href(p)} className="-mx-2 flex min-h-11 items-center gap-2 rounded-lg px-2 active:bg-neutral-100">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug">{p.nome}</span>
          <span className="block text-sm text-neutral-500">{p.categoria}, {p.saldo} em estoque. Ver produto</span>
        </span>
        <ChevronRight aria-hidden className="size-5 shrink-0 text-neutral-500" />
      </Link>
      <div className="grid grid-cols-2 gap-3">
        {campos.map((c) => {
          const entrada = entradas[c.chave] ?? "";
          const dispensada = ehNaoSeAplica(entrada);
          const mudar = (nova: EntradaCelula) => setEntradas({ ...entradas, [c.chave]: nova });
          return (
            <div key={c.chave}>
              <Campo rotulo={rotuloDoCampo(c)} erro={erros[c.chave]}>
                {dispensada ? <Input disabled value={TEXTO_NAO_SE_APLICA} /> : c.tipo === "lista" ? (
                  <Select value={entrada} onChange={(e) => mudar(e.target.value)}>
                    <option value="">—</option>
                    {(c.definicao?.opcoes ?? []).map((o) => <option key={o}>{o}</option>)}
                  </Select>
                ) : (
                  <Input autoComplete="off" maxLength={80} inputMode={c.tipo === "texto" ? "text" : "decimal"} value={entrada} onChange={(e) => mudar(e.target.value)} />
                )}
              </Campo>
              {c.definicao ? <CaixaNaoSeAplica rotulo={c.rotulo} marcada={dispensada} onMudar={(sim) => mudar(sim ? NAO_SE_APLICA : "")} /> : null}
            </div>
          );
        })}
      </div>
      <p className="text-sm text-neutral-500">Nada é gravado ainda: depois de preencher os produtos, toque em Salvar na lista.</p>
      <div className="flex gap-2">
        <Botao variante={proximo ? "secundario" : "primario"} className="flex-1" onClick={() => { if (guardar()) onFechar(); }}>Pronto</Botao>
        {proximo ? <Botao type="submit" className="flex-1">Próximo</Botao> : null}
      </div>
    </form>
  );
}

function rotuloDoCampo(c: CampoEditavel): string {
  const unidade = c.tipo === "dinheiro" ? "R$" : c.definicao?.sufixo?.trim();
  return unidade ? `${c.rotulo} (${unidade})` : c.rotulo;
}
