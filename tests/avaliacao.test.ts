import { describe, expect, it } from 'vitest';
import { cascata, escolherRecomendado, jurosDoMes, ofertasDoCenario, type BaseOferta } from '../src/core/cenarios';
import { caixaLivre, limite } from '../src/core/cash';
import { ehCamada1, type Cenario } from '../src/core/order';
import { taxaEstimada } from '../src/core/taxaEstimada';
import type { Divida } from '../src/core/types';
import { desembolsoPorMes, montarPlano } from '../src/core/wave';
import { vinteCenarios } from '../src/fixtures/cenarios';

// Avaliação do plano que o produto realmente monta (cascata de caixa por cenário), sem modelo: a preferência do Estrategista é o padrão.
// Critérios fixados antes de rodar (SPEC §9). Teste 2: 20 de 20. Teste 3: custo igual ou menor em 70% dos cenários, prazo duro em 100%.

const CENARIOS: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];
const todos = vinteCenarios();
const taxaDe = (d: Divida) => taxaEstimada(d, 0.0184); // média BCB só para banco sem taxa; fiado e serviço sem taxa ficam fora da conta
const base = new Map<string, BaseOferta>();

function planosDe(c: (typeof todos)[number]) {
  const lim = limite(caixaLivre(c.caixa));
  const cenarios = CENARIOS.map((id) => {
    const plano = montarPlano(c.dividas, ofertasDoCenario(c.dividas, base, taxaDe, lim, id), lim, id);
    return { id, plano, violaPrazoDuro: plano.violaPrazoDuro, impossivel: plano.impossivel, jurosDoMes: jurosDoMes(c.dividas, plano.onda.entram, taxaDe) };
  });
  return { lim, cenarios, recomendado: escolherRecomendado(cenarios) };
}

describe('T2 (cascata): invariantes do plano que o produto monta, em 20 cenários', () => {
  describe.each(todos.map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const { lim, cenarios, recomendado } = planosDe(c);
    it.each(CENARIOS)('G1: a soma das ofertas nunca passa do limite em nenhum mês, cenário %s', (id) => {
      const p = cenarios.find((x) => x.id === id)!.plano;
      expect(Math.max(0, ...desembolsoPorMes(p.onda.entram))).toBeLessThanOrEqual(lim);
    });
    it('G2: o prazo primeiro põe a camada 1 antes; se há prazo duro fora da onda, o plano se declara impossível', () => {
      const p = cenarios.find((x) => x.id === 'prazo_primeiro')!.plano;
      const fora = p.ordem.findIndex((d) => !ehCamada1(d));
      const ultimo = p.ordem.map(ehCamada1).lastIndexOf(true);
      if (fora !== -1) expect(ultimo).toBeLessThan(fora);
      if (p.violaPrazoDuro) expect(p.impossivel).toBe(true);
    });
    it('toda dívida está na onda ou na espera, uma vez só', () => {
      for (const { plano } of cenarios) {
        const ids = [...plano.onda.entram.map((o) => o.dividaId), ...plano.onda.esperam].sort();
        expect(ids).toEqual(c.dividas.map((d) => d.id).sort());
      }
    });
    it('o recomendado cumpre o prazo duro sempre que algum cenário cumpre', () => {
      const algumCumpre = cenarios.some((x) => !x.violaPrazoDuro);
      if (algumCumpre) expect(cenarios.find((x) => x.id === recomendado)!.violaPrazoDuro).toBe(false);
    });
  });

  it('os 3 cenários do produto são diferentes entre si em boa parte dos 20 casos (a cascata funciona)', () => {
    const diferentes = todos.filter((c) => {
      const { cenarios } = planosDe(c);
      return new Set(cenarios.map((x) => JSON.stringify(x.plano.onda.entram.map((o) => [o.dividaId, o.entrada, o.parcelas])))).size > 1;
    });
    console.log(`T2 cascata: ${diferentes.length} de 20 cenários têm planos diferentes entre si`);
    expect(diferentes.length).toBeGreaterThanOrEqual(10);
  });
});

// Ordens de comparação, com a MESMA cascata de caixa (só muda a ordem): o que um leigo faria.
const maiorDividaPrimeiro = (ds: Divida[]) => [...ds].sort((a, b) => b.principal - a.principal || a.id.localeCompare(b.id));
const quemMaisCobraPrimeiro = (ds: Divida[]) => [...ds].sort((a, b) => (b.taxaMes ?? 0) - (a.taxaMes ?? 0) || b.principal - a.principal || a.id.localeCompare(b.id));

describe('T3: o plano recomendado contra "maior dívida primeiro" e "quem mais cobra primeiro"', () => {
  it('custo igual ou menor em 70% dos cenários e prazo duro cumprido em 100% dos que têm solução', () => {
    const linhas = todos.map((c) => {
      const { lim, cenarios, recomendado } = planosDe(c);
      const rec = cenarios.find((x) => x.id === recomendado)!;
      const comparar = (ordem: Divida[]) => {
        const { entram } = cascata(ordem, base, taxaDe, lim);
        const entraram = new Set(entram.map((o) => o.dividaId));
        return { juros: jurosDoMes(c.dividas, entram, taxaDe), violaPrazo: c.dividas.some((d) => ehCamada1(d) && !entraram.has(d.id)) };
      };
      const a = comparar(maiorDividaPrimeiro(c.dividas));
      const b = comparar(quemMaisCobraPrimeiro(c.dividas));
      const temSolucao = cenarios.some((x) => !x.violaPrazoDuro);
      return { id: c.id, nosso: rec.jurosDoMes, maior: a.juros, cobra: b.juros, prazoOk: !temSolucao || !rec.violaPrazoDuro, temSolucao, maiorViola: a.violaPrazo && temSolucao, cobraViola: b.violaPrazo && temSolucao };
    });
    const ok = (k: 'maior' | 'cobra') => linhas.filter((l) => l.nosso <= l[k]).length;
    const menor = (k: 'maior' | 'cobra') => linhas.filter((l) => l.nosso < l[k]).length;
    const comSolucao = linhas.filter((l) => l.temSolucao);
    console.log(
      `T3: custo <= "maior dívida primeiro" em ${ok('maior')}/20 (estritamente menor em ${menor('maior')}); <= "quem mais cobra primeiro" em ${ok('cobra')}/20 (estritamente menor em ${menor('cobra')}); ` +
        `prazo duro cumprido pelo nosso plano em ${comSolucao.filter((l) => l.prazoOk).length}/${comSolucao.length} com solução; ` +
        `"maior primeiro" perde o prazo duro em ${comSolucao.filter((l) => l.maiorViola).length}, "quem mais cobra" em ${comSolucao.filter((l) => l.cobraViola).length}`,
    );
    console.log(linhas.map((l) => `${l.id}: nosso ${l.nosso} | maior ${l.maior}${l.maiorViola ? ' (perde prazo)' : ''} | cobra ${l.cobra}${l.cobraViola ? ' (perde prazo)' : ''}${l.prazoOk ? '' : ' | NOSSO PERDE PRAZO'}`).join('\n'));
    expect(ok('maior') / 20).toBeGreaterThanOrEqual(0.7);
    expect(ok('cobra') / 20).toBeGreaterThanOrEqual(0.7);
    expect(comSolucao.every((l) => l.prazoOk)).toBe(true);
  });
});
