import {
  chaveNome,
  inferirCategoria,
  limparNome,
  limparPreco,
  limparQuantidade,
  normalizarEntradaSaida,
  normalizarVeiculo,
  serialParaDataLocal,
} from "./normalizar.js";
import type { Descarte, MovimentoPlano, Plano, PlanilhaBruta, ProdutoPlano, Relatorio } from "./tipos.js";

/** Transforma a planilha bruta no que será gravado + relatório de tudo que foi limpo/descartado. Pura: sem I/O. */
export function construirPlano(bruta: PlanilhaBruta): Plano {
  const relatorio: Relatorio = {
    produtosLidosBase: 0,
    duplicatas: [],
    precosDescartados: [],
    veiculosNaoReconhecidos: [],
    produtosSoNosMovimentos: [],
    movimentosLidos: 0,
    movimentosDescartados: [],
    saldoNegativoNoHistorico: [],
    divergenciasEstoque: [],
    produtosSemCusto: 0,
    produtosSemPreco: 0,
  };

  const produtos = new Map<string, ProdutoPlano>();
  const linhasPorChave = new Map<string, number[]>();

  for (const p of bruta.produtos) {
    const nome = limparNome(p.nome);
    if (nome === "") continue;
    relatorio.produtosLidosBase++;
    const chave = chaveNome(nome);
    linhasPorChave.set(chave, [...(linhasPorChave.get(chave) ?? []), p.linha]);

    const custo = limparPreco(p.custo);
    const preco = limparPreco(p.preco);
    const veiculo = normalizarVeiculo(p.tipo);
    const existente = produtos.get(chave);

    // Duplicata: mantém o primeiro e só completa o que estiver faltando.
    if (existente) {
      existente.custo ??= custo.valor;
      existente.precoTabela ??= preco.valor;
      existente.veiculo ??= veiculo;
      continue;
    }

    for (const [campo, r, bruto] of [["custo", custo, p.custo], ["preco", preco, p.preco]] as const) {
      if (r.descarte === "placeholder" || r.descarte === "zero" || r.descarte === "negativo") {
        relatorio.precosDescartados.push({ produto: nome, campo, valor: String(bruto), motivo: r.descarte });
      }
    }
    if (p.tipo !== null && veiculo === null) relatorio.veiculosNaoReconhecidos.push({ produto: nome, valor: String(p.tipo) });

    produtos.set(chave, {
      chave,
      nome,
      categoria: inferirCategoria(nome),
      veiculo,
      custo: custo.valor,
      precoTabela: preco.valor,
      soNosMovimentos: false,
    });
  }

  for (const [chave, linhas] of linhasPorChave) {
    if (linhas.length > 1) relatorio.duplicatas.push({ nome: produtos.get(chave)?.nome ?? chave, linhas });
  }

  const movimentos: MovimentoPlano[] = [];
  const descartar = (d: Descarte): void => {
    relatorio.movimentosDescartados.push(d);
  };

  for (const m of bruta.movimentos) {
    const nome = limparNome(m.produto);
    if (nome === "") continue; // linha vazia da tabela, não conta como movimento
    relatorio.movimentosLidos++;

    const sentido = normalizarEntradaSaida(m.entradaSaida);
    if (sentido === null) { descartar({ linha: m.linha, motivo: "sem Entrada/Saída", detalhe: nome }); continue; }
    const qtd = limparQuantidade(m.quantidade);
    if (qtd === null) { descartar({ linha: m.linha, motivo: "quantidade inválida", detalhe: `${nome}: ${String(m.quantidade)}` }); continue; }
    const dataLocal = serialParaDataLocal(m.data);
    if (dataLocal === null) { descartar({ linha: m.linha, motivo: "data inválida", detalhe: `${nome}: ${String(m.data)}` }); continue; }

    const chave = chaveNome(nome);
    if (!produtos.has(chave)) {
      produtos.set(chave, {
        chave,
        nome,
        categoria: inferirCategoria(nome),
        veiculo: null,
        custo: null,
        precoTabela: null,
        soNosMovimentos: true,
      });
      relatorio.produtosSoNosMovimentos.push(nome);
    }

    let precoUnitario: number | null;
    if (sentido === "SAIDA") {
      precoUnitario = limparPreco(m.preco).valor;
    } else {
      // Entrada: a planilha guardava o gasto por unidade como número negativo.
      const gasto = typeof m.lucroGasto === "number" && m.lucroGasto < 0 ? Math.round(-m.lucroGasto * 100) / 100 : null;
      precoUnitario = gasto !== null && gasto > 0 ? gasto : null;
    }

    movimentos.push({
      linha: m.linha,
      produtoChave: chave,
      tipo: sentido === "ENTRADA" ? "COMPRA" : "VENDA",
      quantidade: sentido === "ENTRADA" ? qtd : -qtd,
      precoUnitario,
      dataLocal,
    });
  }

  // Ordem cronológica (estável pela linha): necessária para o saldo corrente e para a gravação.
  movimentos.sort((a, b) => a.dataLocal.localeCompare(b.dataLocal) || a.linha - b.linha);

  const saldo = new Map<string, number>();
  const menor = new Map<string, number>();
  for (const m of movimentos) {
    const novo = (saldo.get(m.produtoChave) ?? 0) + m.quantidade;
    saldo.set(m.produtoChave, novo);
    menor.set(m.produtoChave, Math.min(menor.get(m.produtoChave) ?? 0, novo));
  }
  for (const [chave, minimo] of menor) {
    if (minimo < 0) relatorio.saldoNegativoNoHistorico.push({ produto: produtos.get(chave)?.nome ?? chave, menorSaldo: minimo });
  }

  for (const e of bruta.estoque) {
    const nome = limparNome(e.produto);
    if (nome === "" || typeof e.quantidade !== "number") continue;
    const chave = chaveNome(nome);
    const calculado = saldo.get(chave) ?? 0;
    if (calculado !== e.quantidade) {
      relatorio.divergenciasEstoque.push({ produto: produtos.get(chave)?.nome ?? nome, planilha: e.quantidade, calculado });
    }
  }

  const lista = [...produtos.values()];
  relatorio.produtosSemCusto = lista.filter((p) => p.custo === null).length;
  relatorio.produtosSemPreco = lista.filter((p) => p.precoTabela === null).length;

  return { produtos: lista, movimentos, relatorio };
}
