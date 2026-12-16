import { describe, expect, it } from 'vitest';
import { executarAcao } from '../src/agent/acoes';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { planejar } from '../src/agent/estrategista';
import { LLMFalso, chamar } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import { acharDivida, resolverPedido } from '../src/agent/intencoes';
import type { CtxAgente } from '../src/agent/loop';
import type { PedidoLLM } from '../src/agent/llm';
import { executarTurno } from '../src/agent/maestro';
import { Trilha } from '../src/agent/trilha';
import { Proveniencia } from '../src/core/guardian';
import { reais } from '../src/core/money';
import { DividaSchema } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';
import { extratoDonaMaria } from '../src/fixtures/extrato';

// Ações pelo chat: o modelo (falso aqui) só interpreta e preenche o pedido. Quem valida e executa é o código.
// Se o modelo real escolhe a intenção certa a partir de frases soltas, isso só o teste ao vivo mostra.

const semRede: Deps['fetch'] = async () => {
  throw new Error('sem rede nos testes');
};
const deps: Deps = { fetch: semRede, extrato: () => extratoDonaMaria };
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;

function redatorBom(p: PedidoLLM): string {
  const ent = JSON.parse(texto(p)) as { dividaId: string; credor: string; decisao: string; oferta: { entradaReais: number; parcelas: number }; contra?: { entradaReais: number; parcelas: number } }[];
  return JSON.stringify({ cartas: ent.map((e) => ({ dividaId: e.dividaId, proposta: `Olá, ${e.credor}. Proponho entrada de R$ ${e.oferta.entradaReais} e ${e.oferta.parcelas} parcelas.`, respostaDoCredor: e.decisao === 'contrapoe' ? `Fazemos entrada de R$ ${e.contra!.entradaReais} e ${e.contra!.parcelas} parcelas.` : e.decisao === 'aceita' ? 'Aceito.' : 'Não conseguimos.' })) });
}

async function casoComPlano(): Promise<EstadoCaso> {
  const estado = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })), caixa: donaMaria.caixa });
  const ctx: CtxAgente = { llm: new LLMFalso(() => ''), deps, trilha: new Trilha(), prov: new Proveniencia() };
  estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
  return estado;
}

// O Maestro falso: no primeiro passo chama a ferramenta pedida; se a ferramenta devolver erro, pergunta à dona.
const maestroQue = (args: Record<string, unknown>, depois: (p: PedidoLLM) => ReturnType<typeof chamar>[] | string = () => [chamar('perguntar_dono', { pergunta: 'Qual credor?', opcoes: ['Enel', 'Banco'] })]) =>
  new LLMFalso((p) => {
    if (p.agente === 'redator') return redatorBom(p);
    const passos = p.mensagens.filter((m) => m.papel === 'ferramenta').length;
    if (passos === 0) return { chamadas: [chamar('executar_acao', args)] };
    const d = depois(p);
    return typeof d === 'string' ? d : { chamadas: d };
  });

const turno = (estado: EstadoCaso, mensagem: string, llm: LLMFalso) => executarTurno({ estado, mensagem }, { llm, deps });

describe('ações pelo chat: o código valida e executa', () => {
  it('muda o caixa pelo chat, sem passar por segundo modelo, e a resposta é a do código', async () => {
    const e = await casoComPlano();
    e.plano = null;
    const llm = maestroQue({ intencao: 'editar_caixa', campo: 'saidas_essenciais', valorReais: 4800 });
    const r = await turno(e, 'as minhas saídas essenciais são 4.800', llm);
    expect(r.acaoExecutada).toBe('editar_caixa');
    expect(r.estado.caixa!.saidasEssenciais).toBe(reais(4800));
    expect(llm.quantos('maestro')).toBe(1);
    expect(r.resposta).toMatch(/4\.800,00/);
    expect(r.estado.historico.at(-2)).toEqual({ papel: 'dono', texto: 'as minhas saídas essenciais são 4.800' });
    expect(r.modoSeguro).toBe(false);
  });

  it('mandar propostas pelo chat NÃO envia nada: vira botão de confirmar, e o plano que a dona vê continua valendo', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'manda as propostas', maestroQue({ intencao: 'mandar_propostas' }));
    expect(r.estado.negociacao).toBeNull();
    expect(r.resposta).toMatch(/Ainda não fiz nada/);
    expect(r.botoes).toHaveLength(1);
    expect(r.semCartao).toBe(true);
    expect(r.botoes![0]!.acao).toMatchObject({ tipo: 'aprovar', cenario: e.plano!.recomendado });
    expect(r.estado.plano).not.toBeNull();
    expect(r.plano).not.toBeNull();
    // o clique do botão é o que executa, pelo caminho dos botões
    const feito = await executarAcao({ estado: r.estado, acao: r.botoes![0]!.acao }, { llm: new LLMFalso(redatorBom), deps });
    expect(feito.estado.negociacao!.propostas.length).toBeGreaterThan(0);
  });

  it('mandar propostas com ajuste dito no chat: "o Banco em 10 vezes com entrada de 1.000" vira o ajuste do botão', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'manda, mas o banco em 10x com 1000 de entrada', maestroQue({ intencao: 'mandar_propostas', ajustes: [{ credor: 'o banco', entradaReais: 1000, parcelas: 10 }] }));
    expect(r.botoes![0]!.acao).toMatchObject({ tipo: 'aprovar', ajustes: [{ dividaId: 'banco', entradaReais: 1000, parcelas: 10 }] });
    expect(r.resposta).toMatch(/Banco/);
    expect(r.resposta).toMatch(/1\.000,00/);
    expect(r.resposta).toMatch(/10 parcelas/);
    expect(r.estado.negociacao).toBeNull();
    const feito = await executarAcao({ estado: r.estado, acao: r.botoes![0]!.acao }, { llm: new LLMFalso(redatorBom), deps });
    const banco = feito.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(banco.oferta.entrada).toBe(reais(1000));
    expect(banco.oferta.parcelas).toBe(10);
  });

  it('conferir ajuste pelo chat roda na hora (não envia nada) e oferece mandar com o ajuste', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'e se o banco fosse 1800 de entrada em 4x?', maestroQue({ intencao: 'conferir_ajuste', credor: 'Banco', entradaReais: 1800, parcelas: 4 }));
    expect(r.acaoExecutada).toBe('conferir_ajuste');
    expect(r.resposta).toMatch(/nada foi enviado/);
    expect(r.estado.negociacao).toBeNull();
  });

  it('credor que não existe ou ambíguo: o código devolve o erro ao modelo e ele pergunta à dona, sem executar nada', async () => {
    const e = await casoComPlano();
    const antes = JSON.stringify({ ...e, plano: null });
    const r = await turno(e, 'paguei o fornecedor', maestroQue({ intencao: 'marcar_pagamento', credor: 'Fornecedor X', resultado: 'pago' }));
    expect(r.acaoExecutada).toBeUndefined();
    expect(r.pergunta?.texto).toBe('Qual credor?');
    expect(JSON.stringify({ ...r.estado, plano: null, historico: [] })).toBe(JSON.stringify({ ...JSON.parse(antes), historico: [] }));
  });

  it('pedido sem o dado que falta (ex.: caixa sem valor) volta ao modelo, que pergunta', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'muda o caixa', maestroQue({ intencao: 'editar_caixa', campo: 'entradas' }));
    expect(r.acaoExecutada).toBeUndefined();
    expect(r.pergunta).not.toBeNull();
  });

  it('recusa do código (negociação aberta) vira a resposta da dona, com a mesma regra dos botões', async () => {
    const e = await casoComPlano();
    const aberta = await executarAcao({ estado: e, acao: { tipo: 'aprovar', cenario: 'prazo_primeiro' } }, { llm: new LLMFalso(redatorBom), deps });
    const r = await turno(aberta.estado, 'mude o caixa para 5000', maestroQue({ intencao: 'editar_caixa', campo: 'entradas', valorReais: 5000 }));
    expect(r.resposta).toMatch(/negociação aberta/);
    expect(r.acaoExecutada).toBeUndefined();
    expect(r.estado.caixa).toEqual(aberta.estado.caixa);
  });

  it('o modelo inventar intenção ou campo fora da lista não executa nada', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'apaga tudo', maestroQue({ intencao: 'apagar_tudo' }));
    expect(r.acaoExecutada).toBeUndefined();
    expect(r.estado.dividas).toHaveLength(e.dividas.length);
  });

  it('pagamento: dívida fora da base da Serasa vira "simular pagamento direto", dentro da base vira pagamento do acordo, sempre com confirmação', () => {
    const e = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })), caixa: donaMaria.caixa });
    const joao = resolverPedido(e, { intencao: 'marcar_pagamento', credor: 'Sr. João', resultado: 'pago' });
    expect(joao).toMatchObject({ ok: true, confirmar: true, acao: { tipo: 'simular_pagamento_direto', dividaId: 'joao' } });
    const enel = resolverPedido(e, { intencao: 'marcar_pagamento', credor: 'Enel', resultado: 'pago' });
    expect(enel).toMatchObject({ ok: true, confirmar: true, acao: { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago' } });
    expect(resolverPedido(e, { intencao: 'marcar_pagamento', credor: 'Sr. João', resultado: 'nao_pago' })).toMatchObject({ ok: false });
  });

  it('o que envia, responde credor, paga ou avança o mês sempre pede confirmação; o que só muda a conversa roda direto', () => {
    const e = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })), caixa: donaMaria.caixa });
    e.plano = null;
    const confirma = ['fechar_acordos', 'avancar_mes'] as const;
    for (const intencao of confirma) expect(resolverPedido(e, { intencao })).toMatchObject({ ok: true, confirmar: true });
    expect(resolverPedido(e, { intencao: 'responder_contraproposta', credor: 'Banco', decisao: 'aceitar' })).toMatchObject({ ok: true, confirmar: true });
    expect(resolverPedido(e, { intencao: 'nova_proposta', credor: 'Banco', entradaReais: 500, parcelas: 6 })).toMatchObject({ ok: true, confirmar: true });
    expect(resolverPedido(e, { intencao: 'definir_objetivo', objetivo: 'menos_credores' })).toMatchObject({ ok: true, confirmar: false });
    expect(resolverPedido(e, { intencao: 'adicionar_receita', descricao: 'bolo por encomenda', valorReais: 500 })).toMatchObject({ ok: true, confirmar: false });
    expect(resolverPedido(e, { intencao: 'mandar_propostas' })).toMatchObject({ ok: false }); // sem plano, não há o que mandar
  });

  it('acharDivida: "o banco" acha o Banco, nome parcial acha o credor, desconhecido não vira palpite', () => {
    const e = EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })) });
    expect(acharDivida(e, 'o banco')).toMatchObject({ ok: true, divida: { id: 'banco' } });
    expect(acharDivida(e, 'ENEL')).toMatchObject({ ok: true, divida: { id: 'enel' } });
    expect(acharDivida(e, 'João')).toMatchObject({ ok: true, divida: { id: 'joao' } });
    const nada = acharDivida(e, 'Fornecedor X');
    expect(nada.ok).toBe(false);
    expect(acharDivida(e, undefined).ok).toBe(false);
  });

  it('textos novos não usam travessão', async () => {
    const e = await casoComPlano();
    const r = await turno(e, 'manda', maestroQue({ intencao: 'mandar_propostas' }));
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.botoes![0]!.rotulo).not.toMatch(/[—–]/);
  });
});
