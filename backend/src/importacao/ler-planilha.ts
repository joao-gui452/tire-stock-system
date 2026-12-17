import ExcelJS from "exceljs";
import type { Celula, EstoqueBruto, MovimentoBruto, PlanilhaBruta, ProdutoBruto } from "./tipos.js";

const ABA_BASE = "Base de dados";
const ABA_MOVIMENTOS = "E;S Controle";
const ABA_ESTOQUE = "Estoque";
const CABECALHO_PRODUTO = "Produto";
const EXCEL_EPOCA_UNIX = 25569;
const MS_POR_DIA = 86_400_000;

/** Achata qualquer valor de célula do exceljs (fórmula, erro, rich text, data) em número/texto/null. */
export function celulaParaValor(v: unknown): Celula {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.getTime() / MS_POR_DIA + EXCEL_EPOCA_UNIX;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v.trim() === "" ? null : v.trim();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("result" in o) return celulaParaValor(o["result"]);
    if (typeof o["error"] === "string") return o["error"];
    if (Array.isArray(o["richText"])) {
      return celulaParaValor((o["richText"] as { text?: string }[]).map((t) => t.text ?? "").join(""));
    }
    if (typeof o["text"] === "string") return celulaParaValor(o["text"]);
  }
  return null;
}

function aba(wb: ExcelJS.Workbook, nome: string): ExcelJS.Worksheet {
  const ws = wb.getWorksheet(nome);
  if (!ws) throw new Error(`Aba "${nome}" não encontrada na planilha`);
  return ws;
}

/** Primeira linha cuja coluna `coluna` é o cabeçalho "Produto"; os dados começam na seguinte. */
function linhaCabecalho(ws: ExcelJS.Worksheet, coluna: number): number {
  for (let r = 1; r <= ws.rowCount; r++) {
    if (celulaParaValor(ws.getCell(r, coluna).value) === CABECALHO_PRODUTO) return r;
  }
  throw new Error(`Cabeçalho "${CABECALHO_PRODUTO}" não encontrado na aba "${ws.name}"`);
}

const texto = (v: Celula): string => (v === null ? "" : String(v));

export async function lerPlanilha(caminho: string): Promise<PlanilhaBruta> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(caminho);

  // Layout das abas da planilha antiga (colunas 1-based).
  const base = aba(wb, ABA_BASE);
  const produtos: ProdutoBruto[] = [];
  for (let r = linhaCabecalho(base, 1) + 1; r <= base.rowCount; r++) {
    const c = (col: number): Celula => celulaParaValor(base.getCell(r, col).value);
    produtos.push({ linha: r, nome: texto(c(1)), tipo: c(2), custo: c(3), preco: c(4) });
  }

  const mov = aba(wb, ABA_MOVIMENTOS);
  const movimentos: MovimentoBruto[] = [];
  for (let r = linhaCabecalho(mov, 2) + 1; r <= mov.rowCount; r++) {
    const c = (col: number): Celula => celulaParaValor(mov.getCell(r, col).value);
    movimentos.push({ linha: r, produto: texto(c(2)), preco: c(4), lucroGasto: c(5), data: c(6), quantidade: c(7), entradaSaida: c(8) });
  }

  const est = aba(wb, ABA_ESTOQUE);
  const estoque: EstoqueBruto[] = [];
  for (let r = linhaCabecalho(est, 2) + 1; r <= est.rowCount; r++) {
    estoque.push({ linha: r, produto: texto(celulaParaValor(est.getCell(r, 2).value)), quantidade: celulaParaValor(est.getCell(r, 4).value) });
  }

  return { produtos, movimentos, estoque };
}
