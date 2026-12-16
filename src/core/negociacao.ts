import { responderCredor, type Faixa } from './creditor';
import { parcelaPrice } from './interest';
import type { Cents } from './money';
import { conferirOfertaDaDona } from './proposta';
import type { Divida, EntradaDeCaixa, Oferta } from './types';

// Negociação simulada: a decisão do credor é código. O modelo só escreve o texto depois.

export interface OfertaSimples {
  entrada: Cents;
  parcelas: number;
  valorParcela: Cents;
}

// Faixa do credor simulado, por tipo. Nunca aparece na tela nem vai ao modelo: revelaria o piso do credor.
// HIPÓTESE de demonstração: serviços e fiado só à vista; banco parcela em até 4 com 45% de entrada; os demais em até 6 com 30%.
export function faixaSimulada(d: Divida): Faixa {
  switch (d.tipoCredor) {
    case 'energia':
    case 'agua':
    case 'informal':
      return { minPctPrincipal: 1, maxParcelas: 0, minEntradaPct: 1 };
    case 'banco':
      return { minPctPrincipal: 1, maxParcelas: 4, minEntradaPct: 0.45 };
    default:
      return { minPctPrincipal: 1, maxParcelas: 6, minEntradaPct: 0.3 };
  }
}

export type Decisao = { tipo: 'aceita' } | { tipo: 'contrapoe'; contra: OfertaSimples } | { tipo: 'recusa' };

// Se o credor contrapõe parcelado, a parcela leva os juros da dívida: ele não contrapõe com prazo mais barato que o do dono.
export function decidirCredor(d: Divida, o: OfertaSimples, taxaMes: number): Decisao {
  const r = responderCredor(o, d.principal, faixaSimulada(d));
  if (r.tipo === 'aceita') return { tipo: 'aceita' };
  if (r.tipo === 'recusa') return { tipo: 'recusa' };
  let valorParcela = r.valorParcela;
  if (r.parcelas > 0 && taxaMes > 0) valorParcela = Math.max(valorParcela, parcelaPrice(Math.max(1, d.principal - r.entrada), taxaMes, r.parcelas));
  return { tipo: 'contrapoe', contra: { entrada: r.entrada, parcelas: r.parcelas, valorParcela } };
}

// O que chega do cliente não é confiável: confere que a oferta é possível e não presume desconto.
// Oferta que a própria dona escolheu (dona: true) pode ser menor que a dívida: quem decide é o credor. O agente nunca presume desconto.
export function conferirOferta(d: Divida, o: OfertaSimples, opcoes?: { dona?: boolean }): string | null {
  if (opcoes?.dona) return conferirOfertaDaDona(d.principal, o);
  if (![o.entrada, o.parcelas, o.valorParcela].every(Number.isInteger)) return 'valores inválidos';
  if (o.entrada < 0 || o.valorParcela < 0 || o.parcelas < 0 || o.parcelas > 24) return 'valores fora do permitido';
  if (o.entrada > d.principal) return 'a entrada passa do valor da dívida';
  if (o.parcelas === 0) return o.entrada === d.principal ? null : 'à vista tem de ser o valor inteiro da dívida';
  if (o.valorParcela <= 0) return 'parcela inválida';
  if (o.entrada + o.parcelas * o.valorParcela < d.principal) return 'a oferta paga menos que a dívida: desconto não pode ser presumido';
  return null;
}

export const paraOferta = (dividaId: string, o: OfertaSimples): Oferta => ({ dividaId, ...o, mesInicio: 1 });

// Caixa da onda n (n = 1 é o mês atual). As parcelas de acordos de ondas anteriores entram como parcelas em curso.
export function caixaDaOnda(base: EntradaDeCaixa, acordos: { onda: number; parcelas: number; valorParcela: Cents; situacao?: string }[], onda: number): EntradaDeCaixa {
  const emCurso = acordos.filter((a) => a.situacao !== 'derrubado' && onda - a.onda >= 1 && onda - a.onda <= a.parcelas).reduce((s, a) => s + a.valorParcela, 0);
  return { ...base, parcelasEmCurso: base.parcelasEmCurso + emCurso };
}
