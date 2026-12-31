import type {
  AtributoEntrada,
  Categoria,
  CategoriaAtributo,
  CategoriaInput,
  CategoriaPatch,
  ResultadoValidacaoAtributos,
} from "@borracharia/shared";
import { MENSAGEM_OPCIONAL_OBRIGATORIO, validarAtributosProduto } from "@borracharia/shared";
import { sql, type Tx } from "../lib/db.js";
import { registrarAuditoria } from "../lib/audit.js";
import { ErroConflito, ErroNaoEncontrado, ErroRegraNegocio, mapearViolacaoUnica } from "../lib/erros.js";

type Executor = Tx | typeof sql;

interface LinhaCategoria {
  id: string;
  nome: string;
  grupo: string | null;
  ordem: number;
  ativa: boolean;
  totalProdutos: number;
}

interface LinhaAtributo extends CategoriaAtributo {
  categoriaId: string;
}

export const MENSAGENS_UNICAS_CATEGORIA = {
  uq_categoria_nome: "Já existe uma categoria com esse nome",
  uq_categoria_nome_exato: "Já existe uma categoria com esse nome",
  uq_categoria_atributo_chave: "Já existe um atributo com essa chave nesta categoria",
};

async function carregar(tx: Executor, id: string | null): Promise<Categoria[]> {
  const linhas = await tx<LinhaCategoria[]>`
    SELECT c.id, c.nome, c.grupo, c.ordem, c.ativa,
           (SELECT count(*)::int FROM produto p WHERE p.categoria_id = c.id) AS total_produtos
    FROM categoria c
    WHERE (${id}::uuid IS NULL OR c.id = ${id})
    ORDER BY c.ordem, lower(c.nome)
  `;
  const atributos = await tx<LinhaAtributo[]>`
    SELECT id, categoria_id, chave, rotulo, tipo, opcoes, sufixo, obrigatorio, cobrar, ordem, ativo
    FROM categoria_atributo
    WHERE (${id}::uuid IS NULL OR categoria_id = ${id})
    ORDER BY ordem, rotulo
  `;
  return linhas.map((c) => ({
    ...c,
    atributos: atributos.filter((a) => a.categoriaId === c.id).map(({ categoriaId: _ignorado, ...a }) => a),
  }));
}

export const listarCategorias = (tx: Executor = sql): Promise<Categoria[]> => carregar(tx, null);

export async function obterCategoria(id: string, tx: Executor = sql): Promise<Categoria> {
  const [c] = await carregar(tx, id);
  if (!c) throw new ErroNaoEncontrado("Categoria");
  return c;
}

/** Busca por NOME (sem diferenciar caixa/espaços). Só aceita categoria ativa quando `exigirAtiva`. */
export async function obterCategoriaPorNome(nome: string, tx: Executor = sql, exigirAtiva = true): Promise<Categoria> {
  const [achada] = await tx<{ id: string }[]>`SELECT id FROM categoria WHERE lower(btrim(nome)) = lower(btrim(${nome}))`;
  if (!achada) throw new ErroRegraNegocio(`A categoria "${nome}" não existe. Cadastre a categoria antes de usá-la.`);
  const categoria = await obterCategoria(achada.id, tx);
  if (exigirAtiva && !categoria.ativa) throw new ErroRegraNegocio(`A categoria "${categoria.nome}" está oculta e não aceita novos produtos`);
  return categoria;
}

/** Valida os atributos de um produto; qualquer problema vira ErroRegraNegocio com mensagem em português. */
export function validarAtributosOuErro(
  categoria: Categoria,
  atributos: Readonly<Record<string, string | number | null>>,
  naoSeAplica: readonly string[],
): Pick<ResultadoValidacaoAtributos, "valores" | "naoSeAplica"> {
  const { erros, ...validos } = validarAtributosProduto(categoria.atributos, atributos, { categoria: categoria.nome, exigirObrigatorios: true, naoSeAplica });
  if (erros.length > 0) throw new ErroRegraNegocio(erros.join("; "), { erros });
  return validos;
}

async function inserirAtributo(tx: Tx, categoriaId: string, a: AtributoEntrada, ordem: number): Promise<void> {
  await tx`
    INSERT INTO categoria_atributo (categoria_id, chave, rotulo, tipo, opcoes, sufixo, obrigatorio, cobrar, ordem)
    VALUES (${categoriaId}, ${a.chave}, ${a.rotulo.trim()}, ${a.tipo},
            ${a.opcoes === null ? null : tx.json(a.opcoes)}, ${a.sufixo}, ${a.obrigatorio}, ${a.cobrar}, ${ordem})
  `;
}

/** Cria numa transação já aberta (o comando de características aplica tudo numa só). */
export async function inserirCategoria(tx: Tx, input: CategoriaInput, usuarioId: string): Promise<Categoria> {
  const [criada] = await tx<{ id: string }[]>`
    INSERT INTO categoria (nome, grupo, ordem)
    VALUES (${input.nome.trim()}, ${input.grupo}, (SELECT COALESCE(max(ordem), 0) + 1 FROM categoria))
    RETURNING id
  `;
  if (!criada) throw new Error("INSERT de categoria não retornou linha");
  for (const [i, a] of input.atributos.entries()) await inserirAtributo(tx, criada.id, a, i + 1);
  const depois = await obterCategoria(criada.id, tx);
  await registrarAuditoria(tx, { usuarioId, entidade: "categoria", entidadeId: criada.id, acao: "CRIAR", depois, motivo: input.motivo });
  return depois;
}

export async function criarCategoria(input: CategoriaInput, usuarioId: string): Promise<Categoria> {
  try {
    return await sql.begin((tx) => inserirCategoria(tx, input, usuarioId));
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS_CATEGORIA);
  }
}

/** Altera numa transação já aberta. */
export async function alterarCategoria(tx: Tx, id: string, patch: CategoriaPatch, usuarioId: string): Promise<Categoria> {
  const [bloqueada] = await tx`SELECT id FROM categoria WHERE id = ${id} FOR UPDATE`;
  if (!bloqueada) throw new ErroNaoEncontrado("Categoria");
  const antes = await obterCategoria(id, tx);

  await tx`
    UPDATE categoria SET
      nome = ${patch.nome?.trim() ?? antes.nome},
      grupo = ${patch.grupo === undefined ? antes.grupo : patch.grupo},
      ordem = ${patch.ordem ?? antes.ordem},
      ativa = ${patch.ativa ?? antes.ativa}
    WHERE id = ${id}
  `;

  let proximaOrdem = antes.atributos.reduce((m, a) => Math.max(m, a.ordem), 0) + 1;
  for (const novo of patch.novosAtributos ?? []) {
    if (antes.atributos.some((a) => a.chave === novo.chave)) {
      throw new ErroConflito(`Já existe o atributo "${novo.chave}" na categoria "${antes.nome}"`);
    }
    await inserirAtributo(tx, id, novo, proximaOrdem++);
  }

  for (const edicao of patch.atributos ?? []) {
    const atual = antes.atributos.find((a) => a.chave === edicao.chave);
    if (!atual) throw new ErroRegraNegocio(`O atributo "${edicao.chave}" não existe na categoria "${antes.nome}"`);
    const obrigatorio = edicao.obrigatorio ?? atual.obrigatorio;
    const cobrar = edicao.cobrar ?? atual.cobrar;
    if (obrigatorio && !cobrar) throw new ErroRegraNegocio(`${atual.rotulo}: ${MENSAGEM_OPCIONAL_OBRIGATORIO.toLowerCase()}`);
    if (edicao.opcoes !== undefined) {
      if (atual.tipo !== "lista") throw new ErroRegraNegocio(`${atual.rotulo} não é uma lista e não tem opções`);
      const removidas = (atual.opcoes ?? []).filter((o) => !edicao.opcoes?.includes(o));
      if (removidas.length > 0) {
        const [uso] = await tx<{ total: number }[]>`
          SELECT count(*)::int AS total FROM produto
          WHERE categoria_id = ${id} AND atributos ->> ${atual.chave} = ANY(${removidas})
        `;
        if (uso && uso.total > 0) {
          throw new ErroRegraNegocio(`Não dá para remover opções de ${atual.rotulo} que estão em uso em ${uso.total} produto(s): ${removidas.join(", ")}`);
        }
      }
    }
    await tx`
      UPDATE categoria_atributo SET
        rotulo = ${edicao.rotulo?.trim() ?? atual.rotulo},
        opcoes = ${edicao.opcoes === undefined ? (atual.opcoes === null ? null : tx.json(atual.opcoes)) : tx.json(edicao.opcoes)},
        sufixo = ${edicao.sufixo === undefined ? atual.sufixo : edicao.sufixo},
        obrigatorio = ${obrigatorio},
        cobrar = ${cobrar},
        ordem = ${edicao.ordem ?? atual.ordem},
        ativo = ${edicao.ativo ?? atual.ativo}
      WHERE categoria_id = ${id} AND chave = ${edicao.chave}
    `;
  }

  const depois = await obterCategoria(id, tx);
  await registrarAuditoria(tx, { usuarioId, entidade: "categoria", entidadeId: id, acao: "ALTERAR", antes, depois, motivo: patch.motivo });
  return depois;
}

export async function atualizarCategoria(id: string, patch: CategoriaPatch, usuarioId: string): Promise<Categoria> {
  try {
    return await sql.begin((tx) => alterarCategoria(tx, id, patch, usuarioId));
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS_CATEGORIA);
  }
}

/** Só categoria sem nenhum produto (ativo ou não) pode ser apagada; senão, oculte-a (`ativa: false`). */
export async function removerCategoria(tx: Tx, id: string, motivo: string, usuarioId: string): Promise<void> {
  const [bloqueada] = await tx`SELECT id FROM categoria WHERE id = ${id} FOR UPDATE`;
  if (!bloqueada) throw new ErroNaoEncontrado("Categoria");
  const antes = await obterCategoria(id, tx);
  if (antes.totalProdutos > 0) {
    throw new ErroRegraNegocio(
      `A categoria "${antes.nome}" tem ${antes.totalProdutos} produto(s) e não pode ser apagada. Oculte a categoria ou mova os produtos para outra.`,
    );
  }
  await tx`DELETE FROM categoria_atributo WHERE categoria_id = ${id}`;
  await tx`DELETE FROM categoria WHERE id = ${id}`;
  await registrarAuditoria(tx, { usuarioId, entidade: "categoria", entidadeId: id, acao: "APAGAR", antes, motivo });
}

export async function apagarCategoria(id: string, motivo: string, usuarioId: string): Promise<void> {
  await sql.begin((tx) => removerCategoria(tx, id, motivo, usuarioId));
}
