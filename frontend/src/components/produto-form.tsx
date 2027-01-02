"use client";

import type { ReactNode } from "react";
import { Controller, useForm, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { UNIDADES, VEICULOS, motivoSchema, produtoInputSchema, type Categoria, type CategoriaAtributo, type Produto, type ProdutoInput, type ProdutoPatch } from "@borracharia/shared";
import { toast } from "sonner";
import { z } from "zod";
import { CaixaNaoSeAplica } from "@/components/caixa-nao-se-aplica";
import { SugestaoNome } from "@/components/sugestao-nome";
import { Botao, Campo, Carregando, Input, Selecao, Textarea } from "@/components/ui";
import { useCategorias } from "@/hooks/use-categorias";
import { camposDaCategoria, errosDosAtributos, marcasDaCategoria, montarAtributos, montarPatch, mudouAtributos, type CamposAtributos } from "@/lib/produto-atributos";
import { opcoesDeTexto } from "@/lib/selecao";
import { TEXTO_NAO_SE_APLICA } from "@/lib/tabela-planilha";

const numeroOuNulo = (v: unknown): number | null => (v === "" || v === null || v === undefined || Number.isNaN(v) ? null : Number(v));
/** O react-hook-form também chama isto com o valor inicial, que pode ser null. */
const textoOuNulo = (v: string | null): string | null => (v === null || v.trim() === "" ? null : v);

const NAO_INFORMADO = { valor: "", rotulo: "Não informado" } as const;

const formSchema = produtoInputSchema.and(z.object({ motivo: z.string().optional() }));
/** No formulário os atributos são texto; `montarAtributos` converte no envio. */
type Valores = Omit<ProdutoInput, "atributos"> & { atributos: CamposAtributos; motivo?: string | undefined };

type Props =
  /** Cadastro. `categoriaInicialId`: categoria da aba de onde o usuário veio. */
  | {
      inicial?: undefined;
      categoriaInicialId?: string | null;
      /** Campos já preenchidos (ex.: produto lido de uma nota fiscal). */
      rascunho?: Partial<ProdutoInput>;
      /** O custo vem de outro lugar (ex.: da nota): não mostra o campo. */
      semCusto?: boolean;
      rotuloSalvar?: string;
      onSalvar: (dados: ProdutoInput) => Promise<void>;
    }
  /** Edição: o motivo é obrigatório e só os campos alterados são enviados. */
  | { inicial: Produto; onSalvar: (patch: ProdutoPatch) => Promise<void> };

/** Espera as categorias: o select precisa das opções prontas para mostrar a categoria inicial. */
export function ProdutoForm(props: Props) {
  const { data: categorias, isError } = useCategorias();
  if (categorias) return <Formulario {...props} categorias={categorias} />;
  return isError ? <p className="text-red-600">Não foi possível carregar as categorias.</p> : <Carregando />;
}

function valoresIniciais(props: Props, categorias: readonly Categoria[]): Valores {
  if (props.inicial) {
    const { inicial } = props;
    const definicoes = categorias.find((c) => c.id === inicial.categoriaId)?.atributos ?? [];
    return { ...inicial, atributos: camposDaCategoria(definicoes, inicial.atributos), atributosNa: marcasDaCategoria(definicoes, inicial.atributosNa), motivo: "" };
  }
  const { rascunho } = props;
  const categoria = categorias.find((c) => c.ativa && (rascunho?.categoria ? c.nome === rascunho.categoria : c.id === props.categoriaInicialId));
  return {
    codigo: null, nome: "", veiculo: null, unidade: "un", fornecedorId: null, custo: null, precoTabela: null, estoqueMinimo: 0, ...rascunho,
    categoria: categoria?.nome ?? "", atributos: camposDaCategoria(categoria?.atributos ?? [], rascunho?.atributos ?? {}),
    atributosNa: marcasDaCategoria(categoria?.atributos ?? [], rascunho?.atributosNa ?? []), motivo: "",
  };
}

function Formulario(props: Props & { categorias: readonly Categoria[] }) {
  const { inicial, categorias } = props;
  const { register, control, handleSubmit, setError, clearErrors, setValue, getValues, watch, formState: { errors, isSubmitting } } = useForm<Valores>({
    resolver: zodResolver(formSchema) as never,
    defaultValues: valoresIniciais(props, categorias),
  });
  const acharCategoria = (nome: string) => categorias.find((c) => c.nome === nome);
  const categoriaEscolhida = watch("categoria");
  const categoriaAtual = acharCategoria(categoriaEscolhida);
  const definicoes = (categoriaAtual?.atributos ?? []).filter((a) => a.ativo);
  const marcadas = watch("atributosNa");
  // A categoria atual do produto continua na lista mesmo se foi ocultada.
  const opcoes = categorias.filter((c) => c.ativa || c.id === inicial?.categoriaId);

  /** Confere os atributos da categoria escolhida, marca os erros nos campos e diz se precisam ir no pedido. */
  function conferirAtributos(v: Pick<Valores, "categoria" | "atributos" | "atributosNa">) {
    const categoria = acharCategoria(v.categoria);
    if (!categoria) return { ok: true, atributos: {}, mudaram: false };
    const atributos = montarAtributos(categoria.atributos, v.atributos, v.atributosNa);
    const mudaram = !inicial || mudouAtributos(inicial, v, atributos, categoria.atributos);
    const erros = Object.entries(errosDosAtributos(categoria, atributos, mudaram, v.atributosNa));
    erros.forEach(([chave, message], i) => setError(`atributos.${chave}`, { message }, { shouldFocus: i === 0 }));
    return { ok: erros.length === 0, atributos, mudaram };
  }

  function trocarCategoria(nome: string) {
    const novas = acharCategoria(nome)?.atributos ?? [];
    setValue("atributos", camposDaCategoria(novas, getValues("atributos")));
    setValue("atributosNa", marcasDaCategoria(novas, getValues("atributosNa")));
  }

  /** O valor digitado fica guardado enquanto a caixa está marcada: desmarcar traz de volta. */
  function dispensar(chave: string, sim: boolean) {
    setValue("atributosNa", sim ? [...getValues("atributosNa"), chave] : getValues("atributosNa").filter((c) => c !== chave), { shouldDirty: true });
    clearErrors(`atributos.${chave}`);
  }

  async function enviar({ motivo, ...valores }: Valores) {
    const { ok, atributos, mudaram } = conferirAtributos(valores);
    const dados: ProdutoInput = { ...valores, atributos };
    if (!props.inicial) {
      if (ok) await props.onSalvar(dados);
      return;
    }
    const r = motivoSchema.safeParse(motivo);
    if (!r.success) setError("motivo", { message: r.error.issues[0]?.message ?? "Informe o motivo" });
    if (!r.success || !ok) return;
    const patch = montarPatch(props.inicial, dados, mudaram, r.data);
    if (patch) await props.onSalvar(patch);
    else toast.info("Nada foi alterado");
  }

  return (
    // Com erro nos campos fixos, mostra também os dos atributos: a pessoa corrige tudo de uma vez.
    <form onSubmit={handleSubmit(enviar, () => { conferirAtributos(getValues()); })} className="space-y-4">
      <Campo rotulo="Nome" erro={errors.nome ? "O nome deve ter de 2 a 120 caracteres" : undefined}><Input {...register("nome")} /></Campo>
      {categoriaAtual ? (
        <SugestaoNome
          categoria={categoriaAtual}
          campos={watch("atributos")}
          marcadas={marcadas}
          codigo={watch("codigo")}
          nomeAtual={watch("nome")}
          produtoId={inicial?.id}
          onUsar={(nome) => setValue("nome", nome, { shouldDirty: true, shouldValidate: true })}
        />
      ) : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 sm:col-span-1">
          <Campo rotulo="Categoria" erro={errors.categoria ? "Escolha a categoria" : undefined}>
            <Controller control={control} name="categoria" render={({ field }) => (
              <Selecao titulo="Categoria" opcoes={opcoesDeTexto(opcoes.map((c) => c.nome))} valor={field.value} onMudar={(nome) => { field.onChange(nome); trocarCategoria(nome); }} refCampo={field.ref} />
            )} />
          </Campo>
        </div>
        <Campo rotulo="Código" erro={errors.codigo?.message}><Input {...register("codigo", { setValueAs: textoOuNulo })} /></Campo>
        <Campo rotulo="Unidade" erro={errors.unidade?.message}>
          <Controller control={control} name="unidade" render={({ field }) => (
            <Selecao titulo="Unidade" opcoes={opcoesDeTexto(UNIDADES)} valor={field.value} onMudar={field.onChange} refCampo={field.ref} />
          )} />
        </Campo>
        <Campo rotulo="Veículo" erro={errors.veiculo?.message}>
          <Controller control={control} name="veiculo" render={({ field }) => (
            <Selecao titulo="Veículo" opcoes={[NAO_INFORMADO, ...opcoesDeTexto(VEICULOS)]} valor={field.value ?? ""} onMudar={(v) => field.onChange(textoOuNulo(v))} refCampo={field.ref} />
          )} />
        </Campo>
      </div>
      {definicoes.length > 0 ? (
        <Secao titulo={`Sobre ${categoriaEscolhida.toLocaleLowerCase("pt-BR")}`}>
          {definicoes.map((d) => {
            const dispensada = marcadas.includes(d.chave);
            return (
              <div key={d.chave}>
                <Campo rotulo={`${d.rotulo}${d.obrigatorio ? " *" : d.cobrar ? "" : " (opcional)"}`} erro={errors.atributos?.[d.chave]?.message}>
                  {dispensada ? <Input disabled value={TEXTO_NAO_SE_APLICA} /> : <CampoAtributo definicao={d} control={control} registro={register(`atributos.${d.chave}`)} />}
                </Campo>
                <CaixaNaoSeAplica rotulo={d.rotulo} marcada={dispensada} onMudar={(sim) => dispensar(d.chave, sim)} />
              </div>
            );
          })}
        </Secao>
      ) : null}
      <Secao titulo="Preço e estoque">
        {!props.inicial && props.semCusto ? null : <Campo rotulo="Custo (R$)" erro={errors.custo?.message}><Input type="number" inputMode="decimal" step="0.01" min="0" {...register("custo", { setValueAs: numeroOuNulo })} /></Campo>}
        <Campo rotulo="Preço (R$)" erro={errors.precoTabela?.message}><Input type="number" inputMode="decimal" step="0.01" min="0" {...register("precoTabela", { setValueAs: numeroOuNulo })} /></Campo>
        <Campo rotulo="Estoque mínimo" erro={errors.estoqueMinimo?.message}><Input type="number" inputMode="numeric" min="0" step="1" {...register("estoqueMinimo", { valueAsNumber: true })} /></Campo>
      </Secao>
      {definicoes.some((d) => d.obrigatorio) ? <p className="text-xs text-neutral-500">* Preenchimento obrigatório.</p> : null}
      {inicial ? (
        <Campo rotulo="Motivo da alteração" erro={errors.motivo?.message} dica="Fica registrado na auditoria. Ex.: reajuste do fornecedor.">
          <Textarea {...register("motivo")} />
        </Campo>
      ) : null}
      <Botao type="submit" className="w-full md:w-auto md:min-w-48" disabled={isSubmitting}>{isSubmitting ? "Salvando…" : (!props.inicial && props.rotuloSalvar) || "Salvar"}</Botao>
    </form>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset className="border-t border-neutral-200 pt-3">
      <legend className="float-left mb-2 w-full text-sm font-semibold text-neutral-900">{titulo}</legend>
      <div className="clear-both grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>
    </fieldset>
  );
}

function CampoAtributo({ definicao: d, control, registro }: { definicao: CategoriaAtributo; control: Control<Valores>; registro: ReturnType<ReturnType<typeof useForm<Valores>>["register"]> }) {
  if (d.tipo === "lista") {
    return (
      <Controller control={control} name={`atributos.${d.chave}`} render={({ field }) => (
        <Selecao titulo={d.rotulo} opcoes={[NAO_INFORMADO, ...opcoesDeTexto(d.opcoes ?? [])]} valor={field.value ?? ""} onMudar={field.onChange} refCampo={field.ref} />
      )} />
    );
  }
  const unidade = d.sufixo?.trim();
  return (
    <span className="relative block">
      {/* type="text": um type="number" devolveria "" para "60A" e o erro passaria em silêncio. */}
      <Input autoComplete="off" inputMode={d.tipo === "numero" ? "decimal" : "text"} maxLength={80} className={unidade ? "pr-14" : undefined} {...registro} />
      {unidade ? <span className="pointer-events-none absolute right-3 top-1/2 max-w-10 -translate-y-1/2 truncate text-sm text-neutral-500">{unidade}</span> : null}
    </span>
  );
}
