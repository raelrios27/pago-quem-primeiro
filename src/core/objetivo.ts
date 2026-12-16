import { escolherRecomendado } from './cenarios';
import { formatarBRL } from './money';
import type { Cenario } from './order';
import type { Divida } from './types';
import { z } from 'zod';

// O que pesa mais para o dono agora. Lista fechada: o modelo nunca inventa um objetivo.
// O objetivo escolhe QUAL cenário vira a recomendação e qual vira a alternativa. Ele não passa por cima
// do prazo duro nem do limite de 80% do caixa livre: essas regras continuam sendo do código.
export const ObjetivoSchema = z.enum(['evitar_corte', 'menor_custo', 'menos_credores', 'decidir_por_mim']);
export type Objetivo = z.infer<typeof ObjetivoSchema>;

export const ROTULO_OBJETIVO: Record<Objetivo, string> = {
  evitar_corte: 'Evitar cortes primeiro',
  menor_custo: 'Parar o acúmulo de juros',
  menos_credores: 'Menos credores',
  decidir_por_mim: 'O que sugere?',
};
// Uma linha que diz o que a escolha muda na prática (aparece sob o botão).
export const DETALHE_OBJETIVO: Record<Objetivo, string> = {
  evitar_corte: 'Paga primeiro o que pode cortar luz, água, gás ou insumo, mesmo que custe mais juros',
  menor_custo: 'Paga primeiro o que mais cresce por mês',
  menos_credores: 'Resolve o maior número de dívidas de uma vez',
  decidir_por_mim: 'Eu escolho o equilíbrio entre pagar menos juros e cumprir os prazos',
};
const FRASE_OBJETIVO: Record<Exclude<Objetivo, 'decidir_por_mim'>, string> = {
  evitar_corte: 'evitar cortes primeiro',
  menor_custo: 'parar o acúmulo de juros',
  menos_credores: 'fechar com menos credores',
};
export const CENARIO_DO_OBJETIVO: Record<Exclude<Objetivo, 'decidir_por_mim'>, Cenario> = {
  evitar_corte: 'prazo_primeiro',
  menor_custo: 'menor_custo',
  menos_credores: 'menos_credores',
};
const NOME_CENARIO: Record<Cenario, string> = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' };
const ORDEM: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];

export interface CenarioBase {
  id: Cenario;
  violaPrazoDuro: boolean;
  impossivel: boolean;
  jurosDoMes: number;
  entram: { dividaId: string; entrada: number; parcelas: number }[];
  esperam: string[];
}

const respeita = (c: CenarioBase) => !c.violaPrazoDuro && !c.impossivel;
const assinatura = (c: CenarioBase) => JSON.stringify([c.entram.map((o) => [o.dividaId, o.entrada, o.parcelas]), c.esperam]);

export interface Sugestoes {
  recomendado: Cenario;
  sugestoes: Cenario[]; // 1 ou 2, na ordem: primeiro a recomendada
  atendido: boolean | null; // null = sem objetivo; false = o objetivo perderia um prazo duro
}

// Escolhe a recomendação e UMA alternativa, só com código.
// Sem objetivo (ou "decide por mim"): vale a regra de sempre (menos juros entre os que cumprem todo prazo duro).
// Com objetivo: o cenário dele vira a recomendação se cumprir todo prazo duro e couber no limite.
// Alternativa: o melhor dos outros que cumpre o prazo e é diferente da recomendação. Se não houver, só uma sugestão.
export function escolherSugestoes(cenarios: CenarioBase[], objetivo: Objetivo | null): Sugestoes {
  const padrao = escolherRecomendado(cenarios);
  let recomendado = padrao;
  let atendido: boolean | null = null;
  if (objetivo && objetivo !== 'decidir_por_mim') {
    const desejado = CENARIO_DO_OBJETIVO[objetivo];
    const c = cenarios.find((x) => x.id === desejado);
    if (c && respeita(c)) {
      recomendado = desejado;
      atendido = true;
    } else {
      atendido = desejado === padrao;
    }
  }
  const rec = cenarios.find((c) => c.id === recomendado)!;
  const alternativas = cenarios
    .filter((c) => c.id !== recomendado && respeita(c) && assinatura(c) !== assinatura(rec))
    .sort((a, b) => a.jurosDoMes - b.jurosDoMes || ORDEM.indexOf(a.id) - ORDEM.indexOf(b.id));
  return { recomendado, sugestoes: alternativas[0] ? [recomendado, alternativas[0].id] : [recomendado], atendido };
}

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

// Frase de "por que", escrita pelo código só com números que o código calculou. Linguagem simples.
export function motivosDasSugestoes(
  cenarios: CenarioBase[],
  sel: Sugestoes,
  objetivo: Objetivo | null,
  dividas: Pick<Divida, 'credorNome' | 'prazoDuro' | 'critica'>[],
): Partial<Record<Cenario, string>> {
  const prazos = dividas.filter((d) => d.prazoDuro !== null || d.critica).map((d) => d.credorNome);
  const clausula = (c: CenarioBase): string => {
    if (c.id === 'prazo_primeiro') return prazos.length > 0 ? `cumpre o prazo de ${prazos.join(' e ')} antes de qualquer outra coisa` : 'paga primeiro o que é mais urgente e mais caro';
    if (c.id === 'menor_custo') return `deixa ${formatarBRL(c.jurosDoMes)} de juros correndo no mês seguinte`;
    return `já fecha ${c.entram.length} ${plural(c.entram.length, 'credor', 'credores')} neste mês`;
  };
  const rec = cenarios.find((c) => c.id === sel.recomendado)!;
  const saida: Partial<Record<Cenario, string>> = {};
  if (objetivo && objetivo !== 'decidir_por_mim') {
    const frase = FRASE_OBJETIVO[objetivo];
    saida[rec.id] = sel.atendido
      ? `Como você quer ${frase}, este plano ${clausula(rec)} e cabe no limite do mês.`
      : `Você quer ${frase}, mas esse caminho deixaria passar uma data crítica (corte ou limite de adesão). Por isso recomendo este, que ${clausula(rec)} e cabe no limite do mês.`;
  } else {
    saida[rec.id] = `Este plano ${clausula(rec)} e cabe no limite do mês.`;
  }
  const alt = sel.sugestoes[1] ? cenarios.find((c) => c.id === sel.sugestoes[1]) : undefined;
  if (alt) {
    const partes = [`${NOME_CENARIO[alt.id]} é a outra opção: ${clausula(alt)}.`];
    const dif = alt.jurosDoMes - rec.jurosDoMes;
    if (dif > 0) partes.push(`Em troca, deixa ${formatarBRL(dif)} a mais de juros correndo.`);
    else if (dif < 0) partes.push(`Deixa ${formatarBRL(-dif)} a menos de juros correndo.`);
    if (alt.entram.length !== rec.entram.length) partes.push(`Fecha ${alt.entram.length} ${plural(alt.entram.length, 'credor', 'credores')} em vez de ${rec.entram.length}.`);
    saida[alt.id] = partes.join(' ');
  }
  return saida;
}
