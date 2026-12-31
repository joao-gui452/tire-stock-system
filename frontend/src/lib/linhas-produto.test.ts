import { expect, it } from "vitest";
import type { Produto } from "@borracharia/shared";
import { campoDaColuna, editarCelula } from "./edicao-produtos";
import { comFaltas, comPendencias, faltasRestantes, listarFaltas } from "./linhas-produto";

const prod = (id: string): Produto => ({
  id, nome: id, codigo: null, categoria: "c", categoriaId: "c", atributos: {}, atributosNa: [], medida: null, veiculo: null, unidade: "un", fornecedorId: null,
  custo: null, precoTabela: null, estoqueMinimo: 0, ativo: true, saldo: 1, margem: null, pendencias: ["CUSTO", "PRECO"],
});

it("só a linha alterada vira objeto novo, e o que foi digitado sem erro deixa de faltar", () => {
  const linhas = comFaltas([prod("a"), prod("b")], new Map());
  const custo = campoDaColuna("custo", undefined);
  const [a, b] = linhas;
  if (!custo || !a || !b) throw new Error("dados do teste");
  const digitar = (texto: string) => comPendencias(linhas, editarCelula({}, a, custo, texto, undefined).pendencias);
  const [novaA, mesmaB] = digitar("10");
  expect(mesmaB).toBe(b);
  expect(novaA && listarFaltas(faltasRestantes(novaA))).toBe("preço");
  expect(listarFaltas(faltasRestantes(digitar("dez")[0] ?? b))).toBe("preço e custo");
});
