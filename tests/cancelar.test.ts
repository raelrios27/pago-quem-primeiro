import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import type { EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { PedidoLLM } from '../src/agent/llm';
import { resolverPedido } from '../src/agent/intencoes';
import { SEM_MODELO } from '../src/agent/runtime';
import { extratoDonaMaria } from '../src/fixtures/extrato';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Rico, pedeReiniciar } from '../app/util';
import { linhasDeAcordos, rotuloDeCancelar } from '../app/cartoes';

const deps: Deps = { fetch: async () => { throw new Error('sem rede nos testes'); }, extrato: () => extratoDonaMaria };
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;
function redatorBom(p: PedidoLLM): string {
  const ent = JSON.parse(texto(p)) as { dividaId: string; credor: string; decisao: string; oferta: { entradaReais: number; parcelas: number }; contra?: { entradaReais: number; parcelas: number } }[];
  return JSON.stringify({
    cartas: ent.map((e) => ({
      dividaId: e.dividaId,
      proposta: `Olá, ${e.credor}. Proponho entrada de R$ ${e.oferta.entradaReais} e ${e.oferta.parcelas} parcelas.`,
      respostaDoCredor: e.decisao === 'contrapoe' ? `Fazemos entrada de R$ ${e.contra!.entradaReais} e ${e.contra!.parcelas} parcelas.` : e.decisao === 'aceita' ? 'Aceito.' : 'Não conseguimos.',
    })),
  });
}
const rodar = (estado: unknown, acao: unknown) => executarAcao({ estado, acao }, { llm: new LLMFalso(redatorBom), deps });
const semModelo = (estado: unknown, acao: unknown) => executarAcao({ estado, acao }, { llm: SEM_MODELO, deps });
const sp = (t: string) => t.replace(/ /g, ' ');

async function enviado(): Promise<EstadoCaso> {
  const c = (await semModelo({}, { tipo: 'conectar' })).estado;
  const o = (await semModelo(c, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
  return (await rodar(o, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).estado;
}

describe('Ver acordos e cancelar: o credor é avisado, o limite volta e nada fica pendurado', () => {
  it('"Ver acordos" lista o que dá para cancelar e não revela resposta que ainda não foi vista', async () => {
    const e = await enviado();
    const r = await rodar(e, { tipo: 'ver_acordos' });
    // dentro de "Ver acordos" o botão "Ver acordos" não se repete; os outros passos continuam
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Ver se alguém respondeu', 'O que está comprometido?']);
    expect(r.resposta).toContain('**Seus acordos e propostas**');
    expect(r.resposta).toContain('Marque no cartão abaixo');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.estado.negociacao!.propostas.every((p) => p.respondida === false)).toBe(true);
    const linhas = linhasDeAcordos(r.estado);
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas.every((l) => l.chip === 'Aguardando resposta' && l.tipo === 'proposta')).toBe(true);
  });

  it('cancelar uma proposta: ela vira "cancelada", o credor é avisado (evento), o limite é liberado e as outras continuam', async () => {
    const e = await enviado();
    const props = e.negociacao!.propostas;
    expect(props.length).toBeGreaterThan(1);
    const alvo = props[0]!;
    const r = await rodar(e, { tipo: 'cancelar', dividaIds: [alvo.dividaId] });
    const depois = r.estado.negociacao!.propostas;
    expect(depois.find((p) => p.dividaId === alvo.dividaId)!.estado).toBe('cancelada');
    expect(depois.filter((p) => p.estado !== 'cancelada').length).toBe(props.length - 1);
    expect(r.resposta).toContain('**Cancelei a proposta (simulado)**');
    expect(r.resposta).toContain(`Avisei ${alvo.credor} do cancelamento`);
    expect(r.resposta).toContain('As outras propostas continuam valendo');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'cancelar_proposta' && (x.resultado as { credor: string }).credor === alvo.credor)).toBe(true);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'liberar_limite')).toBe(true);
    // a cancelada some dos próximos passos e do que está comprometido
    expect(r.botoes!.length).toBeLessThanOrEqual(3);
    const comp = await rodar(r.estado, { tipo: 'ver_comprometido' });
    expect(comp.resposta).not.toContain(`• ${alvo.credor}:`);
    // e não dá para cancelar duas vezes nem o credor responder depois
    await expect(rodar(r.estado, { tipo: 'cancelar', dividaIds: [alvo.dividaId] })).rejects.toThrow(/já foi cancelada/);
    await expect(rodar(r.estado, { tipo: 'credor_responde', dividaId: alvo.dividaId, decisao: 'aceitar' })).rejects.toThrow(/cancelou esta proposta/);
  });

  it('a proposta cancelada não entra no fechamento dos acordos', async () => {
    const e = await enviado();
    const alvo = e.negociacao!.propostas.find((p) => p.estado === 'aceita')!;
    const c = await rodar(e, { tipo: 'cancelar', dividaIds: [alvo.dividaId] });
    const v = await rodar(c.estado, { tipo: 'ver_respostas' });
    expect(v.resposta).not.toContain(alvo.credor + ':');
    const f = await rodar(v.estado, { tipo: 'fechar_acordos' }).then((x) => x.estado, (x: unknown) => x);
    if (f instanceof Error) expect(f).toBeInstanceOf(AcaoRecusada);
    else expect((f as EstadoCaso).acordos.map((a) => a.dividaId)).not.toContain(alvo.dividaId);
  });

  it('cancelar tudo encerra a negociação e volta ao plano, com a dívida ainda no caso', async () => {
    const e = await enviado();
    const ids = e.negociacao!.propostas.map((p) => p.dividaId);
    const r = await rodar(e, { tipo: 'cancelar', dividaIds: ids });
    expect(r.estado.negociacao).toBeNull();
    expect(r.estado.dividas.length).toBe(e.dividas.length);
    expect(r.plano).not.toBeNull();
    expect(r.resposta).toContain('voltei ao plano');
    expect(r.resposta).toContain(`**Cancelei ${ids.length} propostas (simulado)**`);
    expect(r.botoes).toBeUndefined();
  });

  it('acordo que espera a primeira entrada pode ser cancelado: o boleto some e a dívida volta ao plano; com pagamento feito, não', async () => {
    const e = await enviado();
    const v = await rodar(e, { tipo: 'ver_respostas' });
    const f = await rodar(v.estado, { tipo: 'fechar_acordos' });
    const pend = f.estado.acordos.find((a) => a.situacao === 'aguardando_pagamento')!;
    expect(pend).toBeTruthy();
    const antes = f.estado.dividas.length;
    const c = await rodar(f.estado, { tipo: 'cancelar', dividaIds: [pend.dividaId] });
    expect(c.estado.acordos.find((a) => a.dividaId === pend.dividaId)).toBeUndefined();
    expect(c.estado.dividas.length).toBe(antes + 1);
    expect(c.estado.dividas.some((d) => d.id === pend.dividaId)).toBe(true);
    expect(c.resposta).toContain('**Cancelei o acordo (simulado)**');
    expect(c.resposta).toContain('boleto simulado');
    // pagar uma entrada e tentar cancelar
    const outro = f.estado.acordos.find((a) => a.situacao === 'aguardando_pagamento' && a.dividaId !== pend.dividaId);
    if (outro) {
      const p = await rodar(f.estado, { tipo: 'pagamento', dividaId: outro.dividaId, resultado: 'pago' });
      await expect(rodar(p.estado, { tipo: 'cancelar', dividaIds: [outro.dividaId] })).rejects.toThrow(/já tem pagamento feito/);
    }
  });

  it('pedido inválido: sem id, id que não existe', async () => {
    const e = await enviado();
    await expect(rodar(e, { tipo: 'cancelar', dividaIds: [] })).rejects.toBeInstanceOf(Error);
    await expect(rodar(e, { tipo: 'cancelar', dividaIds: ['nao-existe'] })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('o rótulo do botão acompanha o que foi marcado, no singular e no plural', () => {
    expect(rotuloDeCancelar(0, 0)).toBe('Marque o que quer cancelar');
    expect(rotuloDeCancelar(1, 0)).toBe('Cancelar proposta');
    expect(rotuloDeCancelar(2, 0)).toBe('Cancelar 2 propostas');
    expect(rotuloDeCancelar(0, 1)).toBe('Cancelar acordo');
    expect(rotuloDeCancelar(1, 1)).toBe('Cancelar 2 itens');
  });

  it('pelo chat: "cancela a proposta da Enel" pede confirmação; "cancela" sem dizer qual, com várias, pergunta', async () => {
    const e = await enviado();
    const um = resolverPedido(e, { intencao: 'cancelar_propostas', credor: 'Enel' });
    expect(um).toMatchObject({ ok: true, confirmar: true, acao: { tipo: 'cancelar' } });
    if (um.ok && um.acao.tipo === 'cancelar') expect(um.acao.dividaIds).toHaveLength(1);
    const amb = resolverPedido(e, { intencao: 'cancelar_propostas' });
    expect(amb).toMatchObject({ ok: false });
    const todas = resolverPedido(e, { intencao: 'cancelar_propostas', todas: true });
    expect(todas).toMatchObject({ ok: true, confirmar: true });
    if (todas.ok && todas.acao.tipo === 'cancelar') expect(todas.acao.dividaIds.length).toBe(e.negociacao!.propostas.length);
    expect(resolverPedido(e, { intencao: 'cancelar_propostas', credor: 'Padaria do Zé' })).toMatchObject({ ok: false });
    expect(resolverPedido(e, { intencao: 'ver_acordos' })).toMatchObject({ ok: true, confirmar: false, acao: { tipo: 'ver_acordos' } });
  });
});

describe('uma proposta só: tudo no singular', () => {
  it('o rótulo do chat e o texto de envio usam "a proposta" quando só um credor da Serasa entra', async () => {
    const e = await enviado();
    const c = (await semModelo({}, { tipo: 'conectar' })).estado;
    const plano = (await semModelo(c, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
    const r = resolverPedido(plano, { intencao: 'mandar_propostas' });
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.rotulo).toMatch(/^Mandar (a proposta|as propostas) "/);
    // com um só credor parceiro no cenário
    const um = structuredClone(plano);
    const cen = um.plano!.cenarios.find((x) => x.id === um.plano!.recomendado)!;
    cen.entram = cen.entram.slice(0, 1);
    const r1 = resolverPedido(um, { intencao: 'mandar_propostas' });
    if (r1.ok) expect(r1.rotulo).toMatch(/^Mandar a proposta "/);
    expect(e.negociacao).not.toBeNull();
  });
});

describe('Avançar o mês recomeça o processo; "limpar o chat" zera tudo', () => {
  it('reconecta as contas, refaz o caixa, mostra o que vence e oferece de novo o levantamento, sem plano pronto', async () => {
    const e = await enviado();
    const v = await rodar(e, { tipo: 'ver_respostas' });
    let s = (await rodar(v.estado, { tipo: 'fechar_acordos' })).estado;
    for (const a of s.acordos.filter((x) => x.situacao === 'aguardando_pagamento')) s = (await rodar(s, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    const antes = s.retrato!.conectadoEm;
    const m = await rodar(s, { tipo: 'avancar_mes' });
    expect(m.estado.onda).toBe(2);
    expect(m.plano).toBeNull();
    expect(m.estado.importacoesFeitas).toEqual([]);
    expect(m.resposta).toContain('**Mês 2: recomecei com os números atualizados (simulado)**');
    expect(m.resposta).toContain('Puxei de novo as suas contas');
    expect(m.resposta).toContain('**Vence este mês**');
    expect(m.resposta).toContain('**O que você ainda deve**');
    expect(m.resposta).not.toMatch(/[—–]/);
    expect(m.estado.retrato!.conectadoEm >= antes).toBe(true);
    expect(m.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'conectar_open_finance')).toBe(true);
    // a conversa não é apagada: o histórico só cresce
    expect(m.estado.historico.length).toBeGreaterThanOrEqual(s.historico.length);
    // sem dívida em aberto não há o que continuar: ficam só os caminhos de somar uma conta, os mesmos do começo
    const rot = (m.botoes ?? []).map((b) => b.rotulo);
    expect(rot).toContain('Manual');
    expect(rot).not.toContain('Não preciso, pode continuar');
  });

  it('reconhece "limpar o chat" e "reiniciar" sem confundir com "limpar o nome" nem com frases normais', () => {
    for (const t of ['limpar o chat', 'Limpa o chat', 'limpar a conversa', 'reiniciar', 'Reiniciar o processo', 'recomeçar do zero', 'começar de novo', 'zerar tudo', 'novo caso', 'resetar', 'por favor, limpe o chat'.replace('limpe', 'limpa')]) {
      expect(pedeReiniciar(t), t).toBe(true);
    }
    for (const t of ['limpar o nome da empresa', 'quero limpar o nome', 'quanto devo para a Enel?', 'e se eu reiniciar o contrato com o banco por um valor menor e mais parcelas', 'ok', '']) {
      expect(pedeReiniciar(t), t).toBe(false);
    }
  });

  it('"?? pergunta" vira um bloco recolhido: o resto da fala fica dentro e fechado, e o que vem antes segue à vista', () => {
    const html = renderToStaticMarkup(createElement(Rico, { texto: 'Levantamento fechado\n\n?? Por onde começamos?\nO que você escolher pesa mais:\n• A\n• B' }));
    expect(html).toContain('<details class="mais pergunta"><summary>Por onde começamos?</summary>');
    expect(html).not.toMatch(/<details[^>]* open/);
    const dentro = html.slice(html.indexOf('</summary>'));
    expect(dentro).toContain('O que você escolher pesa mais:');
    expect(html.slice(0, html.indexOf('<details'))).toContain('Levantamento fechado');
    expect(html).not.toContain('??');
  });
});
