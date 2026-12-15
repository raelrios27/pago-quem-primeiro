import type { Cents } from './money';
import type { Divida, Oferta } from './types';
import { ehCamada1, type Cenario } from './order';
import { ordenarComDesempate } from './parceiros';

const HORIZONTE = 24; // meses

export const totalDaOferta = (o: Pick<Oferta, 'entrada' | 'parcelas' | 'valorParcela'>): Cents =>
  o.entrada + o.parcelas * o.valorParcela;

// Quanto sai do caixa em cada mês se todas as ofertas forem aceitas.
export function desembolsoPorMes(ofertas: Oferta[], horizonte: number = HORIZONTE): Cents[] {
  const meses: Cents[] = new Array(horizonte).fill(0);
  for (const o of ofertas) {
    meses[0] += o.entrada;
    for (let k = 0; k < o.parcelas; k++) {
      const m = o.mesInicio + k;
      if (m < horizonte) meses[m] += o.valorParcela;
    }
  }
  return meses;
}

// Regra central: a soma das ofertas abertas nunca passa do limite em nenhum mês,
// mesmo que todos aceitem.
export const cabeNoLimite = (ofertas: Oferta[], lim: Cents): boolean =>
  desembolsoPorMes(ofertas).every((v) => v <= lim);

export interface Onda {
  entram: Oferta[];
  esperam: string[]; // ids de dívida que ficam para a próxima onda
  usoPorMes: Cents[];
}

export interface Plano {
  cenario: Cenario;
  ordem: Divida[];
  onda: Onda;
  impossivel: boolean; // a camada 1 não cabe sozinha no limite
  faltam: Cents; // quanto falta, no pior mês, para a camada 1 caber
  violaPrazoDuro: boolean; // alguma dívida de camada 1 ficou fora da onda
}

export function montarOnda(
  ordem: Divida[],
  ofertas: Map<string, Oferta>,
  lim: Cents,
  abertas: Oferta[] = [],
): Onda {
  const entram: Oferta[] = [];
  const esperam: string[] = [];
  let camada1Bloqueou = false;
  for (const d of ordem) {
    const o = ofertas.get(d.id);
    if (!o || (camada1Bloqueou && !ehCamada1(d))) {
      esperam.push(d.id);
      continue;
    }
    if (cabeNoLimite([...abertas, ...entram, o], lim)) {
      entram.push(o);
    } else {
      esperam.push(d.id);
      if (ehCamada1(d)) camada1Bloqueou = true; // prazo duro não cabe: nada abaixo dele entra
    }
  }
  return { entram, esperam, usoPorMes: desembolsoPorMes([...abertas, ...entram]) };
}

export function montarPlano(
  dividas: Divida[],
  ofertas: Map<string, Oferta>,
  lim: Cents,
  cenario: Cenario = 'prazo_primeiro',
  abertas: Oferta[] = [],
): Plano {
  const ordem = ordenarComDesempate(dividas, cenario).ordem;
  const onda = montarOnda(ordem, ofertas, lim, abertas);
  const camada1 = ordem.filter(ehCamada1);
  const ofertasCamada1 = camada1.map((d) => ofertas.get(d.id)).filter((o): o is Oferta => o !== undefined);
  const piorMes = Math.max(...desembolsoPorMes([...abertas, ...ofertasCamada1]));
  const impossivel = piorMes > lim;
  const entraram = new Set(onda.entram.map((o) => o.dividaId));
  return {
    cenario,
    ordem,
    onda,
    impossivel,
    faltam: Math.max(0, piorMes - lim),
    violaPrazoDuro: camada1.some((d) => !entraram.has(d.id)),
  };
}
