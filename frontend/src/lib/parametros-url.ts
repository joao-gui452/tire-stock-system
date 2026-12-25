/** Troca parâmetros da URL sem navegar (o Next mantém `useSearchParams` em dia). null ou lista vazia remove. */
export function trocarParametros(mudancas: Readonly<Record<string, string | readonly string[] | null>>) {
  const params = new URLSearchParams(window.location.search);
  for (const [nome, valor] of Object.entries(mudancas)) {
    params.delete(nome);
    for (const v of typeof valor === "string" ? [valor] : valor ?? []) params.append(nome, v);
  }
  const q = params.toString();
  window.history.replaceState(null, "", q ? `?${q}` : window.location.pathname);
}
