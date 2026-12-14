import { describe, it, expect } from 'vitest';
import { reais } from '../src/core/money';
import { caixaLivre, limite } from '../src/core/cash';
import { acumulado, custoDeEsperar, parcelaPrice, taxaAnualParaMensal } from '../src/core/interest';
import { montarPlano, desembolsoPorMes, totalDaOferta } from '../src/core/wave';
import { responderCredor } from '../src/core/creditor';
import { donaMaria } from '../src/fixtures/personas';
import type { Oferta } from '../src/core/types';

// TESTE 1: cálculo do código contra casos feitos à mão. Critério: todos iguais.
describe('T1 cálculo contra casos feitos à mão', () => {
  it('caso 1: caixa livre e limite da Dona Maria (R$ 3.750 e R$ 3.000)', () => {
    // menor entrada 9.000 menos essenciais 4.500 menos parcelas 750 = 3.750; 80% = 3.000
    const caixa = caixaLivre(donaMaria.caixa);
    expect(caixa).toBe(reais(3750));
    expect(limite(caixa)).toBe(reais(3000));
  });

  it('caso 2: saldo não é caixa livre (10.000 menos 8.000 menos 2.400 é negativo)', () => {
    const caixa = caixaLivre({
      entradasUltimos3Meses: [reais(10000), reais(10000), reais(10000)],
      saidasEssenciais: reais(10400),
      parcelasEmCurso: 0,
    });
    expect(caixa).toBe(reais(-400));
    expect(limite(caixa)).toBe(0);
  });

  it('caso 3: custo de esperar um mês (Enel 3% de 1.200 e banco 14% de 4.000)', () => {
    expect(custoDeEsperar(reais(1200), 0.03)).toBe(reais(36));
    expect(custoDeEsperar(reais(4000), 0.14)).toBe(reais(560));
  });

  it('caso 4: parcela da tabela Price (1.000 a 2% ao mês em 10 vezes dá R$ 111,33)', () => {
    expect(parcelaPrice(reais(1000), 0.02, 10)).toBe(11133);
  });

  it('caso 5: bola de neve do cheque especial (R$ 10 mil a 13,7% ao mês por 12 meses)', () => {
    const final = acumulado(reais(10000), 0.137, 12);
    expect(Math.abs(final - 4667943)).toBeLessThanOrEqual(1); // R$ 46.679,43
  });

  it('caso extra: dinheiro do slide 3 (diferença cheque especial x capital de giro por R$ 10 mil)', () => {
    const dif = custoDeEsperar(reais(10000), 0.1368) - custoDeEsperar(reais(10000), 0.0184);
    expect(dif).toBe(reais(1184));
    expect(taxaAnualParaMensal(3.6578)).toBeCloseTo(0.1368, 4);
  });
});

describe('ordem e onda da Dona Maria (exemplo do documento)', () => {
  const lim = reais(3000);

  it('prazo duro primeiro, depois a maior taxa, e o Sr. João espera', () => {
    const plano = montarPlano(donaMaria.dividas, donaMaria.ofertas, lim);
    expect(plano.ordem.map((d) => d.id)).toEqual(['enel', 'banco', 'joao']);
    expect(plano.onda.entram.map((o) => o.dividaId)).toEqual(['enel', 'banco']);
    expect(plano.onda.esperam).toEqual(['joao']);
    expect(plano.onda.usoPorMes[0]).toBe(reais(3000)); // usa o limite inteiro
    expect(plano.impossivel).toBe(false);
  });

  it('mandar as três de uma vez somaria R$ 3.800 e passaria do limite', () => {
    const todas = [...donaMaria.ofertas.values()];
    expect(desembolsoPorMes(todas)[0]).toBe(reais(3800));
  });

  it('se o banco recusa, a reserva volta e o Sr. João entra (total aberto R$ 2.000)', () => {
    const enel = donaMaria.ofertas.get('enel') as Oferta;
    const joao = donaMaria.dividas.filter((d) => d.id === 'joao');
    const plano = montarPlano(joao, donaMaria.ofertas, lim, 'prazo_primeiro', [enel]);
    expect(plano.onda.entram.map((o) => o.dividaId)).toEqual(['joao']);
    expect(plano.onda.usoPorMes[0]).toBe(reais(2000));
  });

  it('se o banco contrapõe 4 parcelas de R$ 550, o limite dos meses seguintes cai para R$ 2.450', () => {
    const enel = donaMaria.ofertas.get('enel') as Oferta;
    const contra: Oferta = { dividaId: 'banco', entrada: reais(1800), parcelas: 4, valorParcela: reais(550), mesInicio: 1 };
    const uso = desembolsoPorMes([enel, contra]);
    expect(lim - uso[1]).toBe(reais(2450));
    expect(totalDaOferta(contra)).toBe(reais(4000));
  });
});

describe('credor simulado', () => {
  const banco = donaMaria.faixas.banco;
  const principal = reais(4000);

  it('dentro da faixa, aceita', () => {
    expect(responderCredor({ entrada: reais(1800), parcelas: 4, valorParcela: reais(550) }, principal, banco)).toEqual({ tipo: 'aceita' });
  });

  it('10 parcelas de R$ 220 está fora da faixa, e ele contrapõe 4 de R$ 550 com a mesma entrada', () => {
    const r = responderCredor({ entrada: reais(1800), parcelas: 10, valorParcela: reais(220) }, principal, banco);
    expect(r).toEqual({ tipo: 'contrapoe', entrada: reais(1800), parcelas: 4, valorParcela: reais(550) });
  });

  it('proposta muito abaixo do piso é recusada', () => {
    const r = responderCredor({ entrada: reais(500), parcelas: 2, valorParcela: reais(300) }, principal, banco);
    expect(r).toEqual({ tipo: 'recusa', motivo: 'abaixo_do_piso' });
  });

  it('Enel aceita à vista na hora', () => {
    const enel = donaMaria.faixas.enel;
    expect(responderCredor({ entrada: reais(1200), parcelas: 0, valorParcela: 0 }, reais(1200), enel)).toEqual({ tipo: 'aceita' });
  });
});
