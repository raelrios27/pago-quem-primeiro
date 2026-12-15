import type { Divida } from './types';

// Por onde cada dívida anda. É decisão de código, nunca do modelo, e NÃO entra na ordem do plano:
// o parceiro muda só o canal (proposta pela Serasa ou pagamento direto), nunca a prioridade.
// Assim a taxa por acordo fechado não cria motivo para a Serasa favorecer um credor (ver teste de ordem).
//   serasa: o credor é parceiro. A proposta vai para a fila dele, com prazo, e ele aceita, recusa ou contrapõe.
//   fora:   o credor não está na base da Serasa. Não há proposta nem contato: a dona paga direto e o agente
//           só avisa do prazo, guarda o caixa e dá baixa quando o pagamento aparece no extrato.
export type Via = 'serasa' | 'fora';

// HIPÓTESE de demonstração: a lista é fictícia. Na demo, quase todo credor com CNPJ está na base (a base real tem
// mais de mil parceiros), então só dois fornecedores pequenos e locais de uma confeitaria ficam de fora.
// Quem não tem CNPJ (fiado, vizinho) também fica de fora, sem lead. Trocar um nome aqui muda a demo inteira.
export const FORA_DA_BASE: readonly string[] = ['gas nova chama', 'distribuidora doce mel'];

const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function viaDaDivida(d: Pick<Divida, 'tipoCredor' | 'credorNome'>): Via {
  if (d.tipoCredor === 'informal') return 'fora';
  const nome = normalizar(d.credorNome);
  return FORA_DA_BASE.some((x) => nome.includes(x)) ? 'fora' : 'serasa';
}

export const ehParceiro = (d: Pick<Divida, 'tipoCredor' | 'credorNome'>): boolean => viaDaDivida(d) === 'serasa';

// Com CNPJ, a Serasa pode convidar a empresa a entrar, sem citar o nome da dona (lead comercial). Sem CNPJ, não há lead.
export const podeVirarLead = (d: Pick<Divida, 'tipoCredor' | 'credorNome' | 'credorDoc'>): boolean => !ehParceiro(d) && d.tipoCredor !== 'informal';

export const ROTULO_VIA: Record<Via, string> = { serasa: 'Negocio pela Serasa', fora: 'Fora da Serasa' };
