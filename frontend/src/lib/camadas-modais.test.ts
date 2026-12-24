// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import { registrarCamada, travarScroll } from "./camadas-modais";

const body = { style: { overflow: "auto" } };
beforeEach(() => { body.style.overflow = "auto"; (globalThis as { document?: unknown }).document = { body }; });

describe("travarScroll", () => {
  it("só destrava quando a última camada sai", () => {
    const a = travarScroll();
    const b = travarScroll();
    expect(body.style.overflow).toBe("hidden");
    a();
    expect(body.style.overflow).toBe("hidden");
    b();
    expect(body.style.overflow).toBe("auto");
  });
  it("liberar duas vezes não desbalanceia", () => {
    const a = travarScroll();
    a(); a();
    const b = travarScroll();
    expect(body.style.overflow).toBe("hidden");
    b();
    expect(body.style.overflow).toBe("auto");
  });
});

describe("registrarCamada", () => {
  it("só a do topo responde", () => {
    const a = registrarCamada();
    const b = registrarCamada();
    expect(a.ehTopo()).toBe(false);
    expect(b.ehTopo()).toBe(true);
    b.remover();
    expect(a.ehTopo()).toBe(true);
    a.remover();
  });
});
