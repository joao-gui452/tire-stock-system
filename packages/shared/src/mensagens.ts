import { z } from "zod";

const plural = (n: number | bigint, um: string, varios: string): string => `${n} ${Number(n) === 1 ? um : varios}`;

function mensagemDeTamanho(issue: z.ZodTooSmallIssue | z.ZodTooBigIssue): string {
  const minimo = issue.code === "too_small";
  const limite = minimo ? issue.minimum : issue.maximum;
  const prefixo = issue.exact ? "exatamente" : minimo ? "ao menos" : "no máximo";
  switch (issue.type) {
    case "string":
      return minimo && Number(limite) === 1 ? "Preencha este campo" : `Use ${prefixo} ${plural(limite, "caractere", "caracteres")}`;
    case "array":
    case "set":
      return `Inclua ${prefixo} ${plural(limite, "item", "itens")}`;
    case "date":
      return minimo ? "Data anterior à permitida" : "Data posterior à permitida";
    default: {
      const numero = limite.toLocaleString("pt-BR");
      if (issue.exact) return `O valor deve ser ${numero}`;
      if (issue.inclusive) return `O valor deve ser no ${minimo ? "mínimo" : "máximo"} ${numero}`;
      return `O valor deve ser ${minimo ? "maior" : "menor"} que ${numero}`;
    }
  }
}

function mensagemDeTexto(issue: z.ZodInvalidStringIssue, dado: unknown): string {
  if (issue.validation === "email") return dado === "" ? "Informe o e-mail" : "Informe um e-mail válido";
  if (issue.validation === "date" || issue.validation === "datetime") return "Data inválida";
  return "Formato inválido";
}

function mensagemDeTipo(issue: z.ZodInvalidTypeIssue): string {
  if (issue.received === "undefined" || issue.received === "null") return "Preencha este campo";
  if (issue.expected === "integer") return "Use um número inteiro";
  if (issue.expected === "number") return "Informe um número";
  return "Valor inválido";
}

/** Mensagens padrão do Zod em português. Só o texto: as regras e as mensagens escritas nos schemas não mudam. */
export const mensagensEmPortugues: z.ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case "invalid_type":
      return { message: mensagemDeTipo(issue) };
    case "too_small":
    case "too_big":
      return { message: mensagemDeTamanho(issue) };
    case "invalid_string":
      return { message: mensagemDeTexto(issue, ctx.data) };
    case "invalid_enum_value":
    case "invalid_literal":
    case "invalid_union_discriminator":
      return { message: "Escolha uma das opções" };
    case "not_multiple_of":
      return { message: issue.multipleOf === 0.01 ? "Use no máximo 2 casas decimais" : `Use um múltiplo de ${issue.multipleOf.toLocaleString("pt-BR")}` };
    case "not_finite":
      return { message: "Informe um número" };
    case "invalid_date":
      return { message: "Data inválida" };
    case "unrecognized_keys":
      return { message: "Há campos não reconhecidos" };
    default:
      return { message: "Valor inválido" };
  }
};

// Vale para todo schema do sistema (os deste pacote e os montados nas telas): basta importar @borracharia/shared.
z.setErrorMap(mensagensEmPortugues);
