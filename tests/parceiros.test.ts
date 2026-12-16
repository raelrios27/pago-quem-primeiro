import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import type { EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM, PedidoLLM } from '../src/agent/llm';
import { cnpjSinteticoDe, formatarCnpj } from '../src/core/cnpj';
import { cascata, ofertasDoCenario, type BaseOferta } from '../src/core/cenarios';
import { reais } from '../src/core/money';
import { ordenar, type Cenario } from '../src/core/order';
import { acharPagamento } from '../src/core/baixa';
import { FORA_DA_BASE, ehParceiro, fraseDoDesempate, ordenarComDesempate, podeVirarLead, viaDaDivida } from '../src/core/parceiros';
import type { Divida } from '../src/core/types';
import { extratoDonaMaria } from '../src/fixtures/extrato';
import { divida } from '../src/fixtures/personas';
import { dadosParaPagarDireto } from '../src/core/pagarDireto';
import { montarBoletoPdf } from '../src/core/boletoPdf';
import { resolverPedido } from '../src/agent/intencoes';
import { cnpjValido } from '../src/core/cnpj';

const deps: Deps = { fetch: async () => { throw new Error('sem rede nos testes'); }, extrato: () => extratoDonaMaria };
const relogio = () => new Date('2026-12-15T14:30:00.000Z');

const CNPJ_DOCE_MEL = formatarCnpj(cnpjSinteticoDe('Distribuidora Doce Mel'));
// O que um bom Leitor devolveria para cada documento de exemplo (o código confere tudo depois).
const ITENS_BONS: Record<string, unknown[]> = {
  e1: [{ docId: 'e1', ehCobranca: true, credorNome: 'Águas do Vale', tipoCredor: 'agua', descricao: 'fatura de água de novembro', principalReais: 186.4, vencimento: '2026-12-02', prazoDuro: { data: '2026-12-30', motivo: 'aviso de suspensão do fornecimento de água' } }],
  e2: [{ docId: 'e2', ehCobranca: true, credorNome: 'Net Fibra Empresas', tipoCredor: 'outro', descricao: 'internet', principalReais: 249.9, vencimento: '2026-12-08' }],
  e3: [{ docId: 'e3', ehCobranca: true, credorNome: 'Gás Nova Chama', tipoCredor: 'fornecedor', descricao: '2 botijões P45', principalReais: 420, vencimento: '2026-12-05' }],
  e4: [{ docId: 'e4', ehCobranca: true, credorNome: 'Contabilidade Prisma', tipoCredor: 'fornecedor', descricao: 'honorários de novembro', principalReais: 380, vencimento: '2026-12-10' }],
  e5: [{ docId: 'e5', ehCobranca: true, credorNome: 'Enel', tipoCredor: 'energia', descricao: 'conta de luz', principalReais: 1200, vencimento: '2026-11-20', taxaMesPct: 3, prazoDuro: { data: '2026-12-28', motivo: 'aviso de corte de energia' } }],
  e6: [{ docId: 'e6', ehCobranca: false, motivo: 'comprovante de pagamento do aluguel' }],
  f1: [
    { docId: 'f1', ehCobranca: true, credorNome: 'Sr. João (mercadinho)', tipoCredor: 'informal', descricao: 'fiado', principalReais: 800 },
    { docId: 'f1', ehCobranca: true, credorNome: 'Dona Nair (ovos)', tipoCredor: 'informal', descricao: 'ovos da granja', principalReais: null, motivo: 'valor borrado' },
    { docId: 'f1', ehCobranca: true, credorNome: 'Zé das Embalagens', tipoCredor: 'informal', descricao: 'caixas de presente', principalReais: 215, vencimento: '2026-12-20' },
  ],
  f2: [{ docId: 'f2', ehCobranca: true, credorNome: 'Distribuidora Doce Mel', credorDoc: CNPJ_DOCE_MEL, tipoCredor: 'fornecedor', descricao: 'açúcar, chocolate e embalagens', principalReais: 1540, vencimento: '2026-12-10', taxaMesPct: 1 }],
};
const idsDoPedido = (p: PedidoLLM) => [...(p.mensagens[0] as { conteudo: string }).conteudo.matchAll(/^id: (\w+)$/gm)].map((m) => m[1]);
const estrategista = new LLMFalso((p) => {
  if (p.agente === 'estrategista') {
    const ent = JSON.parse((p.mensagens[0] as { conteudo: string }).conteudo) as { dividas: { id: string; tipo: string }[] };
    return JSON.stringify({ parametros: ent.dividas.map((d) => ({ dividaId: d.id, entradaPct: d.tipo === 'banco' ? 0.45 : 0, parcelas: d.tipo === 'banco' ? 4 : 0 })), justificativa: 'A Enel vem primeiro por causa do corte.' });
  }
  return JSON.stringify({ itens: idsDoPedido(p).flatMap((id) => ITENS_BONS[id] ?? []) });
});
const rodar = (estado: unknown, acao: unknown, llm: ClienteLLM = estrategista) => executarAcao({ estado, acao }, { llm, deps, agora: relogio });

// Dona Maria com tudo o que o case mostra: banco, e-mail, caderno e boleto em PDF.
async function levantamentoCompleto(): Promise<EstadoCaso> {
  let e = (await rodar({}, { tipo: 'conectar' })).estado;
  for (const acao of [{ tipo: 'ler_email' }, { tipo: 'ler_anexo', exemplo: 'caderno' }, { tipo: 'ler_anexo', exemplo: 'boleto_pdf' }]) {
    e = (await rodar(e, acao)).estado;
    e = (await rodar(e, { tipo: 'confirmar_importacao' })).estado;
    if (e.importacao) e = (await rodar(e, { tipo: 'adicionar_conta', indice: 0, credorNome: 'Dona Nair (ovos)', valorReais: 320 })).estado;
  }
  return e;
}

const d = (id: string, credorNome: string, extra: Partial<Divida> = {}): Divida => divida({ id, credorNome, tipoCredor: 'fornecedor', principal: reais(100), ...extra });
const cenarios: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];

describe('parceiro ou fora da Serasa: a lista da demonstração', () => {
  it('só dois credores com CNPJ ficam fora da base; fiado sem CNPJ também fica fora', () => {
    expect(FORA_DA_BASE).toHaveLength(2);
    const via = (nome: string, tipo: Divida['tipoCredor'] = 'fornecedor') => viaDaDivida({ credorNome: nome, tipoCredor: tipo });
    for (const nome of ['Enel', 'Banco', 'Águas do Vale', 'Net Fibra Empresas', 'Contabilidade Prisma']) expect(via(nome)).toBe('serasa');
    for (const nome of ['Gás Nova Chama', 'Distribuidora Doce Mel', 'GAS NOVA CHAMA (botijões)']) expect(via(nome)).toBe('fora');
    expect(via('Dona Nair (ovos)', 'informal')).toBe('fora');
    expect(via('Mercadinho do Sr. João', 'informal')).toBe('fora');
  });

  it('só empresa fora da base pode virar lead; fiado sem CNPJ não', () => {
    expect(podeVirarLead({ credorNome: 'Gás Nova Chama', tipoCredor: 'fornecedor', credorDoc: null })).toBe(true);
    expect(podeVirarLead({ credorNome: 'Dona Nair', tipoCredor: 'informal', credorDoc: null })).toBe(false);
    expect(podeVirarLead({ credorNome: 'Enel', tipoCredor: 'energia', credorDoc: null })).toBe(false);
  });
});

describe('a regra base da ordem não lê a marca de parceiro (conflito de interesse)', () => {
  const dividas = [
    d('a', 'Enel', { tipoCredor: 'energia', principal: reais(1200), taxaMes: 0.03, prazoDuro: { data: '2026-12-28', motivo: 'corte' } }),
    d('b', 'Banco', { tipoCredor: 'banco', principal: reais(4000), taxaMes: 0.14 }),
    d('c', 'Fornecedor X', { principal: reais(420), taxaMes: 0.02 }),
    d('d', 'Fornecedor Y', { principal: reais(1540), taxaMes: 0.01 }),
    d('e', 'Fiado', { tipoCredor: 'informal', principal: reais(800) }),
  ];

  it('trocar quem é parceiro não muda a ordem em nenhuma das três linhas', () => {
    // Todos parceiros vs. três deles fora da base: o único que pode mudar é o canal, nunca a posição.
    const todosParceiros = dividas.map((x) => ({ ...x, credorNome: x.tipoCredor === 'informal' ? x.credorNome : `${x.credorNome} parceiro` }));
    const alguns = dividas.map((x) => (['c', 'd'].includes(x.id) ? { ...x, credorNome: x.id === 'c' ? 'Gás Nova Chama' : 'Distribuidora Doce Mel' } : x));
    expect(todosParceiros.filter(ehParceiro).length).toBeGreaterThan(alguns.filter(ehParceiro).length);
    for (const c of cenarios) expect(ordenar(alguns, c).map((x) => x.id)).toEqual(ordenar(todosParceiros, c).map((x) => x.id));
  });

  it('a mesma dívida, parceira ou fora, ocupa a mesma posição na cascata; só o jeito de pagar muda', () => {
    const base = new Map<string, BaseOferta>(dividas.map((x) => [x.id, { entradaPct: 0, parcelas: 4 }]));
    const lim = reais(3000);
    const taxaDe = (x: Divida) => x.taxaMes ?? 0;
    const fora = dividas.map((x) => (x.id === 'c' ? { ...x, credorNome: 'Gás Nova Chama' } : x));
    for (const c of cenarios) {
      const a = cascata(ordenar(dividas, c), base, taxaDe, lim).ofertas;
      const b = cascata(ordenar(fora, c), base, taxaDe, lim).ofertas;
      expect([...b.keys()]).toEqual([...a.keys()]); // mesma ordem de entrada na conta
      // quem fica fora da Serasa nunca é parcelado
      expect(b.get('c')!.parcelas).toBe(0);
    }
  });

  it('o código não passa a marca de parceiro ao modelo (ele só vê a dívida)', async () => {
    const e = (await rodar({}, { tipo: 'conectar' })).estado;
    const antes = estrategista.pedidos.length;
    await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    const ultimas = estrategista.pedidos.slice(antes);
    expect(ultimas.length).toBeGreaterThan(0);
    expect(JSON.stringify(ultimas)).not.toMatch(/parceiro|via_|fora da serasa|negocio pela serasa/i);
  });
});

describe('desempate pelo parceiro (decisão do dono, 15/12): só desempata, só uma posição, nunca sobre prazo duro', () => {
  const fora = (id: string, extra: Partial<Divida> = {}) => d(id, 'Gás Nova Chama', { principal: reais(300), taxaMes: 0.02, ...extra });
  const parc = (id: string, extra: Partial<Divida> = {}) => d(id, 'Fornecedor Y', { principal: reais(500), taxaMes: 0.02, ...extra });

  it('com juros quase iguais, o parceiro passa na frente de quem está fora e o plano diz isso', () => {
    const r = ordenarComDesempate([fora('x'), parc('y')], 'prazo_primeiro');
    expect(r.ordem.map((x) => x.id)).toEqual(['y', 'x']);
    expect(r.desempates).toEqual([{ subiu: 'Fornecedor Y', desceu: 'Gás Nova Chama' }]);
    expect(fraseDoDesempate(r.desempates)).toContain('Fornecedor Y antes de Gás Nova Chama');
    expect(fraseDoDesempate(r.desempates)).not.toMatch(/[—–]/);
    expect(fraseDoDesempate([])).toBe('');
  });

  it('com diferença de juros maior que meio ponto por mês, a ordem base fica como está', () => {
    const r = ordenarComDesempate([fora('x', { taxaMes: 0.03 }), parc('y', { taxaMes: 0.02 })], 'prazo_primeiro');
    expect(r.ordem.map((x) => x.id)).toEqual(['x', 'y']);
    expect(r.desempates).toEqual([]);
  });

  it('nunca mexe em quem tem prazo duro ou foi marcado como crítico', () => {
    const duro = { data: '2026-12-28', motivo: 'corte' };
    expect(ordenarComDesempate([fora('x', { prazoDuro: duro }), parc('y')], 'prazo_primeiro').ordem.map((x) => x.id)).toEqual(['x', 'y']);
    expect(ordenarComDesempate([fora('x', { critica: true }), parc('y')], 'prazo_primeiro').ordem.map((x) => x.id)).toEqual(['x', 'y']);
    expect(ordenarComDesempate([fora('x'), parc('y', { prazoDuro: duro })], 'prazo_primeiro').ordem.map((x) => x.id)).toEqual(['y', 'x']); // já vinha na frente pela camada 1
  });

  it('o parceiro sobe só uma posição por vez, nunca atravessa a lista', () => {
    const lista = [fora('f1', { principal: reais(100) }), fora('f2', { principal: reais(200) }), parc('p', { principal: reais(300) })];
    expect(ordenarComDesempate(lista, 'prazo_primeiro').ordem.map((x) => x.id)).toEqual(['f1', 'p', 'f2']);
  });

  it('na linha "menos credores" vale o valor: diferença de até 10% desempata, mais que isso não', () => {
    expect(ordenarComDesempate([fora('x', { principal: reais(400) }), parc('y', { principal: reais(430) })], 'menos_credores').ordem.map((x) => x.id)).toEqual(['y', 'x']);
    expect(ordenarComDesempate([fora('x', { principal: reais(400) }), parc('y', { principal: reais(600) })], 'menos_credores').ordem.map((x) => x.id)).toEqual(['x', 'y']);
  });

  it('não muda a lista quando todos são parceiros ou todos estão fora', () => {
    const todosParceiros = [parc('a', { principal: reais(100) }), parc('b', { principal: reais(200) })];
    const todosFora = [fora('a', { principal: reais(100) }), fora('b', { principal: reais(200) })];
    for (const c of cenarios) {
      expect(ordenarComDesempate(todosParceiros, c).ordem.map((x) => x.id)).toEqual(ordenar(todosParceiros, c).map((x) => x.id));
      expect(ordenarComDesempate(todosFora, c).ordem.map((x) => x.id)).toEqual(ordenar(todosFora, c).map((x) => x.id));
    }
  });
});

describe('fora da Serasa não recebe proposta', () => {
  it('quem não é parceiro é cascateado só à vista, mesmo quando um parceiro igual seria parcelado', () => {
    const grande = d('g', 'Gás Nova Chama', { principal: reais(5000), taxaMes: 0.02 });
    const parceiro = d('g', 'Fornecedor Qualquer', { principal: reais(5000), taxaMes: 0.02 });
    const base = new Map<string, BaseOferta>([['g', { entradaPct: 0, parcelas: 4 }]]);
    const taxaDe = (x: Divida) => x.taxaMes ?? 0;
    expect(ofertasDoCenario([parceiro], base, taxaDe, reais(3000), 'prazo_primeiro').get('g')!.parcelas).toBe(4);
    const o = ofertasDoCenario([grande], base, taxaDe, reais(3000), 'prazo_primeiro').get('g')!;
    expect(o.parcelas).toBe(0); // à vista: não coube, então espera; nunca vira proposta parcelada
    expect(cascata([grande], base, taxaDe, reais(3000)).entram).toHaveLength(0);
  });

  it('o resumo do levantamento separa os dois grupos e diz o que muda para quem está fora', async () => {
    const e = await levantamentoCompleto();
    const r = await rodar(e, { tipo: 'fechar_levantamento' });
    expect(r.resposta).toContain('**Negocio pela Serasa**');
    expect(r.resposta).toContain('**Fora da Serasa**');
    const [pela, fora] = r.resposta.split('**Fora da Serasa**');
    for (const nome of ['Enel', 'Águas do Vale', 'Net Fibra Empresas']) expect(pela).toContain(nome);
    for (const nome of ['Gás Nova Chama', 'Distribuidora Doce Mel', 'Dona Nair']) expect(fora).toContain(nome);
    expect(fora).toContain('Você paga direto');
    expect(fora).not.toContain('Enel');
    expect(r.resposta).not.toMatch(/[—–]/);
  });

  it('as propostas saem só para parceiros, e quem está fora aparece como pagamento direto com o caixa guardado', async () => {
    const e = (await rodar(await levantamentoCompleto(), { tipo: 'fechar_levantamento' })).estado;
    const pl = await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    const plano = pl.estado.plano!;
    const rec = plano.cenarios.find((c) => c.id === plano.recomendado)!;
    const nomesFora = new Set(pl.estado.dividas.filter((x) => !ehParceiro(x)).map((x) => x.id));
    const diretos = rec.entram.filter((o) => nomesFora.has(o.dividaId));
    expect(diretos.length).toBeGreaterThan(0); // algo fora da Serasa cabe no mês e fica reservado
    expect(diretos.every((o) => o.parcelas === 0)).toBe(true);

    const ap = await rodar(pl.estado, { tipo: 'aprovar', cenario: plano.recomendado });
    const enviadas = ap.estado.negociacao!.propostas.map((p) => p.dividaId);
    expect(enviadas.length).toBeGreaterThan(0);
    for (const id of enviadas) expect(nomesFora.has(id)).toBe(false);
    expect(enviadas.length).toBe(rec.entram.length - diretos.length);

    // a reserva do que a dona paga direto entra na conta do limite
    const conf = ap.eventos.find((x) => x.tipo === 'tool_result' && x.ferramenta === 'conferir_limite') as { resultado: { piorMes: number; limite: number } };
    expect(conf.resultado.piorMes).toBe(rec.piorMes);
    expect(conf.resultado.piorMes).toBeLessThanOrEqual(plano.limite);
    // e o servidor anota a separação para a trilha
    expect(ap.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'separar_por_parceiro')).toBe(true);

    // a última fala diz quem não recebeu proposta e guarda o valor reservado; "o que está comprometido" soma tudo
    const neg = ap.estado.negociacao!;
    expect(neg.diretos.map((d) => d.dividaId).sort()).toEqual(diretos.map((o) => o.dividaId).sort());
    expect(ap.resposta).toContain('Sem proposta (fora da Serasa)');
    expect(ap.resposta).toContain('não mandei nada');
    expect(ap.resposta).toContain('respondem depois');
    const comp = await rodar(ap.estado, { tipo: 'ver_comprometido' });
    expect(comp.resposta).toContain('você paga direto, reservado');
    expect(comp.resposta).toContain('aguardando resposta');
    const pior = Number((comp.resposta.match(/Pior mês: R\$\s?([\d.]+),(\d\d)/) ?? []).slice(1).join('').replace(/\./g, ''));
    expect(pior).toBe(rec.piorMes); // a soma mostrada é a mesma que o Guardião conferiu
  });

  it('o servidor recusa proposta ajustada para quem está fora da Serasa, mesmo que o cliente peça', async () => {
    const e = (await rodar(await levantamentoCompleto(), { tipo: 'fechar_levantamento' })).estado;
    const pl = await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    const plano = pl.estado.plano!;
    const rec = plano.cenarios.find((c) => c.id === plano.recomendado)!;
    const fora = rec.entram.find((o) => !ehParceiro(pl.estado.dividas.find((x) => x.id === o.dividaId)!))!;
    await expect(rodar(pl.estado, { tipo: 'aprovar', cenario: plano.recomendado, ajustes: [{ dividaId: fora.dividaId, entradaReais: 10, parcelas: 3 }] })).rejects.toThrow(/fora da Serasa/);
    await expect(rodar(pl.estado, { tipo: 'aprovar', cenario: plano.recomendado, ajustes: [{ dividaId: fora.dividaId, entradaReais: 10, parcelas: 3 }] })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('se só restam dívidas fora da Serasa, não há proposta para mandar', async () => {
    const fiado = d('fiado', 'Mercadinho do Sr. João', { tipoCredor: 'informal', principal: reais(800) });
    const e = (await rodar({}, { tipo: 'conectar' })).estado;
    const so = { ...e, dividas: [fiado], plano: null };
    const pl = await rodar(so, { tipo: 'objetivo', objetivo: 'decidir_por_mim' });
    const plano = pl.estado.plano!;
    await expect(rodar(pl.estado, { tipo: 'aprovar', cenario: plano.recomendado })).rejects.toThrow(/nenhuma dívida é de credor parceiro|nenhuma oferta/);
  });
});

describe('baixa automática pelo extrato (fora da Serasa)', () => {
  const ref = { credorNome: 'Gás Nova Chama', principal: reais(420) };
  const linha = (id: string, descricao: string, valor: number) => ({ id, data: '2026-12-15', descricao, valor: reais(valor) });

  it('baixa quando o credor aparece e o valor é exatamente o que falta; valor diferente só avisa', () => {
    expect(acharPagamento(ref, [linha('a', 'PIX ENVIADO Gás Nova Chama', 420)])).toMatchObject({ tipo: 'integral' });
    expect(acharPagamento(ref, [linha('a', 'PIX ENVIADO GAS NOVA CHAMA LTDA', 420)])).toMatchObject({ tipo: 'integral' });
    expect(acharPagamento(ref, [linha('a', 'PIX ENVIADO Gás Nova Chama', 200)])).toMatchObject({ tipo: 'diferente' });
    expect(acharPagamento(ref, [linha('a', 'PIX ENVIADO Outra Empresa', 420)])).toBeNull();
    expect(acharPagamento(ref, [])).toBeNull();
    // "Dona Nair (ovos)" é encontrada como "Dona Nair"
    expect(acharPagamento({ credorNome: 'Dona Nair (ovos)', principal: reais(320) }, [linha('b', 'PIX ENVIADO Dona Nair', 320)])).toMatchObject({ tipo: 'integral' });
  });

  it('"Simular: já paguei" dá baixa sozinha, tira a dívida da lista, refaz o plano e registra a baixa', async () => {
    const e = (await rodar(await levantamentoCompleto(), { tipo: 'fechar_levantamento' })).estado;
    const pl = (await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
    const gas = pl.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    const r = await rodar(pl, { tipo: 'simular_pagamento_direto', dividaId: gas.id });
    expect(r.estado.dividas.some((x) => x.id === gas.id)).toBe(false);
    expect(r.estado.baixasAutomaticas).toEqual([expect.objectContaining({ credor: 'Gás Nova Chama', valor: reais(420) })]);
    expect(r.estado.extratoDoMes).toHaveLength(0); // a linha foi consumida
    expect(r.resposta).toContain('Dei baixa');
    expect(r.resposta).toContain('nenhum dinheiro se moveu');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.estado.plano!.cenarios.every((c) => c.entram.every((o) => o.dividaId !== gas.id))).toBe(true);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'dar_baixa_pelo_extrato')).toBe(true);
  });

  it('o servidor recusa "já paguei" para credor parceiro: ele paga pelo acordo, não pelo extrato', async () => {
    const e = (await rodar(await levantamentoCompleto(), { tipo: 'fechar_levantamento' })).estado;
    const enel = e.dividas.find((x) => x.credorNome === 'Enel')!;
    await expect(rodar(e, { tipo: 'simular_pagamento_direto', dividaId: enel.id })).rejects.toThrow(/parceiro/);
    await expect(rodar(e, { tipo: 'simular_pagamento_direto', dividaId: 'nao-existe' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('linha de Pix com valor diferente não baixa nada no avancar_mes, e o agente avisa', async () => {
    const e = await levantamentoCompleto();
    const pl = (await rodar((await rodar(e, { tipo: 'fechar_levantamento' })).estado, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
    const ap = await rodar(pl, { tipo: 'aprovar', cenario: pl.plano!.recomendado });
    let st = (await rodar(ap.estado, { tipo: 'ver_respostas' })).estado;
    for (const p of st.negociacao!.propostas) if (p.estado === 'contraproposta') st = (await rodar(st, { tipo: 'contraproposta', dividaId: p.dividaId, decisao: 'aceitar' })).estado;
    const gas = st.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    st = { ...st, extratoDoMes: [{ id: 'x1', data: '2026-12-15', descricao: 'PIX ENVIADO Gás Nova Chama', valor: reais(100) }] };
    const fech = await rodar(st, { tipo: 'fechar_acordos' });
    // paga as entradas dos acordos para poder avançar
    let s2 = fech.estado;
    for (const a of s2.acordos.filter((x) => x.situacao === 'aguardando_pagamento')) s2 = (await rodar(s2, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago', meio: 'conta_serasa' })).estado;
    const mes = await rodar(s2, { tipo: 'avancar_mes' });
    expect(mes.estado.dividas.some((x) => x.id === gas.id)).toBe(true); // continua devendo
    expect(mes.resposta).toContain('não dei baixa');
  });
});

describe('convite à empresa fora da base', () => {
  it('liga e desliga por dívida, só para empresa com CNPJ fora da base', async () => {
    const e = await levantamentoCompleto();
    const gas = e.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    const off = await rodar(e, { tipo: 'convite', dividaId: gas.id, ligado: false });
    expect(off.estado.semConvite).toEqual([gas.id]);
    expect(off.resposta).toContain('Desligado');
    await expect(rodar(off.estado, { tipo: 'convite', dividaId: gas.id, ligado: false })).rejects.toBeInstanceOf(AcaoRecusada);
    const on = await rodar(off.estado, { tipo: 'convite', dividaId: gas.id, ligado: true });
    expect(on.estado.semConvite).toEqual([]);
    expect(on.resposta).toContain('não cita o seu nome');
    // parceiro e fiado não têm convite
    await expect(rodar(e, { tipo: 'convite', dividaId: e.dividas.find((x) => x.credorNome === 'Enel')!.id, ligado: false })).rejects.toThrow(/já é parceiro/);
    await expect(rodar(e, { tipo: 'convite', dividaId: e.dividas.find((x) => x.tipoCredor === 'informal')!.id, ligado: false })).rejects.toThrow(/não há a quem convidar/);
  });
});

describe('como pagar quem está fora da Serasa: boleto de exemplo, Pix e "Já paguei"', () => {
  it('credor com CNPJ tem boleto e Pix com a chave CNPJ; combinado de palavra só tem Pix pelo celular', async () => {
    const e = await levantamentoCompleto();
    const gas = e.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    const joao = e.dividas.find((x) => x.credorNome.startsWith('Sr. João'))!;
    const g = dadosParaPagarDireto(gas);
    expect(g.valor).toMatch(/420,00/);
    expect(g.boleto).not.toBeNull();
    expect(cnpjValido(g.boleto!.cnpj)).toBe(true); // CNPJ sintético, com dígitos válidos
    expect(g.pix).toMatchObject({ tipoChave: 'CNPJ', chave: g.boleto!.cnpj });
    expect(g.pix.copiaECola).toContain('EXEMPLO');
    expect(dadosParaPagarDireto(gas)).toEqual(g); // mesma dívida, mesmos dados
    const j = dadosParaPagarDireto(joao);
    expect(j.boleto).toBeNull();
    expect(j.pix.tipoChave).toBe('Celular');
    expect(j.pix.chave).toMatch(/^\(11\) 90000-\d{4}$/);
  });

  it('o PDF do boleto é um PDF inteiro, diz que é de exemplo e traz favorecido e valor', async () => {
    const e = await levantamentoCompleto();
    const d = dadosParaPagarDireto(e.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!);
    const bytes = montarBoletoPdf(d);
    const txt = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    expect(txt.startsWith('%PDF-1.4')).toBe(true);
    expect(txt.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(txt).toContain('BOLETO DE EXEMPLO');
    expect(txt).toContain('Gás Nova Chama'.replace('á', '\xe1'));
    expect(txt).toContain(d.valor.replace(/\s/g, ' '));
    // cada objeto começa onde a tabela de posições diz
    const xref = Number(/startxref\n(\d+)/.exec(txt)![1]);
    expect(txt.slice(xref, xref + 4)).toBe('xref');
    const posicoes = [...txt.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    posicoes.forEach((p, i) => expect(txt.slice(p, p + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(txt).not.toMatch(/[—–]/);
  });

  it('a ação mostra como pagar, só para quem está fora da Serasa, e não mexe no caso', async () => {
    const e = await levantamentoCompleto();
    const todas = await rodar(e, { tipo: 'como_pagar' });
    expect(todas.resposta).toContain('**Como pagar');
    expect(todas.resposta).toContain('Gás Nova Chama');
    expect(todas.resposta).not.toContain('Enel'); // parceiro: o pagamento passa pelo acordo
    expect(todas.resposta).toContain('Já paguei');
    expect(todas.resposta).not.toMatch(/[—–]/);
    expect(todas.estado.dividas).toEqual(e.dividas);
    const gas = e.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    const um = await rodar(e, { tipo: 'como_pagar', dividaId: gas.id });
    expect(um.resposta).toContain('**Como pagar Gás Nova Chama**');
    const enel = e.dividas.find((x) => x.credorNome === 'Enel')!;
    await expect(rodar(e, { tipo: 'como_pagar', dividaId: enel.id })).rejects.toThrow(/negocia pela Serasa/);
    await expect(rodar(e, { tipo: 'como_pagar', dividaId: 'nao-existe' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('depois de mandar as propostas há um botão para pagar e "Já paguei" dá baixa pelo extrato', async () => {
    const e = (await rodar(await levantamentoCompleto(), { tipo: 'fechar_levantamento' })).estado;
    const pl = (await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
    const env = await rodar(pl, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    expect(env.botoes?.map((b) => b.rotulo)).toContain('Pagar fora da Serasa');
    expect(env.botoes!.length).toBeLessThanOrEqual(3);
    const mostrar = await rodar(env.estado, env.botoes!.find((b) => b.rotulo === 'Pagar fora da Serasa')!.acao);
    expect(mostrar.resposta).toContain('Como pagar');
    const gas = mostrar.estado.dividas.find((x) => x.credorNome === 'Gás Nova Chama')!;
    const pago = await rodar(mostrar.estado, { tipo: 'simular_pagamento_direto', dividaId: gas.id });
    expect(pago.estado.dividas.some((x) => x.id === gas.id)).toBe(false);
    expect(pago.estado.baixasAutomaticas).toEqual([expect.objectContaining({ credor: 'Gás Nova Chama' })]);
  });

  it('pelo chat: "como pago o gás" mostra, "como pago a Enel" não vale', async () => {
    const e = await levantamentoCompleto();
    expect(resolverPedido(e, { intencao: 'como_pagar' })).toMatchObject({ ok: true, confirmar: false, acao: { tipo: 'como_pagar' } });
    expect(resolverPedido(e, { intencao: 'como_pagar', credor: 'Gás Nova Chama' })).toMatchObject({ ok: true, confirmar: false, acao: { tipo: 'como_pagar' } });
    expect(resolverPedido(e, { intencao: 'como_pagar', credor: 'Enel' })).toMatchObject({ ok: false });
  });
});

