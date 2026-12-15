import { parcelaPrice } from './interest';
import type { Cents } from './money';
import { ehCamada1, type Cenario } from './order';
import { ehParceiro, ordenarComDesempate } from './parceiros';
import type { Divida, Oferta } from './types';
import { cabeNoLimite, desembolsoPorMes } from './wave';

// O que o Estrategista (modelo) escolhe por dívida: prazo desejado e entrada mínima aceitável.
// O dinheiro de cada oferta não vem dele: o código monta as ofertas de cada cenário e usa o limite inteiro.
export interface BaseOferta {
  entradaPct: number; // entrada mínima, em fração do principal (piso). Abaixo disso a dívida espera.
  parcelas: number; // 0 = prefere à vista; vale como prazo quando não couber à vista
}

export const TETO_ENTRADA = 0.9; // sempre sobra algo para parcelar
export const PRAZO_PADRAO = 4;

// HIPÓTESE (política, como os 80% do caixa): prazo máximo que a oferta de exemplo pode ter, pela taxa da dívida.
// Taxa alta com prazo longo vira bola de neve. O modelo escolhe o prazo; o código limita.
export const prazoMaximoPorTaxa = (taxaMes: number): number => (taxaMes >= 0.05 ? 6 : taxaMes >= 0.02 ? 12 : 24); // HIPÓTESE: prazo usado quando o modelo não definiu parcelas

const aVista = (d: Divida): Oferta => ({ dividaId: d.id, entrada: d.principal, parcelas: 0, valorParcela: 0, mesInicio: 1 });

// Cascata de caixa: percorre as dívidas na ordem do cenário e, a cada uma, gasta o que ainda cabe no limite.
//  1) paga à vista se couber;
//  2) senão, parcela com a maior entrada que ainda cabe (entrada maior = juros menores), no prazo do modelo;
//  3) senão, espera. Dívida fora da Serasa (credor sem acordo com a gente, ou fiado) não é parcelada: ou paga à vista ou espera.
//     A marca de parceiro decide o canal e só desempata a ordem (ordenarComDesempate): ordenar() em si não a lê.
// Por que assim: com ofertas fixas, os 3 cenários só trocavam a ordem e, quando tudo cabia, saíam idênticos.
// Aqui cada cenário gasta o caixa de um jeito, e a soma das ofertas nunca passa do limite em nenhum mês (G1).
// Devolve uma oferta por dívida. As que não couberam ficam à vista, e o montarPlano as marca como "esperam".
export function ofertasDoCenario(
  dividas: Divida[],
  base: Map<string, BaseOferta>,
  taxaDe: (d: Divida) => number,
  lim: Cents,
  cenario: Cenario,
): Map<string, Oferta> {
  return ofertasNaOrdem(ordenarComDesempate(dividas, cenario).ordem, base, taxaDe, lim);
}

// A mesma cascata para qualquer ordem. Serve também às ordens de comparação do teste 3.
export function ofertasNaOrdem(ordem: Divida[], base: Map<string, BaseOferta>, taxaDe: (d: Divida) => number, lim: Cents): Map<string, Oferta> {
  return cascata(ordem, base, taxaDe, lim).ofertas;
}

// "fixas": ofertas que a dona escolheu à mão. Elas entram na conta na posição da dívida na ordem, e as dívidas seguintes
// (ainda sem proposta fixa) são refeitas com o que sobra do limite. Uma fixa que não cabe junto das anteriores não entra.
export function cascata(ordem: Divida[], base: Map<string, BaseOferta>, taxaDe: (d: Divida) => number, lim: Cents, fixas?: Map<string, Oferta>): { ofertas: Map<string, Oferta>; entram: Oferta[] } {
  const resultado = new Map<string, Oferta>();
  const entram: Oferta[] = [];
  let camada1Bloqueou = false;
  for (const d of ordem) {
    const av = aVista(d);
    resultado.set(d.id, av);
    const fixa = fixas?.get(d.id);
    if (fixa) {
      if (cabeNoLimite([...entram, fixa], lim)) {
        entram.push(fixa);
        resultado.set(d.id, fixa);
      } else if (ehCamada1(d)) camada1Bloqueou = true;
      continue;
    }
    if (camada1Bloqueou && !ehCamada1(d)) continue; // prazo duro não coube: nada abaixo dele entra
    if (cabeNoLimite([...entram, av], lim)) {
      entram.push(av);
      continue;
    }
    let entrou = false;
    // Só credor parceiro recebe proposta parcelada. Quem está fora da Serasa (e o fiado) entra só à vista: a dona paga direto.
    if (ehParceiro(d)) {
      const b = base.get(d.id);
      const n = b && b.parcelas > 0 ? b.parcelas : PRAZO_PADRAO;
      const piso = Math.round(d.principal * (b?.entradaPct ?? 0));
      const folga = lim - desembolsoPorMes(entram)[0];
      const entrada = Math.min(folga, Math.floor(d.principal * TETO_ENTRADA));
      if (entrada > 0 && entrada >= piso) {
        const o: Oferta = { dividaId: d.id, entrada, parcelas: n, valorParcela: parcelaPrice(d.principal - entrada, taxaDe(d), n), mesInicio: 1 };
        if (cabeNoLimite([...entram, o], lim)) {
          entram.push(o);
          resultado.set(d.id, o);
          entrou = true;
        }
      }
    }
    if (!entrou && ehCamada1(d)) camada1Bloqueou = true;
  }
  return { ofertas: resultado, entram };
}

// Juros do mês seguinte sobre o saldo que continua em aberto depois da onda 1.
// Dívida que entra deixa aberto só o que não foi pago de entrada; dívida que espera deixa aberto o principal inteiro.
// Mesmo horizonte (1 mês) para todos, então dá para comparar os cenários entre si. Taxa desconhecida usa a estimativa de mercado.
export function jurosDoMes(dividas: Divida[], entram: Oferta[], taxaDe: (d: Divida) => number): Cents {
  const entrada = new Map(entram.map((o) => [o.dividaId, o.entrada]));
  return dividas.reduce((s, d) => s + Math.round(Math.max(0, d.principal - (entrada.get(d.id) ?? 0)) * taxaDe(d)), 0);
}

// Recomendado: entre os cenários que cumprem todo prazo duro, o que deixa menos juros correndo no mês seguinte.
// Empate: o primeiro da lista. Se nenhum cumpre, o prazo primeiro (o que mais se aproxima).
export function escolherRecomendado<T extends { id: Cenario; violaPrazoDuro: boolean; impossivel: boolean; jurosDoMes: number }>(cenarios: T[]): Cenario {
  const respeitam = cenarios.filter((c) => !c.violaPrazoDuro && !c.impossivel);
  const candidatos = respeitam.length > 0 ? respeitam : cenarios.filter((c) => c.id === 'prazo_primeiro');
  return candidatos.reduce((a, b) => (b.jurosDoMes < a.jurosDoMes ? b : a)).id;
}
