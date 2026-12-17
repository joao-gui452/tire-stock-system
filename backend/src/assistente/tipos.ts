import type Anthropic from "@anthropic-ai/sdk";
import type { Papel, PayloadProposta, Proposta } from "@borracharia/shared";

export interface UsuarioIA {
  id: string;
  nome: string;
  papel: Papel;
}

export interface ContextoFerramenta {
  usuario: UsuarioIA;
  conversaId: string;
  /** Única forma de "agir" da IA: registra uma proposta PENDENTE. Nunca altera dado de negócio. */
  criarProposta(payload: PayloadProposta): Promise<Proposta>;
}

export interface Ferramenta {
  nome: string;
  /** Ferramentas que expõem custo, lucro ou alteram preço: só o DONO as recebe. */
  somenteDono: boolean;
  definicao: Anthropic.Tool;
  executar(input: unknown, ctx: ContextoFerramenta): Promise<unknown>;
}

export interface ResultadoFerramenta {
  conteudo: string;
  erro: boolean;
}

export interface RegistroFerramentas {
  definicoesPara(papel: Papel): Anthropic.Tool[];
  executar(nome: string, input: unknown, ctx: ContextoFerramenta): Promise<ResultadoFerramenta>;
}
