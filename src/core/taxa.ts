import type { Cents } from './money';

// Taxa de serviço da plataforma sobre o que o devedor paga ao credor. HIPÓTESE de demonstração: o percentual
// não é público e não foi validado com a Serasa. É o mesmo nos dois jeitos de pagar (pela conta digital ou por fora),
// de propósito: se pagar por fora saísse mais barato, o desenho empurraria o pagamento para fora.
// Na fase 1 do produto o credor novo não paga nada; a demonstração usa um credor já na fase 2 (que paga a taxa).
export const TAXA_DA_PLATAFORMA = 0.1;
export const ROTULO_TAXA = `${Math.round(TAXA_DA_PLATAFORMA * 100)}% (hipótese de demonstração, não é taxa real)`;

// Divisão em centavos inteiros: taxa + líquido do credor = valor pago, sempre.
export function dividirPagamento(valor: Cents, taxa: number = TAXA_DA_PLATAFORMA): { taxa: Cents; liquidoCredor: Cents } {
  const t = Math.round(valor * taxa);
  return { taxa: t, liquidoCredor: valor - t };
}
