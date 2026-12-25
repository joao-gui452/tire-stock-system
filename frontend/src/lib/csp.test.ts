import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { montarCsp } from "./csp";

const producao = montarCsp({ nonce: "abc", apiUrl: "https://api.exemplo.test/api/v1", desenvolvimento: false });

describe("montarCsp", () => {
  it("em produção só roda script do site ou com o nonce, e só fala com a API", () => {
    expect(producao).toContain("script-src 'self' 'nonce-abc';");
    expect(producao).toContain("connect-src 'self' https://api.exemplo.test;");
    expect(producao).toContain("frame-ancestors 'none'");
    expect(producao).not.toContain("unsafe-eval");
    expect(producao).not.toContain("localhost");
  });
});

describe("scripts em linha", () => {
  it("todo <script> escrito no código leva nonce (sem ele a CSP o bloqueia calada)", () => {
    const src = join(__dirname, "..");
    const semNonce = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => (readFileSync(join(src, f), "utf8").replace(/\/\/.*$/gm, "").match(/<script\b[^>]*>/g) ?? []).some((tag) => !tag.includes("nonce=")));
    expect(semNonce).toEqual([]);
  });
});

describe("service worker", () => {
  const sw = readFileSync(join(__dirname, "../../public/sw.js"), "utf8");
  it("ignora outras origens (a API) e só guarda arquivo estático que deu certo", () => {
    expect(sw).toContain("url.origin !== self.location.origin) return;");
    expect(sw.match(/c\.put\(/g)).toHaveLength(1);
    expect(sw).toMatch(/if \(r\.ok\).*c\.put\(/);
  });
});
