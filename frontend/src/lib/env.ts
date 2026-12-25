import { z } from "zod";

// NEXT_PUBLIC_* só é inlinado quando referenciado de forma literal — por isso o objeto explícito.
const schema = z.object({
  API_URL: z.string().url("NEXT_PUBLIC_API_URL inválida (veja .env.example)"),
  // Fuso do negócio para exibir datas; sem valor, usa o do dispositivo.
  FUSO_HORARIO: z.string().min(1).optional(),
});

export const env = schema.parse({ API_URL: process.env.NEXT_PUBLIC_API_URL, FUSO_HORARIO: process.env.NEXT_PUBLIC_FUSO_HORARIO || undefined });
