import { sql } from "../lib/db.js";
import { ErroNaoEncontrado } from "../lib/erros.js";
import { MAX_MENSAGENS_HISTORICO } from "./config.js";

export interface MensagemTexto {
  papel: "user" | "assistant";
  texto: string;
}

export interface Conversas {
  /** Cria uma conversa nova (id nulo) ou valida que a existente é do usuário. */
  abrir(conversaId: string | null, usuarioId: string): Promise<string>;
  historico(conversaId: string): Promise<MensagemTexto[]>;
  anexar(conversaId: string, mensagens: MensagemTexto[]): Promise<void>;
}

export const conversasPostgres: Conversas = {
  async abrir(conversaId, usuarioId) {
    if (conversaId === null) {
      const [c] = await sql<{ id: string }[]>`INSERT INTO conversa (usuario_id) VALUES (${usuarioId}) RETURNING id`;
      if (!c) throw new Error("INSERT de conversa não retornou linha");
      return c.id;
    }
    const [c] = await sql<{ id: string }[]>`SELECT id FROM conversa WHERE id = ${conversaId} AND usuario_id = ${usuarioId}`;
    if (!c) throw new ErroNaoEncontrado("Conversa");
    return c.id;
  },
  async historico(conversaId) {
    const linhas = await sql<MensagemTexto[]>`
      SELECT papel, texto FROM (
        SELECT id, papel, texto FROM mensagem WHERE conversa_id = ${conversaId} ORDER BY id DESC LIMIT ${MAX_MENSAGENS_HISTORICO}
      ) ultimas ORDER BY id
    `;
    // O histórico precisa começar por uma mensagem do usuário (exigência da API).
    const primeira = linhas.findIndex((m) => m.papel === "user");
    return primeira <= 0 ? (primeira === 0 ? linhas : []) : linhas.slice(primeira);
  },
  async anexar(conversaId, mensagens) {
    await sql.begin(async (tx) => {
      for (const m of mensagens) await tx`INSERT INTO mensagem (conversa_id, papel, texto) VALUES (${conversaId}, ${m.papel}, ${m.texto})`;
      await tx`UPDATE conversa SET atualizado_em = now() WHERE id = ${conversaId}`;
    });
  },
};
