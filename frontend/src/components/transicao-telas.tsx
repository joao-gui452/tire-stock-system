"use client";

import { use, useLayoutEffect, useRef, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { direcaoDaNavegacao, voltaParaLista } from "@/lib/direcao-navegacao";
import { concluirNavegacao, guardarRolagem, travessiaPendente } from "@/lib/historico-telas";
import { iniciarTransicao, temTransicaoDeTela, type TransicaoEmCurso } from "@/lib/transicao-tela";

interface TelaAtual { caminho: string; posicao: number; endereco: string }

/**
 * Área de conteúdo com troca de tela animada.
 *
 * O App Router só desenha a tela nova quando ela chegou, dentro de uma transição do React. Aqui essa transição
 * espera (`use`) o navegador fotografar a tela antiga, por um quadro, e então segue. Assim a rede nunca congela
 * a tela: até a resposta chegar, a antiga continua viva. Sem suporte no navegador, a troca é imediata.
 */
export function TransicaoTelas({ className, children }: { className?: string; children: ReactNode }) {
  const caminho = usePathname();
  useSearchParams(); // mesma tela com outros parâmetros: não anima, mas a entrada do histórico muda
  const tela = useRef<HTMLElement>(null);
  const atual = useRef<TelaAtual | null>(null);
  const emCurso = useRef<TransicaoEmCurso | null>(null);

  if (atual.current && tela.current && atual.current.caminho !== caminho && !emCurso.current) {
    const de = atual.current;
    const travessia = travessiaPendente();
    guardarRolagem(tela.current, de.posicao, de.endereco);
    if (temTransicaoDeTela() && !travessia?.animada) {
      emCurso.current = iniciarTransicao(tela.current, direcaoDaNavegacao({ de: de.caminho, para: caminho, historico: travessia }));
    }
  }
  if (emCurso.current) use(emCurso.current.fotografada);

  // Sem dependências: qualquer desenho que chegue ao documento encerra a espera.
  useLayoutEffect(() => {
    // Histórico já andou, mas este desenho ainda é da tela antiga.
    if (!tela.current || window.location.pathname !== caminho) return;
    const de = atual.current;
    atual.current = { caminho, ...concluirNavegacao(tela.current, de !== null && voltaParaLista(de.caminho, caminho)) };
    emCurso.current?.concluir(de?.caminho !== caminho);
    emCurso.current = null;
  });
  // Saiu do sistema (login, criar senha) no meio de uma troca.
  useLayoutEffect(() => () => { emCurso.current?.concluir(false); emCurso.current = null; }, []);

  return <main ref={tela} className={className}>{children}</main>;
}
