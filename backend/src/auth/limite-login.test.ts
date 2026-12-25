import { describe, expect, it } from "vitest";
import { chaveDeTentativa, criarLimiteDeFalhas, emitirAparelho } from "./limite-login.js";

const SEGREDO = "segredo-de-teste";

describe("criarLimiteDeFalhas", () => {
  it("bloqueia depois do máximo e libera sozinho quando a janela passa", () => {
    let t = 0;
    const l = criarLimiteDeFalhas({ max: 2, janelaMs: 1000, agora: () => t });
    expect([l.reservar("a"), l.reservar("a"), l.reservar("a")]).toEqual([true, true, false]);
    expect(l.reservar("b")).toBe(true);
    t = 1000;
    expect(l.reservar("a")).toBe(true);
  });

  it("insistir durante o bloqueio não o prolonga", () => {
    let t = 0;
    const l = criarLimiteDeFalhas({ max: 1, janelaMs: 1000, agora: () => t });
    l.reservar("a");
    for (t = 100; t < 1000; t += 100) expect(l.reservar("a")).toBe(false);
    expect(l.reservar("a")).toBe(true);
  });

  it("senha certa zera a contagem", () => {
    const l = criarLimiteDeFalhas({ max: 1, janelaMs: 1000 });
    l.reservar("a");
    l.limpar("a");
    expect(l.reservar("a")).toBe(true);
  });
});

describe("chaveDeTentativa", () => {
  it("aparelho conhecido tem contagem própria; os demais dividem a da conta", () => {
    const cookie = emitirAparelho("dono@x.com", SEGREDO);
    const estranho = chaveDeTentativa(undefined, "dono@x.com", SEGREDO);
    expect(chaveDeTentativa(cookie, "dono@x.com", SEGREDO)).not.toBe(estranho);
    expect(chaveDeTentativa("qualquer.coisa", "dono@x.com", SEGREDO)).toBe(estranho);
    expect(estranho).not.toContain("dono");
  });

  it("cookie de outra conta, de outro segredo ou adulterado não vale", () => {
    const estranho = chaveDeTentativa(undefined, "dono@x.com", SEGREDO);
    const [, assinatura] = emitirAparelho("dono@x.com", SEGREDO).split(".");
    for (const c of [emitirAparelho("func@x.com", SEGREDO), emitirAparelho("dono@x.com", "outro"), `outroid.${assinatura}`, "a.b.c", "", "."]) {
      expect(chaveDeTentativa(c, "dono@x.com", SEGREDO)).toBe(estranho);
    }
  });
});
