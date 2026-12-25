import { digitoModulo11 } from "@borracharia/shared";

/** Gera XML de NF-e FICTÍCIA para os testes: empresas inventadas, CNPJs válidos só no dígito verificador. */

export const cnpjFicticio = (base12: string): string => {
  const d1 = digitoModulo11(base12);
  return `${base12}${d1}${digitoModulo11(`${base12}${d1}`)}`;
};
export const CNPJ_FORNECEDOR = cnpjFicticio("990000010001");
export const CNPJ_LOJA = cnpjFicticio("990000020001");

export const comDvGtin = (base: string): string => {
  const soma = [...base].reverse().reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 3 : 1), 0);
  return `${base}${(10 - (soma % 10)) % 10}`;
};

export interface ItemFicticio {
  cProd: string;
  xProd: string;
  uCom?: string;
  qCom?: string;
  vUnCom?: string;
  vProd: string;
  cEAN?: string;
  cEANTrib?: string;
  uTrib?: string;
  qTrib?: string;
  ncm?: string;
  cfop?: string;
  vFrete?: string;
  vDesc?: string;
  indTot?: string;
  vIPI?: string;
  vICMSST?: string;
}
export interface NotaFicticia {
  numero?: number;
  emitente?: string;
  emitenteNome?: string;
  destinatario?: string;
  modelo?: string;
  finNFe?: string;
  tpNF?: string;
  tpAmb?: string;
  cStat?: string;
  chave?: string;
  chaveProtocolo?: string;
  semProtocolo?: boolean;
  frete?: string;
  desconto?: string;
  total?: string;
  itens: ItemFicticio[];
  /** Texto colocado antes da raiz (ex.: DOCTYPE). */
  prologo?: string;
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tag = (nome: string, v: string | undefined): string => (v === undefined ? "" : `<${nome}>${esc(v)}</${nome}>`);
const cent = (v: string | undefined): number => Math.round(Number(v ?? 0) * 100);
const reais = (c: number): string => (c / 100).toFixed(2);

export function chaveFicticia(n: { numero: number; emitente: string; modelo: string }): string {
  const base = `352612${n.emitente}${n.modelo}001${String(n.numero).padStart(9, "0")}1${String(n.numero).padStart(8, "7")}`;
  return `${base}${digitoModulo11(base)}`;
}

export function nfeFicticia(n: NotaFicticia): string {
  const numero = n.numero ?? 4821;
  const emitente = n.emitente ?? CNPJ_FORNECEDOR;
  const modelo = n.modelo ?? "55";
  const chave = n.chave ?? chaveFicticia({ numero, emitente, modelo });
  const somar = (f: (i: ItemFicticio) => string | undefined): number => n.itens.reduce((s, i) => s + cent(f(i)), 0);
  const produtos = somar((i) => (i.indTot === "0" ? "0" : i.vProd));
  const frete = n.frete === undefined ? somar((i) => i.vFrete) : cent(n.frete);
  const desconto = n.desconto === undefined ? somar((i) => i.vDesc) : cent(n.desconto);
  const ipi = somar((i) => i.vIPI);
  const st = somar((i) => i.vICMSST);
  const total = n.total ?? reais(produtos + frete - desconto + ipi + st);

  const dets = n.itens.map((i, k) => {
    const q = i.qCom ?? "1.0000";
    return `<det nItem="${k + 1}"><prod>${tag("cProd", i.cProd)}${tag("cEAN", i.cEAN ?? "SEM GTIN")}${tag("xProd", i.xProd)}${tag("NCM", i.ncm ?? "40111000")}${tag("CFOP", i.cfop ?? "5102")}${tag("uCom", i.uCom ?? "UN")}${tag("qCom", q)}${tag("vUnCom", i.vUnCom ?? (Number(i.vProd) / Number(q)).toFixed(10))}${tag("vProd", i.vProd)}${tag("cEANTrib", i.cEANTrib ?? i.cEAN ?? "SEM GTIN")}${tag("uTrib", i.uTrib ?? i.uCom ?? "UN")}${tag("qTrib", i.qTrib ?? q)}${tag("vUnTrib", "1.00")}${tag("vFrete", i.vFrete)}${tag("vDesc", i.vDesc)}${tag("indTot", i.indTot ?? "1")}</prod><imposto><ICMS><ICMS10>${tag("orig", "0")}${tag("CST", "10")}${tag("vICMSST", i.vICMSST)}</ICMS10></ICMS>${i.vIPI ? `<IPI><IPITrib>${tag("CST", "50")}${tag("vIPI", i.vIPI)}</IPITrib></IPI>` : ""}</imposto></det>`;
  }).join("");

  const protocolo = n.semProtocolo ? "" : `<protNFe versao="4.00"><infProt><tpAmb>1</tpAmb>${tag("chNFe", n.chaveProtocolo ?? chave)}${tag("nProt", "135260000000001")}${tag("cStat", n.cStat ?? "100")}</infProt></protNFe>`;
  return `<?xml version="1.0" encoding="UTF-8"?>${n.prologo ?? ""}<nfeProc versao="4.00" xmlns="http://www.portalfiscal.inf.br/nfe"><NFe xmlns="http://www.portalfiscal.inf.br/nfe"><infNFe versao="4.00" Id="NFe${chave}"><ide><cUF>35</cUF><cNF>${String(numero).padStart(8, "7")}</cNF><natOp>Venda</natOp>${tag("mod", modelo)}<serie>1</serie><nNF>${numero}</nNF><dhEmi>2026-12-22T10:00:00-03:00</dhEmi>${tag("tpNF", n.tpNF ?? "1")}<tpEmis>1</tpEmis>${tag("tpAmb", n.tpAmb ?? "1")}${tag("finNFe", n.finNFe ?? "1")}</ide><emit>${tag("CNPJ", emitente)}${tag("xNome", n.emitenteNome ?? "Pneus Exemplo Distribuidora Ltda")}</emit><dest>${tag("CNPJ", n.destinatario ?? CNPJ_LOJA)}<xNome>Borracharia Exemplo Ltda</xNome></dest>${dets}<total><ICMSTot>${tag("vST", reais(st))}${tag("vProd", reais(produtos))}${tag("vFrete", reais(frete))}<vSeg>0.00</vSeg>${tag("vDesc", reais(desconto))}${tag("vIPI", reais(ipi))}<vOutro>0.00</vOutro>${tag("vNF", total)}</ICMSTot></total></infNFe><Signature xmlns="http://www.w3.org/2000/09/xmldsig#"><SignedInfo><Reference URI="#NFe${chave}"/></SignedInfo></Signature></NFe>${protocolo}</nfeProc>`;
}
