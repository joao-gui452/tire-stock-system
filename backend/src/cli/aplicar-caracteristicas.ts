/**
 * Aplica o plano de características (docs/CARACTERISTICAS.md): categorias, características, códigos e nomes.
 * Uso: node dist/cli/aplicar-caracteristicas.js <plano.json> --leva A|B [--gravar] [--usuario email] [--motivo "..."]
 *
 * Sem --gravar só mostra a prévia. Com --gravar deixa o plano inverso na mesma pasta do plano.
 * Em produção: scripts/ops/aplicar-caracteristicas.sh, que também faz o backup.
 */
import { constants } from "node:fs";
import { access, open, readFile, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { motivoSchema } from "@borracharia/shared";
import { LEVAS, lerPlano, type Leva, type PlanoEntrada } from "../caracteristicas/plano.js";
import { mostrar } from "../caracteristicas/regras.js";
import { sql } from "../lib/db.js";
import { ErroAplicacao } from "../lib/erros.js";
import { aplicarPlano, type ResultadoAplicacao } from "../services/aplicar-plano.service.js";

const USO = 'uso: aplicar-caracteristicas <plano.json> --leva A|B [--gravar] [--usuario email] [--motivo "..."]';
const escrever = (texto: string): void => void process.stdout.write(`${texto}\n`);

class ErroDeUso extends Error {}

function lerArgumentos(): { arquivo: string; leva: Leva; gravar: boolean; email: string | undefined; motivo: string | undefined } {
  let lido;
  try {
    lido = parseArgs({ allowPositionals: true, options: { leva: { type: "string" }, gravar: { type: "boolean", default: false }, usuario: { type: "string" }, motivo: { type: "string" } } });
  } catch (err) {
    throw new ErroDeUso(`${err instanceof Error ? err.message : String(err)}\n${USO}`);
  }
  const { values, positionals } = lido;
  const [arquivo] = positionals;
  if (!arquivo || positionals.length > 1) throw new ErroDeUso(USO);
  const pedida = values.leva?.toUpperCase();
  if (pedida === "C") throw new ErroDeUso("A leva C espera confirmação do dono e nunca é aplicada. Passe para a leva A ou B o que já foi respondido.");
  const leva = LEVAS.find((l) => l === pedida);
  if (!leva) throw new ErroDeUso(`Escolha a leva: --leva A (categorias, características e códigos) ou --leva B (nomes)\n${USO}`);
  const motivo = values.motivo === undefined ? undefined : motivoSchema.safeParse(values.motivo);
  if (motivo && !motivo.success) throw new ErroDeUso(`--motivo: ${motivo.error.issues.map((i) => i.message).join("; ")}`);
  return { arquivo, leva, gravar: values.gravar, email: values.usuario, motivo: motivo?.data };
}

const reais = (valor: string): string => Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function relatorio(r: ResultadoAplicacao, leva: Leva): string {
  const porCampo = new Map<string, number>();
  for (const p of r.produtos) for (const m of p.mudancas) porCampo.set(m.campo, (porCampo.get(m.campo) ?? 0) + 1);
  const { totais: a } = r.antes;
  const { totais: d } = r.depois;
  const linha = (nome: string, antes: string | number, depois: string | number) => `  ${nome.padEnd(24)}${String(antes).padStart(18)}${String(depois).padStart(18)}`;
  return [
    ...(r.categorias.length > 0 ? ["", "Categorias", ...r.categorias.map((c) => `  ${c}`)] : []),
    ...(r.produtos.length > 0 ? ["", "Produtos"] : []),
    ...r.produtos.flatMap((p) => [`  ${p.nome}`, ...p.mudancas.map((m) => `      ${m.campo}: ${mostrar(m.de)} -> ${mostrar(m.para)}`)]),
    "",
    `Resumo da leva ${leva}: ${r.categorias.length} mudança(s) em categorias, ${r.produtos.length} produto(s)`,
    ...[...porCampo].sort(([x], [y]) => x.localeCompare(y)).map(([campo, n]) => `  ${campo}: ${n}`),
    `  registros de auditoria: ${r.depois.auditoria - r.antes.auditoria}`,
    "",
    linha("Conferência", "antes", "depois"),
    linha("Produtos", a.produtos, d.produtos),
    linha("Produtos ativos", a.ativos, d.ativos),
    linha("Estoque somado", a.estoque, d.estoque),
    linha("Movimentos", a.movimentos, d.movimentos),
    linha("Vendas", a.vendas, d.vendas),
    linha("Faturamento", reais(a.faturamento), reais(d.faturamento)),
    linha("Custo do vendido", reais(a.custo), reais(d.custo)),
    `  Estoque, preço, custo, mínimo e unidade conferidos um a um em ${r.antes.porProduto.size} produto(s): nenhum mudou.`,
    `  Os ${r.antes.porProduto.size - r.produtos.length} produto(s) fora do plano estão idênticos.`,
  ].join("\n");
}

async function main(): Promise<void> {
  const { arquivo, leva, gravar, email, motivo } = lerArgumentos();
  const texto = await readFile(arquivo, "utf8").catch((err: unknown) => {
    throw new ErroDeUso(`Não consegui ler o plano: ${err instanceof Error ? err.message : String(err)}`);
  });
  const { plano, erros } = lerPlano(texto);
  if (!plano) throw new ErroDeUso(`O plano tem ${erros.length} erro(s). Nada foi gravado.\n${erros.map((e) => `  ${e}`).join("\n")}`);

  const pasta = dirname(arquivo);
  const carimbo = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  const destino = join(pasta, `${basename(arquivo, ".json")}-inverso-${leva}-${carimbo}.json`);
  // Já na prévia, para não descobrir só na hora de gravar.
  await access(pasta, constants.W_OK).catch(() => {
    throw new ErroDeUso(`Não posso escrever em ${pasta}, onde o plano inverso precisa ficar. Nada foi gravado.`);
  });

  let guardado = false;
  const guardarInverso = async (inverso: PlanoEntrada): Promise<void> => {
    const conteudo = `${JSON.stringify(inverso, null, 2)}\n`;
    const conferido = lerPlano(conteudo);
    if (!conferido.plano) throw new Error(`o plano inverso saiu inválido: ${conferido.erros.join("; ")}`);
    const f = await open(destino, "wx", 0o600);
    try {
      await f.writeFile(conteudo);
      await f.sync();
      guardado = true;
    } finally {
      await f.close();
      if (!guardado) await unlink(destino);
    }
  };

  let r: ResultadoAplicacao;
  try {
    r = await aplicarPlano({ plano, leva, gravar, email, motivo, guardarInverso });
  } catch (err) {
    // O arquivo já existia: falhou na confirmação, e o banco pode ou não ter gravado. O inverso fica guardado.
    if (guardado) process.stderr.write(`A confirmação falhou. Rode de novo sem --gravar para saber se foi gravado. Plano inverso: ${basename(destino)}\n`);
    throw err;
  }
  escrever(`Banco: ${r.banco}\nUsuário: ${r.usuario}\nMotivo: ${r.motivo}`);
  if (r.situacao === "JA_APLICADO") return escrever(`\nA leva ${leva} deste plano já está aplicada. Nada mudou.`);
  escrever(relatorio(r, leva));
  escrever(r.situacao === "GRAVADO" ? `\nGRAVADO. Para voltar atrás, use o plano inverso: ${basename(destino)}` : "\nPRÉVIA: nada foi gravado. Para gravar, repita com --gravar.");
}

try {
  await main();
} catch (err) {
  process.exitCode = 1;
  if (err instanceof ErroDeUso) process.stderr.write(`${err.message}\n`);
  else if (err instanceof ErroAplicacao) {
    const problemas = (err.detalhes as { problemas?: string[] } | undefined)?.problemas ?? [];
    process.stderr.write(`${err.mensagem} Nada foi gravado.\n${problemas.map((p) => `  ${p}\n`).join("")}`);
  } else throw err;
} finally {
  await sql.end({ timeout: 5 });
}
