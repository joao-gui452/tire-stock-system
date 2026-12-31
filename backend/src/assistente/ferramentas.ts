import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { categoriaNomeSchema, listaLimitada, motivoSchema, periodoQuerySchema, vendaFiltroSchema, type Papel } from "@borracharia/shared";
import { logger } from "../lib/logger.js";
import { ErroAplicacao, ErroProibido } from "../lib/erros.js";
import { margem, resumo, sugestoesDeCompra } from "../services/analises.service.js";
import { listarInativos } from "../services/cliente.service.js";
import { interpretarCompra } from "../services/compras.service.js";
import { listarCategorias } from "../services/categoria.service.js";
import { listarFornecedores } from "../services/fornecedor.service.js";
import { listarProdutos } from "../services/produto.service.js";
import { listarVendas } from "../services/vendas.service.js";
import { MAX_ITENS_RESULTADO_FERRAMENTA } from "./config.js";
import type { ContextoFerramenta, Ferramenta, RegistroFerramentas, ResultadoFerramenta } from "./tipos.js";

const limitar = <T>(itens: T[]): { total: number; mostrando: number; itens: T[] } => ({
  total: itens.length,
  mostrando: Math.min(itens.length, MAX_ITENS_RESULTADO_FERRAMENTA),
  itens: itens.slice(0, MAX_ITENS_RESULTADO_FERRAMENTA),
});

const objeto = (propriedades: Record<string, unknown>, obrigatorios: string[] = []): Anthropic.Tool["input_schema"] => ({
  type: "object",
  properties: propriedades,
  required: obrigatorios,
  additionalProperties: false,
});

const PERIODO_PROPS = {
  de: { type: "string", description: "Data inicial AAAA-MM-DD (opcional; padrão: últimos 30 dias)" },
  ate: { type: "string", description: "Data final AAAA-MM-DD (opcional)" },
};

const uuid = (descricao: string) => ({ type: "string", description: descricao });

// ─── Ferramentas de LEITURA ────────────────────────────────────────────
const buscarProdutosEntrada = z.object({
  busca: z.string().trim().max(80).optional(),
  categoria: categoriaNomeSchema.optional(),
  abaixoMinimo: z.boolean().optional(),
});

const buscarProdutos: Ferramenta = {
  nome: "buscar_produtos",
  somenteDono: false,
  definicao: {
    name: "buscar_produtos",
    description:
      "Busca produtos do cadastro com estoque e preço de tabela. Use para achar o id de um produto antes de propor qualquer ação, ou para responder sobre estoque.",
    input_schema: objeto({
      busca: { type: "string", description: "Palavras do nome, do código, das características ou da categoria, em qualquer ordem e escrita (ex.: '175/70 r13', 'bateria moura', 'oleo 5w30')" },
      categoria: { type: "string", description: "Nome da categoria, como em listar_categorias (ex.: 'Bateria')" },
      abaixoMinimo: { type: "boolean", description: "true = só produtos com estoque menor ou igual ao mínimo" },
    }),
  },
  async executar(input, ctx) {
    const f = buscarProdutosEntrada.parse(input);
    const produtos = await listarProdutos({ q: f.busca, categoria: f.categoria, abaixoMinimo: f.abaixoMinimo });
    const dono = ctx.usuario.papel === "DONO";
    return limitar(
      produtos.map((p) => ({
        id: p.id,
        nome: p.nome,
        categoria: p.categoria,
        saldo: p.saldo,
        estoqueMinimo: p.estoqueMinimo,
        atributos: p.atributos,
        precoTabela: p.precoTabela,
        ...(dono ? { custo: p.custo, margem: p.margem } : {}),
      })),
    );
  },
};

const listarCategoriasFerramenta: Ferramenta = {
  nome: "listar_categorias",
  somenteDono: false,
  definicao: {
    name: "listar_categorias",
    description: "Lista as categorias de produto (ex.: Pneu, Bateria) com os atributos de cada uma (aro, amperagem…).",
    input_schema: objeto({}),
  },
  async executar() {
    const categorias = await listarCategorias();
    return categorias.map((c) => ({
      nome: c.nome,
      ativa: c.ativa,
      atributos: c.atributos.filter((a) => a.ativo).map((a) => ({ chave: a.chave, rotulo: a.rotulo, tipo: a.tipo, opcoes: a.opcoes })),
    }));
  },
};

const listarFornecedoresFerramenta: Ferramenta = {
  nome: "listar_fornecedores",
  somenteDono: false,
  definicao: {
    name: "listar_fornecedores",
    description: "Lista os fornecedores cadastrados com o prazo de reposição em dias.",
    input_schema: objeto({}),
  },
  async executar() {
    const f = await listarFornecedores();
    return f.map((x) => ({ id: x.id, nome: x.nome, prazoReposicaoDias: x.prazoReposicaoDias }));
  },
};

const listarVendasFerramenta: Ferramenta = {
  nome: "listar_vendas",
  somenteDono: false,
  definicao: {
    name: "listar_vendas",
    description: "Lista vendas de um período (padrão: hoje) com número, cliente, total e status.",
    input_schema: objeto({ ...PERIODO_PROPS, status: { type: "string", enum: ["CONCLUIDA", "CANCELADA"] } }),
  },
  async executar(input, ctx) {
    const f = vendaFiltroSchema.parse(input);
    const vendas = await listarVendas(f);
    const dono = ctx.usuario.papel === "DONO";
    const concluidas = vendas.filter((v) => v.status === "CONCLUIDA");
    return {
      ...limitar(
        vendas.map((v) => ({
          numero: v.numero,
          criadoEm: v.criadoEm,
          cliente: v.clienteNome,
          total: v.total,
          status: v.status,
          itens: v.qtdItens,
          ...(dono ? { lucro: v.lucro } : {}),
        })),
      ),
      totalConcluidas: Number(concluidas.reduce((s, v) => s + v.total, 0).toFixed(2)),
    };
  },
};

const analiseResumo: Ferramenta = {
  nome: "analise_resumo",
  somenteDono: true,
  definicao: {
    name: "analise_resumo",
    description: "Resumo do período: faturamento, lucro, margem, ticket médio, descontos concedidos e os motivos de desconto mais frequentes.",
    input_schema: objeto(PERIODO_PROPS),
  },
  executar: (input) => resumo(periodoQuerySchema.parse(input)),
};

const analiseMargem: Ferramenta = {
  nome: "analise_margem",
  somenteDono: true,
  definicao: {
    name: "analise_margem",
    description: "Margem de lucro do período no geral, por categoria e pelos produtos mais vendidos. Itens sem custo são sinalizados.",
    input_schema: objeto(PERIODO_PROPS),
  },
  async executar(input) {
    const m = await margem(periodoQuerySchema.parse(input));
    // O id da categoria não diz nada ao modelo, e a medida e os atributos já estão em buscar_produtos.
    const porProduto = m.porProduto.map(({ categoriaId: _id, atributos: _atributos, atributosNa: _atributosNa, medida: _medida, ...p }) => p);
    return { periodo: m.periodo, geral: m.geral, porCategoria: m.porCategoria, porProduto: limitar(porProduto) };
  },
};

const oQueComprar: Ferramenta = {
  nome: "o_que_comprar",
  somenteDono: true,
  definicao: {
    name: "o_que_comprar",
    description:
      "Sugestões de compra calculadas pelo sistema (demanda dinâmica × prazo do fornecedor), ordenadas por urgência, com o motivo de cada uma. Use para responder 'o que devo comprar?'.",
    input_schema: objeto({}),
  },
  async executar() {
    const r = await sugestoesDeCompra();
    return {
      totais: r.totais,
      diasHistorico: r.diasHistorico,
      ...limitar(
        r.itens.map((i) => ({
          produtoId: i.produtoId,
          nome: i.nome,
          saldo: i.saldo,
          urgencia: i.urgencia,
          quantidadeSugerida: i.quantidadeSugerida,
          fornecedorId: i.fornecedorId,
          fornecedorNome: i.fornecedorNome,
          custo: i.custo,
          motivo: i.motivo,
        })),
      ),
    };
  },
};

const clientesInativosEntrada = z.object({ dias: z.number().int().min(7).max(730).default(60) });
const clientesInativos: Ferramenta = {
  nome: "clientes_inativos",
  somenteDono: false,
  definicao: {
    name: "clientes_inativos",
    description: "Clientes que não compram há N dias, do que mais gastou ao que menos gastou.",
    input_schema: objeto({ dias: { type: "integer", description: "Dias sem comprar (7 a 730; padrão 60)" } }),
  },
  async executar(input) {
    const { dias } = clientesInativosEntrada.parse(input);
    const lista = await listarInativos(dias);
    return limitar(lista.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, totalGasto: c.totalGasto, diasSemComprar: c.diasSemComprar })));
  },
};

const interpretarListaEntrada = z.object({ texto: z.string().trim().min(1).max(5000) });
const interpretarLista: Ferramenta = {
  nome: "interpretar_lista_compra",
  somenteDono: false,
  definicao: {
    name: "interpretar_lista_compra",
    description:
      "Interpreta um texto de lista de compras (uma linha por item, ex.: '4x 1757013', '2 bateria moura 60A') e casa cada linha com produtos do cadastro. NÃO grava nada. Use o resultado para montar propor_compra; linhas AMBIGUA ou NAO_ENCONTRADA devem ser perguntadas ao usuário.",
    input_schema: objeto({ texto: { type: "string", description: "Lista, uma linha por item" } }, ["texto"]),
  },
  async executar(input, ctx) {
    const { texto } = interpretarListaEntrada.parse(input);
    const previa = await interpretarCompra(texto);
    const dono = ctx.usuario.papel === "DONO";
    return previa.linhas.map((l) => ({
      linha: l.linha,
      textoOriginal: l.textoOriginal,
      quantidade: l.quantidade,
      quantidadeAssumida: l.quantidadeAssumida,
      custoUnitario: dono ? l.custoUnitario : null,
      status: l.status,
      melhor: l.melhor ? { produtoId: l.melhor.produtoId, nome: l.melhor.nome, score: l.melhor.score } : null,
      alternativas: l.alternativas.slice(0, 3).map((a) => ({ produtoId: a.produtoId, nome: a.nome, score: a.score })),
    }));
  },
};

// ─── Ferramentas de PROPOSTA (nunca gravam dado de negócio) ────────────
const RESPOSTA_PROPOSTA = (titulo: string, id: string) => ({
  proposta_criada: true,
  id,
  titulo,
  aviso: "A proposta está PENDENTE. Nada foi alterado. Diga ao usuário que ele precisa confirmar no cartão da proposta.",
});

const proporCompraEntrada = z.object({
  motivo: motivoSchema,
  fornecedorId: z.string().uuid().nullable().default(null),
  itens: listaLimitada(z.object({ produtoId: z.string().uuid(), quantidade: z.number().int().min(1), custoUnitario: z.number().min(0).nullable().default(null) }), { min: 1, max: 100 }),
});
const proporCompra: Ferramenta = {
  nome: "propor_compra",
  somenteDono: false,
  definicao: {
    name: "propor_compra",
    description:
      "Cria uma PROPOSTA de lançamento de compra (entrada de estoque) para o usuário confirmar. Exige produtoId reais (use buscar_produtos ou interpretar_lista_compra) e um motivo claro (ex.: 'Compra no fornecedor X conforme nota de 16/12').",
    input_schema: objeto(
      {
        motivo: { type: "string", description: "Motivo da compra, mínimo 3 caracteres" },
        fornecedorId: { type: ["string", "null"], description: "id do fornecedor, se conhecido" },
        itens: {
          type: "array",
          items: objeto(
            { produtoId: uuid("id do produto"), quantidade: { type: "integer", minimum: 1 }, custoUnitario: { type: ["number", "null"], description: "custo pago por unidade, se conhecido" } },
            ["produtoId", "quantidade"],
          ),
        },
      },
      ["motivo", "itens"],
    ),
  },
  async executar(input, ctx) {
    const e = proporCompraEntrada.parse(input);
    const p = await ctx.criarProposta({ tipo: "LANCAR_COMPRA", motivo: e.motivo, fornecedorId: e.fornecedorId, itens: e.itens });
    return RESPOSTA_PROPOSTA(p.titulo, p.id);
  },
};

const proporAjusteEntrada = z.object({
  produtoId: z.string().uuid(),
  quantidade: z.number().int().refine((n) => n !== 0, "quantidade não pode ser zero"),
  motivo: motivoSchema,
});
const proporAjuste: Ferramenta = {
  nome: "propor_ajuste_estoque",
  somenteDono: false,
  definicao: {
    name: "propor_ajuste_estoque",
    description:
      "Cria uma PROPOSTA de ajuste de estoque (inventário, perda, correção) para o usuário confirmar. `quantidade` é a diferença com sinal: positiva entra, negativa sai. Exige motivo.",
    input_schema: objeto(
      { produtoId: uuid("id do produto"), quantidade: { type: "integer", description: "Diferença com sinal (ex.: -2 tira 2 do estoque)" }, motivo: { type: "string" } },
      ["produtoId", "quantidade", "motivo"],
    ),
  },
  async executar(input, ctx) {
    const e = proporAjusteEntrada.parse(input);
    const p = await ctx.criarProposta({ tipo: "AJUSTAR_ESTOQUE", ...e });
    return RESPOSTA_PROPOSTA(p.titulo, p.id);
  },
};

const proporPrecoEntrada = z.object({ produtoId: z.string().uuid(), precoTabela: z.number().min(0).max(1_000_000), motivo: motivoSchema });
const proporPreco: Ferramenta = {
  nome: "propor_alterar_preco",
  somenteDono: true,
  definicao: {
    name: "propor_alterar_preco",
    description: "Cria uma PROPOSTA de mudança do preço de tabela de um produto, para o DONO confirmar. Exige motivo.",
    input_schema: objeto(
      { produtoId: uuid("id do produto"), precoTabela: { type: "number", description: "Novo preço de tabela em reais" }, motivo: { type: "string" } },
      ["produtoId", "precoTabela", "motivo"],
    ),
  },
  async executar(input, ctx) {
    const e = proporPrecoEntrada.parse(input);
    const p = await ctx.criarProposta({ tipo: "ALTERAR_PRECO", ...e });
    return RESPOSTA_PROPOSTA(p.titulo, p.id);
  },
};

export const FERRAMENTAS: readonly Ferramenta[] = [
  buscarProdutos,
  listarCategoriasFerramenta,
  listarFornecedoresFerramenta,
  listarVendasFerramenta,
  analiseResumo,
  analiseMargem,
  oQueComprar,
  clientesInativos,
  interpretarLista,
  proporCompra,
  proporAjuste,
  proporPreco,
];

const visivelPara = (f: Ferramenta, papel: Papel): boolean => !f.somenteDono || papel === "DONO";

/** Traduz erro em texto seguro para o modelo; detalhes internos só vão para o log. */
function mensagemDeErro(err: unknown, nome: string): string {
  if (err instanceof z.ZodError) return `Entrada inválida: ${err.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`).join("; ")}`;
  if (err instanceof ErroAplicacao) return err.mensagem;
  logger.error({ err, ferramenta: nome }, "falha em ferramenta do assistente");
  return "Erro interno ao executar a ferramenta.";
}

export function criarRegistro(ferramentas: readonly Ferramenta[] = FERRAMENTAS): RegistroFerramentas {
  const porNome = new Map(ferramentas.map((f) => [f.nome, f]));
  return {
    definicoesPara: (papel) => ferramentas.filter((f) => visivelPara(f, papel)).map((f) => f.definicao),
    async executar(nome, input, ctx): Promise<ResultadoFerramenta> {
      try {
        const f = porNome.get(nome);
        if (!f) throw new ErroProibido(`Ferramenta desconhecida: ${nome}`);
        // Defesa em profundidade: mesmo que o modelo "invente" uma ferramenta que não recebeu.
        if (!visivelPara(f, ctx.usuario.papel)) throw new ErroProibido("Esta ferramenta é só para o dono");
        const r = await f.executar(input, ctx);
        return { conteudo: JSON.stringify(r), erro: false };
      } catch (err) {
        return { conteudo: mensagemDeErro(err, nome), erro: true };
      }
    },
  };
}
