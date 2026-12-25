import { cnpjValido, digitoModulo11, formatarCnpj, NFE_MAX_ITENS } from "@borracharia/shared";
import { z } from "zod";
import { ErroRegraNegocio } from "../lib/erros.js";
import { completarParcela } from "./calculo.js";
import { filho, filhos, lerXml, passaDoLimite, valor, type Elemento } from "./xml.js";

export const NAMESPACE_NFE = "http://www.portalfiscal.inf.br/nfe";
/** 6 dígitos + 12 posições do CNPJ (dígito ou letra, NT Conjunta 2025.001) + 26 dígitos. */
const CHAVE_RE = /^[0-9]{6}[0-9A-Z]{12}[0-9]{26}$/;
/** Teto de valor da nota (100 milhões): bem acima do real e seguro para contas em centavos. */
const VALOR_MAXIMO = 10_000_000_000;

/** Remessa em bonificação, doação ou brinde, e amostra grátis. */
const CFOP_BRINDE = new Set(["5910", "6910", "5911", "6911"]);

export const chaveValida = (chave: string): boolean => CHAVE_RE.test(chave) && digitoModulo11(chave.slice(0, 43)) === Number(chave[43]);

// ─── Estrutura esperada (o XML vira texto; aqui cada campo ganha tipo e limite) ─────────────
const texto = (max: number) => z.string().min(1).max(max);
/** "1234.56" em centavos, sem passar por ponto flutuante. Ausente = 0. */
const centavos = z
  .string()
  .regex(/^\d{1,13}(\.\d{1,2})?$/)
  .default("0")
  .transform((s) => {
    const [i = "0", d = ""] = s.split(".");
    return Number(i) * 100 + Number(d.padEnd(2, "0"));
  })
  .pipe(z.number().int().max(VALOR_MAXIMO));
const quantidade = z.string().regex(/^\d{1,11}(\.\d{1,4})?$/).transform(Number).pipe(z.number().positive());
const inteiro = (max: number) => z.string().regex(/^\d{1,9}$/).transform(Number).pipe(z.number().max(max));
const gtin = z.string().optional().transform((s) => (s && gtinValido(s) ? s : null));

const itemSchema = z.object({
  nItem: inteiro(NFE_MAX_ITENS).pipe(z.number().min(1)),
  codigoFornecedor: texto(60),
  ean: gtin,
  eanTributavel: gtin,
  descricao: texto(120),
  ncm: z.string().regex(/^\d{2,8}$/),
  cfop: z.string().regex(/^\d{4}$/),
  unidade: texto(6),
  unidadeTributavel: texto(6),
  quantidade,
  quantidadeTributavel: quantidade,
  /** Até 10 casas: fica em texto, é só para mostrar (o custo sai do valor total do item). */
  valorUnitario: z.string().regex(/^\d{1,11}(\.\d{1,10})?$/),
  valorProduto: centavos,
  valorDesconto: centavos,
  valorFrete: centavos,
  valorSeguro: centavos,
  valorOutras: centavos,
  valorIpi: centavos,
  valorSt: centavos,
  compoeTotal: z.enum(["0", "1"]).default("1").transform((v) => v === "1"),
});
export type ItemLido = z.output<typeof itemSchema>;

const totaisSchema = z.object({
  valorTotal: centavos, valorDesconto: centavos, valorFrete: centavos, valorSeguro: centavos,
  valorOutras: centavos, valorIpi: centavos, valorSt: centavos,
});

const notaSchema = z.object({
  numero: inteiro(999_999_999).pipe(z.number().min(1)),
  serie: inteiro(999),
  emitidaEm: z.string().datetime({ offset: true }),
  protocolo: texto(20),
  emitenteCnpj: z.string(),
  emitenteNome: texto(120),
  destinatarioDocumento: texto(20).optional(),
  destinatarioNome: texto(120).optional(),
});
export type NotaLida = z.output<typeof notaSchema> & {
  chave: string;
  valorTotal: number;
  destinatarioConferido: boolean;
  itens: ItemLido[];
};

/** Dígito verificador do GTIN (8, 12, 13 ou 14 dígitos). "SEM GTIN" e códigos inventados não passam. */
export function gtinValido(s: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(s) || /^0+$/.test(s)) return false;
  const digitos = [...s].map(Number);
  const dv = digitos.pop();
  const soma = digitos.reverse().reduce((t, d, i) => t + d * (i % 2 === 0 ? 3 : 1), 0);
  return dv === (10 - (soma % 10)) % 10;
}

export const ehBrinde = (i: Pick<ItemLido, "cfop">): boolean => CFOP_BRINDE.has(i.cfop);

const recusar = (mensagem: string): never => { throw new ErroRegraNegocio(mensagem); };

/** Explica o arquivo errado mais comum em vez de só dizer "inválido". */
function conferirRaiz(raiz: Elemento): Elemento {
  if (raiz.nome === "nfeProc") return raiz;
  if (raiz.nome === "NFe") return recusar("Este XML não tem o protocolo de autorização da SEFAZ. Peça ao fornecedor o XML da nota já autorizada.");
  if (/evento/i.test(raiz.nome)) return recusar("Este arquivo é de um evento da nota (cancelamento ou carta de correção), não a nota em si.");
  return recusar("Este arquivo não é o XML completo de uma nota fiscal (NF-e).");
}

/** 100 = autorizada; 150 = autorizada fora do prazo de envio (NT 2025.001 e 2026.002). As duas valem como nota. */
const SITUACOES_AUTORIZADAS = ["100", "150"];

function conferirProtocolo(proc: Elemento, chave: string): string {
  const prot = filho(filho(proc, "protNFe"), "infProt");
  if (!prot) return recusar("Este XML não tem o protocolo de autorização da SEFAZ. Peça ao fornecedor o XML da nota já autorizada.");
  const situacao = valor(prot, "cStat");
  if (["101", "135", "151", "155"].includes(situacao ?? "")) return recusar("Esta nota consta como cancelada no arquivo. Peça a nota substituta ao fornecedor.");
  if (!SITUACOES_AUTORIZADAS.includes(situacao ?? "")) return recusar(`O protocolo do arquivo não é de nota autorizada (situação ${/^\d{1,4}$/.test(situacao ?? "") ? situacao : "desconhecida"}).`);
  if (valor(prot, "chNFe") !== chave) return recusar("O protocolo deste arquivo é de outra nota. Peça o XML original ao fornecedor.");
  return valor(prot, "nProt") ?? "";
}

/** A chave repete dados da nota: se não baterem, o arquivo foi alterado. */
function conferirChave(chave: string, ide: Elemento | undefined, emitenteCnpj: string): void {
  if (!chaveValida(chave)) recusar("A chave de acesso da nota é inválida. Peça o XML original ao fornecedor.");
  const v = (nome: string, tamanho: number): string => (valor(ide, nome) ?? "").padStart(tamanho, "0");
  const emissao = valor(ide, "dhEmi") ?? "";
  const esperada = [v("cUF", 2), emissao.slice(2, 4), emissao.slice(5, 7), emitenteCnpj, v("mod", 2), v("serie", 3), v("nNF", 9), v("tpEmis", 1), v("cNF", 8)].join("");
  if (chave.slice(0, 43) !== esperada) recusar("A chave de acesso não combina com os dados da nota. Peça o XML original ao fornecedor.");
}

/** Soma o ICMS-ST cobrado na nota (com o fundo de pobreza). O ST retido antes não entra: já está no preço. */
function icmsSt(imposto: Elemento | undefined): string {
  const grupo = filho(imposto, "ICMS")?.filhos[0];
  return somarTextos(valor(grupo, "vICMSST"), valor(grupo, "vFCPST"));
}

function somarTextos(...valores: Array<string | undefined>): string {
  const total = valores.reduce((s, v) => s + centavos.parse(v), 0);
  return (total / 100).toFixed(2);
}

function lerItem(det: Elemento): Record<keyof ItemLido, string | undefined> {
  const prod = filho(det, "prod");
  const imposto = filho(det, "imposto");
  return {
    nItem: det.atributos.nItem,
    codigoFornecedor: valor(prod, "cProd"),
    ean: valor(prod, "cEAN"),
    eanTributavel: valor(prod, "cEANTrib"),
    descricao: valor(prod, "xProd")?.replace(/\s+/g, " "),
    ncm: valor(prod, "NCM"),
    cfop: valor(prod, "CFOP"),
    unidade: valor(prod, "uCom")?.toUpperCase(),
    unidadeTributavel: valor(prod, "uTrib")?.toUpperCase(),
    quantidade: valor(prod, "qCom"),
    quantidadeTributavel: valor(prod, "qTrib"),
    valorUnitario: valor(prod, "vUnCom"),
    valorProduto: valor(prod, "vProd"),
    valorDesconto: valor(prod, "vDesc"),
    valorFrete: valor(prod, "vFrete"),
    valorSeguro: valor(prod, "vSeg"),
    valorOutras: valor(prod, "vOutro"),
    valorIpi: valor(filho(filho(imposto, "IPI"), "IPITrib"), "vIPI"),
    valorSt: icmsSt(imposto),
    compoeTotal: valor(prod, "indTot"),
  };
}

const PARCELAS = ["valorDesconto", "valorFrete", "valorSeguro", "valorOutras", "valorIpi", "valorSt"] as const;

/** Distribui nos itens o que veio só no total, de modo que cada parcela feche com o total da nota. */
function distribuirParcelas(itens: ItemLido[], totais: z.output<typeof totaisSchema>): ItemLido[] {
  const pesos = itens.map((i) => (i.compoeTotal ? i.valorProduto : 0));
  const saida = itens.map((i) => ({ ...i }));
  for (const p of PARCELAS) {
    const partes = completarParcela(totais[p], itens.map((i) => i[p]), pesos);
    if (!partes) return recusar("Os valores dos itens não fecham com o total da nota. Peça o XML original ao fornecedor.");
    saida.forEach((item, i) => { item[p] = partes[i] ?? 0; });
  }
  return saida;
}

/**
 * Lê e confere o XML de uma NF-e de compra. NÃO consulta a SEFAZ nem valida a assinatura digital: confere a
 * estrutura, a chave de acesso e o protocolo que está dentro do arquivo.
 */
export function lerNfe(xml: string, lojaCnpj: string | undefined): NotaLida {
  if (passaDoLimite(xml, /<(?:[\w.-]+:)?det[\s>]/, NFE_MAX_ITENS)) recusar(`Esta nota passa do limite de ${NFE_MAX_ITENS} itens.`);
  const proc = conferirRaiz(lerXml(xml, NAMESPACE_NFE));
  const inf = filho(filho(proc, "NFe"), "infNFe");
  const ide = filho(inf, "ide");
  const emit = filho(inf, "emit");
  const dest = filho(inf, "dest");
  if (!inf || !ide || !emit) return recusar("Este arquivo não é o XML completo de uma nota fiscal (NF-e).");

  if (valor(ide, "mod") !== "55") recusar("Só dá para importar NF-e (modelo 55). Cupom ou nota de consumidor (NFC-e) não serve para entrada de compra.");
  if (valor(ide, "tpAmb") !== "1") recusar("Esta nota é de teste (ambiente de homologação), sem valor fiscal.");
  const finalidade = valor(ide, "finNFe");
  if (finalidade === "4") recusar("Esta é uma nota de devolução. A entrada por nota só aceita nota de compra normal.");
  if (finalidade !== "1") recusar("Esta é uma nota complementar ou de ajuste. A entrada por nota só aceita nota de compra normal.");
  if (valor(ide, "tpNF") !== "1") recusar("Esta é uma nota de entrada do próprio emitente, não uma venda para a loja.");

  const emitenteCnpj = valor(emit, "CNPJ") ?? "";
  if (!cnpjValido(emitenteCnpj)) recusar("O CNPJ do emitente está ausente ou é inválido.");
  const chave = (inf.atributos.Id ?? "").replace(/^NFe/, "");
  conferirChave(chave, ide, emitenteCnpj);
  const protocolo = conferirProtocolo(proc, chave);

  const destinatarioDocumento = valor(dest, "CNPJ") ?? valor(dest, "CPF") ?? valor(dest, "idEstrangeiro");
  if (lojaCnpj && destinatarioDocumento !== lojaCnpj) {
    recusar(`Esta nota foi emitida para outro CNPJ, não para o da loja (${formatarCnpj(lojaCnpj)}).`);
  }

  const dets = filhos(inf, "det");
  if (dets.length === 0) recusar("Esta nota não tem itens.");

  const t = filho(filho(inf, "total"), "ICMSTot");
  let lido;
  try {
    lido = {
      nota: notaSchema.parse({
        numero: valor(ide, "nNF"), serie: valor(ide, "serie"), emitidaEm: valor(ide, "dhEmi"), protocolo, emitenteCnpj,
        emitenteNome: valor(emit, "xNome"),
        destinatarioDocumento, destinatarioNome: valor(dest, "xNome"),
      }),
      totais: totaisSchema.parse({
        valorTotal: valor(t, "vNF"), valorDesconto: valor(t, "vDesc"), valorFrete: valor(t, "vFrete"), valorSeguro: valor(t, "vSeg"),
        valorOutras: valor(t, "vOutro"), valorIpi: valor(t, "vIPI"), valorSt: somarTextos(valor(t, "vST"), valor(t, "vFCPST")),
      }),
      itens: z.array(itemSchema).parse(dets.map(lerItem)),
    };
  } catch (e) {
    if (!(e instanceof z.ZodError)) throw e;
    // Só o caminho do campo: nenhum valor da nota vai para a mensagem.
    const campo = e.issues[0]?.path.join(".") ?? "";
    return recusar(`A nota tem um campo fora do padrão${campo ? ` (${campo})` : ""}. Peça o XML original ao fornecedor.`);
  }
  if (new Set(lido.itens.map((i) => i.nItem)).size !== lido.itens.length) recusar("A nota tem itens com número repetido. Peça o XML original ao fornecedor.");

  return {
    ...lido.nota,
    chave,
    valorTotal: lido.totais.valorTotal,
    destinatarioConferido: lojaCnpj !== undefined,
    itens: distribuirParcelas(lido.itens, lido.totais),
  };
}
