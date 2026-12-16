import type { Cents } from './money';
import type { Oferta } from './types';
import { cabeNoLimite, desembolsoPorMes } from './wave';

// Proposta que a própria dona monta: ela escolhe QUANTO paga no total e se é à vista ou parcelado.
// O código faz a conta e sugere o "como" (entrada + parcelas). Este arquivo não importa as faixas do credor
// simulado, para que elas nunca cheguem ao navegador.

export interface OfertaDaDona {
  entrada: Cents;
  parcelas: number; // 0 = à vista
  valorParcela: Cents;
}

export interface FormaDeParcelar extends OfertaDaDona {
  total: Cents;
}

const REAIS = 100;
// Prazos que o código sugere. HIPÓTESE de demonstração; o credor simulado decide se aceita.
const PRAZOS_SUGERIDOS = [2, 3, 4, 6];
const MAX_FORMAS = 3;
// A entrada sugerida nunca passa desta fração do total, mesmo que haja folga no mês.
const TETO_ENTRADA = 0.6;
// Parcelado pode passar da dívida (juros); mais que o dobro quase sempre é erro de digitação.
export const TETO_DO_TOTAL = 2;

export const totalDaProposta = (o: OfertaDaDona): Cents => o.entrada + o.parcelas * o.valorParcela;

const comoOferta = (dividaId: string, o: OfertaDaDona): Oferta => ({ dividaId, entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela, mesInicio: 1 });

// À vista: o valor escolhido sai de uma vez. Parcelado: a entrada é a que a dona (ou a sugestão) definiu e o resto
// é dividido em parcelas iguais, arredondadas para cima para nunca ficar abaixo do total escolhido.
export function ofertaPorTotal(a: { total: Cents; entrada: Cents; parcelas: number }): OfertaDaDona {
  if (a.parcelas === 0) return { entrada: a.total, parcelas: 0, valorParcela: 0 };
  const resto = Math.max(0, a.total - a.entrada);
  return { entrada: a.entrada, parcelas: a.parcelas, valorParcela: Math.ceil(resto / a.parcelas) };
}

// O que chega do cliente não é confiável. Aqui o valor é da dona: pode ser menor que a dívida (quem decide é o credor).
// O que a oferta não pode ser é inválida, zero ou absurda.
export function conferirOfertaDaDona(principal: Cents, o: OfertaDaDona): string | null {
  if (![o.entrada, o.parcelas, o.valorParcela].every(Number.isInteger)) return 'valores inválidos';
  if (o.entrada < 0 || o.valorParcela < 0 || o.parcelas < 0 || o.parcelas > 24) return 'valores fora do permitido';
  if (o.parcelas > 0 && o.valorParcela <= 0) return 'parcela inválida';
  const total = totalDaProposta(o);
  if (total <= 0) return 'o valor tem de ser maior que zero';
  if (o.parcelas === 0 && o.entrada > principal) return 'à vista, o valor não passa da dívida';
  if (total > principal * TETO_DO_TOTAL) return 'o valor passa do dobro da dívida';
  return null;
}

// Cabe no limite do mês junto com as outras ofertas? Devolve também o pior mês, para a mensagem.
export function cabeProposta(p: { dividaId: string; oferta: OfertaDaDona; outras: Oferta[]; limite: Cents }): { cabe: boolean; piorMes: Cents } {
  const todas = [...p.outras, comoOferta(p.dividaId, p.oferta)];
  return { cabe: cabeNoLimite(todas, p.limite), piorMes: Math.max(0, ...desembolsoPorMes(todas)) };
}

// Jeitos de dividir o total em entrada + parcelas, só os que cabem no limite (até 3, do menor prazo para o maior).
// A entrada é em reais inteiros e usa a folga do primeiro mês (até 60% do total); as parcelas dividem o resto.
// Os centavos que sobram ficam de fora: o total nunca passa do que a dona disse que pode pagar (fica no máximo N-1 centavos abaixo).
export function formasDeParcelar(p: { dividaId: string; total: Cents; limite: Cents; outras: Oferta[] }): FormaDeParcelar[] {
  if (!Number.isInteger(p.total) || p.total <= 0) return [];
  const folga = Math.max(0, p.limite - (desembolsoPorMes(p.outras)[0] ?? 0));
  const entrada = Math.floor(Math.min(folga, Math.floor(p.total * TETO_ENTRADA)) / REAIS) * REAIS;
  const formas: FormaDeParcelar[] = [];
  for (const n of PRAZOS_SUGERIDOS) {
    const parcela = Math.floor((p.total - entrada) / n);
    if (parcela <= 0) continue;
    const forma: OfertaDaDona = { entrada, parcelas: n, valorParcela: parcela };
    if (cabeProposta({ dividaId: p.dividaId, oferta: forma, outras: p.outras, limite: p.limite }).cabe) formas.push({ ...forma, total: totalDaProposta(forma) });
    if (formas.length === MAX_FORMAS) break;
  }
  return formas;
}
