import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

/** O HTML que o servidor manda: é com ele que a pessoa mexe enquanto o JavaScript não chega. */
async function htmlDoServidor(pagina: Promise<{ default: ComponentType }>): Promise<string> {
  return renderToString(createElement((await pagina).default));
}

beforeAll(() => { vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost/api/v1"); });

describe("formulários com senha antes de o JavaScript carregar", () => {
  it("/login não envia nada: o botão vem desabilitado (o que também bloqueia o Enter) e o método não é GET", async () => {
    const html = await htmlDoServidor(import("../app/login/page"));
    expect(html).toContain('name="senha"');
    expect(html).toMatch(/<form\b[^>]* method="post"/);
    const enviar = html.match(/<button\b[^>]*type="submit"[^>]*>/g) ?? [];
    expect(enviar).toHaveLength(1);
    expect(enviar[0]).toContain(' disabled=""');
  });

  it("/criar-senha só mostra o formulário depois de confirmar a sessão, já com o JavaScript no ar", async () => {
    expect(await htmlDoServidor(import("../app/criar-senha/page"))).not.toContain("<form");
  });

  it('todo formulário com campo de senha declara method="post" (o padrão, GET, poria a senha na URL)', () => {
    const src = join(__dirname, "..");
    const comSenha = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((f) => f.endsWith(".tsx"))
      .map((f) => ({ f, codigo: readFileSync(join(src, f), "utf8") }))
      .filter(({ codigo }) => /<form\b/.test(codigo) && /<CampoSenha\b|type="password"/.test(codigo));
    expect(comSenha.length).toBeGreaterThan(0);
    expect(comSenha.filter(({ codigo }) => /<form\b(?! method="post")/.test(codigo)).map(({ f }) => f)).toEqual([]);
  });
});
