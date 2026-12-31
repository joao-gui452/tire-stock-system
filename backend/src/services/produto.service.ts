import { criarBusca, ehNaoSeAplica, formatarMedida, NAO_SE_APLICA, validarAtributosProduto } from "@borracharia/shared";
import type { Categoria, Produto, ProdutoFiltro, ProdutoInput, ProdutoLote, ProdutoLoteDetalhes, ProdutoLoteItem, ProdutoLoteResposta, ProdutoPatch, ValorOuNa } from "@borracharia/shared";
import { sql, type Tx } from "../lib/db.js";
import { registrarAuditoria } from "../lib/audit.js";
import { ErroConflito, ErroNaoEncontrado, ErroRegraNegocio, mapearViolacaoUnica } from "../lib/erros.js";
import { listarCategorias, obterCategoria, obterCategoriaPorNome, validarAtributosOuErro } from "./categoria.service.js";

interface LinhaProduto {
  id: string;
  codigo: string | null;
  nome: string;
  categoria: string;
  categoriaId: string;
  atributos: Record<string, string | number>;
  atributosNa: string[];
  veiculo: Produto["veiculo"];
  unidade: Produto["unidade"];
  fornecedorId: string | null;
  custo: number | null;
  precoTabela: number | null;
  estoqueMinimo: number;
  ativo: boolean;
  saldo: number;
}

export function paraProduto(l: LinhaProduto): Produto {
  const pendencias: Produto["pendencias"] = [];
  if (l.custo === null) pendencias.push("CUSTO");
  if (l.precoTabela === null) pendencias.push("PRECO");
  const margem =
    l.custo !== null && l.precoTabela !== null && l.precoTabela > 0
      ? Number(((l.precoTabela - l.custo) / l.precoTabela).toFixed(4))
      : null;
  return { ...l, medida: formatarMedida(l.atributos), margem, pendencias };
}

export const MENSAGENS_UNICAS = {
  uq_produto_nome: "Já existe um produto com esse nome",
  uq_produto_codigo: "Já existe um produto com esse código",
};

/**
 * `atributos_na` do produto `p`, só com o que ainda vale: a versão anterior do sistema não conhece a marca e pode
 * ter preenchido o valor ou trocado a categoria sem limpá-la.
 */
export const COLUNA_NAO_SE_APLICA = sql`
  ARRAY(SELECT na.chave FROM unnest(p.atributos_na) WITH ORDINALITY AS na (chave, ordem)
        WHERE NOT jsonb_exists(p.atributos, na.chave)
          AND EXISTS (SELECT 1 FROM categoria_atributo ca WHERE ca.categoria_id = p.categoria_id AND ca.chave = na.chave)
        ORDER BY na.ordem) AS atributos_na
`;

const SELECT_PRODUTO = (tx: Tx | typeof sql) => tx`
  SELECT p.id, p.codigo, p.nome, c.nome AS categoria, p.categoria_id, p.atributos, ${COLUNA_NAO_SE_APLICA},
         p.veiculo, p.unidade, p.fornecedor_id,
         p.custo, p.preco_tabela, p.estoque_minimo, p.ativo, s.saldo
  FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id JOIN categoria c ON c.id = p.categoria_id
`;

export async function listarProdutos(f: ProdutoFiltro): Promise<Produto[]> {
  const linhas = await sql<LinhaProduto[]>`
    ${SELECT_PRODUTO(sql)}
    WHERE (${f.incluirInativos === true} OR p.ativo)
      AND (${f.categoria ?? null}::text IS NULL OR lower(btrim(c.nome)) = lower(btrim(${f.categoria ?? null})))
      AND (${f.abaixoMinimo !== true} OR s.saldo <= p.estoque_minimo)
    ORDER BY c.ordem, p.nome
  `;
  // A busca roda aqui, e não no SQL, para ser a mesma das telas. O cadastro de uma loja cabe folgado na memória.
  const achou = criarBusca(f.q ?? "");
  return linhas.filter(achou).map(paraProduto);
}

export async function obterProduto(id: string, tx: Tx | typeof sql = sql): Promise<Produto> {
  const [l] = await tx<LinhaProduto[]>`${SELECT_PRODUTO(tx)} WHERE p.id = ${id}`;
  if (!l) throw new ErroNaoEncontrado("Produto");
  return paraProduto(l);
}

/** Ativos e desativados, na transação já aberta. */
export async function todosOsProdutos(tx: Tx): Promise<Produto[]> {
  return (await tx<LinhaProduto[]>`${SELECT_PRODUTO(tx)}`).map(paraProduto);
}

/** Cadastra dentro de uma transação já aberta (a entrada por nota cria os produtos junto com a compra). */
export async function inserirProduto(tx: Tx, input: ProdutoInput, usuarioId: string, motivo: string): Promise<Produto> {
  const categoria = await obterCategoriaPorNome(input.categoria, tx);
  const { valores, naoSeAplica } = validarAtributosOuErro(categoria, input.atributos, input.atributosNa);
  const [criadoRow] = await tx<{ id: string }[]>`
    INSERT INTO produto (codigo, nome, categoria, categoria_id, atributos, atributos_na, veiculo, unidade, fornecedor_id, custo, preco_tabela, estoque_minimo)
    VALUES (${input.codigo}, ${input.nome.trim()}, ${categoria.nome}, ${categoria.id}, ${tx.json(valores)}, ${naoSeAplica}, ${input.veiculo}, ${input.unidade},
            ${input.fornecedorId}, ${input.custo}, ${input.precoTabela}, ${input.estoqueMinimo})
    RETURNING id
  `;
  if (!criadoRow) throw new Error("INSERT de produto não retornou linha");
  const criado = await obterProduto(criadoRow.id, tx);
  await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: criado.id, acao: "CRIAR", depois: criado, motivo });
  return criado;
}

export async function criarProduto(input: ProdutoInput, usuarioId: string): Promise<Produto> {
  try {
    return await sql.begin((tx) => inserirProduto(tx, input, usuarioId, "Cadastro de produto"));
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

/** Grava o produto já conferido e a auditoria com antes/depois. A linha tem de estar travada (`FOR UPDATE`). */
async function gravarAlteracao(tx: Tx, antes: Produto, novo: Produto, categoria: Categoria, usuarioId: string, motivo: string): Promise<Produto> {
  await tx`
    UPDATE produto SET codigo = ${novo.codigo}, nome = ${novo.nome.trim()}, categoria = ${categoria.nome},
      categoria_id = ${categoria.id}, atributos = ${tx.json(novo.atributos)}, atributos_na = ${novo.atributosNa},
      veiculo = ${novo.veiculo}, unidade = ${novo.unidade}, fornecedor_id = ${novo.fornecedorId},
      custo = ${novo.custo}, preco_tabela = ${novo.precoTabela}, estoque_minimo = ${novo.estoqueMinimo},
      atualizado_em = now()
    WHERE id = ${antes.id}
  `;
  const depois = await obterProduto(antes.id, tx);
  await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: antes.id, acao: "ALTERAR", antes, depois, motivo });
  return depois;
}

/** O cadastro que saiu numa junção é só histórico: o custo dele, por exemplo, ainda conta no lucro passado. */
async function exigirNaoJuntados(tx: Tx, ids: readonly string[]): Promise<void> {
  const [p] = await tx<{ nome: string; destino: string }[]>`
    SELECT p.nome, d.nome AS destino FROM produto p JOIN produto d ON d.id = p.juntado_em WHERE p.id = ANY(${[...ids]}) LIMIT 1
  `;
  if (p) throw new ErroRegraNegocio(`"${p.nome}" foi juntado a "${p.destino}" e não pode ser alterado. Mude o "${p.destino}" ou desfaça a junção.`);
}

/** Alteração com motivo obrigatório, numa transação já aberta: grava antes/depois na auditoria. */
export async function alterarProduto(tx: Tx, id: string, patch: ProdutoPatch, usuarioId: string): Promise<Produto> {
  const { motivo, ...campos } = patch;
  const [bloqueado] = await tx`SELECT id FROM produto WHERE id = ${id} FOR UPDATE`;
  if (!bloqueado) throw new ErroNaoEncontrado("Produto");
  await exigirNaoJuntados(tx, [id]);
  const antes = await obterProduto(id, tx);
  const novo = { ...antes, ...campos };
  const mudouCategoria = campos.categoria !== undefined && campos.categoria.trim().toLowerCase() !== antes.categoria.toLowerCase();
  const categoria = mudouCategoria ? await obterCategoriaPorNome(novo.categoria, tx) : await obterCategoria(antes.categoriaId, tx);
  // Atributos só são conferidos (inclusive os obrigatórios) quando o pedido mexe neles ou na categoria:
  // assim editar o preço de um produto antigo sem aro cadastrado não trava.
  let { atributos, atributosNa } = antes;
  if (campos.atributos !== undefined || campos.atributosNa !== undefined || mudouCategoria) {
    const ativa = (k: string, valor: boolean) => categoria.atributos.some((a) => a.chave === k && a.ativo === valor);
    // Ocultar um atributo é reversível: o que ele tinha (valor ou "não se aplica") continua guardado.
    const ocultos = Object.fromEntries(Object.entries(antes.atributos).filter(([k]) => ativa(k, false)));
    const pedidos = campos.atributos ?? Object.fromEntries(Object.entries(antes.atributos).filter(([k]) => mudouCategoria || ativa(k, true)));
    // Sem marcas no pedido, ficam as que ainda servem: preencher o valor ou trocar de categoria tira a marca.
    const marcas = campos.atributosNa ?? antes.atributosNa.filter((k) => ativa(k, true) && (pedidos[k] ?? "") === "");
    const validos = validarAtributosOuErro(categoria, pedidos, marcas);
    atributos = { ...ocultos, ...validos.valores };
    atributosNa = [...antes.atributosNa.filter((k) => ativa(k, false)), ...validos.naoSeAplica];
  }
  return gravarAlteracao(tx, antes, { ...novo, atributos, atributosNa }, categoria, usuarioId, motivo);
}

export async function atualizarProduto(id: string, patch: ProdutoPatch, usuarioId: string): Promise<Produto> {
  try {
    return await sql.begin((tx) => alterarProduto(tx, id, patch, usuarioId));
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

const CAMPOS_DO_LOTE = ["custo", "precoTabela", "estoqueMinimo"] as const;
type Conflitos = NonNullable<ProdutoLoteDetalhes["conflitos"]>;
type Invalidos = NonNullable<ProdutoLoteDetalhes["invalidos"]>;

/**
 * Aplica as mudanças pedidas sobre o produto como está AGORA no banco: atributo que não veio no pedido fica como
 * está. Campo diferente do que a pessoa viu (`de`) é conflito, a não ser que já tenha o valor pedido. Função pura.
 */
export function aplicarItemDoLote(antes: Produto, item: ProdutoLoteItem, categoria: Categoria): { novo: Produto; mudou: boolean; conflitos: Conflitos; invalidos: Invalidos } {
  const conflitos: Conflitos = [];
  const invalidos: Invalidos = [];
  const novo: Produto = { ...antes };
  let mudou = false;
  const igual = (a: ValorOuNa, b: ValorOuNa): boolean => a === b || (ehNaoSeAplica(a) && ehNaoSeAplica(b));
  /** O valor pedido deve ser gravado? */
  const conferir = (campo: string, atual: ValorOuNa, { de, para }: { de: ValorOuNa; para: ValorOuNa }): boolean => {
    if (igual(atual, para)) return false;
    if (!igual(atual, de)) conflitos.push({ id: antes.id, nome: antes.nome, campo, atual });
    else mudou = true;
    return igual(atual, de);
  };

  for (const campo of CAMPOS_DO_LOTE) {
    const m = item[campo];
    if (m && conferir(campo, antes[campo], m)) Object.assign(novo, { [campo]: m.para });
  }

  const atributos = new Map(Object.entries(antes.atributos));
  const marcas = new Set(antes.atributosNa);
  for (const [chave, m] of Object.entries(item.atributos ?? {})) {
    const campo = `attr:${chave}`;
    // Só a chave enviada é conferida: completar um atributo por vez não pode travar pelos outros que ainda faltam.
    const definicao = categoria.atributos.filter((a) => a.chave === chave);
    const dispensar = ehNaoSeAplica(m.para);
    const { valores, erros } = validarAtributosProduto(definicao, ehNaoSeAplica(m.para) ? {} : { [chave]: m.para }, {
      categoria: categoria.nome, exigirObrigatorios: true, naoSeAplica: dispensar ? [chave] : [],
    });
    if (erros[0]) {
      invalidos.push({ id: antes.id, campo, mensagem: erros[0] });
      continue;
    }
    const para = valores[chave] ?? null;
    const atual = marcas.has(chave) ? NAO_SE_APLICA : atributos.get(chave) ?? null;
    if (!conferir(campo, atual, { de: m.de === "" ? null : m.de, para: dispensar ? NAO_SE_APLICA : para })) continue;
    if (para === null) atributos.delete(chave);
    else atributos.set(chave, para);
    if (dispensar) marcas.add(chave);
    else marcas.delete(chave);
  }
  novo.atributos = Object.fromEntries(atributos);
  novo.atributosNa = [...marcas];
  return { novo, mudou, conflitos, invalidos };
}

/** Vários produtos numa transação só, com auditoria por produto: qualquer conflito ou valor inválido desfaz tudo. */
export async function atualizarProdutosEmLote({ motivo, itens }: ProdutoLote, usuarioId: string): Promise<ProdutoLoteResposta> {
  return sql.begin(async (tx) => {
    // Trava em ordem de id: dois lotes ao mesmo tempo esperam um pelo outro em vez de se bloquearem.
    await tx`SELECT id FROM produto WHERE id = ANY(${itens.map((i) => i.id)}) ORDER BY id FOR UPDATE`;
    await exigirNaoJuntados(tx, itens.map((i) => i.id));
    const linhas = await tx<LinhaProduto[]>`${SELECT_PRODUTO(tx)} WHERE p.id = ANY(${itens.map((i) => i.id)})`;
    const produtos = new Map(linhas.map((l) => [l.id, paraProduto(l)]));
    const categorias = new Map((await listarCategorias(tx)).map((c) => [c.id, c]));

    const conflitos: Conflitos = [];
    const invalidos: Invalidos = [];
    const alteracoes: { antes: Produto; novo: Produto; categoria: Categoria }[] = [];
    for (const item of itens) {
      const antes = produtos.get(item.id);
      const categoria = antes && categorias.get(antes.categoriaId);
      if (!antes || !categoria) {
        invalidos.push({ id: item.id, campo: null, mensagem: "Produto não encontrado" });
        continue;
      }
      const r = aplicarItemDoLote(antes, item, categoria);
      conflitos.push(...r.conflitos);
      invalidos.push(...r.invalidos);
      if (r.mudou) alteracoes.push({ antes, novo: r.novo, categoria });
    }
    if (invalidos.length > 0) throw new ErroRegraNegocio("Há valores que não podem ser gravados. Nada foi salvo.", { invalidos } satisfies ProdutoLoteDetalhes);
    if (conflitos.length > 0) throw new ErroConflito("Outra pessoa mudou estes dados enquanto você editava. Nada foi salvo.", { conflitos } satisfies ProdutoLoteDetalhes);

    for (const a of alteracoes) await gravarAlteracao(tx, a.antes, a.novo, a.categoria, usuarioId, motivo);
    return { atualizados: alteracoes.length };
  });
}

export async function desativarProduto(id: string, motivo: string, usuarioId: string): Promise<void> {
  await sql.begin(async (tx) => {
    const [r] = await tx`UPDATE produto SET ativo = false, atualizado_em = now() WHERE id = ${id} AND ativo RETURNING id`;
    if (!r) throw new ErroNaoEncontrado("Produto");
    await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: id, acao: "DESATIVAR", motivo });
  });
}
