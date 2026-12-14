import type { Cents } from './money';
import type { EntradaDeCaixa } from './types';

// HIPÓTESE: só 80% do caixa livre pode ser comprometido. Parâmetro, não verdade.
export const FRACAO_COMPROMETIVEL = 0.8;

// Caixa livre = menor entrada dos 3 últimos meses, menos saídas essenciais, menos parcelas em curso.
// Saldo não é caixa livre.
export function caixaLivre(i: EntradaDeCaixa): Cents {
  if (i.entradasUltimos3Meses.length === 0) return -i.saidasEssenciais - i.parcelasEmCurso;
  const entradas = Math.min(...i.entradasUltimos3Meses);
  return entradas - i.saidasEssenciais - i.parcelasEmCurso;
}

// Limite que as propostas abertas nunca podem passar. Nunca negativo.
export function limite(caixa: Cents, fracao: number = FRACAO_COMPROMETIVEL): Cents {
  return Math.max(0, Math.floor(caixa * fracao + 1e-9));
}
