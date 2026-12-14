import { reais } from '../core/money';
import { parcelaPrice } from '../core/interest';
import type { Divida, EntradaDeCaixa, Oferta } from '../core/types';
import { divida, personas } from './personas';

export interface CenarioDeTeste {
  id: string;
  origem: 'persona' | 'variacao';
  caixa: EntradaDeCaixa;
  dividas: Divida[];
  ofertas: Map<string, Oferta>;
}

// Gerador pseudoaleatório com semente: os 20 cenários são sempre os mesmos.
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Oferta de partida: à vista se for pequena, senão 30% de entrada e 6 parcelas.
export function ofertaPadrao(d: Divida): Oferta {
  if (d.principal <= reais(1500)) {
    return { dividaId: d.id, entrada: d.principal, parcelas: 0, valorParcela: 0, mesInicio: 1 };
  }
  const entrada = Math.round(d.principal * 0.3);
  const resto = d.principal - entrada;
  return { dividaId: d.id, entrada, parcelas: 6, valorParcela: parcelaPrice(resto, d.taxaMes ?? 0.0184, 6), mesInicio: 1 };
}

const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F'];
const TAXAS: Array<number | null> = [null, 0, 0.0184, 0.03, 0.14];

export function gerarVariacoes(n = 17, semente = 2026): CenarioDeTeste[] {
  const saida: CenarioDeTeste[] = [];
  for (let i = 0; i < n; i++) {
    const rnd = mulberry32(semente + i);
    const entradas = [0, 1, 2].map(() => reais(3000 + Math.floor(rnd() * 27000)));
    const minE = Math.min(...entradas);
    let caixa: EntradaDeCaixa = {
      entradasUltimos3Meses: entradas,
      saidasEssenciais: Math.floor(minE * (0.4 + rnd() * 0.5)),
      parcelasEmCurso: rnd() < 0.5 ? 0 : reais(Math.floor(rnd() * 1500)),
    };
    if (i === 0) caixa = { entradasUltimos3Meses: [0, 0, 0], saidasEssenciais: 0, parcelasEmCurso: 0 }; // caixa zerado

    const k = 2 + Math.floor(rnd() * 5);
    const dividas: Divida[] = [];
    for (let j = 0; j < k; j++) {
      const duro = rnd() < 0.3;
      dividas.push(
        divida({
          id: `d${j}`,
          credorNome: `Credor ${LETRAS[j]}`,
          tipoCredor: 'outro',
          principal: reais(200 + Math.floor(rnd() * 12000)),
          taxaMes: TAXAS[Math.floor(rnd() * TAXAS.length)],
          critica: rnd() < 0.15,
          prazoDuro: duro ? { data: `2027-01-${String(10 + Math.floor(rnd() * 18)).padStart(2, '0')}`, motivo: 'prazo' } : null,
        }),
      );
    }
    if (i === 0) dividas[0] = { ...dividas[0], prazoDuro: { data: '2027-01-15', motivo: 'prazo' } };
    if (i === 1) dividas[0] = { ...dividas[0], principal: reais(50000), prazoDuro: { data: '2027-01-12', motivo: 'prazo' } }; // camada 1 enorme

    saida.push({
      id: `variacao-${i + 1}`,
      origem: 'variacao',
      caixa,
      dividas,
      ofertas: new Map(dividas.map((d) => [d.id, ofertaPadrao(d)])),
    });
  }
  return saida;
}

// Teste 2: as 3 personas e 17 variações.
export function vinteCenarios(): CenarioDeTeste[] {
  const dasPersonas: CenarioDeTeste[] = personas.map((p) => ({
    id: p.id,
    origem: 'persona',
    caixa: p.caixa,
    dividas: p.dividas,
    ofertas: p.ofertas,
  }));
  return [...dasPersonas, ...gerarVariacoes(17)];
}
