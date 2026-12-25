export const PAPEIS = ["DONO", "FUNCIONARIO"] as const;
export type Papel = (typeof PAPEIS)[number];

export const VEICULOS = ["Carro", "Moto", "Van", "Caminhonete", "Outros"] as const;
export type Veiculo = (typeof VEICULOS)[number];

export const UNIDADES = ["un", "L", "conjunto", "caixa"] as const;
export type Unidade = (typeof UNIDADES)[number];

/**
 * Tipos de movimento do estoque. O sinal da quantidade é validado por tipo
 * (ver `sinalPermitido`): COMPRA entra, VENDA/PERDA saem, AJUSTE pode ambos.
 */
export const TIPOS_MOVIMENTO = ["COMPRA", "VENDA", "AJUSTE", "PERDA", "INVENTARIO"] as const;
export type TipoMovimento = (typeof TIPOS_MOVIMENTO)[number];

/**
 * Tipos aceitos no lançamento manual (tela do produto e assistente). VENDA só nasce de /vendas, que exige motivo
 * quando o preço difere da tabela; INVENTARIO é a contagem inicial, feita fora da API.
 */
export const TIPOS_MOVIMENTO_MANUAL = ["COMPRA", "AJUSTE", "PERDA"] as const satisfies readonly TipoMovimento[];
export type TipoMovimentoManual = (typeof TIPOS_MOVIMENTO_MANUAL)[number];

export const MOTIVO_MIN_CHARS = 3;
export const MOTIVO_MAX_CHARS = 300;
