import { z } from "zod";
import { FATOR_JUNCAO_MAX, type DesfazerJuncao, type DesfazerJuncaoResposta, type JuncaoProduto, type JuntarProdutos, type Produto } from "@borracharia/shared";
import { registrarAuditoria } from "../lib/audit.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroConflito, ErroNaoEncontrado, ErroRegraNegocio, mapearViolacaoUnica } from "../lib/erros.js";
import { registrarMovimentos } from "./estoque.service.js";
import { MENSAGENS_UNICAS, obterProduto } from "./produto.service.js";

const ORIGEM = "juntar";
const NOME_MAX = 120;
/** Limite de `produto_fornecedor_apelido.fator_conversao` (numeric(10,4)). */
const FATOR_APELIDO_MAX = 999_999;

interface LinhaJuncao {
  id: string;
  nome: string;
  ativo: boolean;
  codigo: string | null;
  ean: string | null;
  precoTabela: number | null;
  juntadoEm: string | null;
  fatorJuncao: number | null;
  saldo: number;
}

/**
 * O que é preciso para desfazer, gravado em `auditoria.depois` da junção. A auditoria só aceita inserção, então
 * é uma fonte segura; o formato é conferido ao ler.
 */
const registroJuncaoSchema = z.object({
  juntadoEm: z.string().uuid(),
  fator: z.number().int(),
  nomeOriginal: z.string(),
  codigoPassou: z.string().nullable(),
  eanPassou: z.string().nullable(),
  /** Preço do que fica, se mudou na junção. */
  preco: z.object({ de: z.number().nullable(), para: z.number() }).nullable(),
  /** Códigos de fornecedor que apontavam para o que saiu, com o fator de antes. */
  apelidos: z.array(z.object({ fornecedorId: z.string().uuid(), codigoFornecedor: z.string(), fator: z.number() })),
  /** Cadastros que já tinham sido juntados ao que saiu, com o fator de antes. */
  juntados: z.array(z.object({ id: z.string().uuid(), fator: z.number().int() })),
});
type RegistroJuncao = z.infer<typeof registroJuncaoSchema>;

const daFamilia = (tx: Tx, ids: readonly string[]) => tx`
  (p.id = ANY(${ids as string[]}) OR p.juntado_em = ANY(${ids as string[]}) OR p.id IN (SELECT d.juntado_em FROM produto d WHERE d.id = ANY(${ids as string[]})))
`;

/**
 * Trava os produtos, os destinos deles e os que foram juntados a eles, em ordem de id (a mesma do resto do
 * sistema, sem deadlock), e devolve como estão DEPOIS da trava. Se uma junção terminou enquanto esperávamos, o
 * conjunto mudou e o pedido é recusado: travar o que falta agora seria fora de ordem.
 */
export async function travarFamilia(tx: Tx, ids: readonly string[]): Promise<Map<string, LinhaJuncao>> {
  const travados = await tx<{ id: string }[]>`SELECT p.id FROM produto p WHERE ${daFamilia(tx, ids)} ORDER BY p.id FOR UPDATE`;
  const linhas = await tx<LinhaJuncao[]>`
    SELECT p.id, p.nome, p.ativo, p.codigo, p.ean, p.preco_tabela, p.juntado_em, p.fator_juncao, s.saldo
    FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id WHERE ${daFamilia(tx, ids)}
  `;
  const comTrava = new Set(travados.map((t) => t.id));
  if (linhas.some((l) => !comTrava.has(l.id))) throw new ErroConflito("Um destes produtos acabou de ser juntado a outro. Confira e tente de novo.");
  return new Map(linhas.map((l) => [l.id, l]));
}

function pegar(linhas: ReadonlyMap<string, LinhaJuncao>, id: string): LinhaJuncao {
  const l = linhas.get(id);
  if (!l) throw new ErroNaoEncontrado("Produto");
  return l;
}

function exigirLivre(p: LinhaJuncao, linhas: ReadonlyMap<string, LinhaJuncao>): void {
  if (p.juntadoEm) throw new ErroConflito(`"${p.nome}" já foi juntado a "${pegar(linhas, p.juntadoEm).nome}". Use esse no lugar.`);
  if (!p.ativo) throw new ErroRegraNegocio(`"${p.nome}" está inativo`);
}

/** Nota em revisão guarda o produto e o fator: mudar o cadastro por baixo faria a entrada sair errada. */
async function exigirSemNotaPendente(tx: Tx, p: LinhaJuncao): Promise<void> {
  const notas = await tx<{ numero: number; emitenteNome: string }[]>`
    SELECT DISTINCT n.numero, n.emitente_nome FROM nota_fiscal n JOIN nota_fiscal_item i ON i.nota_fiscal_id = n.id
    WHERE n.status = 'PENDENTE' AND i.produto_id = ${p.id} ORDER BY n.numero
  `;
  if (notas.length === 0) return;
  const quais = notas.map((n) => `nº ${n.numero} (${n.emitenteNome})`).join(", ");
  throw new ErroConflito(`"${p.nome}" está em nota fiscal ainda em revisão: ${quais}. Lance ou descarte a nota, ou troque o produto nela, e tente de novo.`);
}

function exigirEstoqueVisto(p: LinhaJuncao, visto: number): void {
  if (p.saldo !== visto) {
    throw new ErroConflito(`O estoque de "${p.nome}" mudou de ${visto} para ${p.saldo} enquanto você preenchia. Conte a prateleira de novo.`);
  }
}

/** AJUSTE que leva cada produto (já travado) à quantidade pedida. O livro-razão nunca é reescrito. */
async function ajustarPara(tx: Tx, alvos: readonly { produto: LinhaJuncao; quantidade: number; motivo: string }[], usuarioId: string): Promise<void> {
  const mudam = alvos.filter((a) => a.quantidade !== a.produto.saldo);
  for (const a of mudam) {
    await registrarMovimentos(
      tx,
      [{ produtoId: a.produto.id, tipo: "AJUSTE", quantidade: a.quantidade - a.produto.saldo, precoUnitario: null }],
      { motivo: a.motivo, usuarioId, origem: ORIGEM, permitirInativo: true },
    );
  }
}

/** "Pneu X (juntado)", ou "(juntado 2)" se já houver: libera o nome antigo sem passar do tamanho do cadastro. */
async function nomeDeJuntado(tx: Tx, nome: string): Promise<string> {
  for (let n = 1; ; n++) {
    const sufixo = n === 1 ? " (juntado)" : ` (juntado ${n})`;
    const candidato = `${nome.slice(0, NOME_MAX - sufixo.length).trimEnd()}${sufixo}`;
    const [usado] = await tx`SELECT 1 FROM produto WHERE lower(btrim(nome)) = lower(${candidato})`;
    if (!usado) return candidato;
  }
}

/** Junta `saiId` a `ficaId` numa transação só. Ver docs/CARACTERISTICAS.md, seção 4. */
export async function juntarProdutos(ficaId: string, pedido: JuntarProdutos, usuarioId: string): Promise<Produto> {
  const { saiId, fator, motivo } = pedido;
  if (saiId === ficaId) throw new ErroRegraNegocio("Escolha outro cadastro: um produto não pode ser juntado a ele mesmo");
  try {
    return await sql.begin(async (tx) => {
      const linhas = await travarFamilia(tx, [ficaId, saiId]);
      const fica = pegar(linhas, ficaId);
      const sai = pegar(linhas, saiId);
      exigirLivre(fica, linhas);
      exigirLivre(sai, linhas);
      await exigirSemNotaPendente(tx, sai);
      exigirEstoqueVisto(fica, pedido.estoqueVisto.fica);
      exigirEstoqueVisto(sai, pedido.estoqueVisto.sai);

      const juntados = [...linhas.values()].flatMap((l) => (l.juntadoEm === saiId ? [{ id: l.id, nome: l.nome, fator: l.fatorJuncao ?? 1 }] : []));
      const grande = juntados.find((j) => j.fator * fator > FATOR_JUNCAO_MAX);
      if (grande) throw new ErroRegraNegocio(`"${grande.nome}" já tinha sido juntado com ${grande.fator} por unidade: com mais ${fator}, passa do limite de ${FATOR_JUNCAO_MAX}`);

      const antesFica = await obterProduto(ficaId, tx);
      const antesSai = await obterProduto(saiId, tx);
      await ajustarPara(tx, [
        { produto: sai, quantidade: 0, motivo: `Juntado a "${fica.nome}": ${motivo}` },
        { produto: fica, quantidade: pedido.quantidadeContada, motivo: `Contagem ao juntar "${sai.nome}": ${motivo}` },
      ], usuarioId);

      const apelidos = await tx<RegistroJuncao["apelidos"]>`
        SELECT fornecedor_id, codigo_fornecedor, fator_conversao AS fator FROM produto_fornecedor_apelido WHERE produto_id = ${saiId} ORDER BY id FOR UPDATE
      `;
      const apelidoGrande = apelidos.find((a) => a.fator * fator > FATOR_APELIDO_MAX);
      if (apelidoGrande) throw new ErroRegraNegocio(`O código "${apelidoGrande.codigoFornecedor}" do fornecedor ficaria com unidades demais: confira o fator`);
      await tx`
        UPDATE produto_fornecedor_apelido SET produto_id = ${ficaId}, fator_conversao = fator_conversao * ${fator}, atualizado_por = ${usuarioId}, atualizado_em = now()
        WHERE produto_id = ${saiId}
      `;

      // Código e código de barras identificam a UNIDADE: com fator diferente de 1 seriam os da caixa.
      const codigoPassou = fator === 1 && fica.codigo === null ? sai.codigo : null;
      const eanPassou = fator === 1 && fica.ean === null ? sai.ean : null;
      const preco = pedido.precoTabela === undefined || pedido.precoTabela === fica.precoTabela ? null : { de: fica.precoTabela, para: pedido.precoTabela };

      // Primeiro o que sai: os índices únicos de nome, código e código de barras são conferidos a cada comando.
      await tx`
        UPDATE produto SET nome = ${await nomeDeJuntado(tx, sai.nome)}, codigo = ${codigoPassou ? null : sai.codigo}, ean = ${eanPassou ? null : sai.ean},
               ativo = false, juntado_em = ${ficaId}, fator_juncao = ${fator}, atualizado_em = now()
        WHERE id = ${saiId}
      `;
      await tx`UPDATE produto SET juntado_em = ${ficaId}, fator_juncao = fator_juncao * ${fator}, atualizado_em = now() WHERE juntado_em = ${saiId}`;
      await tx`
        UPDATE produto SET codigo = ${codigoPassou ?? fica.codigo}, ean = ${eanPassou ?? fica.ean}, preco_tabela = ${preco ? preco.para : fica.precoTabela}, atualizado_em = now()
        WHERE id = ${ficaId}
      `;

      const registro: RegistroJuncao = {
        juntadoEm: ficaId, fator, nomeOriginal: sai.nome, codigoPassou, eanPassou, preco,
        apelidos: [...apelidos], juntados: juntados.map((j) => ({ id: j.id, fator: j.fator })),
      };
      const depoisFica = await obterProduto(ficaId, tx);
      await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: saiId, acao: "JUNTAR", antes: { ...antesSai, ean: sai.ean }, depois: registro, motivo });
      await registrarAuditoria(tx, {
        usuarioId, entidade: "produto", entidadeId: ficaId, acao: "RECEBER_JUNCAO", antes: { ...antesFica, ean: fica.ean },
        depois: { ...depoisFica, ean: eanPassou ?? fica.ean, recebeu: saiId, fator, quantidadeContada: pedido.quantidadeContada }, motivo,
      });
      return depoisFica;
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
}

interface JuncaoGravada { auditoriaId: number; em: Date; registro: RegistroJuncao }

/** A junção em vigor de cada produto: a última gravada (uma nova só existe depois de desfazer a anterior). */
async function lerJuncoes(tx: Tx | typeof sql, ids: readonly string[]): Promise<Map<string, JuncaoGravada>> {
  const linhas = await tx<{ entidadeId: string; id: string; depois: unknown; criadoEm: Date }[]>`
    SELECT DISTINCT ON (entidade_id) entidade_id, id::text AS id, depois, criado_em FROM auditoria
    WHERE entidade = 'produto' AND entidade_id = ANY(${ids as string[]}) AND acao = 'JUNTAR' ORDER BY entidade_id, auditoria.id DESC
  `;
  return new Map(linhas.map((l) => [l.entidadeId, { auditoriaId: Number(l.id), em: l.criadoEm, registro: registroJuncaoSchema.parse(l.depois) }]));
}

async function lerJuncao(tx: Tx | typeof sql, id: string): Promise<JuncaoGravada> {
  const j = (await lerJuncoes(tx, [id])).get(id);
  if (!j) throw new Error(`produto ${id} juntado sem auditoria da junção`);
  return j;
}

/**
 * Volta o cadastro que tinha saído. As vendas antigas voltam sozinhas para ele (são da view); o estoque dos dois
 * é contado de novo, porque o que se vendeu ou comprou desde a junção não diz de qual dos dois era.
 */
export async function desfazerJuncao(saiId: string, pedido: DesfazerJuncao, usuarioId: string): Promise<DesfazerJuncaoResposta> {
  const { motivo } = pedido;
  const avisos: string[] = [];
  try {
    await sql.begin(async (tx) => {
      // Com o destino junto, a trava alcança também os outros cadastros que foram para ele.
      const [antes] = await tx<{ juntadoEm: string | null }[]>`SELECT juntado_em FROM produto WHERE id = ${saiId}`;
      const linhas = await travarFamilia(tx, antes?.juntadoEm ? [saiId, antes.juntadoEm] : [saiId]);
      const sai = pegar(linhas, saiId);
      if (!sai.juntadoEm || !sai.fatorJuncao || sai.juntadoEm !== antes?.juntadoEm) {
        throw new ErroConflito(`A situação de "${sai.nome}" mudou em outra tela. Abra o produto de novo e confira.`);
      }
      const fica = pegar(linhas, sai.juntadoEm);
      await exigirSemNotaPendente(tx, fica);
      exigirEstoqueVisto(fica, pedido.estoqueVisto);
      const { registro, auditoriaId } = await lerJuncao(tx, saiId);

      const [nomeUsado] = await tx`SELECT 1 FROM produto WHERE lower(btrim(nome)) = lower(btrim(${registro.nomeOriginal})) AND id <> ${saiId}`;
      if (nomeUsado) throw new ErroConflito(`Já existe outro produto chamado "${registro.nomeOriginal}". Mude o nome dele antes de desfazer.`);

      const antesFica = await obterProduto(fica.id, tx);
      const antesSai = await obterProduto(saiId, tx);

      await ajustarPara(tx, [
        { produto: fica, quantidade: pedido.contada.fica, motivo: `Contagem ao separar "${registro.nomeOriginal}": ${motivo}` },
        { produto: sai, quantidade: pedido.contada.sai, motivo: `Separado de "${fica.nome}": ${motivo}` },
      ], usuarioId);

      // Só volta o que ainda está como a junção deixou: o que mudou depois foi decisão de alguém.
      let apelidosQueFicam = 0;
      for (const a of registro.apelidos) {
        const [voltou] = await tx`
          UPDATE produto_fornecedor_apelido SET produto_id = ${saiId}, fator_conversao = ${a.fator}, atualizado_por = ${usuarioId}, atualizado_em = now()
          WHERE fornecedor_id = ${a.fornecedorId} AND codigo_fornecedor = ${a.codigoFornecedor}
            AND produto_id = ${fica.id} AND fator_conversao = ${a.fator}::numeric * ${sai.fatorJuncao}::int
          RETURNING id
        `;
        if (!voltou) apelidosQueFicam++;
      }
      if (apelidosQueFicam > 0) avisos.push(`${apelidosQueFicam} código(s) de fornecedor não voltaram porque mudaram depois da junção.`);

      const codigoVolta = registro.codigoPassou !== null && fica.codigo === registro.codigoPassou;
      const eanVolta = registro.eanPassou !== null && fica.ean === registro.eanPassou;
      const { preco } = registro;
      const precoVolta = preco !== null && registro.juntadoEm === fica.id && fica.precoTabela === preco.para;
      if (preco && !precoVolta) avisos.push(`O preço de "${fica.nome}" continua como está, porque mudou depois da junção.`);
      await tx`
        UPDATE produto SET codigo = ${codigoVolta ? null : fica.codigo}, ean = ${eanVolta ? null : fica.ean},
               preco_tabela = ${precoVolta ? preco.de : fica.precoTabela}, atualizado_em = now()
        WHERE id = ${fica.id}
      `;

      const livre = async (coluna: "codigo" | "ean", valor: string | null, rotulo: string): Promise<string | null> => {
        if (valor === null) return null;
        const [outro] = await tx<{ nome: string }[]>`SELECT nome FROM produto WHERE ${tx(coluna)} = ${valor} AND id <> ${saiId}`;
        if (outro) avisos.push(`O ${rotulo} ${valor} não voltou: está em "${outro.nome}".`);
        return outro ? null : valor;
      };
      const codigo = await livre("codigo", registro.codigoPassou ?? sai.codigo, "código");
      const ean = await livre("ean", registro.eanPassou ?? sai.ean, "código de barras");
      await tx`
        UPDATE produto SET nome = ${registro.nomeOriginal}, codigo = ${codigo}, ean = ${ean}, ativo = true, juntado_em = NULL, fator_juncao = NULL, atualizado_em = now()
        WHERE id = ${saiId}
      `;

      // Quem veio junto volta para este, a não ser que tenha sido desfeito (e talvez juntado de novo) à parte.
      const atuais = await lerJuncoes(tx, registro.juntados.map((j) => j.id));
      for (const j of registro.juntados) {
        const juncao = atuais.get(j.id);
        if (linhas.get(j.id)?.juntadoEm !== fica.id || !juncao || juncao.auditoriaId > auditoriaId) continue;
        await tx`UPDATE produto SET juntado_em = ${saiId}, fator_juncao = ${j.fator}, atualizado_em = now() WHERE id = ${j.id}`;
      }

      await registrarAuditoria(tx, { usuarioId, entidade: "produto", entidadeId: saiId, acao: "DESFAZER_JUNCAO", antes: antesSai, depois: await obterProduto(saiId, tx), motivo });
      await registrarAuditoria(tx, {
        usuarioId, entidade: "produto", entidadeId: fica.id, acao: "DEVOLVER_JUNCAO", antes: antesFica,
        depois: { ...(await obterProduto(fica.id, tx)), devolveu: saiId }, motivo,
      });
    });
  } catch (err) {
    return mapearViolacaoUnica(err, MENSAGENS_UNICAS);
  }
  return { avisos };
}

/** Situação da junção para a página do produto e para a comparação lado a lado. */
export async function obterJuncao(id: string): Promise<JuncaoProduto> {
  const [p] = await sql<{ juntadoEm: string | null; fatorJuncao: number | null; destinoNome: string | null; destinoSaldo: number | null; ultimaVendaEm: Date | null }[]>`
    SELECT p.juntado_em, p.fator_juncao, d.nome AS destino_nome, s.saldo AS destino_saldo,
           (SELECT MAX(l.criado_em) FROM venda_linha l WHERE l.produto_id = p.id) AS ultima_venda_em
    FROM produto p LEFT JOIN produto d ON d.id = p.juntado_em LEFT JOIN saldo_estoque s ON s.produto_id = d.id
    WHERE p.id = ${id}
  `;
  if (!p) throw new ErroNaoEncontrado("Produto");
  const recebidos = await sql<JuncaoProduto["recebidos"]>`SELECT id, nome, fator_juncao AS fator FROM produto WHERE juntado_em = ${id} ORDER BY nome`;
  let destino: JuncaoProduto["destino"] = null;
  if (p.juntadoEm !== null) {
    const { em, registro } = await lerJuncao(sql, id);
    destino = { id: p.juntadoEm, nome: p.destinoNome ?? "", saldo: p.destinoSaldo ?? 0, fator: p.fatorJuncao ?? 1, nomeOriginal: registro.nomeOriginal, juntadoEm: em.toISOString() };
  }
  return { ultimaVendaEm: p.ultimaVendaEm?.toISOString() ?? null, destino, recebidos: [...recebidos] };
}
