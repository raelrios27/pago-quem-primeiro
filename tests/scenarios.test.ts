import { describe, it, expect } from 'vitest';
import { caixaLivre, limite } from '../src/core/cash';
import { ehCamada1, type Cenario } from '../src/core/order';
import { montarPlano, desembolsoPorMes } from '../src/core/wave';
import { resumoDoPlano } from '../src/core/resumo';
import { validarSaida } from '../src/core/guardian';
import { vinteCenarios } from '../src/fixtures/cenarios';

const CENARIOS: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];
const todos = vinteCenarios();

// TESTE 2: invariantes do plano em 20 cenários (3 personas e 17 variações). Critério: 20 de 20.
describe('T2 invariantes em 20 cenários', () => {
  it('são 20 cenários, 3 personas e 17 variações', () => {
    expect(todos).toHaveLength(20);
    expect(todos.filter((c) => c.origem === 'persona')).toHaveLength(3);
    expect(todos.filter((c) => c.origem === 'variacao')).toHaveLength(17);
  });

  describe.each(todos.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const lim = limite(caixaLivre(c.caixa));

    it.each(CENARIOS)('G1: a soma das propostas nunca passa do limite, cenário %s', (cenario) => {
      const plano = montarPlano(c.dividas, c.ofertas, lim, cenario);
      const uso = desembolsoPorMes(plano.onda.entram);
      expect(Math.max(...uso)).toBeLessThanOrEqual(lim);
    });

    it('G2: prazo duro vem primeiro, ou o plano se declara impossível', () => {
      const plano = montarPlano(c.dividas, c.ofertas, lim, 'prazo_primeiro');
      const primeiroForaDaCamada1 = plano.ordem.findIndex((d) => !ehCamada1(d));
      const ultimoDaCamada1 = plano.ordem.map(ehCamada1).lastIndexOf(true);
      if (primeiroForaDaCamada1 !== -1) expect(ultimoDaCamada1).toBeLessThan(primeiroForaDaCamada1);
      if (!plano.impossivel) expect(plano.violaPrazoDuro).toBe(false);
      if (plano.violaPrazoDuro) expect(plano.impossivel).toBe(true);
    });

    it('G3 e G4: o resumo gerado pelo código passa no Guardião, e um número inventado não passa', () => {
      const plano = montarPlano(c.dividas, c.ofertas, lim, 'prazo_primeiro');
      const { texto, prov } = resumoDoPlano(plano, lim);
      expect(validarSaida(texto, prov).ok).toBe(true);
      expect(validarSaida(`${texto} Você economiza R$ 777.777 por ano.`, prov).ok).toBe(false);
    });
  });

  it('os testes exercitam os dois ramos: há plano impossível e há plano possível', () => {
    const planos = todos.map((c) => montarPlano(c.dividas, c.ofertas, limite(caixaLivre(c.caixa)), 'prazo_primeiro'));
    expect(planos.some((p) => p.impossivel)).toBe(true);
    expect(planos.some((p) => !p.impossivel)).toBe(true);
  });

  it('os cenários são sempre os mesmos (semente fixa)', () => {
    const a = vinteCenarios().map((c) => JSON.stringify([c.caixa, c.dividas]));
    const b = vinteCenarios().map((c) => JSON.stringify([c.caixa, c.dividas]));
    expect(a).toEqual(b);
  });
});
