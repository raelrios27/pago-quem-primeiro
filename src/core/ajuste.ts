import { parcelaPrice } from './interest';
import type { Cents } from './money';
import { decidirCredor, type OfertaSimples } from './negociacao';
import type { Divida } from './types';

// Ajuste de uma proposta pelo dono: ele escolhe entrada e número de parcelas. A parcela é conta de código,
// com os juros da dívida (sem desconto presumido). O dono não digita a parcela.

export interface AjusteDoDono {
  dividaId: string;
  entrada: Cents;
  parcelas: number; // 0 = à vista
}

export function ofertaAjustada(d: Divida, a: Pick<AjusteDoDono, 'entrada' | 'parcelas'>): OfertaSimples {
  // Entrada que cobre a dívida inteira, ou zero parcelas, é pagamento à vista.
  if (a.parcelas === 0 || a.entrada >= d.principal) return { entrada: d.principal, parcelas: 0, valorParcela: 0 };
  const resto = d.principal - a.entrada;
  const price = parcelaPrice(resto, d.taxaMes ?? 0, a.parcelas);
  // Arredondar a parcela para cima evita que a soma fique alguns centavos abaixo da dívida.
  return { entrada: a.entrada, parcelas: a.parcelas, valorParcela: Math.max(price, Math.ceil(resto / a.parcelas)) };
}

export type FaixaVisivel = 'aceite_provavel' | 'sera_analisada';

export const ROTULO_FAIXA: Record<FaixaVisivel, string> = {
  aceite_provavel: 'aceite provável (não é garantia)',
  sera_analisada: 'será analisada pelo credor',
};

// Diz só se o credor simulado aceitaria como está. Nunca devolve o piso: o que não é aceite é "será analisada",
// seja contraproposta ou recusa.
export function faixaDaOferta(d: Divida, o: OfertaSimples): FaixaVisivel {
  return decidirCredor(d, o, d.taxaMes ?? 0).tipo === 'aceita' ? 'aceite_provavel' : 'sera_analisada';
}
