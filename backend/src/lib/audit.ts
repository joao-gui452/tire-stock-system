import type { Tx } from "./db.js";

interface EntradaAuditoria {
  usuarioId: string | null;
  entidade: string;
  entidadeId: string;
  acao: string;
  antes?: unknown;
  depois?: unknown;
  motivo: string;
}

/** Registra a mudança na MESMA transação da alteração: sem motivo, sem mudança. */
export async function registrarAuditoria(tx: Tx, e: EntradaAuditoria): Promise<void> {
  await tx`
    INSERT INTO auditoria (usuario_id, entidade, entidade_id, acao, antes, depois, motivo)
    VALUES (${e.usuarioId}, ${e.entidade}, ${e.entidadeId}, ${e.acao},
            ${e.antes === undefined ? null : tx.json(e.antes as never)},
            ${e.depois === undefined ? null : tx.json(e.depois as never)},
            ${e.motivo})
  `;
}
