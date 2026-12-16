import { cascata, prazoMaximoPorTaxa, type BaseOferta } from './cenarios';
import { formatarBRL, type Cents } from './money';
import { ehCamada1, type Cenario } from './order';
import { ordenarComDesempate } from './parceiros';
import { taxaEstimada } from './taxaEstimada';
import type { Divida, Oferta } from './types';
import { cabeNoLimite, desembolsoPorMes } from './wave';

// Parcelar à mão e refazer o plano em cadeia. Tudo aqui é conta do código: o modelo não participa.

const REAIS = 100;
const TETO_ENTRADA = 0.6; // a entrada sugerida nunca passa de 60% do total
export const MAX_PARCELAS = 24;
export const PARCELAS_NA_TELA = [2, 3, 4, 5, 6]; // acima disso, a dona digita a quantidade

export interface Cadeia {
  dividas: Divida[];
  cenario: Cenario;
  base: Map<string, BaseOferta>;
  taxaMercado: number;
  limite: Cents;
}

const taxaDe = (c: Pick<Cadeia, 'taxaMercado'>) => (d: Divida) => taxaEstimada(d, c.taxaMercado);

export interface ResultadoCadeia {
  entram: Oferta[]; // na ordem do cenário
  esperam: string[]; // ids
  perdemPrazoDuro: string[]; // nomes de quem tem prazo duro e ficou de fora
  piorMes: Cents;
  ordem: Divida[];
}

// Refaz o cenário com as propostas que a dona fixou. As dívidas depois de uma fixa são recalculadas com o que sobra do limite.
export function refazerCenario(c: Cadeia, fixas: Oferta[]): ResultadoCadeia {
  const { ordem } = ordenarComDesempate(c.dividas, c.cenario);
  const { entram } = cascata(ordem, c.base, taxaDe(c), c.limite, new Map(fixas.map((o) => [o.dividaId, o])));
  const dentro = new Set(entram.map((o) => o.dividaId));
  return {
    entram,
    esperam: ordem.filter((d) => !dentro.has(d.id)).map((d) => d.id),
    perdemPrazoDuro: ordem.filter((d) => ehCamada1(d) && !dentro.has(d.id)).map((d) => d.credorNome),
    piorMes: Math.max(0, ...desembolsoPorMes(entram)),
    ordem,
  };
}

// O que já está comprometido ANTES desta dívida na ordem (ofertas das anteriores) e o que as seguintes com prazo duro vão precisar.
export interface ContextoDaDivida {
  dividaId: string;
  total: Cents;
  limite: Cents;
  antes: Oferta[];
  reservaDasProximas: Oferta[]; // à vista das próximas com prazo duro, para não sufocá-las
  taxaMes: number;
}

const comoOferta = (dividaId: string, entrada: Cents, parcelas: number, valorParcela: Cents): Oferta => ({ dividaId, entrada, parcelas, valorParcela, mesInicio: 1 });

// Entrada sugerida: a maior (em reais inteiros, até 60% do total) que cabe no primeiro mês, depois de guardar o que as próximas com prazo duro pedem.
export function entradaSugerida(c: ContextoDaDivida): Cents {
  const usado = desembolsoPorMes([...c.antes, ...c.reservaDasProximas])[0] ?? 0;
  const folga = Math.max(0, c.limite - usado);
  return Math.floor(Math.min(folga, Math.floor(c.total * TETO_ENTRADA)) / REAIS) * REAIS;
}

export interface OpcaoDeParcelas {
  parcelas: number;
  valorParcela: Cents;
  cabe: boolean; // cabe no limite em todos os meses, junto das anteriores
  cabeComReserva: boolean; // e ainda deixa o que as próximas com prazo duro pedem
}

// Parcelar o que sobra depois da entrada em N vezes. As parcelas arredondam para baixo: o total nunca passa do que a dona disse.
export function opcaoDeParcelas(c: ContextoDaDivida, entrada: Cents, n: number): OpcaoDeParcelas | null {
  if (!Number.isInteger(n) || n < 1 || n > MAX_PARCELAS || entrada < 0 || entrada >= c.total) return null;
  const valorParcela = Math.floor((c.total - entrada) / n);
  if (valorParcela <= 0) return null;
  const o = comoOferta(c.dividaId, entrada, n, valorParcela);
  return {
    parcelas: n,
    valorParcela,
    cabe: cabeNoLimite([...c.antes, o], c.limite),
    cabeComReserva: cabeNoLimite([...c.antes, ...c.reservaDasProximas, o], c.limite),
  };
}

export interface Recomendacao {
  parcelas: number;
  motivo: string;
}

// O melhor parcelamento, por critérios fixos e auditáveis (HIPÓTESE de demonstração):
//  1) cabe no limite em todos os meses, junto do que já está comprometido (obrigatório);
//  2) deixa o que as próximas dívidas com prazo duro precisam, para não sufocá-las (caixa e dívidas futuras);
//  3) respeita o prazo máximo da taxa da dívida (taxa alta com prazo longo vira bola de neve);
//  4) entre os que servem, o MENOS parcelas, porque cada mês a mais deixa mais juros correndo.
// Se nenhum deixar a reserva, recomenda o menor que cabe e diz que aperta as próximas.
export function recomendarParcelas(c: ContextoDaDivida, entrada: Cents): Recomendacao | null {
  const maximo = Math.min(MAX_PARCELAS, prazoMaximoPorTaxa(c.taxaMes));
  const todas: OpcaoDeParcelas[] = [];
  for (let n = 1; n <= maximo; n++) {
    const o = opcaoDeParcelas(c, entrada, n);
    if (o) todas.push(o);
  }
  const comReserva = todas.find((o) => o.cabeComReserva);
  const semReserva = todas.find((o) => o.cabe);
  const escolhida = comReserva ?? semReserva;
  if (!escolhida) return null;
  const nome = `${escolhida.parcelas} ${escolhida.parcelas === 1 ? 'parcela' : 'parcelas'} de ${formatarBRL(escolhida.valorParcela)}`;
  const reserva = c.reservaDasProximas.length > 0;
  const motivo = comReserva
    ? `${nome}: é o menor número de parcelas que cabe no seu limite todo mês${reserva ? ' e ainda deixa o que a próxima dívida com data crítica precisa' : ''}. Menos parcelas, menos juros correndo.`
    : `${nome}: é o menor que cabe no seu limite, mas deixa pouco para a próxima dívida com data crítica. Se puder, aumente a entrada.`;
  return { parcelas: escolhida.parcelas, motivo };
}

// Contexto de uma dívida dentro do cenário já refeito: quem vem antes e quem, depois dela, tem prazo duro.
export function contextoDaDivida(c: Cadeia, divida: Divida, total: Cents, fixasDasOutras: Oferta[]): ContextoDaDivida {
  const { ordem } = ordenarComDesempate(c.dividas, c.cenario);
  const i = ordem.findIndex((d) => d.id === divida.id);
  const idsAntes = new Set(ordem.slice(0, Math.max(0, i)).map((d) => d.id));
  const semEsta = fixasDasOutras.filter((o) => o.dividaId !== divida.id);
  const refeito = refazerCenario(c, semEsta);
  const antes = refeito.entram.filter((o) => idsAntes.has(o.dividaId));
  const jaFixas = new Set(semEsta.map((o) => o.dividaId));
  const reservaDasProximas = ordem
    .slice(i + 1)
    .filter((d) => ehCamada1(d) && !jaFixas.has(d.id))
    .map((d) => comoOferta(d.id, d.principal, 0, 0));
  return { dividaId: divida.id, total, limite: c.limite, antes, reservaDasProximas, taxaMes: taxaEstimada(divida, c.taxaMercado) };
}
