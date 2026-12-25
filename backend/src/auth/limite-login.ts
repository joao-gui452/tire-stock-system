/**
 * Limite de senhas erradas por CONTA, somando todos os IPs (o limite por IP não segura quem usa muitos IPs).
 *
 * Bloquear a conta pura e simplesmente deixaria um estranho trancar a loja para fora, errando a senha de
 * propósito. Por isso o aparelho que já entrou uma vez guarda um cookie assinado e tem contagem própria: o
 * estranho esgota só a contagem dos desconhecidos. O cookie não dá acesso a nada; a senha continua necessária.
 *
 * Contagem em memória: há uma única API, e reiniciar só devolve algumas tentativas.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const MAX_CHAVES = 10_000;

export interface LimiteDeFalhas {
  /** Conta a tentativa ANTES de conferir a senha (senão mil pedidos simultâneos passariam). false = bloqueado. */
  reservar(chave: string): boolean;
  /** Senha certa: zera a contagem. */
  limpar(chave: string): void;
}

export function criarLimiteDeFalhas(o: { max: number; janelaMs: number; agora?: () => number }): LimiteDeFalhas {
  const agora = o.agora ?? Date.now;
  const contagens = new Map<string, { falhas: number; expiraEm: number }>();

  function abrirEspaco(): void {
    if (contagens.size < MAX_CHAVES) return;
    for (const [k, c] of contagens) if (c.expiraEm <= agora()) contagens.delete(k);
    const maisAntiga = contagens.keys().next();
    if (contagens.size >= MAX_CHAVES && !maisAntiga.done) contagens.delete(maisAntiga.value);
  }

  return {
    reservar(chave) {
      const atual = contagens.get(chave);
      if (atual && atual.expiraEm > agora()) {
        if (atual.falhas >= o.max) return false;
        atual.falhas += 1;
        return true;
      }
      contagens.delete(chave);
      abrirEspaco();
      contagens.set(chave, { falhas: 1, expiraEm: agora() + o.janelaMs });
      return true;
    },
    limpar: (chave) => void contagens.delete(chave),
  };
}

const assinar = (id: string, email: string, segredo: string): string => createHmac("sha256", segredo).update(`aparelho:${id}:${email}`).digest("base64url");

/** Valor do cookie de aparelho conhecido: `id.assinatura`, válido só para este e-mail. */
export function emitirAparelho(email: string, segredo: string): string {
  const id = randomBytes(16).toString("base64url");
  return `${id}.${assinar(id, email, segredo)}`;
}

function idDoAparelho(cookie: string | undefined, email: string, segredo: string): string | null {
  const [id, assinatura, ...resto] = cookie?.split(".") ?? [];
  if (!id || !assinatura || resto.length > 0) return null;
  const esperada = Buffer.from(assinar(id, email, segredo));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida) ? id : null;
}

/** Em qual contagem a tentativa entra. O e-mail vai resumido: tamanho fixo e nada pessoal na memória. */
export function chaveDeTentativa(cookie: string | undefined, email: string, segredo: string): string {
  const conta = createHash("sha256").update(email).digest("base64url");
  const aparelho = idDoAparelho(cookie, email, segredo);
  return aparelho ? `aparelho:${aparelho}:${conta}` : `desconhecidos:${conta}`;
}
