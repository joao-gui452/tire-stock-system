import type { Plano } from "./tipos.js";

const LIMITE_LISTA = 15;

function lista(titulo: string, itens: string[]): string[] {
  if (itens.length === 0) return [];
  const linhas = itens.slice(0, LIMITE_LISTA).map((i) => `    - ${i}`);
  if (itens.length > LIMITE_LISTA) linhas.push(`    … e mais ${itens.length - LIMITE_LISTA}`);
  return [`  ${titulo} (${itens.length}):`, ...linhas];
}

export function formatarRelatorio(plano: Plano): string {
  const r = plano.relatorio;
  const porMotivo = new Map<string, number>();
  for (const d of r.movimentosDescartados) porMotivo.set(d.motivo, (porMotivo.get(d.motivo) ?? 0) + 1);

  return [
    "RELATÓRIO DE IMPORTAÇÃO",
    `  Produtos lidos na Base de dados: ${r.produtosLidosBase} → ${plano.produtos.length} a gravar`,
    `  Movimentos lidos: ${r.movimentosLidos} → ${plano.movimentos.length} válidos, ${r.movimentosDescartados.length} descartados`,
    `  Produtos sem custo: ${r.produtosSemCusto} · sem preço de tabela: ${r.produtosSemPreco}`,
    ...lista("Duplicatas mescladas", r.duplicatas.map((d) => `${d.nome} (linhas ${d.linhas.join(", ")})`)),
    ...lista("Preços descartados", r.precosDescartados.map((p) => `${p.produto} · ${p.campo} = "${p.valor}" (${p.motivo})`)),
    ...lista("Veículo não reconhecido", r.veiculosNaoReconhecidos.map((v) => `${v.produto}: "${v.valor}"`)),
    ...lista("Produtos só nos movimentos (serão criados sem preço)", r.produtosSoNosMovimentos),
    ...lista("Movimentos descartados, por motivo", [...porMotivo].map(([m, n]) => `${m}: ${n}`)),
    ...lista("Estoque negativo em algum ponto do histórico (aviso)", r.saldoNegativoNoHistorico.map((s) => `${s.produto}: mínimo ${s.menorSaldo}`)),
    ...lista("Divergência estoque calculado × aba Estoque", r.divergenciasEstoque.map((d) => `${d.produto}: planilha ${d.planilha}, calculado ${d.calculado}`)),
  ].join("\n");
}
