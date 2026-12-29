"use client";

import { useRouter } from "next/navigation";
import axios from "axios";
import { toast } from "sonner";
import { vendaInputSchema } from "@borracharia/shared";
import { useCriarVenda } from "@/hooks/use-vendas";
import { mensagemDeErro } from "@/lib/api-client";
import { montarVenda, temProblema, type LinhaVenda } from "@/lib/venda-itens";
import { useVenda } from "@/store/venda-store";

export const TELA_VENDA = "/vendas/nova";
/** Se a tela da venda não sair depois de registrar (a pessoa tocou em outro lugar no caminho), ela é liberada. */
const ESPERA_SAIR_MS = 10_000;

/** Envia a venda uma vez só. Devolve false quando ainda há algo a completar. */
export function useFinalizarVenda(): (linhas: readonly LinhaVenda[]) => Promise<boolean> {
  const router = useRouter();
  const criar = useCriarVenda();
  return async (linhas) => {
    const { enviando, cliente, itens, encerrar } = useVenda.getState();
    if (enviando || linhas.length === 0) return true;
    if (linhas.some(temProblema)) {
      useVenda.setState({ tentou: true, erro: null });
      return false;
    }
    const pedido = vendaInputSchema.safeParse(montarVenda(linhas, cliente?.id ?? null));
    if (!pedido.success) {
      useVenda.setState({ erro: pedido.error.issues[0]?.message ?? "Confira os dados da venda" });
      return true;
    }
    // "Sem resposta" já fica guardado: se a página cair com o pedido no ar, o aviso aparece ao voltar.
    useVenda.setState({ enviando: true, erro: null, semResposta: true });
    try {
      const venda = await criar.mutateAsync(pedido.data);
      useVenda.setState({ registrada: true });
      toast.success(`Venda #${venda.numero} registrada`);
      if (window.location.pathname === TELA_VENDA) {
        // A tela limpa a venda ao sair: esvaziar já mostraria "R$ 0,00" enquanto o detalhe não chega.
        router.push(`/vendas/${venda.id}`);
        setTimeout(() => { if (useVenda.getState().itens === itens) encerrar(); }, ESPERA_SAIR_MS);
      } else encerrar();
    } catch (e) {
      // Erro 5xx também não garante que nada foi gravado (ex.: o proxy desistiu antes da API).
      const status = axios.isAxiosError(e) ? e.response?.status : undefined;
      const recusada = status !== undefined && status < 500;
      useVenda.setState({ enviando: false, semResposta: !recusada, erro: recusada ? mensagemDeErro(e) : null });
    }
    return true;
  };
}
