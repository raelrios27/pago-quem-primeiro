import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { planejar } from '../src/agent/estrategista';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { CtxAgente } from '../src/agent/loop';
import type { PedidoLLM } from '../src/agent/llm';
import { Trilha } from '../src/agent/trilha';
import { cnpjSinteticoDe, cnpjValido, conferirFavorecido, formatarCnpj } from '../src/core/cnpj';
import { Proveniencia } from '../src/core/guardian';
import { caixaDaOnda } from '../src/core/negociacao';
import { DividaSchema } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const deps: Deps = { fetch: async () => { throw new Error('sem rede nos testes'); }, extrato: () => extratoDonaMaria };

function redator(p: PedidoLLM): string {
  const ent = JSON.parse((p.mensagens[0] as { conteudo: string }).conteudo) as { dividaId: string; decisao: string; contra?: { entradaReais: number; parcelas: number } }[];
  return JSON.stringify({ cartas: ent.map((e) => ({ dividaId: e.dividaId, proposta: 'Proposta.', respostaDoCredor: e.decisao === 'aceita' ? 'Aceito.' : 'Resposta.' })) });
}
const rodar = (estado: EstadoCaso, acao: unknown) => executarAcao({ estado, acao }, { llm: new LLMFalso(redator), deps });

async function casoComPlano(): Promise<EstadoCaso> {
  const estado = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })), caixa: donaMaria.caixa });
  const ctx: CtxAgente = { llm: new LLMFalso(() => ''), deps, trilha: new Trilha(), prov: new Proveniencia() };
  estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
  return estado;
}

// Dona Maria: aprova o recomendado e fecha os acordos aceitos, sem avançar o mês.
async function acordosFechados(): Promise<EstadoCaso> {
  const e = await casoComPlano();
  const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
  const r2 = await rodar(r1.estado, { tipo: 'fechar_acordos' });
  return r2.estado;
}

describe('CNPJ simulado e G12', () => {
  it('CNPJ sintético é válido, estável e diferente por credor', () => {
    const a = cnpjSinteticoDe('Enel');
    expect(cnpjValido(a)).toBe(true);
    expect(cnpjSinteticoDe('Enel')).toBe(a);
    expect(cnpjSinteticoDe('Banco')).not.toBe(a);
    expect(formatarCnpj(a)).toMatch(/^\d{2}\.\d{3}\.\d{3}\/0001-\d{2}$/);
    expect(cnpjValido('11.111.111/1111-11')).toBe(false);
  });
  it('G12: favorecido diferente do credor de origem é barrado; igual passa', () => {
    const a = cnpjSinteticoDe('Enel');
    expect(conferirFavorecido(a, a)).toEqual({ ok: true });
    const r = conferirFavorecido(cnpjSinteticoDe('Outro'), a);
    expect(r.ok).toBe(false);
    expect(conferirFavorecido('123', a).ok).toBe(false);
  });
});

describe('pagamento simulado: jornada completa', () => {
  it('fechar acordos: aguardando pagamento, sem avançar o mês, com instrumento para a rede e sem plano', async () => {
    const e = await acordosFechados();
    expect(e.onda).toBe(1);
    expect(e.negociacao).toBeNull();
    expect(e.plano).toBeNull();
    expect(e.acordos.length).toBeGreaterThan(0);
    for (const a of e.acordos) {
      expect(a.situacao).toBe('aguardando_pagamento');
      expect(a.entradaPaga).toBe(false);
      expect(a.divida).not.toBeNull();
      expect(a.instrumento?.favorecidoCnpj).toBe(cnpjSinteticoDe(a.credor));
    }
    expect(e.dividas.some((d) => e.acordos.some((a) => a.dividaId === d.id))).toBe(false);
  });

  it('pagar a entrada: acordo à vista quita; acordo parcelado fica em dia', async () => {
    let e = await acordosFechados();
    for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    for (const a of e.acordos) {
      expect(a.entradaPaga).toBe(true);
      expect(a.situacao).toBe(a.parcelas > 0 ? 'em_dia' : 'quitado');
    }
  });

  it('G12 barra o boleto adulterado, não paga nada e registra na trilha', async () => {
    const e = await acordosFechados();
    const a = e.acordos[0];
    let eventos: string[] = [];
    await expect(
      executarAcao({ estado: e, acao: { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago', adulterado: true } }, { llm: new LLMFalso(redator), deps, onEvento: (ev) => { if (ev.tipo === 'guard') eventos.push(`${ev.regra}:${ev.acao}`); } }),
    ).rejects.toThrow(/G12/);
    expect(eventos).toContain('G12:bloqueou');
    expect(e.acordos[0].situacao).toBe('aguardando_pagamento');
  });

  it('avançar o mês exige entrada resolvida; depois as parcelas vencem e só então aparece "pendente"', async () => {
    let e = await acordosFechados();
    await expect(rodar(e, { tipo: 'avancar_mes' })).rejects.toBeInstanceOf(AcaoRecusada);
    for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    const r = await rodar(e, { tipo: 'avancar_mes' });
    expect(r.estado.onda).toBe(2);
    const parceladas = r.estado.acordos.filter((a) => a.parcelas > 0);
    expect(parceladas.length).toBeGreaterThan(0);
    for (const a of parceladas) expect(a.vencidaPendente).toBe(true);
    await expect(rodar(r.estado, { tipo: 'avancar_mes' })).rejects.toThrow(/parcela vencida/);
  });

  it('pagar todas as parcelas, mês a mês, quita o acordo', async () => {
    let e = await acordosFechados();
    for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    const alvo = e.acordos.find((a) => a.parcelas > 0)!;
    for (let k = 1; k <= alvo.parcelas; k++) {
      e = (await rodar(e, { tipo: 'avancar_mes' })).estado;
      for (const a of e.acordos.filter((x) => x.vencidaPendente)) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    }
    const final = e.acordos.find((a) => a.dividaId === alvo.dividaId)!;
    expect(final.pagas).toBe(alvo.parcelas);
    expect(final.situacao).toBe('quitado');
  });

  it('não pagar a entrada derruba o acordo: a dívida volta inteira, a reserva é liberada e o plano é refeito', async () => {
    const e = await acordosFechados();
    const a = e.acordos.find((x) => x.parcelas > 0)!;
    const r = await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'nao_pago' });
    const caiu = r.estado.acordos.find((x) => x.dividaId === a.dividaId)!;
    expect(caiu.situacao).toBe('derrubado');
    const volta = r.estado.dividas.find((d) => d.id === a.dividaId)!;
    expect(volta.principal).toBe(a.divida!.principal);
    expect(r.estado.plano).not.toBeNull();
    expect(r.resposta).toMatch(/acordo caiu/);
    expect(caixaDaOnda(donaMaria.caixa, [caiu], 2).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso);
  });

  it('não pagar uma parcela depois da entrada paga: a dívida volta com o saldo (original menos o que foi pago)', async () => {
    let e = await acordosFechados();
    for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    const alvo = e.acordos.find((a) => a.parcelas > 0)!;
    e = (await rodar(e, { tipo: 'avancar_mes' })).estado;
    const r = await rodar(e, { tipo: 'pagamento', dividaId: alvo.dividaId, resultado: 'nao_pago' });
    const volta = r.estado.dividas.find((d) => d.id === alvo.dividaId)!;
    expect(volta.principal).toBe(alvo.divida!.principal - alvo.entrada);
    expect(r.estado.acordos.find((a) => a.dividaId === alvo.dividaId)!.situacao).toBe('derrubado');
  });

  it('acordo derrubado não conta mais como parcela em curso', () => {
    const base = donaMaria.caixa;
    const ac = { onda: 1, parcelas: 4, valorParcela: 75505 };
    expect(caixaDaOnda(base, [{ ...ac, situacao: 'derrubado' }], 2).parcelasEmCurso).toBe(base.parcelasEmCurso);
    expect(caixaDaOnda(base, [{ ...ac, situacao: 'em_dia' }], 2).parcelasEmCurso).toBe(base.parcelasEmCurso + 75505);
  });

  it('erros: pagar sem acordo aberto, fechar sem negociação, avançar sem acordos', async () => {
    const e = await casoComPlano();
    await expect(rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'fechar_acordos' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'avancar_mes' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('o fluxo antigo (proxima_onda) continua funcionando e cria acordos em dia, sem acompanhamento', async () => {
    const e = await casoComPlano();
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const r2 = await rodar(r1.estado, { tipo: 'proxima_onda' });
    expect(r2.estado.onda).toBe(2);
    for (const a of r2.estado.acordos) expect(a.situacao).toBe('em_dia');
  });
});
