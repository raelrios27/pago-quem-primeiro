import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { planejar } from '../src/agent/estrategista';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { CtxAgente } from '../src/agent/loop';
import type { PedidoLLM } from '../src/agent/llm';
import { Trilha } from '../src/agent/trilha';
import { Proveniencia } from '../src/core/guardian';
import { reais } from '../src/core/money';
import { conferirOferta } from '../src/core/negociacao';
import { cabeProposta, conferirOfertaDaDona, formasDeParcelar, ofertaPorTotal, totalDaProposta } from '../src/core/proposta';
import type { Oferta } from '../src/core/types';
import { DividaSchema } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const semRede: Deps['fetch'] = async () => {
  throw new Error('sem rede nos testes');
};
const deps: Deps = { fetch: semRede, extrato: () => extratoDonaMaria };
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;

function redator(p: PedidoLLM): string {
  const ent = JSON.parse(texto(p)) as { dividaId: string; credor: string; decisao: string; contra?: { entradaReais: number; parcelas: number } }[];
  return JSON.stringify({ cartas: ent.map((e) => ({ dividaId: e.dividaId, proposta: `Olá, ${e.credor}.`, respostaDoCredor: e.decisao === 'contrapoe' ? `Contraproposta: entrada de R$ ${e.contra!.entradaReais}.` : e.decisao === 'aceita' ? 'Aceito.' : 'Não conseguimos.' })) });
}

async function casoComPlano(): Promise<EstadoCaso> {
  const estado = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })), caixa: donaMaria.caixa });
  const ctx: CtxAgente = { llm: new LLMFalso(() => ''), deps, trilha: new Trilha(), prov: new Proveniencia() };
  estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
  return estado;
}
const rodar = (estado: EstadoCaso, acao: unknown) => executarAcao({ estado, acao }, { llm: new LLMFalso(redator), deps });

const enel: Oferta = { dividaId: 'enel', entrada: reais(1200), parcelas: 0, valorParcela: 0, mesInicio: 1 };
const LIMITE = reais(3000);

describe('proposta da dona: valor total, à vista ou parcelado', () => {
  it('ofertaPorTotal: à vista paga o valor escolhido de uma vez; parcelado divide o resto sem ficar abaixo do total', () => {
    expect(ofertaPorTotal({ total: reais(1000), entrada: 0, parcelas: 0 })).toEqual({ entrada: reais(1000), parcelas: 0, valorParcela: 0 });
    const o = ofertaPorTotal({ total: reais(3500), entrada: reais(1800), parcelas: 3 });
    expect(o.entrada).toBe(reais(1800));
    expect(totalDaProposta(o)).toBeGreaterThanOrEqual(reais(3500));
    expect(totalDaProposta(o) - reais(3500)).toBeLessThan(3);
  });

  it('conferirOfertaDaDona aceita valor menor que a dívida e barra zero, à vista acima da dívida e o que passa do dobro', () => {
    const p = reais(4000);
    expect(conferirOfertaDaDona(p, { entrada: reais(3000), parcelas: 0, valorParcela: 0 })).toBeNull();
    expect(conferirOfertaDaDona(p, { entrada: reais(1000), parcelas: 3, valorParcela: reais(500) })).toBeNull();
    expect(conferirOfertaDaDona(p, { entrada: 0, parcelas: 0, valorParcela: 0 })).toMatch(/maior que zero/);
    expect(conferirOfertaDaDona(p, { entrada: reais(4500), parcelas: 0, valorParcela: 0 })).toMatch(/não passa da dívida/);
    expect(conferirOfertaDaDona(p, { entrada: reais(1000), parcelas: 4, valorParcela: reais(2000) })).toMatch(/dobro/);
    expect(conferirOfertaDaDona(p, { entrada: 1.5, parcelas: 0, valorParcela: 0 })).toMatch(/inválidos/);
    expect(conferirOfertaDaDona(p, { entrada: reais(100), parcelas: 25, valorParcela: reais(10) })).toMatch(/fora do permitido/);
  });

  it('o plano do agente continua sem desconto presumido: só a oferta marcada como da dona passa', () => {
    const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
    const menor = { entrada: reais(3000), parcelas: 0, valorParcela: 0 };
    expect(conferirOferta(banco, menor)).toMatch(/à vista/);
    expect(conferirOferta(banco, menor, { dona: true })).toBeNull();
  });

  it('formasDeParcelar: usa a folga do primeiro mês em reais inteiros, nunca passa do total e todas cabem no limite', () => {
    const formas = formasDeParcelar({ dividaId: 'banco', total: 447208, limite: LIMITE, outras: [enel] });
    expect(formas.length).toBeGreaterThan(0);
    expect(formas.length).toBeLessThanOrEqual(3);
    // A primeira é a mesma do plano do código: entrada de R$ 1.800 e 2 parcelas de R$ 1.336,04.
    expect(formas[0]).toMatchObject({ entrada: reais(1800), parcelas: 2, valorParcela: 133604, total: 447208 });
    for (const f of formas) {
      expect(f.entrada % 100).toBe(0);
      expect(totalDaProposta(f)).toBeLessThanOrEqual(447208);
      expect(447208 - totalDaProposta(f)).toBeLessThan(f.parcelas);
      expect(f.total).toBe(totalDaProposta(f));
      expect(cabeProposta({ dividaId: 'banco', oferta: f, outras: [enel], limite: LIMITE }).cabe).toBe(true);
    }
    expect(formas.map((f) => f.parcelas)).toEqual([...formas.map((f) => f.parcelas)].sort((a, b) => a - b));
  });

  it('formasDeParcelar: total redondo divide em parcelas redondas (R$ 3.600 = entrada de R$ 1.800 e 2, 3 ou 4 parcelas)', () => {
    const formas = formasDeParcelar({ dividaId: 'banco', total: reais(3600), limite: LIMITE, outras: [enel] });
    expect(formas.map((f) => [f.entrada, f.parcelas, f.valorParcela])).toEqual([[reais(1800), 2, reais(900)], [reais(1800), 3, reais(600)], [reais(1800), 4, reais(450)]]);
  });

  it('formasDeParcelar: total que não cabe no limite em nenhum prazo devolve lista vazia; valor inválido também', () => {
    expect(formasDeParcelar({ dividaId: 'banco', total: reais(60000), limite: LIMITE, outras: [enel] })).toEqual([]);
    expect(formasDeParcelar({ dividaId: 'banco', total: 0, limite: LIMITE, outras: [] })).toEqual([]);
    expect(formasDeParcelar({ dividaId: 'banco', total: 1000.5, limite: LIMITE, outras: [] })).toEqual([]);
  });

  it('formasDeParcelar: sem folga no primeiro mês, sugere sem entrada e o total não passa do escolhido', () => {
    const cheio: Oferta = { dividaId: 'x', entrada: LIMITE, parcelas: 0, valorParcela: 0, mesInicio: 1 };
    const formas = formasDeParcelar({ dividaId: 'banco', total: reais(3000), limite: LIMITE, outras: [cheio] });
    expect(formas.length).toBeGreaterThan(0);
    for (const f of formas) {
      expect(f.entrada).toBe(0);
      expect(totalDaProposta(f)).toBeLessThanOrEqual(reais(3000));
    }
  });

  it('cabeProposta avisa o pior mês quando passa do limite', () => {
    const r = cabeProposta({ dividaId: 'banco', oferta: { entrada: reais(2000), parcelas: 0, valorParcela: 0 }, outras: [enel], limite: LIMITE });
    expect(r.cabe).toBe(false);
    expect(r.piorMes).toBe(reais(3200));
  });
});

describe('proposta da dona no servidor: o valor escolhido segue até a proposta enviada', () => {
  it('aprovar com totalReais à vista menor que a dívida: a proposta enviada leva exatamente esse valor e o credor responde', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 1800, parcelas: 0, totalReais: 1800 }] });
    const banco = r.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(banco.oferta).toMatchObject({ entrada: reais(1800), parcelas: 0, valorParcela: 0 });
    // O credor simulado não aceita desconto: nunca aceita menos que a dívida (aqui, muito abaixo, ele recusa).
    expect(banco.estado).toBe('recusada');
  });

  it('aprovar com totalReais parcelado: entrada e parcelas do dono, total exato e as parcelas somam o total', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 1800, parcelas: 2, totalReais: 4472.08 }] });
    const banco = r.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(banco.oferta).toMatchObject({ entrada: reais(1800), parcelas: 2, valorParcela: 133604 });
    expect(banco.estado).toBe('aceita');
  });

  it('o limite continua valendo para o valor da dona (G1) e nada é enviado', async () => {
    const e = await casoComPlano();
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 2500, parcelas: 0, totalReais: 2500 }] })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('valor absurdo da dona é barrado (zero e acima do dobro)', async () => {
    const e = await casoComPlano();
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 0, parcelas: 2, totalReais: 9000 }] })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 0, parcelas: 0, totalReais: 0 }] })).rejects.toThrow();
  });

  it('nova proposta com totalReais: valor da dona menor que a dívida é enviado e o credor responde de novo', async () => {
    const e = await casoComPlano();
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 1800, parcelas: 6, totalReais: 4600 }] });
    const r2 = await rodar(r1.estado, { tipo: 'nova_proposta', dividaId: 'banco', entradaReais: 1800, parcelas: 2, totalReais: 4472.08 });
    const banco = r2.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(banco.oferta).toMatchObject({ entrada: reais(1800), parcelas: 2, valorParcela: 133604 });
    expect(banco.estado).toBe('aceita');
  });
});
