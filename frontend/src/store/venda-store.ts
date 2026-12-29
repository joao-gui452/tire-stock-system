import { create } from "zustand";
import type { Cliente } from "@borracharia/shared";
import { RASCUNHO_VAZIO, apagarRascunho, guardarRascunho, lerRascunho, type RascunhoVenda } from "@/lib/rascunho-venda";
import { somarUm, tirarUm, type ItemVenda, type ProdutoDaVenda } from "@/lib/venda-itens";
import { useAuthStore } from "@/store/auth-store";

const armazem = () => window.sessionStorage;

interface VendaState extends RascunhoVenda {
  /** Pedido em andamento. Fica aqui, e não na tela, para sair e voltar não liberar um segundo envio. */
  enviando: boolean;
  /** Já gravada no servidor: o rascunho foi apagado, mas os itens continuam à vista (travados) até a tela sair. */
  registrada: boolean;
  /** Recusa do servidor à última tentativa. */
  erro: string | null;
  /** Já tentou finalizar: a partir daí o que falta aparece em vermelho. */
  tentou: boolean;
  /** Último item mexido, para a lista mostrá-lo. */
  ultimo: string | null;
  somar: (p: ProdutoDaVenda) => void;
  tirar: (produtoId: string) => void;
  mudar: (produtoId: string, mudanca: Partial<Pick<ItemVenda, "quantidade" | "preco" | "motivo" | "tabelaVista">>) => void;
  remover: (produtoId: string) => void;
  escolherCliente: (cliente: Pick<Cliente, "id" | "nome"> | null) => void;
  esvaziar: () => void;
  restaurar: (venda: Pick<RascunhoVenda, "itens" | "cliente">) => void;
  /** Limpa a venda registrada. Sem venda registrada não faz nada. */
  encerrar: () => void;
}

const LIMPA = { ...RASCUNHO_VAZIO, enviando: false, registrada: false, erro: null, tentou: false, ultimo: null };

/** Venda em andamento. Os itens nunca são alterados no lugar: mudou, é outra lista. */
export const useVenda = create<VendaState>((set, get) => {
  /** Enquanto o pedido está no ar a venda não muda: o que foi enviado é o que está na tela. */
  const alterar = (mudanca: (s: VendaState) => Partial<VendaState>) => { if (!get().enviando) set((s) => ({ erro: null, ...mudanca(s) })); };
  return {
    ...LIMPA,
    somar: (p) => alterar((s) => ({ itens: somarUm(s.itens, p), ultimo: p.id })),
    tirar: (id) => alterar((s) => ({ itens: tirarUm(s.itens, id), ultimo: id })),
    mudar: (id, mudanca) => alterar((s) => ({ itens: s.itens.map((i) => (i.produtoId === id ? { ...i, ...mudanca } : i)) })),
    remover: (id) => alterar((s) => ({ itens: s.itens.filter((i) => i.produtoId !== id) })),
    escolherCliente: (cliente) => alterar(() => ({ cliente })),
    esvaziar: () => alterar(() => LIMPA),
    restaurar: (venda) => alterar(() => venda),
    encerrar: () => { if (get().registrada) set(LIMPA); },
  };
});

// ─── Uma venda por usuário ─────────────────────────────────────────────

let usuarioId: string | null = null;

/** Sessão que cai só tira a venda da tela: quem entra de novo continua de onde parou, e outra pessoa nunca a vê. */
function trocarUsuario(novo: string | null): void {
  if (novo === usuarioId) return;
  usuarioId = null; // o próximo `set` não pode gravar por cima da venda de ninguém
  useVenda.setState({ ...LIMPA, ...(novo ? lerRascunho(armazem, novo) : {}) });
  usuarioId = novo;
}
trocarUsuario(useAuthStore.getState().usuario?.id ?? null);
useAuthStore.subscribe((s) => trocarUsuario(s.usuario?.id ?? null));
useVenda.subscribe((s) => {
  if (!usuarioId) return;
  if (s.registrada) apagarRascunho(armazem, usuarioId);
  else guardarRascunho(armazem, usuarioId, s);
});

/** Saiu da conta de propósito: a venda em andamento vai junto. */
export function descartarVendaDaConta(): void {
  if (usuarioId) apagarRascunho(armazem, usuarioId);
}
