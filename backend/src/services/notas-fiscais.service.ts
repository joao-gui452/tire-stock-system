import { createHash } from "node:crypto";
import {
  type FornecedorInput, type ItemNotaPatch, type Nota, type NotaPatch, type NotaResumo, type ProdutoNovoNota, type StatusNota, type SugestoesItemNota,
  quantidadeEmEstoque,
} from "@borracharia/shared";
import { env } from "../config/env.js";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroAplicacao, ErroConflito, ErroNaoEncontrado, ErroRegraNegocio, mapearViolacaoUnica } from "../lib/erros.js";
import { paraCentavos, paraReais } from "../nota-fiscal/calculo.js";
import { casarItem, eanDaUnidade, sugerirFator, sugerirNovo, sugerirProdutos, type Apelido, type Casado } from "../nota-fiscal/casamento.js";
import { ehBrinde, lerNfe, type ItemLido, type NotaLida } from "../nota-fiscal/nfe.js";
import { agrupar, avisosDaNota, chaveNomeProduto, codigosAmbiguos, revisarItens, type LinhaItemNota, type ProdutoDaNota } from "../nota-fiscal/revisao.js";
import { listarCategorias, obterCategoriaPorNome, validarAtributosOuErro } from "./categoria.service.js";
import { lancarCompra } from "./compras.service.js";
import { inserirFornecedor } from "./fornecedor.service.js";
import { inserirProduto, MENSAGENS_UNICAS } from "./produto.service.js";

type Executor = Tx | typeof sql;
interface Usuario { id: string; papel: string }

const dataBr = new Intl.DateTimeFormat("pt-BR", { timeZone: env.APP_FUSO_HORARIO, day: "2-digit", month: "2-digit", year: "numeric" });

const MENSAGENS_NOTA = {
  ...MENSAGENS_UNICAS,
  uq_fornecedor_nome: "Já existe um fornecedor com esse nome: escolha-o na lista",
  uq_fornecedor_cnpj: "Já existe um fornecedor com o CNPJ desta nota",
};

// ─── Leitura ───────────────────────────────────────────────────────────
interface LinhaNota {
  id: string;
  chaveAcesso: string;
  numero: number;
  serie: number;
  emitidaEm: Date;
  protocolo: string;
  emitenteCnpj: string;
  emitenteNome: string;
  destinatarioDocumento: string | null;
  destinatarioNome: string | null;
  destinatarioConferido: boolean;
  valorTotal: number;
  fornecedorId: string | null;
  fornecedorNome: string | null;
  fornecedorNovo: string | null;
  incluirFrete: boolean;
  incluirIpi: boolean;
  incluirSt: boolean;
  status: StatusNota;
  criadoEm: Date;
  usuarioNome: string | null;
  finalizadaEm: Date | null;
  finalizadaPor: string | null;
  motivoFinal: string | null;
  compraId: string | null;
  compraNumero: number | null;
  qtdItens: number;
}

/** Não traz `xml_original`: ele fica só no banco. O JSON vai como texto para as chaves não serem renomeadas. */
const SELECT_NOTA = (tx: Executor) => tx`
  SELECT n.id, n.chave_acesso, n.numero, n.serie, n.emitida_em, n.protocolo, n.emitente_cnpj, n.emitente_nome,
         n.destinatario_documento, n.destinatario_nome, n.destinatario_conferido, n.valor_total,
         n.fornecedor_id, f.nome AS fornecedor_nome, n.fornecedor_novo::text AS fornecedor_novo,
         n.incluir_frete, n.incluir_ipi, n.incluir_st, n.status, n.criado_em, u.nome AS usuario_nome,
         n.finalizada_em, uf.nome AS finalizada_por, n.motivo_final, n.compra_id, c.numero AS compra_numero,
         (SELECT COUNT(*)::int FROM nota_fiscal_item i WHERE i.nota_fiscal_id = n.id) AS qtd_itens
  FROM nota_fiscal n
  JOIN usuario u ON u.id = n.usuario_id
  LEFT JOIN usuario uf ON uf.id = n.finalizada_por
  LEFT JOIN fornecedor f ON f.id = n.fornecedor_id
  LEFT JOIN compra c ON c.id = n.compra_id
`;

const paraResumo = (n: LinhaNota): NotaResumo => ({
  id: n.id, numero: n.numero, serie: n.serie, emitenteNome: n.emitenteNome, emitenteCnpj: n.emitenteCnpj, emitidaEm: n.emitidaEm.toISOString(),
  valorTotal: n.valorTotal, status: n.status, qtdItens: n.qtdItens, criadoEm: n.criadoEm.toISOString(), usuarioNome: n.usuarioNome,
  finalizadaEm: n.finalizadaEm?.toISOString() ?? null, finalizadaPor: n.finalizadaPor, motivoFinal: n.motivoFinal, compraNumero: n.compraNumero,
});

export async function listarNotas(limite = 500): Promise<NotaResumo[]> {
  const linhas = await sql<LinhaNota[]>`${SELECT_NOTA(sql)} ORDER BY n.criado_em DESC LIMIT ${limite}`;
  return linhas.map(paraResumo);
}

async function carregarItens(tx: Executor, notaId: string): Promise<LinhaItemNota[]> {
  const linhas = await tx<(Omit<LinhaItemNota, "produtoNovo"> & { produtoNovo: string | null })[]>`
    SELECT i.n_item, i.codigo_fornecedor, i.ean, i.ean_tributavel, i.descricao, i.ncm, i.cfop, i.unidade, i.quantidade, i.quantidade_tributavel,
           i.valor_unitario, i.valor_produto, i.valor_desconto, i.valor_frete, i.valor_seguro, i.valor_outras, i.valor_ipi, i.valor_st,
           i.compoe_total, i.destino, i.metodo, i.produto_id, i.produto_novo::text AS produto_novo, i.motivo_ignorar,
           i.fator_conversao, i.fator_conferido, i.custo_conferido_de, i.custo_conferido_para, i.quantidade_final, i.custo_final,
           ci.custo_anterior
    FROM nota_fiscal_item i
    JOIN nota_fiscal n ON n.id = i.nota_fiscal_id
    LEFT JOIN compra_item ci ON ci.compra_id = n.compra_id AND ci.produto_id = i.produto_id
    WHERE i.nota_fiscal_id = ${notaId} ORDER BY i.n_item
  `;
  // O conteúdo foi validado por `produtoNovoNotaSchema` antes de ser gravado.
  return linhas.map((l) => ({ ...l, produtoNovo: l.produtoNovo === null ? null : (JSON.parse(l.produtoNovo) as ProdutoNovoNota) }));
}

const carregarProdutos = (tx: Executor): Promise<ProdutoDaNota[]> => tx<ProdutoDaNota[]>`
  SELECT p.id, p.nome, p.codigo, p.ean, p.custo, p.atributos, p.ativo, s.saldo
  FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id
` as Promise<ProdutoDaNota[]>;

async function carregarApelidos(tx: Executor, fornecedorId: string | null): Promise<Map<string, Apelido>> {
  if (!fornecedorId) return new Map();
  const linhas = await tx<(Apelido & { codigoFornecedor: string })[]>`
    SELECT codigo_fornecedor, produto_id, fator_conversao AS fator, unidade, descricao FROM produto_fornecedor_apelido WHERE fornecedor_id = ${fornecedorId}
  `;
  return new Map(linhas.map((l) => [l.codigoFornecedor, l]));
}

/** Cadastro sem CNPJ com o mesmo nome do emitente, ou outra filial da mesma empresa (8 primeiras posições do CNPJ). */
async function sugerirFornecedor(tx: Executor, n: LinhaNota): Promise<string | null> {
  const [f] = await tx<{ id: string }[]>`
    SELECT id FROM fornecedor
    WHERE ativo AND ((cnpj IS NULL AND lower(btrim(nome)) = lower(btrim(${n.emitenteNome}))) OR left(cnpj, 8) = ${n.emitenteCnpj.slice(0, 8)})
    ORDER BY cnpj NULLS LAST, nome LIMIT 1
  `;
  return f?.id ?? null;
}

interface NotaCarregada { linha: LinhaNota; itens: LinhaItemNota[]; nota: Nota }

async function carregarNota(tx: Executor, id: string): Promise<NotaCarregada> {
  const [linha] = await tx<LinhaNota[]>`${SELECT_NOTA(tx)} WHERE n.id = ${id}`;
  if (!linha) throw new ErroNaoEncontrado("Nota fiscal");
  const itens = await carregarItens(tx, id);
  const produtos = await carregarProdutos(tx);
  const revisados = revisarItens(itens, {
    status: linha.status,
    opcoes: linha,
    produtos: new Map(produtos.map((p) => [p.id, p])),
    apelidos: linha.status === "PENDENTE" ? await carregarApelidos(tx, linha.fornecedorId) : new Map(),
    nomesUsados: new Set(produtos.map((p) => chaveNomeProduto(p.nome))),
    variacaoMaximaPct: env.NFE_VARIACAO_CUSTO_MAX_PCT,
  });
  const aberta = linha.status === "PENDENTE";
  const somar = (f: (i: (typeof revisados)[number]) => number): number => paraReais(revisados.reduce((s, i) => s + paraCentavos(f(i)), 0));
  const pendencias: string[] = [];
  if (aberta && !linha.fornecedorId && !linha.fornecedorNovo) pendencias.push("Diga quem é o fornecedor");
  if (aberta && itens.every((i) => i.destino === "IGNORADO")) pendencias.push("Todos os itens estão ignorados: não há nada para lançar. Se for isso mesmo, descarte a nota");

  const nota: Nota = {
    ...paraResumo(linha),
    chaveAcesso: linha.chaveAcesso, protocolo: linha.protocolo,
    destinatarioNome: linha.destinatarioNome, destinatarioDocumento: linha.destinatarioDocumento, destinatarioConferido: linha.destinatarioConferido,
    incluirFrete: linha.incluirFrete, incluirIpi: linha.incluirIpi, incluirSt: linha.incluirSt,
    totais: {
      produtos: somar((i) => i.valorProduto), desconto: somar((i) => i.valorDesconto), frete: somar((i) => i.valorFrete),
      ipi: somar((i) => i.valorIpi), st: somar((i) => i.valorSt),
    },
    fornecedor: linha.fornecedorId && linha.fornecedorNome ? { id: linha.fornecedorId, nome: linha.fornecedorNome } : null,
    fornecedorNovo: linha.fornecedorNovo === null ? null : (JSON.parse(linha.fornecedorNovo) as FornecedorInput),
    fornecedorSugeridoId: aberta && !linha.fornecedorId ? await sugerirFornecedor(tx, linha) : null,
    pendencias,
    avisos: avisosDaNota(linha, itens),
    motivoSugerido: `Compra NF-e nº ${linha.numero}, fornecedor ${linha.fornecedorNome ?? linha.emitenteNome}`,
    itens: revisados,
  };
  return { linha, itens, nota };
}

export const obterNota = async (id: string): Promise<Nota> => (await carregarNota(sql, id)).nota;

// ─── Importar ──────────────────────────────────────────────────────────
/** Recusa a chave que já está no sistema. Descartada não conta: pode ser enviada de novo. */
async function recusarDuplicada(tx: Executor, chave: string): Promise<void> {
  const [n] = await tx<{ id: string; status: StatusNota; finalizadaEm: Date | null; compraNumero: number | null }[]>`
    SELECT n.id, n.status, n.finalizada_em, c.numero AS compra_numero
    FROM nota_fiscal n LEFT JOIN compra c ON c.id = n.compra_id
    WHERE n.chave_acesso = ${chave} AND n.status <> 'DESCARTADA'
  `;
  if (!n) return;
  const mensagem = n.status === "CONFIRMADA" && n.finalizadaEm
    ? `Esta nota já foi lançada em ${dataBr.format(n.finalizadaEm)} (entrada nº ${n.compraNumero}). O estoque não mudou.`
    : "Esta nota já foi enviada e está esperando revisão.";
  throw new ErroAplicacao("NOTA_DUPLICADA", mensagem, 409, { notaId: n.id });
}

function decidirItem(i: ItemLido, produtos: readonly ProdutoDaNota[], apelidos: ReadonlyMap<string, Apelido>) {
  const motivo = ehBrinde(i) ? `Brinde, bonificação ou amostra (CFOP ${i.cfop})` : i.compoeTotal ? null : "Item não faz parte do total da nota";
  const casado = motivo === null ? casarItem(i, produtos, apelidos) : null;
  const fator = casado ?? sugerirFator(i);
  return {
    destino: motivo !== null ? "IGNORADO" : casado ? "PRODUTO" : "PENDENTE",
    metodo: casado?.metodo ?? null,
    produto_id: casado?.produtoId ?? null,
    motivo_ignorar: motivo,
    fator_conversao: fator.fator,
    fator_conferido: fator.conferido,
  };
}

async function inserirNota(tx: Tx, lida: NotaLida, xml: string, usuarioId: string): Promise<string> {
  await recusarDuplicada(tx, lida.chave);
  const [fornecedor] = await tx<{ id: string }[]>`SELECT id FROM fornecedor WHERE cnpj = ${lida.emitenteCnpj} AND ativo`;
  const fornecedorId = fornecedor?.id ?? null;
  const [criada] = await tx<{ id: string }[]>`
    INSERT INTO nota_fiscal (chave_acesso, numero, serie, emitida_em, protocolo, emitente_cnpj, emitente_nome, destinatario_documento,
                             destinatario_nome, destinatario_conferido, valor_total, fornecedor_id, xml_sha256, xml_original, usuario_id)
    VALUES (${lida.chave}, ${lida.numero}, ${lida.serie}, ${lida.emitidaEm}, ${lida.protocolo}, ${lida.emitenteCnpj}, ${lida.emitenteNome},
            ${lida.destinatarioDocumento ?? null}, ${lida.destinatarioNome ?? null}, ${lida.destinatarioConferido}, ${paraReais(lida.valorTotal)},
            ${fornecedorId}, ${createHash("sha256").update(xml).digest("hex")}, ${xml}, ${usuarioId})
    RETURNING id
  `;
  if (!criada) throw new Error("INSERT de nota_fiscal não retornou linha");

  const produtos = (await carregarProdutos(tx)).filter((p) => p.ativo);
  const apelidos = await carregarApelidos(tx, fornecedorId);
  const linhas = lida.itens.map((i) => ({
    nota_fiscal_id: criada.id, n_item: i.nItem, codigo_fornecedor: i.codigoFornecedor, ean: i.ean, ean_tributavel: i.eanTributavel,
    descricao: i.descricao, ncm: i.ncm, cfop: i.cfop, unidade: i.unidade, quantidade: i.quantidade, quantidade_tributavel: i.quantidadeTributavel,
    valor_unitario: i.valorUnitario, valor_produto: paraReais(i.valorProduto), valor_desconto: paraReais(i.valorDesconto),
    valor_frete: paraReais(i.valorFrete), valor_seguro: paraReais(i.valorSeguro), valor_outras: paraReais(i.valorOutras),
    valor_ipi: paraReais(i.valorIpi), valor_st: paraReais(i.valorSt), compoe_total: i.compoeTotal,
    ...decidirItem(i, produtos, apelidos),
  }));
  await tx`INSERT INTO nota_fiscal_item ${tx(linhas)}`;
  await registrarAuditoria(tx, {
    usuarioId, entidade: "nota_fiscal", entidadeId: criada.id, acao: "IMPORTAR",
    depois: { chave: lida.chave, numero: lida.numero, itens: linhas.length }, motivo: `Envio do XML da NF-e nº ${lida.numero} para revisão`,
  });
  return criada.id;
}

/** Lê o XML e abre a revisão. NÃO mexe no estoque nem no cadastro. */
export async function importarNota(xml: string, usuario: Usuario): Promise<Nota> {
  if (Buffer.byteLength(xml) > env.NFE_XML_MAX_KB * 1024) throw erroArquivoGrande();
  const lida = lerNfe(xml, env.LOJA_CNPJ);
  try {
    return await obterNota(await sql.begin((tx) => inserirNota(tx, lida, xml, usuario.id)));
  } catch (err) {
    // Dois envios ao mesmo tempo: o índice único barra o segundo, que recebe a mesma resposta de nota repetida.
    if ((err as { constraint_name?: string }).constraint_name === "uq_nota_fiscal_chave") await recusarDuplicada(sql, lida.chave);
    throw err;
  }
}

export const erroArquivoGrande = (): ErroAplicacao =>
  new ErroAplicacao("ARQUIVO_GRANDE", `O arquivo passa do limite de ${env.NFE_XML_MAX_KB} KB. O XML de uma nota costuma ter bem menos que isso.`, 413);

// ─── Revisar ───────────────────────────────────────────────────────────
/** Trava a nota até o fim da transação: revisão, confirmação e descarte nunca correm juntos. */
async function travarPendente(tx: Tx, id: string): Promise<void> {
  const [n] = await tx<{ status: StatusNota; finalizadaEm: Date | null; compraId: string | null }[]>`
    SELECT status, finalizada_em, compra_id FROM nota_fiscal WHERE id = ${id} FOR UPDATE
  `;
  if (!n) throw new ErroNaoEncontrado("Nota fiscal");
  if (n.status === "CONFIRMADA" && n.finalizadaEm) {
    // Consulta à parte: quem esperou a trava não enxergaria, no mesmo comando, a compra recém-gravada.
    const [c] = await tx<{ numero: number }[]>`SELECT numero FROM compra WHERE id = ${n.compraId}`;
    throw new ErroConflito(`Esta nota já foi lançada em ${dataBr.format(n.finalizadaEm)} (entrada nº ${c?.numero})`);
  }
  if (n.status === "DESCARTADA") throw new ErroConflito("Esta nota foi descartada. Envie o XML de novo se quiser lançá-la.");
}

const gravarCasado = (tx: Tx, notaId: string, nItem: number, c: Casado) => tx`
  UPDATE nota_fiscal_item SET destino = 'PRODUTO', metodo = ${c.metodo}, produto_id = ${c.produtoId}, produto_novo = NULL, motivo_ignorar = NULL,
         fator_conversao = ${c.fator}, fator_conferido = ${c.conferido}
  WHERE nota_fiscal_id = ${notaId} AND n_item = ${nItem}
`;

/** Tenta de novo o casamento automático (o fornecedor mudou ou o item deixou de ser ignorado). */
async function casarDeNovo(tx: Tx, notaId: string, linhas: readonly LinhaItemNota[]): Promise<void> {
  if (linhas.length === 0) return;
  const [n] = await tx<{ fornecedorId: string | null }[]>`SELECT fornecedor_id FROM nota_fiscal WHERE id = ${notaId}`;
  const produtos = (await carregarProdutos(tx)).filter((p) => p.ativo);
  const apelidos = await carregarApelidos(tx, n?.fornecedorId ?? null);
  for (const l of linhas) {
    // A unidade tributável não fica guardada; o fator já sugerido na importação continua valendo.
    const c = casarItem({ ...l, unidadeTributavel: "" }, produtos, apelidos);
    if (c) await gravarCasado(tx, notaId, l.nItem, c.metodo === "APELIDO" ? c : { ...c, fator: l.fatorConversao, conferido: l.fatorConferido });
  }
}

/** Ajustes da revisão são rascunho: o motivo e a auditoria ficam na confirmação, que é quando algo muda de fato. */
export async function atualizarNota(id: string, patch: NotaPatch): Promise<Nota> {
  await sql.begin(async (tx) => {
    await travarPendente(tx, id);
    await tx`
      UPDATE nota_fiscal SET incluir_frete = COALESCE(${patch.incluirFrete ?? null}, incluir_frete),
             incluir_ipi = COALESCE(${patch.incluirIpi ?? null}, incluir_ipi), incluir_st = COALESCE(${patch.incluirSt ?? null}, incluir_st)
      WHERE id = ${id}
    `;
    if (patch.fornecedor?.tipo === "NOVO") {
      const { dados } = patch.fornecedor;
      const [repetido] = await tx`SELECT 1 FROM fornecedor WHERE lower(btrim(nome)) = lower(btrim(${dados.nome}))`;
      if (repetido) throw new ErroConflito(MENSAGENS_NOTA.uq_fornecedor_nome);
      await tx`UPDATE nota_fiscal SET fornecedor_id = NULL, fornecedor_novo = ${tx.json(dados)} WHERE id = ${id}`;
    } else if (patch.fornecedor) {
      const [f] = await tx`SELECT id FROM fornecedor WHERE id = ${patch.fornecedor.fornecedorId} AND ativo`;
      if (!f) throw new ErroNaoEncontrado("Fornecedor");
      await tx`UPDATE nota_fiscal SET fornecedor_id = ${patch.fornecedor.fornecedorId}, fornecedor_novo = NULL WHERE id = ${id}`;
      await casarDeNovo(tx, id, (await carregarItens(tx, id)).filter((i) => i.destino === "PENDENTE"));
    }
  });
  return obterNota(id);
}

function exigirQuantidadeInteira(l: LinhaItemNota, fator: number): void {
  if (quantidadeEmEstoque(l.quantidade, fator) === null) {
    throw new ErroRegraNegocio(`${l.quantidade} ${l.unidade} × ${fator} não dá uma quantidade inteira válida para o estoque: ajuste o fator`);
  }
}

export async function atualizarItemNota(id: string, nItem: number, patch: ItemNotaPatch): Promise<Nota> {
  await sql.begin(async (tx) => {
    await travarPendente(tx, id);
    const itens = await carregarItens(tx, id);
    const l = itens.find((i) => i.nItem === nItem);
    if (!l) throw new ErroNaoEncontrado("Item da nota");
    const alvo = tx`WHERE nota_fiscal_id = ${id} AND n_item = ${nItem}`;

    switch (patch.acao) {
      case "VINCULAR": {
        exigirQuantidadeInteira(l, patch.fator);
        const [p] = await tx<{ nome: string; ativo: boolean }[]>`SELECT nome, ativo FROM produto WHERE id = ${patch.produtoId}`;
        if (!p) throw new ErroNaoEncontrado("Produto");
        if (!p.ativo) throw new ErroRegraNegocio(`"${p.nome}" está inativo`);
        // Só mudou o fator: continua valendo o jeito como o produto foi reconhecido.
        const metodo = l.destino === "PRODUTO" && l.produtoId === patch.produtoId && l.metodo ? l.metodo : "MANUAL";
        await tx`UPDATE nota_fiscal_item SET destino = 'PRODUTO', metodo = ${metodo}, produto_id = ${patch.produtoId}, produto_novo = NULL,
                 motivo_ignorar = NULL, fator_conversao = ${patch.fator}, fator_conferido = true ${alvo}`;
        return;
      }
      case "CRIAR": {
        exigirQuantidadeInteira(l, patch.fator);
        await conferirProdutoNovo(tx, itens, nItem, patch.produto);
        await tx`UPDATE nota_fiscal_item SET destino = 'NOVO', metodo = NULL, produto_id = NULL, produto_novo = ${tx.json(patch.produto)},
                 motivo_ignorar = NULL, fator_conversao = ${patch.fator}, fator_conferido = true ${alvo}`;
        return;
      }
      case "IGNORAR":
        await tx`UPDATE nota_fiscal_item SET destino = 'IGNORADO', metodo = NULL, produto_id = NULL, produto_novo = NULL, motivo_ignorar = ${patch.motivo} ${alvo}`;
        return;
      case "REABRIR":
        await tx`UPDATE nota_fiscal_item SET destino = 'PENDENTE', metodo = NULL, produto_id = NULL, produto_novo = NULL, motivo_ignorar = NULL ${alvo}`;
        if (l.destino === "IGNORADO") await casarDeNovo(tx, id, [l]);
        return;
      case "CONFERIR_CUSTO": {
        const item = (await carregarNota(tx, id)).nota.itens.find((i) => i.nItem === nItem);
        if (!item?.produto || item.custoNovo !== patch.custo) throw new ErroConflito("O custo desta linha mudou. Confira o novo valor.");
        // Vale para todas as linhas do mesmo produto: o custo que vai para o cadastro é um só.
        await tx`UPDATE nota_fiscal_item SET custo_conferido_de = ${item.produto.custo}, custo_conferido_para = ${item.custoNovo}
                 WHERE nota_fiscal_id = ${id} AND produto_id = ${item.produto.id}`;
      }
    }
  });
  return obterNota(id);
}

/** As mesmas regras do cadastro, conferidas já na revisão (o produto só nasce ao confirmar). */
async function conferirProdutoNovo(tx: Tx, itens: readonly LinhaItemNota[], nItem: number, p: ProdutoNovoNota): Promise<void> {
  validarAtributosOuErro(await obterCategoriaPorNome(p.categoria, tx), p.atributos, true);
  const [existente] = await tx`SELECT 1 FROM produto WHERE lower(btrim(nome)) = lower(btrim(${p.nome}))`;
  if (existente) throw new ErroConflito("Já existe um produto com esse nome: escolha-o na lista");
  if (p.codigo !== null) {
    const [codigo] = await tx`SELECT 1 FROM produto WHERE codigo = ${p.codigo}`;
    if (codigo) throw new ErroConflito(MENSAGENS_UNICAS.uq_produto_codigo);
  }
  for (const i of itens) {
    if (i.nItem === nItem || i.destino !== "NOVO" || !i.produtoNovo) continue;
    if (chaveNomeProduto(i.produtoNovo.nome) === chaveNomeProduto(p.nome)) {
      throw new ErroConflito(`O item ${i.nItem} desta nota já vai criar um produto com esse nome. Se for o mesmo, cadastre-o antes em Produtos e escolha-o nas duas linhas.`);
    }
    if (p.codigo !== null && i.produtoNovo.codigo === p.codigo) throw new ErroConflito(`O item ${i.nItem} desta nota já vai criar um produto com esse código`);
  }
}

export async function sugestoesDoItem(id: string, nItem: number): Promise<SugestoesItemNota> {
  const item = (await carregarItens(sql, id)).find((i) => i.nItem === nItem);
  if (!item) throw new ErroNaoEncontrado("Item da nota");
  const [produtos, categorias] = await Promise.all([carregarProdutos(sql), listarCategorias()]);
  return { produtos: sugerirProdutos(item.descricao, produtos.filter((p) => p.ativo)), novo: sugerirNovo(item, categorias) };
}

// ─── Finalizar ─────────────────────────────────────────────────────────
export async function descartarNota(id: string, motivo: string, usuario: Usuario): Promise<Nota> {
  await sql.begin(async (tx) => {
    await travarPendente(tx, id);
    await tx`UPDATE nota_fiscal SET status = 'DESCARTADA', finalizada_em = now(), finalizada_por = ${usuario.id}, motivo_final = ${motivo} WHERE id = ${id}`;
    await registrarAuditoria(tx, { usuarioId: usuario.id, entidade: "nota_fiscal", entidadeId: id, acao: "DESCARTAR", motivo });
  });
  return obterNota(id);
}

/**
 * Lança a nota: UMA transação cria fornecedor e produtos novos, grava a compra (movimentos, custo e auditoria
 * por `lancarCompra`), aprende os códigos do fornecedor e fecha a nota. Qualquer erro desfaz tudo.
 */
export async function confirmarNota(id: string, motivo: string, usuario: Usuario): Promise<Nota> {
  try {
    await sql.begin(async (tx) => {
      await travarPendente(tx, id);
      // Mesma ordem de trava do resto do sistema (id do produto): o custo conferido abaixo não muda até o fim.
      await tx`SELECT id FROM produto WHERE id IN (SELECT produto_id FROM nota_fiscal_item WHERE nota_fiscal_id = ${id}) ORDER BY id FOR UPDATE`;
      const { linha, itens, nota } = await carregarNota(tx, id);
      const faltam = [...nota.pendencias, ...nota.itens.flatMap((i) => i.pendencias.map((p) => `Item ${i.nItem}: ${p.mensagem}`))];
      if (faltam.length > 0) throw new ErroRegraNegocio(`Ainda falta resolver: ${faltam[0]}${faltam.length > 1 ? ` (e mais ${faltam.length - 1})` : ""}`, faltam);

      const fornecedorId = await resolverFornecedor(tx, linha, nota.fornecedorNovo, usuario.id, motivo);

      const grupos = [...agrupar(itens, linha).values()];
      const lancamentos = [];
      for (const g of grupos) {
        const primeira = g.linhas[0];
        if (!primeira) continue;
        const produtoId = primeira.produtoNovo
          ? (await inserirProduto(tx, { ...primeira.produtoNovo, custo: null, fornecedorId }, usuario.id, motivo)).id
          : primeira.produtoId;
        if (!produtoId) throw new Error("item da nota sem produto depois da conferência");
        lancamentos.push({ ...g, produtoId });
      }

      const compra = await lancarCompra(
        tx,
        { motivo, fornecedorId, textoOriginal: null, itens: lancamentos.map((l) => ({ produtoId: l.produtoId, quantidade: l.quantidade, custoUnitario: l.custoUnitario })) },
        usuario,
        "nfe",
      );

      const ambiguos = codigosAmbiguos(itens);
      for (const l of lancamentos) {
        for (const i of l.linhas) {
          await tx`UPDATE nota_fiscal_item SET produto_id = ${l.produtoId}, quantidade_final = ${quantidadeEmEstoque(i.quantidade, i.fatorConversao)}, custo_final = ${l.custoUnitario}
                   WHERE nota_fiscal_id = ${id} AND n_item = ${i.nItem}`;
          if (!ambiguos.has(i.codigoFornecedor)) await aprenderApelido(tx, fornecedorId, l.produtoId, i, usuario.id, motivo);
          await aprenderEan(tx, l.produtoId, i, usuario.id, motivo);
        }
      }

      await tx`UPDATE nota_fiscal SET status = 'CONFIRMADA', fornecedor_id = ${fornecedorId}, fornecedor_novo = NULL, compra_id = ${compra.id},
               finalizada_em = now(), finalizada_por = ${usuario.id}, motivo_final = ${motivo} WHERE id = ${id}`;
      await registrarAuditoria(tx, {
        usuarioId: usuario.id, entidade: "nota_fiscal", entidadeId: id, acao: "CONFIRMAR",
        depois: { chave: linha.chaveAcesso, compra: compra.numero, unidades: compra.totalUnidades, ignorados: itens.filter((i) => i.destino === "IGNORADO").map((i) => ({ item: i.nItem, motivo: i.motivoIgnorar })) },
        motivo,
      });
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_NOTA);
  }
  return obterNota(id);
}

/** Cria o fornecedor da nota, ou guarda o CNPJ no cadastro escolhido se ele ainda não tinha. */
async function resolverFornecedor(tx: Tx, n: LinhaNota, novo: FornecedorInput | null, usuarioId: string, motivo: string): Promise<string> {
  if (novo) return (await inserirFornecedor(tx, { ...novo, cnpj: n.emitenteCnpj }, usuarioId, motivo)).id;
  if (!n.fornecedorId) throw new Error("nota sem fornecedor depois da conferência");
  const [f] = await tx`
    UPDATE fornecedor SET cnpj = ${n.emitenteCnpj}
    WHERE id = ${n.fornecedorId} AND cnpj IS NULL AND NOT EXISTS (SELECT 1 FROM fornecedor WHERE cnpj = ${n.emitenteCnpj}) RETURNING id
  `;
  if (f) await registrarAuditoria(tx, { usuarioId, entidade: "fornecedor", entidadeId: n.fornecedorId, acao: "ALTERAR", antes: { cnpj: null }, depois: { cnpj: n.emitenteCnpj }, motivo });
  return n.fornecedorId;
}

async function aprenderApelido(tx: Tx, fornecedorId: string, produtoId: string, i: LinhaItemNota, usuarioId: string, motivo: string): Promise<void> {
  const [antes] = await tx<{ produtoId: string; fatorConversao: number; unidade: string }[]>`
    SELECT produto_id, fator_conversao, unidade FROM produto_fornecedor_apelido WHERE fornecedor_id = ${fornecedorId} AND codigo_fornecedor = ${i.codigoFornecedor} FOR UPDATE
  `;
  await tx`
    INSERT INTO produto_fornecedor_apelido (fornecedor_id, codigo_fornecedor, produto_id, fator_conversao, unidade, descricao, atualizado_por)
    VALUES (${fornecedorId}, ${i.codigoFornecedor}, ${produtoId}, ${i.fatorConversao}, ${i.unidade}, ${i.descricao}, ${usuarioId})
    ON CONFLICT (fornecedor_id, codigo_fornecedor) DO UPDATE SET produto_id = EXCLUDED.produto_id, fator_conversao = EXCLUDED.fator_conversao,
      unidade = EXCLUDED.unidade, descricao = EXCLUDED.descricao, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now()
  `;
  const depois = { produtoId, fatorConversao: i.fatorConversao, unidade: i.unidade };
  if (antes && antes.produtoId === produtoId && antes.fatorConversao === i.fatorConversao && antes.unidade === i.unidade) return;
  await registrarAuditoria(tx, {
    usuarioId, entidade: "produto_fornecedor_apelido", entidadeId: `${fornecedorId}:${i.codigoFornecedor}`, acao: antes ? "ALTERAR" : "CRIAR",
    ...(antes ? { antes } : {}), depois, motivo,
  });
}

/** Guarda o código de barras no produto que ainda não tem, se nenhum outro produto o usa. */
async function aprenderEan(tx: Tx, produtoId: string, i: LinhaItemNota, usuarioId: string, motivo: string): Promise<void> {
  const ean = eanDaUnidade(i, i.fatorConversao);
  if (ean === null) return;
  const [p] = await tx`
    UPDATE produto SET ean = ${ean}, atualizado_em = now()
    WHERE id = ${produtoId} AND ean IS NULL AND NOT EXISTS (SELECT 1 FROM produto WHERE ean = ${ean}) RETURNING id
  `;
  if (p) await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: produtoId, acao: "ALTERAR", antes: { ean: null }, depois: { ean }, motivo });
}
