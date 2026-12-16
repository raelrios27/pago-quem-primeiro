import { ehCamada1, ordenar, type Cenario } from './order';
import type { Divida } from './types';

// Por onde cada dívida anda. É decisão de código, nunca do modelo. O parceiro muda o canal (proposta pela Serasa ou pagamento
// direto) e, desde 15/12 18:5x (decisão do dono), só pode DESEMPATAR a ordem: ver ordenarComDesempate, abaixo. A regra base
// (ordenar, em order.ts) não lê a marca. O modelo nunca recebe a marca.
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

// Desempate transparente (decisão do dono, 15/12): quando duas dívidas vizinhas ficam quase iguais para o objetivo, a que dá para
// negociar pela Serasa passa na frente. Limites que o desempate nunca ultrapassa:
//  - não mexe em quem tem prazo duro ou foi marcada como crítica (camada 1);
//  - só sobe UMA posição por vez (um parceiro nunca atravessa a lista);
//  - só vale com diferença pequena: juros até 0,5 ponto por mês (ou valor até 10%, no objetivo "menos credores").
// HIPÓTESE: as duas tolerâncias são de demonstração. O plano diz, em frase, quando usou o desempate.
export const TOLERANCIA_JUROS = 0.005;
export const TOLERANCIA_VALOR = 0.1;

export interface Desempate {
  subiu: string; // nome do credor parceiro que passou na frente
  desceu: string; // nome do credor que ficou logo atrás
}

const quaseIguais = (a: Divida, b: Divida, cenario: Cenario): boolean => {
  if (cenario === 'menos_credores') return Math.abs(a.principal - b.principal) <= TOLERANCIA_VALOR * Math.max(a.principal, b.principal);
  return Math.abs((a.taxaMes ?? 0) - (b.taxaMes ?? 0)) <= TOLERANCIA_JUROS + 1e-9;
};

export function ordenarComDesempate(dividas: Divida[], cenario: Cenario = 'prazo_primeiro'): { ordem: Divida[]; desempates: Desempate[] } {
  const ordem = ordenar(dividas, cenario);
  const desempates: Desempate[] = [];
  for (let i = 0; i < ordem.length - 1; i++) {
    const a = ordem[i]!;
    const b = ordem[i + 1]!;
    if (ehParceiro(a) || !ehParceiro(b) || ehCamada1(a) || ehCamada1(b) || !quaseIguais(a, b, cenario)) continue;
    ordem[i] = b;
    ordem[i + 1] = a;
    desempates.push({ subiu: b.credorNome, desceu: a.credorNome });
  }
  return { ordem, desempates };
}

export function fraseDoDesempate(desempates: Desempate[]): string {
  if (desempates.length === 0) return '';
  const lista = desempates.map((x) => `${x.subiu} antes de ${x.desceu}`).join('; ');
  return `Quando duas dívidas ficaram quase iguais para o seu objetivo, deixei na frente a que dá para negociar pela Serasa (${lista}). Nunca passa na frente de data crítica.`;
}
