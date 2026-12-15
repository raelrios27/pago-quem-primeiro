import type { Cents } from './money';
import type { Divida } from './types';

// Baixa automática de dívida fora da Serasa: o agente vê o pagamento no extrato e a dívida some da lista, sem a dona avisar.
// É sinal, não prova: só dá baixa quando o credor aparece na descrição E o valor é exatamente o que falta pagar.
// Valor diferente não baixa nada: o agente avisa e a dona confere (pode ter sido parcial, ou outra conta do mesmo credor).
export interface LinhaPagamento {
  id: string;
  data: string;
  descricao: string;
  valor: Cents;
}

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ') // "Dona Nair (ovos)" -> "dona nair"
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export const nomeNoExtrato = (d: Pick<Divida, 'credorNome'>): string => normalizar(d.credorNome);

export type AchadoNoExtrato = { tipo: 'integral'; linha: LinhaPagamento } | { tipo: 'diferente'; linha: LinhaPagamento };

export function acharPagamento(d: Pick<Divida, 'credorNome' | 'principal'>, linhas: LinhaPagamento[]): AchadoNoExtrato | null {
  const nome = nomeNoExtrato(d);
  if (nome.length < 3) return null;
  const doCredor = linhas.filter((l) => normalizar(l.descricao).includes(nome));
  const exata = doCredor.find((l) => l.valor === d.principal);
  if (exata) return { tipo: 'integral', linha: exata };
  const outra = doCredor[0];
  return outra ? { tipo: 'diferente', linha: outra } : null;
}
