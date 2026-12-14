import type { Divida } from './types';

export type Cenario = 'prazo_primeiro' | 'menor_custo' | 'menos_credores';

// Camada 1: prazo duro (data com consequência) ou dívida que o dono marcou como crítica.
export const ehCamada1 = (d: Divida): boolean => d.prazoDuro !== null || d.critica;

const FUTURO = '9999-12-31';

// Ordem em camadas, em código e auditável.
// prazo_primeiro: camada 1 (por data), depois custo de esperar (taxa), depois a menor dívida (simplifica).
// menor_custo: só a taxa. Pode violar prazo duro, e o plano avisa.
// menos_credores: menor dívida primeiro, para fechar o máximo de credores.
export function ordenar(dividas: Divida[], cenario: Cenario = 'prazo_primeiro'): Divida[] {
  const taxa = (d: Divida) => d.taxaMes ?? 0;
  const porId = (a: Divida, b: Divida) => a.id.localeCompare(b.id);
  const copia = [...dividas];
  copia.sort((a, b) => {
    if (cenario === 'menos_credores') return a.principal - b.principal || porId(a, b);
    if (cenario === 'prazo_primeiro') {
      const c1 = Number(ehCamada1(b)) - Number(ehCamada1(a));
      if (c1 !== 0) return c1;
      if (ehCamada1(a)) {
        const da = a.prazoDuro?.data ?? FUTURO;
        const db = b.prazoDuro?.data ?? FUTURO;
        if (da !== db) return da < db ? -1 : 1;
      }
    }
    return taxa(b) - taxa(a) || a.principal - b.principal || porId(a, b);
  });
  return copia;
}
