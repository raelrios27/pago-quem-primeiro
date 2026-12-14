import { describe, expect, it } from 'vitest';
import { ofertasDoCenario, jurosDoMes, PRAZO_PADRAO, type BaseOferta } from '../src/core/cenarios';
import { caixaLivre, limite } from '../src/core/cash';
import { reais } from '../src/core/money';
import { desembolsoPorMes, montarPlano } from '../src/core/wave';
import type { Divida } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';

const lim = limite(caixaLivre(donaMaria.caixa)); // R$ 3.000
const taxa = (d: Divida) => d.taxaMes ?? 0.0184;
const id = (nome: string) => donaMaria.dividas.find((d) => d.id === nome)!;
// Preferência típica do modelo: banco parcelado com piso de 45%, resto à vista.
const base = (piso = 0.45, parcelas = 4) =>
  new Map<string, BaseOferta>(donaMaria.dividas.map((d) => [d.id, d.tipoCredor === 'banco' ? { entradaPct: piso, parcelas } : { entradaPct: 0, parcelas: 0 }]));

function plano(c: 'prazo_primeiro' | 'menor_custo' | 'menos_credores', b = base()) {
  const ofertas = ofertasDoCenario(donaMaria.dividas, b, taxa, lim, c);
  return { ofertas, plano: montarPlano(donaMaria.dividas, ofertas, lim, c) };
}
const nomes = (ids: string[]) => ids.sort();

describe('cascata de caixa por cenário (Dona Maria, limite R$ 3.000)', () => {
  it('prazo primeiro: Enel à vista, o resto do limite vira entrada no banco, o fiado espera', () => {
    const { plano: p } = plano('prazo_primeiro');
    expect(p.onda.entram.map((o) => o.dividaId)).toEqual(['enel', 'banco']);
    const [enel, banco] = p.onda.entram;
    expect(enel).toMatchObject({ entrada: reais(1200), parcelas: 0 });
    expect(banco).toMatchObject({ entrada: reais(1800), parcelas: 4 });
    expect(banco.valorParcela).toBe(75505); // R$ 755,05: Price sobre R$ 2.200 a 14% ao mês
    expect(p.onda.esperam).toEqual(['joao']);
    expect(p.violaPrazoDuro).toBe(false);
  });

  it('menor custo: gasta o limite no banco (taxa mais alta), a Enel espera e o plano avisa o prazo duro', () => {
    const { plano: p } = plano('menor_custo');
    expect(p.onda.entram.map((o) => o.dividaId)).toEqual(['banco']);
    expect(p.onda.entram[0].entrada).toBe(reais(3000));
    expect(nomes([...p.onda.esperam])).toEqual(['enel', 'joao']);
    expect(p.violaPrazoDuro).toBe(true);
  });

  it('menos credores: fecha as menores à vista e o banco espera quando a entrada mínima não cabe', () => {
    const { plano: p } = plano('menos_credores');
    expect(p.onda.entram.map((o) => o.dividaId)).toEqual(['joao', 'enel']);
    expect(p.onda.entram.every((o) => o.parcelas === 0)).toBe(true);
    expect(p.onda.esperam).toEqual(['banco']);
    // com piso baixo, o banco entra com o que sobrou
    const { plano: q } = plano('menos_credores', base(0.1));
    expect(q.onda.entram.map((o) => o.dividaId)).toEqual(['joao', 'enel', 'banco']);
    expect(q.onda.entram[2].entrada).toBe(reais(1000));
  });

  it('os três cenários são diferentes entre si, mesmo quando tudo caberia à vista com as ofertas leves', () => {
    const resumo = (c: 'prazo_primeiro' | 'menor_custo' | 'menos_credores') =>
      JSON.stringify(plano(c, base(0.2, 6)).plano.onda.entram.map((o) => [o.dividaId, o.entrada, o.parcelas]));
    expect(new Set([resumo('prazo_primeiro'), resumo('menor_custo'), resumo('menos_credores')]).size).toBe(3);
  });

  it('G1: em nenhum cenário nem mês a soma das ofertas que entram passa do limite', () => {
    for (const c of ['prazo_primeiro', 'menor_custo', 'menos_credores'] as const) {
      for (const b of [base(), base(0, 24), base(0.9, 1), new Map<string, BaseOferta>()]) {
        const { plano: p } = plano(c, b);
        expect(Math.max(...desembolsoPorMes(p.onda.entram)), `${c}`).toBeLessThanOrEqual(lim);
      }
    }
  });

  it('dívida sem preferência do modelo usa o prazo padrão; fiado nunca é parcelado', () => {
    const { ofertas } = plano('menor_custo', new Map());
    expect(ofertas.get('banco')!.parcelas).toBe(PRAZO_PADRAO);
    const { plano: p } = plano('menos_credores', new Map());
    // João (informal) e Enel entram à vista; o banco recebe a folga como entrada no prazo padrão
    expect(p.onda.entram.find((o) => o.dividaId === 'joao')!.parcelas).toBe(0);
  });

  it('limite apertado: a Enel (prazo duro) é parcelada para caber, e nada mais entra', () => {
    const apertado = reais(1000);
    const ofertas = ofertasDoCenario(donaMaria.dividas, base(), taxa, apertado, 'prazo_primeiro');
    const p = montarPlano(donaMaria.dividas, ofertas, apertado, 'prazo_primeiro');
    expect(p.onda.entram.map((o) => o.dividaId)).toEqual(['enel']);
    expect(p.onda.entram[0]).toMatchObject({ entrada: reais(1000) });
    expect(p.onda.entram[0].parcelas).toBe(PRAZO_PADRAO);
    expect(p.violaPrazoDuro).toBe(false);
    expect(Math.max(...desembolsoPorMes(p.onda.entram))).toBeLessThanOrEqual(apertado);
  });

  it('sem limite nenhum: a camada 1 não entra, o plano é impossível, avisa quanto falta e bloqueia o resto', () => {
    const ofertas = ofertasDoCenario(donaMaria.dividas, base(), taxa, 0, 'prazo_primeiro');
    const p = montarPlano(donaMaria.dividas, ofertas, 0, 'prazo_primeiro');
    expect(p.onda.entram).toHaveLength(0);
    expect(p.impossivel).toBe(true);
    expect(p.faltam).toBe(reais(1200));
    expect(p.violaPrazoDuro).toBe(true);
    expect(nomes([...p.onda.esperam])).toEqual(['banco', 'enel', 'joao']);
  });

  it('juros do mês seguinte: saldo em aberto vezes a taxa, mesmo horizonte para todos', () => {
    const j = (c: 'prazo_primeiro' | 'menor_custo' | 'menos_credores') => jurosDoMes(donaMaria.dividas, plano(c).plano.onda.entram, taxa);
    // prazo primeiro: banco com saldo de R$ 2.200 a 14% + fiado de R$ 800 na estimativa de mercado
    expect(j('prazo_primeiro')).toBe(Math.round(reais(2200) * 0.14) + Math.round(reais(800) * 0.0184));
    expect(j('prazo_primeiro')).toBeLessThan(j('menos_credores'));
    expect(j('menor_custo')).toBeLessThan(j('prazo_primeiro')); // mais barato, mas perde o prazo duro: não é recomendado
  });

  it('é determinístico', () => {
    expect(JSON.stringify([...plano('menor_custo').ofertas])).toBe(JSON.stringify([...plano('menor_custo').ofertas]));
    expect(id('enel').prazoDuro).not.toBeNull();
  });
});

describe('prazo máximo por taxa (política, hipótese)', () => {
  it('taxa alta limita o prazo; taxa baixa deixa mais folga', async () => {
    const { prazoMaximoPorTaxa } = await import('../src/core/cenarios');
    expect(prazoMaximoPorTaxa(0.14)).toBe(6);
    expect(prazoMaximoPorTaxa(0.05)).toBe(6);
    expect(prazoMaximoPorTaxa(0.03)).toBe(12);
    expect(prazoMaximoPorTaxa(0.0184)).toBe(24);
  });
});
