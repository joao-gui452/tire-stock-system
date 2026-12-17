import type Anthropic from "@anthropic-ai/sdk";
import type { ResumoDiario } from "@borracharia/shared";
import { logger } from "../lib/logger.js";
import { resumo, sugestoesDeCompra } from "../services/analises.service.js";
import { listarProdutos } from "../services/produto.service.js";
import type { ClienteIA } from "./cliente-ia.js";
import {
  ESFORCO_RAPIDO,
  RESUMO_CACHE_MINUTOS,
  RESUMO_DESCONTO_ALTO_REAIS,
  RESUMO_JANELA_DIAS,
  RESUMO_MAX_ALERTAS_COMPRA,
} from "./config.js";
import type { Consumo } from "./consumo.js";
import type { UsuarioIA } from "./tipos.js";

type Alerta = ResumoDiario["alertas"][number];

export interface DepsResumo {
  /** null = assistente inativo (sem chave): o resumo é 100% determinístico. */
  ia: ClienteIA | null;
  consumo: Consumo;
  modeloRapido: string;
  limiteDiarioUsd: number;
  fusoHorario: string;
  agora(): Date;
}

const brl = (n: number): string => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);

/** AAAA-MM-DD no fuso do negócio. */
export function dataLocal(d: Date, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function diasAtras(dataIso: string, dias: number): string {
  const d = new Date(`${dataIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

const saudacao = (d: Date, fuso: string): string => {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", hour12: false }).format(d));
  return hora < 12 ? "Bom dia" : hora < 18 ? "Boa tarde" : "Boa noite";
};

/** Alertas calculados só com dados do sistema (sem IA). Funcionário não recebe custo, lucro nem descontos. */
export async function montarAlertas(usuario: UsuarioIA, hoje: string): Promise<Alerta[]> {
  const alertas: Alerta[] = [];

  if (usuario.papel === "DONO") {
    const [compras, desc, produtos] = await Promise.all([
      sugestoesDeCompra(),
      resumo({ de: diasAtras(hoje, RESUMO_JANELA_DIAS - 1), ate: hoje }),
      listarProdutos({}),
    ]);
    const criticos = compras.itens.filter((i) => i.urgencia === "CRITICO");
    if (criticos.length > 0) {
      const nomes = criticos.slice(0, RESUMO_MAX_ALERTAS_COMPRA).map((i) => `${i.nome} (estoque ${i.saldo})`).join(", ");
      const resto = criticos.length > RESUMO_MAX_ALERTAS_COMPRA ? ` e mais ${criticos.length - RESUMO_MAX_ALERTAS_COMPRA}` : "";
      alertas.push({ nivel: "CRITICO", texto: `${criticos.length} item(ns) crítico(s) para comprar: ${nomes}${resto}.` });
    }
    if (compras.totais.atencao > 0) alertas.push({ nivel: "ATENCAO", texto: `${compras.totais.atencao} item(ns) pedem atenção na reposição (veja "O que comprar").` });
    if (desc.descontoTotal >= RESUMO_DESCONTO_ALTO_REAIS) {
      const topo = desc.topMotivosDesconto[0];
      alertas.push({
        nivel: "ATENCAO",
        texto: `Descontos altos nos últimos ${RESUMO_JANELA_DIAS} dias: ${brl(desc.descontoTotal)}${topo ? `. Motivo mais citado: "${topo.motivo}" (${topo.vezes}×)` : ""}.`,
      });
    }
    const semCusto = produtos.filter((p) => p.pendencias.includes("CUSTO")).length;
    if (semCusto > 0) alertas.push({ nivel: "INFO", texto: `${semCusto} produto(s) sem custo cadastrado: o lucro deles fica subestimado.` });
  } else {
    const abaixo = await listarProdutos({ abaixoMinimo: true });
    if (abaixo.length > 0) {
      const nomes = abaixo.slice(0, RESUMO_MAX_ALERTAS_COMPRA).map((p) => `${p.nome} (estoque ${p.saldo})`).join(", ");
      const resto = abaixo.length > RESUMO_MAX_ALERTAS_COMPRA ? ` e mais ${abaixo.length - RESUMO_MAX_ALERTAS_COMPRA}` : "";
      alertas.push({ nivel: "ATENCAO", texto: `${abaixo.length} produto(s) com estoque baixo: ${nomes}${resto}.` });
    }
  }
  return alertas;
}

export function textoDeterministico(nome: string, alertas: Alerta[], saudacaoTexto: string): string {
  const primeiro = nome.split(" ")[0] ?? nome;
  if (alertas.length === 0) return `${saudacaoTexto}, ${primeiro}! Está tudo em ordem por aqui: nenhum alerta hoje.`;
  const criticos = alertas.filter((a) => a.nivel === "CRITICO").length;
  return `${saudacaoTexto}, ${primeiro}! ${alertas.length} alerta(s) hoje${criticos > 0 ? `, ${criticos} crítico(s)` : ""}. Veja abaixo.`;
}

const cache = new Map<string, { expiraEm: number; texto: string }>();

/** Para os testes. */
export const limparCacheResumo = (): void => cache.clear();

async function polirComIA(deps: DepsResumo, base: string, alertas: Alerta[], chave: string): Promise<string> {
  if (!deps.ia) return base;
  const guardado = cache.get(chave);
  if (guardado && guardado.expiraEm > deps.agora().getTime()) return guardado.texto;
  try {
    if ((await deps.consumo.gastoHojeUsd()) >= deps.limiteDiarioUsd) return base;
    const r = await deps.ia.criarMensagem({
      model: deps.modeloRapido,
      max_tokens: 400,
      output_config: { effort: ESFORCO_RAPIDO },
      system: "Você escreve o resumo da manhã de uma borracharia, em português do Brasil, em no máximo 3 frases curtas, tom amigável e direto. Use SOMENTE os fatos fornecidos; não invente números.",
      messages: [{ role: "user", content: JSON.stringify({ abertura: base, alertas }) }],
    });
    await deps.consumo.registrar(deps.modeloRapido, {
      entrada: r.usage.input_tokens,
      saida: r.usage.output_tokens,
      cacheLeitura: r.usage.cache_read_input_tokens ?? 0,
      cacheEscrita: r.usage.cache_creation_input_tokens ?? 0,
    });
    const texto = r.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join(" ")
      .trim();
    if (texto === "") return base;
    cache.set(chave, { expiraEm: deps.agora().getTime() + RESUMO_CACHE_MINUTOS * 60_000, texto });
    return texto;
  } catch (err) {
    logger.warn({ status: (err as { status?: number } | null)?.status }, "resumo diário: IA indisponível, usando texto determinístico");
    return base;
  }
}

export async function gerarResumoDiario(deps: DepsResumo, usuario: UsuarioIA): Promise<ResumoDiario> {
  const agora = deps.agora();
  const hoje = dataLocal(agora, deps.fusoHorario);
  const alertas = await montarAlertas(usuario, hoje);
  const base = textoDeterministico(usuario.nome, alertas, saudacao(agora, deps.fusoHorario));
  const chave = `${hoje}:${usuario.papel}:${alertas.map((a) => a.texto).join("|")}`;
  const texto = alertas.length === 0 ? base : await polirComIA(deps, base, alertas, chave);
  return { geradoEm: agora.toISOString(), texto, alertas };
}
