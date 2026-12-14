import type { Cents } from './money';

// Quanto custa esperar um mês, em centavos (juros simples sobre o principal do mês).
export const custoDeEsperar = (principal: Cents, taxaMes: number): Cents => Math.round(principal * taxaMes);

// Valor acumulado com juros sobre juros.
export const acumulado = (principal: Cents, taxaMes: number, meses: number): Cents =>
  Math.round(principal * Math.pow(1 + taxaMes, meses));

// Parcela pela tabela Price. Com taxa zero, divide igualmente.
export function parcelaPrice(principal: Cents, taxaMes: number, n: number): Cents {
  if (!Number.isInteger(n) || n <= 0) throw new Error('numero de parcelas invalido');
  if (taxaMes === 0) return Math.round(principal / n);
  const f = Math.pow(1 + taxaMes, n);
  return Math.round((principal * taxaMes * f) / (f - 1));
}

// Converte taxa anual composta em taxa mensal (ex.: 365,78% ao ano do BCB vira ~13,68% ao mês).
export const taxaAnualParaMensal = (aa: number): number => Math.pow(1 + aa, 1 / 12) - 1;
