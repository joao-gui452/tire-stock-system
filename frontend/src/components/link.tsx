import type { ComponentProps } from "react";
import LinkNext from "next/link";

/**
 * Link do sistema: baixa a tela inteira ao aparecer (o padrão do Next, em página dinâmica, baixa só o esqueleto e
 * espera o servidor no toque). As telas são leves e buscam os dados na API, então o toque responde na hora.
 */
export default function Link(props: ComponentProps<typeof LinkNext>) {
  return <LinkNext prefetch {...props} />;
}
