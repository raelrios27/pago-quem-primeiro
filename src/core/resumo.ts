import { formatarBRL, type Cents } from './money';
import type { Oferta } from './types';
import type { Plano } from './wave';
import { Proveniencia } from './guardian';

export function descreverOferta(o: Oferta): string {
  if (o.parcelas === 0) return `${formatarBRL(o.entrada)} à vista`;
  const entrada = o.entrada > 0 ? `entrada de ${formatarBRL(o.entrada)} e ` : '';
  return `${entrada}${o.parcelas} parcelas de ${formatarBRL(o.valorParcela)}`;
}

// Resumo determinístico do plano. É também o modo seguro quando o modelo falha:
// todo número vem do código, e a proveniência já sai pronta para o Guardião.
export function resumoDoPlano(plano: Plano, lim: Cents): { texto: string; prov: Proveniencia } {
  const nome = new Map(plano.ordem.map((d) => [d.id, d.credorNome]));
  const prov = new Proveniencia().addCentavos(lim);
  const partes: string[] = [`Limite do mês: ${formatarBRL(lim)}.`];
  if (plano.impossivel) {
    prov.addCentavos(plano.faltam);
    partes.push(`Atenção: os prazos duros não cabem sozinhos no limite. Faltam ${formatarBRL(plano.faltam)} no pior mês.`);
  }
  if (plano.onda.entram.length > 0) {
    const itens = plano.onda.entram.map((o) => {
      prov.addCentavos(o.entrada).addCentavos(o.valorParcela);
      return `${nome.get(o.dividaId)} (${descreverOferta(o)})`;
    });
    partes.push(`Onda 1: ${itens.join('; ')}.`);
  }
  if (plano.onda.esperam.length > 0) {
    partes.push(`Ficam para a próxima onda: ${plano.onda.esperam.map((id) => nome.get(id)).join(', ')}.`);
  }
  return { texto: partes.join(' '), prov };
}
