/** Hierarquia de erros do domínio — tratados centralmente no error handler do Fastify. */
export class ErroAplicacao extends Error {
  constructor(
    public readonly codigo: string,
    public readonly mensagem: string,
    public readonly statusHttp: number = 500,
    public readonly detalhes?: unknown,
  ) {
    super(mensagem);
    this.name = this.constructor.name;
  }
}

export class ErroValidacao extends ErroAplicacao {
  constructor(mensagem: string, detalhes?: unknown) {
    super("VALIDACAO", mensagem, 400, detalhes);
  }
}
export class ErroNaoAutenticado extends ErroAplicacao {
  constructor(mensagem = "Não autenticado") {
    super("NAO_AUTENTICADO", mensagem, 401);
  }
}
export class ErroProibido extends ErroAplicacao {
  constructor(mensagem = "Permissão negada") {
    super("PROIBIDO", mensagem, 403);
  }
}
export class ErroNaoEncontrado extends ErroAplicacao {
  constructor(recurso = "Recurso") {
    super("NAO_ENCONTRADO", `${recurso} não encontrado`, 404);
  }
}
export class ErroConflito extends ErroAplicacao {
  constructor(mensagem: string, detalhes?: unknown) {
    super("CONFLITO", mensagem, 409, detalhes);
  }
}
export class ErroRegraNegocio extends ErroAplicacao {
  constructor(mensagem: string, detalhes?: unknown) {
    super("REGRA_NEGOCIO", mensagem, 422, detalhes);
  }
}

/** UNIQUE do Postgres (23505) → 409 acionável, escolhido pelo NOME da constraint/índice. */
export function mapearViolacaoUnica(err: unknown, mensagemPorConstraint: Record<string, string>): never {
  const e = err as { code?: string; constraint_name?: string } | null;
  const mensagem = e?.code === "23505" && e.constraint_name ? mensagemPorConstraint[e.constraint_name] : undefined;
  if (mensagem) throw new ErroConflito(mensagem);
  throw err;
}
