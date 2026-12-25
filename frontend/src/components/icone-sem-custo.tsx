import { TriangleAlert } from "lucide-react";

/** Marca o produto que tem venda sem custo cadastrado; o texto fica disponível para leitor de tela e no title. */
export function IconeSemCusto() {
  return (
    <span title="Tem venda sem custo cadastrado" className="inline-block shrink-0 align-[-0.125em] text-amber-600">
      <TriangleAlert aria-hidden className="size-4" />
      <span className="sr-only">Tem venda sem custo cadastrado</span>
    </span>
  );
}

/** Legenda do ícone acima: aqui o texto está visível ao lado, então o ícone é só decorativo. */
export function LegendaSemCusto({ children }: { children: string }) {
  return <><TriangleAlert aria-hidden className="mr-1 inline-block size-3.5 align-[-0.125em] text-amber-600" />{children}</>;
}
