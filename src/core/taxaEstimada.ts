import type { Divida } from './types';

// Quando a dívida não traz taxa, o código ainda precisa de um número para ordenar e comparar custo.
// A média de mercado do Banco Central (capital de giro de pessoa jurídica) só é referência para CRÉDITO BANCÁRIO.
// Fiado, conta de serviço, imposto e fornecedor não seguem essa taxa: aplicar a média neles seria inventar juros (G8).
// Para esses, os juros desconhecidos NÃO entram na conta (contam como zero) e a tela diz isso. A taxa continua "desconhecida".

type ComTaxa = Pick<Divida, 'taxaMes' | 'tipoCredor'>;

// A dívida usa a média de mercado como estimativa? Só banco sem taxa informada.
export const usaTaxaDeMercado = (d: ComTaxa): boolean => d.taxaMes === null && d.tipoCredor === 'banco';

// A taxa sem informação e fora do alcance da média de mercado: os juros não entram na conta.
export const semTaxaEstimada = (d: ComTaxa): boolean => d.taxaMes === null && d.tipoCredor !== 'banco';

export const taxaEstimada = (d: ComTaxa, taxaMercado: number): number => d.taxaMes ?? (d.tipoCredor === 'banco' ? taxaMercado : 0);
