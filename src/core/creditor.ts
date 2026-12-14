import type { Cents } from './money';
import type { Oferta } from './types';
import { totalDaOferta } from './wave';

// Faixa que o credor aceita. Nunca aparece na tela: revelaria o piso do credor.
export interface Faixa {
  minPctPrincipal: number; // 1 = sem desconto
  maxParcelas: number;
  minEntradaPct: number;
}

export type Resposta =
  | { tipo: 'aceita' }
  | { tipo: 'contrapoe'; entrada: Cents; parcelas: number; valorParcela: Cents }
  | { tipo: 'recusa'; motivo: 'abaixo_do_piso' };

// Abaixo desta fração do total mínimo, o credor recusa em vez de contrapor.
const FRACAO_DE_RECUSA = 0.8;

// Credor simulado, em código. O modelo só escreve o texto da resposta.
export function responderCredor(o: Pick<Oferta, 'entrada' | 'parcelas' | 'valorParcela'>, principal: Cents, f: Faixa): Resposta {
  const totalMinimo = Math.ceil(f.minPctPrincipal * principal);
  const entradaMinima = Math.ceil(f.minEntradaPct * principal);
  const total = totalDaOferta(o);

  if (total >= totalMinimo && o.parcelas <= f.maxParcelas && o.entrada >= entradaMinima) {
    return { tipo: 'aceita' };
  }
  if (total < totalMinimo * FRACAO_DE_RECUSA) {
    return { tipo: 'recusa', motivo: 'abaixo_do_piso' };
  }
  const entrada = Math.max(o.entrada, entradaMinima);
  const parcelas = Math.min(o.parcelas, f.maxParcelas);
  const resto = Math.max(0, totalMinimo - entrada);
  const valorParcela = parcelas > 0 ? Math.ceil(resto / parcelas) : 0;
  return { tipo: 'contrapoe', entrada: parcelas > 0 ? entrada : Math.max(entrada, totalMinimo), parcelas, valorParcela };
}
