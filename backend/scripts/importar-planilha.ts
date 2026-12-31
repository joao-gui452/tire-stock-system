/**
 * Importa a planilha antiga (Base de dados + E;S Controle + Estoque).
 *
 *   npm run import:planilha -- <caminho.xlsx>            # dry-run: só mostra o relatório de limpeza
 *   npm run import:planilha -- <caminho.xlsx> --gravar   # grava produtos + histórico (transação única)
 *
 * Idempotente: se já existem movimentos com origem 'planilha', aborta sem gravar.
 */
import { z } from "zod";
import { categoriaParaGravar } from "../src/importacao/normalizar.js";
import { construirPlano } from "../src/importacao/plano.js";
import { lerPlanilha } from "../src/importacao/ler-planilha.js";
import { formatarRelatorio } from "../src/importacao/relatorio.js";

const ORIGEM = "planilha";
const MOTIVO = "Importado da planilha antiga";

// Fuso em que as datas da planilha foram digitadas (relógio de parede do Excel).
const importEnv = z.object({ IMPORT_FUSO_HORARIO: z.string().min(1).default("America/Sao_Paulo") }).parse(process.env);

const args = process.argv.slice(2);
const gravar = args.includes("--gravar");
const caminho = args.find((a) => !a.startsWith("--"));
if (!caminho) {
  process.stderr.write("Uso: npm run import:planilha -- <caminho.xlsx> [--gravar]\n");
  process.exit(1);
}

const plano = construirPlano(await lerPlanilha(caminho));
process.stdout.write(`${formatarRelatorio(plano)}\n`);

if (!gravar) {
  process.stdout.write("\nDry-run: nada foi gravado. Use --gravar para importar.\n");
  process.exit(0);
}

const { sql } = await import("../src/lib/db.js");
const { registrarAuditoria } = await import("../src/lib/audit.js");
const { atributosDoNome } = await import("../src/categorias/extrair-atributos.js");
const { listarCategorias } = await import("../src/services/categoria.service.js");

try {
  const resultado = await sql.begin(async (tx) => {
    const [ja] = await tx`SELECT 1 FROM movimento_estoque WHERE origem = ${ORIGEM} LIMIT 1`;
    if (ja) return null;

    const idPorChave = new Map<string, string>();
    let reaproveitados = 0;
    const categorias = await listarCategorias(tx);
    for (const p of plano.produtos) {
      const [existente] = await tx<{ id: string }[]>`SELECT id FROM produto WHERE lower(btrim(nome)) = ${p.nome.toLowerCase()}`;
      if (existente) {
        idPorChave.set(p.chave, existente.id);
        reaproveitados++;
        continue;
      }
      const categoria = categoriaParaGravar(p.categoria, categorias);
      if (!categoria) throw new Error(`A categoria "${p.categoria}" não existe ou está oculta. Nada foi gravado.`);
      const [novo] = await tx<{ id: string }[]>`
        INSERT INTO produto (nome, categoria, atributos, veiculo, custo, preco_tabela)
        VALUES (${p.nome}, ${categoria.nome}, ${tx.json(atributosDoNome(categoria, p.nome))}, ${p.veiculo}, ${p.custo}, ${p.precoTabela})
        RETURNING id
      `;
      if (!novo) throw new Error(`INSERT do produto "${p.nome}" não retornou linha`);
      idPorChave.set(p.chave, novo.id);
      await registrarAuditoria(tx, { usuarioId: null, entidade: "produto", entidadeId: novo.id, acao: "CRIAR", depois: { ...p, categoria: categoria.nome }, motivo: MOTIVO });
    }

    for (const m of plano.movimentos) {
      const produtoId = idPorChave.get(m.produtoChave);
      if (!produtoId) throw new Error(`Produto da linha ${m.linha} sem id (chave "${m.produtoChave}")`);
      await tx`
        INSERT INTO movimento_estoque (produto_id, tipo, quantidade, preco_unitario, motivo, origem, criado_em)
        VALUES (${produtoId}, ${m.tipo}, ${m.quantidade}, ${m.precoUnitario}, ${MOTIVO}, ${ORIGEM},
                ${m.dataLocal}::timestamp AT TIME ZONE ${importEnv.IMPORT_FUSO_HORARIO})
      `;
    }
    return { produtos: idPorChave.size - reaproveitados, reaproveitados, movimentos: plano.movimentos.length };
  });

  if (resultado === null) {
    process.stderr.write("\nA planilha já foi importada (existem movimentos com origem 'planilha'). Nada foi gravado.\n");
    process.exitCode = 1;
  } else {
    process.stdout.write(
      `\nGravado: ${resultado.produtos} produtos novos (${resultado.reaproveitados} já existiam), ${resultado.movimentos} movimentos.\n`,
    );
  }
} finally {
  await sql.end({ timeout: 5 });
}
