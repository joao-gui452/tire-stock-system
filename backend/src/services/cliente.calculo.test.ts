import { describe, expect, it } from "vitest";
import { diasSemComprar, ticketMedio } from "./cliente.calculo.js";

describe("ticketMedio", () => {
  it("divide o total pelas compras e arredonda a centavos", () => {
    expect(ticketMedio(100, 3)).toBe(33.33);
    expect(ticketMedio(770, 2)).toBe(385);
  });
  it("devolve 0 sem compras", () => {
    expect(ticketMedio(0, 0)).toBe(0);
  });
});

describe("diasSemComprar", () => {
  const agora = new Date("2026-12-16T12:00:00Z");
  it("conta dias inteiros", () => {
    expect(diasSemComprar(new Date("2026-12-06T12:00:01Z"), agora)).toBe(9);
    expect(diasSemComprar(new Date("2026-10-17T12:00:00Z"), agora)).toBe(60);
  });
  it("devolve null se nunca comprou e nunca negativo", () => {
    expect(diasSemComprar(null, agora)).toBeNull();
    expect(diasSemComprar(new Date("2026-12-17T00:00:00Z"), agora)).toBe(0);
  });
});
