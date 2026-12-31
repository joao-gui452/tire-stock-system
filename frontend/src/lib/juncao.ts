import { CONTAGEM_MAX, desfazerJuncaoSchema, FATOR_JUNCAO_MAX, juntarProdutosSchema, motivoSchema, type DesfazerJuncao, type JuntarProdutos, type Produto } from "@borracharia/shared";
import { lerNumero } from "./edicao-produtos";
import { formatarMoeda } from "./numeros";

/** Regras puras da tela de juntar cadastros repetidos: ler o que foi preenchido e dizer o que vai acontecer. */

export type ProdutoDaJuncao = Pick<Produto, "id" | "nome" | "saldo" | "precoTabela" | "custo">;
export const FATORES = ["1", "12", "24", "outro"] as const;

export interface FormJuncao {
  fator: (typeof FATORES)[number];
  outroFator: string;
  contada: string;
  preco: "fica" | "sai" | "outro";
  outroPreco: string;
  motivo: string;
}
export const FORM_JUNCAO: FormJuncao = { fator: "1", outroFator: "", contada: "", preco: "fica", outroPreco: "", motivo: "" };
export type ErrosJuncao = Partial<Record<"fator" | "contada" | "preco" | "motivo", string>>;

export const unidades = (n: number): string => `${n.toLocaleString("pt-BR")} ${Math.abs(n) === 1 ? "unidade" : "unidades"}`;

const inteiro = (texto: string, min: number, max: number): number | null => {
  const n = lerNumero(texto);
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : null;
};

export const lerFatorJuncao = (f: Pick<FormJuncao, "fator" | "outroFator">): number | null => inteiro(f.fator === "outro" ? f.outroFator : f.fator, 1, FATOR_JUNCAO_MAX);

/** Preço do que sai convertido para a unidade do que fica (a caixa de R$ 240 com 12 vira R$ 20). */
export const precoConvertido = (preco: number | null, fator: number): number | null => (preco === null ? null : Math.round((preco / fator) * 100) / 100);

const erroDaContagem = (texto: string): string => (texto.trim() === "" ? "Conte na prateleira e escreva a quantidade" : `Use um número inteiro, de 0 a ${CONTAGEM_MAX.toLocaleString("pt-BR")}`);
const erroDoMotivo = (motivo: string): string | undefined => {
  const r = motivoSchema.safeParse(motivo);
  return r.success ? undefined : motivo.trim() === "" ? "Informe o motivo" : r.error.issues[0]?.message ?? "Motivo inválido";
};

/** `visto`: estoque que estava na tela quando a pessoa digitou a contagem. */
export function montarJuncao(form: FormJuncao, fica: ProdutoDaJuncao, sai: ProdutoDaJuncao, visto: JuntarProdutos["estoqueVisto"]): { pedido: JuntarProdutos } | { erros: ErrosJuncao } {
  const erros: ErrosJuncao = {};
  const fator = lerFatorJuncao(form);
  if (fator === null) erros.fator = `Use um número inteiro, de 1 a ${FATOR_JUNCAO_MAX.toLocaleString("pt-BR")}`;
  const contada = inteiro(form.contada, 0, CONTAGEM_MAX);
  if (contada === null) erros.contada = erroDaContagem(form.contada);
  const digitado = lerNumero(form.outroPreco);
  const preco = form.preco === "fica" ? undefined : form.preco === "sai" ? precoConvertido(sai.precoTabela, fator ?? 1) ?? undefined : digitado ?? NaN;
  if (preco !== undefined && !juntarProdutosSchema.shape.precoTabela.safeParse(preco).success) erros.preco = "Digite um valor, como 1.234,56";
  const motivo = erroDoMotivo(form.motivo);
  if (motivo) erros.motivo = motivo;
  if (fator === null || contada === null || Object.keys(erros).length > 0) return { erros };
  return { pedido: { saiId: sai.id, fator, quantidadeContada: contada, estoqueVisto: visto, ...(preco === undefined || preco === fica.precoTabela ? {} : { precoTabela: preco }), motivo: form.motivo.trim() } };
}

const mudancaDeEstoque = (nome: string, de: number, para: number): string => (de === para ? `O estoque de "${nome}" continua ${para}.` : `O estoque de "${nome}" vai de ${de} para ${para}.`);
const reais = (v: number | null): string => (v === null ? "sem preço" : formatarMoeda(v));

/** O que vai acontecer, frase por frase, para a pessoa conferir antes de confirmar. */
export function descreverJuncao(p: JuntarProdutos, fica: ProdutoDaJuncao, sai: ProdutoDaJuncao): string[] {
  return [
    `"${fica.nome}" fica.`,
    `"${sai.nome}" sai de uso: não aparece mais na venda, na entrada nem nos cadastros incompletos.`,
    mudancaDeEstoque(sai.nome, p.estoqueVisto.sai, 0),
    `${mudancaDeEstoque(fica.nome, p.estoqueVisto.fica, p.quantidadeContada)} É a quantidade que você contou.`,
    `As vendas antigas de "${sai.nome}" passam a contar em "${fica.nome}"${p.fator === 1 ? "" : `, e cada uma vale ${unidades(p.fator)}`}. Faturamento e lucro não mudam.`,
    p.precoTabela === undefined ? `O preço de "${fica.nome}" continua ${reais(fica.precoTabela)}.` : `O preço de "${fica.nome}" vai de ${reais(fica.precoTabela)} para ${reais(p.precoTabela)}.`,
    `O custo de "${fica.nome}" continua ${fica.custo === null ? "sem valor" : formatarMoeda(fica.custo)}.`,
    `Nada é apagado. Dá para desfazer na página de "${sai.nome}".`,
  ];
}

export interface FormDesfazer { fica: string; sai: string; motivo: string }
export type ErrosDesfazer = Partial<Record<keyof FormDesfazer, string>>;

export function montarDesfazer(form: FormDesfazer, estoqueVisto: number): { pedido: DesfazerJuncao } | { erros: ErrosDesfazer } {
  const [fica, sai] = [inteiro(form.fica, 0, CONTAGEM_MAX), inteiro(form.sai, 0, CONTAGEM_MAX)];
  const motivo = erroDoMotivo(form.motivo);
  const erros: ErrosDesfazer = { ...(fica === null ? { fica: erroDaContagem(form.fica) } : {}), ...(sai === null ? { sai: erroDaContagem(form.sai) } : {}), ...(motivo ? { motivo } : {}) };
  if (Object.keys(erros).length > 0) return { erros };
  return { pedido: desfazerJuncaoSchema.parse({ contada: { fica, sai }, estoqueVisto, motivo: form.motivo }) };
}
