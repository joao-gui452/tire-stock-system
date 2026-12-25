import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { env } from "../config/env.js";
import { HASH_FALSO, marcaDaSenha, senhaNovaSchema } from "./senha.js";

describe("senha", () => {
  it("o hash falso custa o mesmo que um de verdade (senão o tempo de resposta entrega quais e-mails existem)", () => {
    expect(bcrypt.getRounds(HASH_FALSO)).toBe(env.BCRYPT_COST);
  });

  it("senha nova: tamanho mínimo, máximo do bcrypt e repetição", () => {
    const ok = (s: string) => senhaNovaSchema.safeParse(s).success;
    expect(ok("curta-demais")).toBe(true); // 12
    expect(ok("curta-demai")).toBe(false); // 11
    expect(ok("aaaaaaaaaaaaaaaa")).toBe(false);
    expect(ok("á1b2c".repeat(13))).toBe(false); // 65 letras, 78 bytes
  });

  it("a marca muda com a senha e não contém o hash", () => {
    expect(marcaDaSenha("hash-1")).not.toBe(marcaDaSenha("hash-2"));
    expect(marcaDaSenha("hash-1")).not.toContain("hash");
  });
});
