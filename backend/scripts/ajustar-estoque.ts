/**
 * Inventário físico: leva o estoque EXATAMENTE aos números informados.
 *
 * Uso: npm run estoque:inventario -- <mapa.json> [--gravar]
 *
 * O mapa (JSON, fora do git — é dado do negócio) tem a forma:
 *   { "motivo": "Inventário físico 2026-12-17",
 *     "zerarNaoListados": true,
 *     "itens": [ { "produto": "Nome exato", "quantidade": 4 },
 *                { "criar": { "nome": "...", "categoria": "Outros", "veiculo": null }, "quantidade": 3 } ] }
 *
 * Sem --gravar só mostra a prévia (dry-run). Com --gravar, numa única transação: cria os produtos
 * novos e registra um AJUSTE (com o motivo) por diferença. O livro-razão é preservado: nada é apagado.
 */
import { readFileSync } from "node:fs";
import { z } from "zod";
import { VEICULOS, categoriaNomeSchema, motivoSchema } from "@borracharia/shared";
import { registrarAuditoria } from "../src/lib/audit.js";
import { sql } from "../src/lib/db.js";

const mapaSchema = z.object({
  motivo: motivoSchema,
  zerarNaoListados: z.boolean().default(true),
  itens: z
    .array(
      z.object({
        produto: z.string().min(1).optional(),
        criar: z.object({ nome: z.string().min(2), categoria: categoriaNomeSchema, veiculo: z.enum(VEICULOS).nullable().default(null) }).optional(),
        quantidade: z.number().int().min(0),
      }).refine((i) => Boolean(i.produto) !== Boolean(i.criar), { message: "use `produto` OU `criar`" }),
    )
    .min(1),
});

const [caminho, ...flags] = process.argv.slice(2);
if (!caminho) {
  process.stderr.write("Uso: estoque:inventario -- <mapa.json> [--gravar]\n");
  process.exit(1);
}
const gravar = flags.includes("--gravar");
const mapa = mapaSchema.parse(JSON.parse(readFileSync(caminho, "utf8")));
const chave = (n: string): string => n.trim().replace(/\s+/g, " ").toLowerCase();

interface Linha { id: string | null; nome: string; categoria: string; atual: number; alvo: number; criar: boolean }

const existentes = await sql<{ id: string; nome: string; categoria: string; saldo: number }[]>`
  SELECT p.id, p.nome, p.categoria, s.saldo FROM produto p JOIN saldo_estoque s ON s.produto_id = p.id WHERE p.ativo`;
const porNome = new Map(existentes.map((p) => [chave(p.nome), p]));

const linhas: Linha[] = [];
const usados = new Set<string>();
const erros: string[] = [];
for (const item of mapa.itens) {
  if (item.produto) {
    const p = porNome.get(chave(item.produto));
    if (!p) { erros.push(`produto inexistente: "${item.produto}"`); continue; }
    if (usados.has(p.id)) { erros.push(`produto repetido no mapa: "${p.nome}"`); continue; }
    usados.add(p.id);
    linhas.push({ id: p.id, nome: p.nome, categoria: p.categoria, atual: p.saldo, alvo: item.quantidade, criar: false });
  } else if (item.criar) {
    if (porNome.has(chave(item.criar.nome))) { erros.push(`já existe (use "produto"): "${item.criar.nome}"`); continue; }
    linhas.push({ id: null, nome: item.criar.nome, categoria: item.criar.categoria, atual: 0, alvo: item.quantidade, criar: true });
  }
}
if (mapa.zerarNaoListados) {
  for (const p of existentes) {
    if (!usados.has(p.id) && p.saldo !== 0) linhas.push({ id: p.id, nome: p.nome, categoria: p.categoria, atual: p.saldo, alvo: 0, criar: false });
  }
}
if (erros.length > 0) {
  process.stderr.write(`Mapa inválido:\n- ${erros.join("\n- ")}\n`);
  await sql.end();
  process.exit(1);
}

const mudancas = linhas.filter((l) => l.alvo !== l.atual || l.criar);
for (const l of mudancas) {
  const delta = l.alvo - l.atual;
  process.stdout.write(`${l.criar ? "NOVO " : "     "}${l.nome.padEnd(58)} ${String(l.atual).padStart(4)} → ${String(l.alvo).padStart(3)}  (${delta > 0 ? "+" : ""}${delta})\n`);
}
process.stdout.write(`\n${mudancas.length} produto(s) mudam; ${mudancas.filter((l) => l.criar).length} novo(s). ${gravar ? "" : "DRY-RUN: nada foi gravado (use --gravar)."}\n`);

if (gravar) {
  const [dono] = await sql<{ id: string }[]>`SELECT id FROM usuario WHERE papel = 'DONO' AND ativo ORDER BY criado_em LIMIT 1`;
  if (!dono) throw new Error("Nenhum usuário DONO ativo para assinar o inventário");
  await sql.begin(async (tx) => {
    for (const l of mudancas) {
      let id = l.id;
      if (l.criar) {
        const cat = mapa.itens.find((i) => i.criar?.nome === l.nome)?.criar;
        const [novo] = await tx<{ id: string }[]>`INSERT INTO produto (nome, categoria, veiculo) VALUES (${l.nome}, ${l.categoria}, ${cat?.veiculo ?? null}) RETURNING id`;
        if (!novo) throw new Error("INSERT de produto não retornou linha");
        id = novo.id;
        await registrarAuditoria(tx, { usuarioId: dono.id, entidade: "produto", entidadeId: id, acao: "CRIAR", depois: { nome: l.nome, categoria: l.categoria }, motivo: mapa.motivo });
      }
      const delta = l.alvo - l.atual;
      if (delta !== 0 && id) {
        await tx`INSERT INTO movimento_estoque (produto_id, tipo, quantidade, motivo, usuario_id, origem) VALUES (${id}, 'AJUSTE', ${delta}, ${mapa.motivo}, ${dono.id}, 'inventario')`;
      }
    }
  });
  process.stdout.write("Gravado.\n");
}
await sql.end();
