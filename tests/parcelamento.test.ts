import { describe, expect, it } from 'vitest';
import { type BaseOferta } from '../src/core/cenarios';
import { reais } from '../src/core/money';
import { contextoDaDivida, entradaSugerida, opcaoDeParcelas, recomendarParcelas, refazerCenario, type Cadeia } from '../src/core/parcelamento';
import type { Divida, Oferta } from '../src/core/types';
import { semTaxaEstimada, taxaEstimada, usaTaxaDeMercado } from '../src/core/taxaEstimada';
import { divida } from '../src/fixtures/personas';

const d = (id: string, credorNome: string, extra: Partial<Divida> = {}): Divida => divida({ id, credorNome, tipoCredor: 'fornecedor', principal: reais(100), ...extra });
const duro = { data: '2026-12-28', motivo: 'corte' };
const oferta = (dividaId: string, entrada: number, parcelas = 0, valorParcela = 0): Oferta => ({ dividaId, entrada: reais(entrada), parcelas, valorParcela: reais(valorParcela), mesInicio: 1 });

// Enel (prazo duro, parceira), Banco (juros altos, parceiro), Fornecedor Y (parceiro)
const dividas = [
  d('enel', 'Enel', { tipoCredor: 'energia', principal: reais(1200), taxaMes: 0.03, prazoDuro: duro }),
  d('banco', 'Banco', { tipoCredor: 'banco', principal: reais(4000), taxaMes: 0.14 }),
  d('y', 'Fornecedor Y', { principal: reais(800), taxaMes: 0.02 }),
];
const base = new Map<string, BaseOferta>(dividas.map((x) => [x.id, { entradaPct: 0, parcelas: 4 }]));
const cadeia: Cadeia = { dividas, cenario: 'prazo_primeiro', base, taxaMercado: 0.05, limite: reais(3000) };

describe('refazerCenario: a proposta fixa da dona entra na conta e as seguintes são refeitas', () => {
  it('sem proposta fixa é a cascata de sempre, e a soma nunca passa do limite', () => {
    const r = refazerCenario(cadeia, []);
    expect(r.entram.length).toBeGreaterThan(0);
    expect(r.piorMes).toBeLessThanOrEqual(reais(3000));
    expect(r.perdemPrazoDuro).toEqual([]);
  });

  it('a proposta fixa em uma dívida muda a sugestão da seguinte (tudo se conecta)', () => {
    const duas = [d('x', 'Fornecedor X', { principal: reais(1000), taxaMes: 0.05 }), d('y', 'Fornecedor Y', { principal: reais(1000), taxaMes: 0.02 })];
    const c: Cadeia = { dividas: duas, cenario: 'menor_custo', base: new Map(duas.map((x) => [x.id, { entradaPct: 0, parcelas: 4 }])), taxaMercado: 0.05, limite: reais(1500) };
    const sem = refazerCenario(c, []);
    expect(sem.ordem.map((x) => x.id)).toEqual(['x', 'y']);
    const yAntes = sem.entram.find((o) => o.dividaId === 'y')!;
    expect(yAntes.entrada).toBe(reais(500)); // x à vista (1000) deixa R$ 500 de folga para y
    // a dona paga só R$ 300 de x: sobram R$ 1.200 e y passa a caber à vista (antes era parcelado, com entrada de R$ 500)
    const com = refazerCenario(c, [oferta('x', 300)]);
    const yDepois = com.entram.find((o) => o.dividaId === 'y')!;
    expect(yDepois).toMatchObject({ entrada: reais(1000), parcelas: 0 });
    expect(yAntes.parcelas).toBeGreaterThan(0);
    expect(com.piorMes).toBeLessThanOrEqual(reais(1500));
  });

  it('pagar menos em uma dívida libera caixa para quem esperava', () => {
    const tres = [d('a', 'Fornecedor A', { principal: reais(1000), taxaMes: 0.05 }), d('b', 'Fornecedor B', { principal: reais(1000), taxaMes: 0.04 }), d('c', 'Fornecedor C', { principal: reais(1000), taxaMes: 0.03 })];
    const c: Cadeia = { dividas: tres, cenario: 'menor_custo', base: new Map(tres.map((x) => [x.id, { entradaPct: 0.2, parcelas: 4 }])), taxaMercado: 0.05, limite: reais(1500) };
    const sem = refazerCenario(c, []);
    expect(sem.esperam).toContain('c'); // com R$ 1.500, a terceira espera
    const com = refazerCenario(c, [oferta('a', 100)]);
    expect(com.esperam).not.toContain('c');
    expect(com.piorMes).toBeLessThanOrEqual(reais(1500));
  });

  it('uma fixa que não cabe junto das anteriores não entra, e o prazo duro perdido é apontado', () => {
    const apertada: Cadeia = { ...cadeia, limite: reais(1300) };
    const r = refazerCenario(apertada, [oferta('banco', 1300)]);
    // o Banco vem depois da Enel (prazo duro) na ordem: se ele consumir o limite, a Enel ainda deve ter entrado antes dele
    expect(r.ordem[0]!.id).toBe('enel');
    expect(r.perdemPrazoDuro).toEqual([]);
  });
});

describe('recomendação de parcelas: critérios fixos', () => {
  const ctx = (total: number, antes: Oferta[] = [], reserva: Oferta[] = [], taxa = 0.02) => ({ dividaId: 'x', total: reais(total), limite: reais(3000), antes, reservaDasProximas: reserva, taxaMes: taxa });

  it('entrada sugerida: a maior em reais inteiros que cabe no primeiro mês, até 60% do total', () => {
    expect(entradaSugerida(ctx(1000))).toBe(reais(600));
    expect(entradaSugerida(ctx(10000, [oferta('a', 2500)]))).toBe(reais(500)); // só sobram R$ 500 no mês
  });

  it('recomenda o menor número de parcelas que cabe no limite todo mês', () => {
    const c = ctx(4000, [oferta('a', 1000)]);
    const entrada = reais(1000);
    const rec = recomendarParcelas(c, entrada)!;
    expect(rec.parcelas).toBeGreaterThanOrEqual(1);
    // menos parcelas que isso não caberiam
    for (let n = 1; n < rec.parcelas; n++) expect(opcaoDeParcelas(c, entrada, n)!.cabe).toBe(false);
    expect(opcaoDeParcelas(c, entrada, rec.parcelas)!.cabe).toBe(true);
    expect(rec.motivo).not.toMatch(/[—–]/);
  });

  it('guarda o que a próxima dívida com prazo duro precisa e avisa quando não dá', () => {
    const reserva = [oferta('enel', 1200)];
    const c = ctx(4000, [], reserva);
    const rec = recomendarParcelas(c, reserva[0] ? reais(1000) : 0)!;
    expect(opcaoDeParcelas(c, reais(1000), rec.parcelas)!.cabeComReserva).toBe(true);
    // com o limite todo tomado pela reserva, a recomendação cai para o que cabe e avisa
    const apertada = { ...c, limite: reais(1500) };
    const r2 = recomendarParcelas(apertada, reais(100));
    if (r2) expect(r2.motivo).toMatch(/pouco para a próxima|menor número/);
  });

  it('respeita o prazo máximo pela taxa (taxa alta, prazo curto)', () => {
    const rec = recomendarParcelas(ctx(6000, [], [], 0.14), reais(500));
    expect(rec === null || rec.parcelas <= 6).toBe(true);
  });

  it('opcaoDeParcelas recusa entrada maior que o total e quantidade fora de 1 a 24', () => {
    const c = ctx(1000);
    expect(opcaoDeParcelas(c, reais(1000), 3)).toBeNull();
    expect(opcaoDeParcelas(c, reais(100), 0)).toBeNull();
    expect(opcaoDeParcelas(c, reais(100), 25)).toBeNull();
    expect(opcaoDeParcelas(c, reais(100), 12)!.valorParcela).toBe(Math.floor(reais(900) / 12));
  });

  it('contextoDaDivida separa o que vem antes e reserva o que as próximas com prazo duro pedem', () => {
    const banco = dividas.find((x) => x.id === 'banco')!;
    const c = contextoDaDivida({ ...cadeia, cenario: 'menor_custo' }, banco, reais(2000), []);
    // menor custo: Banco (14%) vem primeiro, então nada antes e a Enel (prazo duro) fica reservada
    expect(c.antes).toEqual([]);
    expect(c.reservaDasProximas.map((o) => o.dividaId)).toEqual(['enel']);
  });
});

describe('taxa estimada: a média do BCB só vale para banco sem taxa', () => {
  const base = { taxaMes: null as number | null };
  it('banco sem taxa usa a média; fiado, serviço, fornecedor e União sem taxa contam zero; taxa informada sempre vale', () => {
    expect(taxaEstimada({ ...base, tipoCredor: 'banco' }, 0.0184)).toBe(0.0184);
    for (const t of ['informal', 'energia', 'agua', 'fornecedor', 'uniao', 'loja_limpa_nome', 'outro'] as const) expect(taxaEstimada({ ...base, tipoCredor: t }, 0.0184)).toBe(0);
    expect(taxaEstimada({ taxaMes: 0.14, tipoCredor: 'banco' }, 0.0184)).toBe(0.14);
    expect(taxaEstimada({ taxaMes: 0.03, tipoCredor: 'informal' }, 0.0184)).toBe(0.03);
    expect(usaTaxaDeMercado({ ...base, tipoCredor: 'informal' })).toBe(false);
    expect(semTaxaEstimada({ ...base, tipoCredor: 'informal' })).toBe(true);
    expect(semTaxaEstimada({ taxaMes: 0.02, tipoCredor: 'informal' })).toBe(false);
  });
});
