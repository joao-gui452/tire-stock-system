import { cnpjValido, formatarCnpj, normalizarCnpj } from "@borracharia/shared";
import { describe, expect, it } from "vitest";
import { chaveValida, gtinValido, lerNfe } from "./nfe.js";
import { chaveFicticia, cnpjFicticio, CNPJ_FORNECEDOR, CNPJ_LOJA, comDvGtin, nfeFicticia, type NotaFicticia } from "./teste-nfe.js";

const pneu = { cProd: "PN-1", xProd: "PNEU 175/70R13 82T", qCom: "4.0000", vProd: "800.00" };
const ler = (n: Partial<NotaFicticia> = {}, loja?: string) => lerNfe(nfeFicticia({ itens: [pneu], ...n }), loja);
const mensagem = (f: () => unknown): string => {
  try { f(); } catch (e) { return (e as { mensagem?: string }).mensagem ?? `erro inesperado: ${String(e)}`; }
  return "aceitou";
};

describe("CNPJ", () => {
  it("aceita o numérico e o alfanumérico, com ou sem pontuação", () => {
    expect(cnpjValido("11222333000181")).toBe(true);
    // Exemplo publicado pela Receita Federal para o CNPJ alfanumérico.
    expect(cnpjValido(normalizarCnpj("12.abc.345/01de-35"))).toBe(true);
    expect(formatarCnpj("12ABC34501DE35")).toBe("12.ABC.345/01DE-35");
  });
  it("recusa dígito errado, repetido e tamanho errado", () => {
    for (const c of ["11222333000182", "12ABC34501DE36", "00000000000000", "1122233300018", ""]) expect(cnpjValido(c)).toBe(false);
  });
});

describe("chave de acesso e GTIN", () => {
  it("confere o dígito, inclusive com CNPJ alfanumérico", () => {
    const chave = chaveFicticia({ numero: 1, emitente: "12ABC34501DE35", modelo: "55" });
    expect(chaveValida(chave)).toBe(true);
    expect(chaveValida(`${chave.slice(0, 43)}${(Number(chave[43]) + 1) % 10}`)).toBe(false);
    expect(ler({ emitente: "12ABC34501DE35" }).emitenteCnpj).toBe("12ABC34501DE35");
  });
  it("GTIN", () => {
    expect(gtinValido(comDvGtin("789000000001"))).toBe(true);
    expect(gtinValido("7890000000010")).toBe(comDvGtin("789000000001") === "7890000000010");
    for (const g of ["SEM GTIN", "123", "00000000000000", "7891234567890"]) expect(gtinValido(g)).toBe(false);
  });
});

describe("lerNfe", () => {
  it("lê cabeçalho e itens", () => {
    const n = ler();
    expect(n).toMatchObject({ numero: 4821, serie: 1, emitenteCnpj: CNPJ_FORNECEDOR, valorTotal: 80_000, destinatarioConferido: false, protocolo: "135260000000001" });
    expect(n.itens[0]).toMatchObject({ nItem: 1, codigoFornecedor: "PN-1", quantidade: 4, valorProduto: 80_000, ean: null, unidade: "UN" });
  });

  it("aceita BOM, CDATA e entidades normais do XML", () => {
    const xml = nfeFicticia({ itens: [{ ...pneu, xProd: "PNEU A & B <X>" }] });
    expect(lerNfe(`\uFEFF${xml}`, undefined).itens[0]?.descricao).toBe("PNEU A & B <X>");
    expect(lerNfe(xml.replace("PNEU A &amp; B &lt;X&gt;", "<![CDATA[PNEU C&D]]>"), undefined).itens[0]?.descricao).toBe("PNEU C&D");
  });

  it("recusa DOCTYPE: entidade externa (XXE), expansão de entidades e DTD vazia", () => {
    const xxe = '<!DOCTYPE nfeProc [<!ENTITY x SYSTEM "file:///etc/passwd">]>';
    const bomba = '<!DOCTYPE nfeProc [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;">]>';
    for (const prologo of [xxe, bomba, "<!DOCTYPE nfeProc>", '<!DOCTYPE nfeProc SYSTEM "http://exemplo.invalid/a.dtd">']) {
      expect(mensagem(() => ler({ prologo }))).toMatch(/DOCTYPE/);
    }
    // Entidade não declarada também não passa, e o conteúdo do arquivo nunca aparece no erro.
    const xml = nfeFicticia({ itens: [pneu] }).replace("PNEU 175/70R13 82T", "&segredo;");
    expect(mensagem(() => lerNfe(xml, undefined))).toMatch(/Não consegui ler/);
  });

  it("recusa arquivo quebrado, vazio, com caractere de controle, fundo demais ou de outro tipo", () => {
    const bom = nfeFicticia({ itens: [pneu] });
    for (const ruim of [bom.slice(0, -20), "não é xml", "", bom.replace("PNEU", "PN&#0;EU"), bom.replace("PNEU", "PN\u0000EU")]) {
      expect(mensagem(() => lerNfe(ruim, undefined))).toMatch(/Não consegui ler/);
    }
    const fundo = `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">${"<a>".repeat(50)}${"</a>".repeat(50)}</nfeProc>`;
    expect(mensagem(() => lerNfe(fundo, undefined))).toMatch(/Não consegui ler/);
    expect(mensagem(() => lerNfe("<html><body/></html>", undefined))).toMatch(/não é o XML de uma nota/);
    expect(mensagem(() => lerNfe('<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe"/>', undefined))).toMatch(/evento/);
  });

  it("recusa modelo, finalidade, ambiente e tipo errados", () => {
    expect(mensagem(() => ler({ modelo: "65" }))).toMatch(/modelo 55/);
    expect(mensagem(() => ler({ finNFe: "4" }))).toMatch(/devolução/);
    expect(mensagem(() => ler({ finNFe: "2" }))).toMatch(/complementar/);
    expect(mensagem(() => ler({ tpAmb: "2" }))).toMatch(/homologação/);
    expect(mensagem(() => ler({ tpNF: "0" }))).toMatch(/entrada do próprio emitente/);
  });

  it("aceita autorizada (100) e autorizada fora do prazo (150)", () => {
    expect(ler({ cStat: "150" })).toEqual(ler({ cStat: "100" }));
  });

  it.each(["110", "120", "205", "301", "302", "15", "1500", ""])("recusa protocolo com situação %j", (cStat) => {
    expect(mensagem(() => ler({ cStat }))).toMatch(/não é de nota autorizada/);
  });

  it("recusa sem protocolo, cancelada, denegada e protocolo de outra nota", () => {
    expect(mensagem(() => ler({ semProtocolo: true }))).toMatch(/protocolo/);
    expect(mensagem(() => ler({ cStat: "101" }))).toMatch(/cancelada/);
    expect(mensagem(() => ler({ cStat: "110" }))).toMatch(/situação 110/);
    expect(mensagem(() => ler({ chaveProtocolo: chaveFicticia({ numero: 9, emitente: CNPJ_FORNECEDOR, modelo: "55" }) }))).toMatch(/outra nota/);
    const soNota = nfeFicticia({ itens: [pneu] }).replace(/<nfeProc[^>]*>/, "").replace(/<protNFe.*$/, "");
    expect(mensagem(() => lerNfe(soNota, undefined))).toMatch(/protocolo/);
  });

  it("recusa chave com dígito errado ou que não combina com a nota", () => {
    const chave = chaveFicticia({ numero: 4821, emitente: CNPJ_FORNECEDOR, modelo: "55" });
    expect(mensagem(() => ler({ chave: `${chave.slice(0, 43)}${(Number(chave[43]) + 1) % 10}` }))).toMatch(/inválida/);
    expect(mensagem(() => ler({ chave: chaveFicticia({ numero: 5, emitente: CNPJ_FORNECEDOR, modelo: "55" }) }))).toMatch(/não combina/);
  });

  it("confere o CNPJ da loja quando configurado", () => {
    expect(ler({}, CNPJ_LOJA).destinatarioConferido).toBe(true);
    expect(mensagem(() => ler({ destinatario: cnpjFicticio("990000030001") }, CNPJ_LOJA))).toMatch(/outro CNPJ/);
  });

  it("corta por quantidade antes de montar a árvore", () => {
    // Nem chega a ler: o resto do arquivo está quebrado e mesmo assim a resposta é a do limite.
    expect(mensagem(() => lerNfe("<det>".repeat(991), undefined))).toMatch(/990 itens/);
    expect(mensagem(() => lerNfe("<x:det nItem='1'>".repeat(991), undefined))).toMatch(/990 itens/);
    const marcas = `<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">${"<a/>".repeat(500_000)}</nfeProc>`;
    const inicio = performance.now();
    expect(mensagem(() => lerNfe(marcas, undefined))).toMatch(/Não consegui ler/);
    expect(performance.now() - inicio).toBeLessThan(500);
    expect(ler({ itens: Array.from({ length: 990 }, () => pneu) }).itens).toHaveLength(990);
  });

  it("limita a quantidade de itens e recusa campos fora do padrão sem mostrar o valor", () => {
    expect(mensagem(() => ler({ itens: Array.from({ length: 991 }, () => pneu) }))).toMatch(/990 itens/);
    const m = mensagem(() => ler({ itens: [{ ...pneu, qCom: "1e9", vUnCom: "1.00" }] }));
    expect(m).toMatch(/fora do padrão \(0\.quantidade\)/);
    expect(m).not.toMatch(/1e9/);
    expect(mensagem(() => ler({ itens: [{ ...pneu, qCom: "-1.0000" }] }))).toMatch(/fora do padrão/);
  });

  it("rateia o frete que veio só no total e fecha o centavo; respeita o que veio no item", () => {
    const itens = [{ ...pneu, vProd: "100.00" }, { ...pneu, vProd: "100.00" }, { ...pneu, vProd: "100.00" }];
    const n = ler({ itens, frete: "10.00" });
    expect(n.itens.map((i) => i.valorFrete)).toEqual([334, 333, 333]);
    const porItem = ler({ itens: [{ ...pneu, vFrete: "7.00" }, pneu] });
    expect(porItem.itens.map((i) => i.valorFrete)).toEqual([700, 0]);
    expect(mensagem(() => ler({ itens: [{ ...pneu, vFrete: "7.00" }], frete: "5.00" }))).toMatch(/não fecham/);
  });

  it("separa IPI e ICMS-ST", () => {
    expect(ler({ itens: [{ ...pneu, vIPI: "12.34", vICMSST: "56.70" }] }).itens[0]).toMatchObject({ valorIpi: 1234, valorSt: 5670 });
  });
});
