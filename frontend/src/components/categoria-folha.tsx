"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { TIPOS_ATRIBUTO, type Categoria, type TipoAtributo } from "@borracharia/shared";
import { Botao, Campo, Folha, Input, Select, Textarea } from "@/components/ui";
import { useAtualizarCategoria, useCriarCategoria } from "@/hooks/use-categorias";
import { mensagemDeErro } from "@/lib/api-client";
import { formDaCategoria, montarCriacao, montarEdicao, novaColuna, type ColunaForm, type ErrosForm } from "@/lib/categorias";
import { cn } from "@/lib/utils";

const ROTULO_TIPO: Record<TipoAtributo, string> = { texto: "Texto", numero: "Número", lista: "Lista de opções" };
/** Limite de colunas por pedido (o mesmo do schema da API). */
const MAX_COLUNAS = 30;

/** Popup de criar (sem `categorias`) ou editar categoria. Numa aba com várias, escolhe qual editar. */
export function CategoriaFolha({ aberta, categorias, grupos, onFechar, onSalva }: {
  aberta: boolean;
  categorias: readonly Categoria[] | null;
  grupos: readonly string[];
  onFechar: () => void;
  onSalva: (c: Categoria) => void;
}) {
  const [escolhidaId, setEscolhidaId] = useState<string | null>(null);
  const escolhida = categorias?.find((c) => c.id === escolhidaId) ?? categorias?.[0] ?? null;
  return (
    <Folha aberta={aberta} titulo={categorias ? "Editar categoria" : "Nova categoria"} onFechar={onFechar}>
      {categorias && categorias.length > 1 ? (
        <div className="mb-4">
          <Campo rotulo="Qual categoria?">
            <Select value={escolhida?.id} onChange={(e) => setEscolhidaId(e.target.value)}>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </Select>
          </Campo>
        </div>
      ) : null}
      <Formulario key={escolhida?.id ?? "nova"} categoria={escolhida} grupos={grupos} onSalva={onSalva} />
    </Folha>
  );
}

function Formulario({ categoria, grupos, onSalva }: { categoria: Categoria | null; grupos: readonly string[]; onSalva: (c: Categoria) => void }) {
  // Fotografia de quando abriu: uma recarga em segundo plano não muda a base da comparação.
  const [original] = useState(categoria);
  const [form, setForm] = useState(() => formDaCategoria(categoria));
  const [erros, setErros] = useState<ErrosForm>({});
  const criar = useCriarCategoria();
  const atualizar = useAtualizarCategoria();
  const proximoId = useRef(1);
  const idGrupos = useId();
  const salvando = criar.isPending || atualizar.isPending;

  const mudaColuna = (id: string, parcial: Partial<ColunaForm>) =>
    setForm((f) => ({ ...f, colunas: f.colunas.map((c) => (c.id === id ? { ...c, ...parcial } : c)) }));

  async function salvar() {
    try {
      if (original) {
        const r = montarEdicao(original, form);
        if (!r.ok) { setErros(r.erros); return; }
        setErros({});
        const salva = await atualizar.mutateAsync({ id: original.id, patch: r.dados });
        toast.success("Categoria atualizada");
        onSalva(salva);
      } else {
        const r = montarCriacao(form);
        if (!r.ok) { setErros(r.erros); return; }
        setErros({});
        const salva = await criar.mutateAsync(r.dados);
        toast.success("Categoria criada");
        onSalva(salva);
      }
    } catch (e) {
      toast.error(mensagemDeErro(e));
    }
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // a Folha é um portal: sem isto o submit subiria para um form de fora
    if (!salvando) void salvar();
  }

  return (
    <form onSubmit={enviar} className="space-y-4 pb-4" noValidate>
      <Campo rotulo="Nome da categoria" erro={erros.nome}>
        <Input autoComplete="off" maxLength={60} placeholder="Ex.: Filtro" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
      </Campo>
      <Campo rotulo="Grupo (opcional)" erro={erros.grupo} dica="Categorias com o mesmo grupo ficam juntas na mesma aba.">
        <Input autoComplete="off" maxLength={60} list={idGrupos} placeholder="Ex.: Pneus" value={form.grupo} onChange={(e) => setForm({ ...form, grupo: e.target.value })} />
      </Campo>
      <datalist id={idGrupos}>{grupos.map((g) => <option key={g} value={g} />)}</datalist>

      <fieldset className="space-y-3">
        <legend className="mb-1 text-base font-bold">Colunas</legend>
        <p className="text-xs text-neutral-500">O que muda de um produto para outro nesta categoria. Produto, estoque e preço já aparecem sempre.</p>
        {form.colunas.map((c, i) => (
          <EditorColuna
            key={c.id}
            coluna={c}
            numero={i + 1}
            erros={erros}
            onMudar={(p) => mudaColuna(c.id, p)}
            onRemover={() => setForm((f) => ({ ...f, colunas: f.colunas.filter((x) => x.id !== c.id) }))}
          />
        ))}
        <Botao variante="secundario" className="w-full" disabled={form.colunas.length >= MAX_COLUNAS} onClick={() => {
          const id = `nova-${proximoId.current++}`;
          setForm((f) => ({ ...f, colunas: [...f.colunas, novaColuna(id)] }));
        }}>
          <Plus className="size-5" /> Adicionar coluna
        </Botao>
      </fieldset>

      <Campo rotulo="Motivo" erro={erros.motivo} dica="Fica registrado na auditoria.">
        <Textarea rows={2} placeholder={original ? "Ex.: faltava a coluna de garantia" : "Ex.: começamos a vender filtros"} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} />
      </Campo>
      {Object.keys(erros).length > 0 ? <p role="alert" className="text-sm font-medium text-red-600">{erros.geral ?? "Confira os campos em vermelho."}</p> : null}
      <Botao type="submit" className="w-full" disabled={salvando}>{salvando ? "Salvando…" : original ? "Salvar alterações" : "Criar categoria"}</Botao>
    </form>
  );
}

function EditorColuna({ coluna: c, numero, erros, onMudar, onRemover }: {
  coluna: ColunaForm;
  numero: number;
  erros: ErrosForm;
  onMudar: (p: Partial<ColunaForm>) => void;
  onRemover: () => void;
}) {
  const existente = c.chave !== null;
  const acao = "flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-semibold active:bg-neutral-200";
  return (
    <div role="group" aria-label={`Coluna ${c.rotulo || numero}`} className={cn("space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3", !c.ativo && "border-dashed opacity-70")}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-neutral-600">Coluna {numero}{existente ? ` · ${ROTULO_TIPO[c.tipo]}` : ""}{c.ativo ? "" : " · oculta"}</span>
        {existente ? (
          <button type="button" className={cn(acao, "text-neutral-700")} onClick={() => onMudar({ ativo: !c.ativo })}>
            {c.ativo ? <><EyeOff className="size-4" /> Ocultar</> : <><Eye className="size-4" /> Mostrar</>}
          </button>
        ) : (
          <button type="button" className={cn(acao, "text-red-700")} onClick={onRemover}><Trash2 className="size-4" /> Remover</button>
        )}
      </div>
      <Campo rotulo="Nome da coluna" erro={erros[`${c.id}.rotulo`]}>
        <Input autoComplete="off" maxLength={40} placeholder="Ex.: Amperagem" value={c.rotulo} onChange={(e) => onMudar({ rotulo: e.target.value })} />
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        {existente ? null : (
          <Campo rotulo="Tipo">
            <Select value={c.tipo} onChange={(e) => onMudar({ tipo: TIPOS_ATRIBUTO.find((t) => t === e.target.value) ?? "texto" })}>
              {TIPOS_ATRIBUTO.map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
            </Select>
          </Campo>
        )}
        {c.tipo === "lista" ? null : (
          <Campo rotulo="Unidade (opcional)" erro={erros[`${c.id}.sufixo`]}>
            <Input autoComplete="off" maxLength={11} placeholder="Ex.: A, mm, %" value={c.unidade} onChange={(e) => onMudar({ unidade: e.target.value })} />
          </Campo>
        )}
      </div>
      {c.tipo === "lista" ? (
        <Campo rotulo="Opções" erro={erros[`${c.id}.opcoes`]} dica="Uma por linha.">
          <Textarea rows={3} placeholder={"Carro\nMoto"} value={c.opcoes} onChange={(e) => onMudar({ opcoes: e.target.value })} />
        </Campo>
      ) : null}
      <fieldset>
        <legend className="sr-only">Quando faltar</legend>
        <div className="grid grid-cols-2 gap-2">
          {([[true, "Cobrar no cadastro"], [false, "Opcional"]] as const).map(([cobrar, rotulo]) => (
            <label key={rotulo} className={cn("flex min-h-11 cursor-pointer items-center justify-center rounded-xl border px-2 text-center text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-marca",
              c.cobrar === cobrar ? "border-marca bg-marca-claro text-marca-escuro" : "border-neutral-300 bg-white text-neutral-700")}>
              <input type="radio" name={`${c.id}-cobrar`} className="sr-only" checked={c.cobrar === cobrar} onChange={() => onMudar(cobrar ? { cobrar } : { cobrar, obrigatorio: false })} />
              {rotulo}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-neutral-500">{c.cobrar ? "Sem preencher, o produto fica em Cadastros incompletos." : "Aparece no cadastro e na tabela, mas não conta como falta."}</p>
      </fieldset>
      {c.cobrar ? (
        <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-medium">
          <input type="checkbox" className="h-5 w-5 accent-marca" checked={c.obrigatorio} onChange={(e) => onMudar({ obrigatorio: e.target.checked })} />
          Não salvar o produto sem preencher
        </label>
      ) : null}
    </div>
  );
}
