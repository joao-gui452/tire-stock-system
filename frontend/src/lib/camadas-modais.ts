/** Controle compartilhado de popups empilhados: trava de scroll com contador e pilha para o Esc. */
let travas = 0;
let overflowAnterior = "";

export function travarScroll(): () => void {
  if (travas === 0) {
    overflowAnterior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  travas += 1;
  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    travas -= 1;
    if (travas === 0) document.body.style.overflow = overflowAnterior;
  };
}

const pilha: symbol[] = [];

/** Registra uma camada aberta; só a do topo deve reagir ao Esc. */
export function registrarCamada(): { ehTopo: () => boolean; remover: () => void } {
  const id = Symbol("camada");
  pilha.push(id);
  return {
    ehTopo: () => pilha[pilha.length - 1] === id,
    remover: () => { const i = pilha.indexOf(id); if (i >= 0) pilha.splice(i, 1); },
  };
}
