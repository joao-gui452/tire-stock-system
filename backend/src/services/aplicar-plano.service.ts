import { MOTIVO_MAX_CHARS, type Produto, type ProdutoPatch } from "@borracharia/shared";
import type { ItemPlano, Leva, Plano, PlanoEntrada } from "../caracteristicas/plano.js";
import { camposInversos, conferirCategorias, conferirItens, definicaoDe, mudancasDoItem, ordenarPorUnicos, type AcaoCategoria, type Mudanca } from "../caracteristicas/regras.js";
import { compararMedicoes, medir, type Medicao } from "../caracteristicas/provas.js";
import { sql, type Tx } from "../lib/db.js";
import { ErroAplicacao, ErroConflito, ErroRegraNegocio, mapearViolacaoUnica } from "../lib/erros.js";
import { alterarCategoria, inserirCategoria, listarCategorias, MENSAGENS_UNICAS_CATEGORIA, obterCategoria, removerCategoria } from "./categoria.service.js";
import { alterarProduto, MENSAGENS_UNICAS, todosOsProdutos } from "./produto.service.js";

export interface PedidoAplicacao {
  plano: Plano;
  leva: Leva;
  /** false = prévia: faz tudo igual e desfaz no fim. */
  gravar: boolean;
  /** E-mail do dono que assina a auditoria; dispensável quando só há um. */
  email?: string | undefined;
  /** No lugar do motivo do plano. */
  motivo?: string | undefined;
  /** Chamado ANTES de confirmar a gravação: se o plano inverso não puder ser guardado, nada é gravado. */
  guardarInverso: (inverso: PlanoEntrada) => Promise<void>;
}

export interface ResultadoAplicacao {
  situacao: "PREVIA" | "GRAVADO" | "JA_APLICADO";
  banco: string;
  usuario: string;
  motivo: string;
  categorias: string[];
  produtos: { nome: string; mudancas: Mudanca[] }[];
  antes: Medicao;
  depois: Medicao;
}

/** Sinal para desfazer a transação da prévia sem tratar como erro. */
class FimDaPrevia extends Error {}

async function acharDono(tx: Tx, email: string | undefined): Promise<{ id: string; email: string }> {
  const donos = await tx<{ id: string; email: string }[]>`SELECT id, email FROM usuario WHERE papel = 'DONO' AND ativo ORDER BY email`;
  if (email !== undefined) {
    const dono = donos.find((d) => d.email === email.trim().toLowerCase());
    if (!dono) throw new ErroRegraNegocio(`"${email}" não é um usuário dono ativo`);
    return dono;
  }
  const [dono] = donos;
  if (!dono) throw new ErroRegraNegocio("Não há usuário dono ativo para assinar a auditoria");
  if (donos.length > 1) throw new ErroRegraNegocio(`Há mais de um dono. Escolha um com --usuario: ${donos.map((d) => d.email).join(", ")}`);
  return dono;
}

const falhar = (titulo: string, problemas: string[]): never => {
  throw new ErroConflito(titulo, { problemas });
};

/** Pedido de edição no formato da tela: as características vão inteiras, com as do plano por cima. */
function montarPatch(antes: Produto, { campos }: ItemPlano, ocultas: ReadonlySet<string>, motivo: string): ProdutoPatch {
  const mudaCategoria = campos.categoria !== undefined && campos.categoria.de !== campos.categoria.para;
  // Sem trocar de categoria, a oculta fica como está (o serviço a preserva e não aceita recebê-la).
  const atuais = Object.entries(antes.atributos).filter(([k]) => mudaCategoria || !ocultas.has(k));
  // Só sai o que o plano manda limpar: característica que sobrar na troca de categoria é recusada pelo serviço.
  const pedidas = Object.entries(campos.atributos ?? {}).map(([k, m]) => [k, m.para] as const);
  const atributos = new Map([...atuais, ...pedidas].filter(([k]) => !pedidas.some(([p, v]) => p === k && v === null)));
  return {
    motivo,
    ...(campos.nome ? { nome: campos.nome.para } : {}),
    ...(campos.codigo ? { codigo: campos.codigo.para } : {}),
    ...(campos.categoria ? { categoria: campos.categoria.para } : {}),
    ...(campos.atributos || mudaCategoria ? { atributos: Object.fromEntries(atributos) } : {}),
    ...(campos.atributos_na ? { atributosNa: campos.atributos_na.para } : {}),
  };
}

/** Cria, altera ou remove uma categoria e devolve o que desfaz isso. */
async function aplicarCategoria(tx: Tx, acao: AcaoCategoria, motivo: string, usuarioId: string): Promise<{ linha: string; inverso: PlanoEntrada["categorias"] }> {
  if (acao.tipo === "criar") {
    const c = await inserirCategoria(tx, { ...acao.nova, motivo }, usuarioId);
    return { linha: `Criar "${c.nome}": ${c.atributos.map((a) => a.rotulo).join(", ")}`, inverso: { remover: [c.nome] } };
  }
  const { categoria } = acao;
  if (acao.tipo === "remover") {
    // Conta de novo: os produtos deste plano já saíram dela.
    const agora = await obterCategoria(categoria.id, tx);
    const volta = { nome: agora.nome, grupo: agora.grupo, atributos: agora.atributos.filter((a) => a.ativo).map(definicaoDe) };
    if (agora.totalProdutos === 0) await removerCategoria(tx, categoria.id, motivo, usuarioId);
    else await alterarCategoria(tx, categoria.id, { ativa: false, motivo }, usuarioId);
    return { linha: agora.totalProdutos === 0 ? `Apagar "${agora.nome}" (vazia)` : `Ocultar "${agora.nome}" (ainda tem ${agora.totalProdutos} produto(s))`, inverso: { novas: [volta] } };
  }
  const { novos, reexibir, ocultar, reativar } = acao;
  await alterarCategoria(tx, categoria.id, {
    motivo,
    ...(reativar ? { ativa: true } : {}),
    ...(novos.length > 0 ? { novosAtributos: novos } : {}),
    ...(reexibir.length + ocultar.length > 0 ? { atributos: [...reexibir.map((chave) => ({ chave, ativo: true })), ...ocultar.map((chave) => ({ chave, ativo: false }))] } : {}),
  }, usuarioId);
  const partes = [
    ...(reativar ? ["voltar a mostrar a categoria"] : []),
    ...(novos.length > 0 ? [`incluir ${novos.map((a) => a.rotulo).join(", ")}`] : []),
    ...(reexibir.length > 0 ? [`voltar a mostrar ${reexibir.join(", ")}`] : []),
    ...(ocultar.length > 0 ? [`ocultar ${ocultar.join(", ")}`] : []),
  ];
  return {
    linha: `Alterar "${categoria.nome}": ${partes.join("; ")}`,
    inverso: {
      ...(reativar ? { remover: [categoria.nome] } : {}),
      ajustes: [{
        categoria: categoria.nome,
        ocultarAtributos: [...novos.map((a) => a.chave), ...reexibir],
        novosAtributos: categoria.atributos.filter((a) => ocultar.includes(a.chave)).map(definicaoDe),
      }],
    },
  };
}

async function executar(tx: Tx, { plano, leva, email, motivo: motivoPedido }: PedidoAplicacao): Promise<{ resultado: Omit<ResultadoAplicacao, "situacao">; mudou: boolean; inverso: PlanoEntrada }> {
  const daLeva = leva === "A" ? plano.levaA : plano.levaB;
  if (!daLeva) throw new ErroRegraNegocio(`O plano não tem a leva ${leva}`);
  const motivo = motivoPedido ?? daLeva.motivo;
  const itens: ItemPlano[] = daLeva.itens;

  // Trava em ordem de id, como as telas. Uma venda em andamento espera; esta não espera para sempre.
  await tx`SET LOCAL lock_timeout = '10s'`;
  await tx`SELECT id FROM produto WHERE id = ANY(${itens.map((i) => i.id)}) ORDER BY id FOR UPDATE`;
  const dono = await acharDono(tx, email);
  const [b] = await tx<{ nome: string }[]>`SELECT current_database() AS nome`;
  const antes = await medir(tx);

  const produtos = new Map((await todosOsProdutos(tx)).map((p) => [p.id, p]));
  const cat = conferirCategorias(leva === "A" ? plano.categorias : { novas: [], ajustes: [], remover: [] }, await listarCategorias(tx));
  const { pendentes, conflitos } = conferirItens(itens, produtos);
  const { ordem, conflitos: repetidos } = ordenarPorUnicos(pendentes, produtos);
  const problemas = [...cat.conflitos, ...conflitos, ...repetidos];
  if (problemas.length > 0) falhar("O cadastro não está como o plano esperava.", problemas);

  const linhas: string[] = [];
  const inversos: NonNullable<PlanoEntrada["categorias"]>[] = [];
  const nasCategorias = async (acoes: AcaoCategoria[]) => {
    for (const acao of acoes) {
      const r = await aplicarCategoria(tx, acao, motivo, dono.id).catch((err: unknown) => mapearViolacaoUnica(err, MENSAGENS_UNICAS_CATEGORIA));
      linhas.push(r.linha);
      if (r.inverso) inversos.push(r.inverso);
    }
  };
  // O que os produtos vão usar vem antes deles; o que eles precisam largar, depois.
  const soTira = (a: AcaoCategoria) => a.tipo === "remover" || (a.tipo === "alterar" && a.ocultar.length > 0);
  await nasCategorias(cat.acoes.filter((a) => !soTira(a)));

  const ocultas = new Map((await listarCategorias(tx)).map((c) => [c.id, new Set(c.atributos.filter((a) => !a.ativo).map((a) => a.chave))]));
  const recusados: string[] = [];
  const mudados: { item: ItemPlano; antes: Produto; depois: Produto }[] = [];
  for (const item of ordem) {
    const atual = produtos.get(item.id);
    if (!atual) throw new Error("produto conferido sumiu da lista");
    try {
      // Um ponto de retorno por produto: dá para mostrar todos os recusados de uma vez.
      const depois = await tx.savepoint((sp) => alterarProduto(sp, item.id, montarPatch(atual, item, ocultas.get(atual.categoriaId) ?? new Set(), motivo), dono.id));
      mudados.push({ item, antes: atual, depois });
    } catch (err) {
      try {
        mapearViolacaoUnica(err, MENSAGENS_UNICAS);
      } catch (e) {
        if (!(e instanceof ErroAplicacao)) throw e;
        recusados.push(`"${atual.nome}": ${e.mensagem}`);
      }
    }
  }
  if (recusados.length > 0) falhar("O sistema não aceitou parte do plano.", recusados);

  await nasCategorias(cat.acoes.filter(soTira));

  // Relê do banco: tem de estar exatamente como o plano diz, e nada além disso pode ter mudado.
  const finais = new Map((await todosOsProdutos(tx)).map((p) => [p.id, p]));
  const sobras = conferirItens(itens, finais);
  if (sobras.pendentes.length + sobras.conflitos.length > 0) falhar("Depois de aplicar, o cadastro não ficou como o plano.", [...sobras.conflitos, ...sobras.pendentes.map((i) => `"${i.produto}"`)]);
  const depois = await medir(tx);
  const diferencas = compararMedicoes(antes, depois, new Set(mudados.map((m) => m.item.id)));
  if (diferencas.length > 0) falhar("Mudou algo que não podia mudar.", diferencas);

  const itensInversos = mudados.map((m) => ({ id: m.item.id, produto: m.depois.nome, campos: camposInversos(m.antes, m.depois) }));
  return {
    resultado: {
      banco: b?.nome ?? "", usuario: dono.email, motivo, categorias: linhas, antes, depois,
      produtos: mudados.map((m) => ({ nome: m.antes.nome, mudancas: mudancasDoItem(m.item.campos).filter((c) => JSON.stringify(c.de) !== JSON.stringify(c.para)) })),
    },
    mudou: linhas.length + mudados.length > 0,
    inverso: {
      versao: 1,
      categorias: { novas: inversos.flatMap((i) => i.novas ?? []), ajustes: inversos.flatMap((i) => i.ajustes ?? []), remover: inversos.flatMap((i) => i.remover ?? []) },
      [`leva${leva}`]: { motivo: `Desfazer: ${motivo}`.slice(0, MOTIVO_MAX_CHARS), itens: itensInversos },
    },
  };
}

/**
 * Aplica uma leva do plano de características numa transação só, pelos mesmos serviços das telas. A prévia percorre o
 * mesmo caminho e desfaz: o que ela mostra é o que a gravação faria. Qualquer problema desfaz tudo.
 */
export async function aplicarPlano(pedido: PedidoAplicacao): Promise<ResultadoAplicacao> {
  let feito: Awaited<ReturnType<typeof executar>> | undefined;
  try {
    // Foto única do banco: uma venda feita durante a conferência não aparece como diferença.
    await sql.begin("isolation level repeatable read", async (tx) => {
      feito = await executar(tx, pedido);
      if (!pedido.gravar || !feito.mudou) throw new FimDaPrevia();
      await pedido.guardarInverso(feito.inverso);
    });
  } catch (err) {
    const codigo = (err as { code?: string } | null)?.code;
    if (codigo === "40001" || codigo === "55P03") throw new ErroConflito("Alguém está mexendo nos mesmos produtos agora. Nada foi gravado; rode de novo.");
    if (!(err instanceof FimDaPrevia)) throw err;
  }
  if (!feito) throw new Error("a aplicação terminou sem resultado");
  return { ...feito.resultado, situacao: !feito.mudou ? "JA_APLICADO" : pedido.gravar ? "GRAVADO" : "PREVIA" };
}
