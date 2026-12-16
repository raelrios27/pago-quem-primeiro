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
import { parcelaPrice } from '../src/core/interest';
import { formatarBRL, reais } from '../src/core/money';
import { caixaDaOnda, conferirOferta, decidirCredor } from '../src/core/negociacao';
import { DividaSchema } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const semRede: Deps['fetch'] = async () => {
  throw new Error('sem rede nos testes');
};
const deps: Deps = { fetch: semRede, extrato: () => extratoDonaMaria };
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;

// Redator de mentira: escreve uma carta por dívida com os números que recebeu.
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

// Caso da Dona Maria, com o plano montado só por código (sem modelo).
async function casoComPlano(ajuste?: (e: EstadoCaso) => void): Promise<EstadoCaso> {
  const estado = EstadoCasoSchema.parse({
    dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })),
    caixa: donaMaria.caixa,
  });
  const ctx: CtxAgente = { llm: new LLMFalso(() => ''), deps, trilha: new Trilha(), prov: new Proveniencia() };
  estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
  ajuste?.(estado);
  return estado;
}

const rodar = (estado: EstadoCaso, acao: unknown, llm = new LLMFalso(redatorBom)) => executarAcao({ estado, acao }, { llm, deps });

describe('credor simulado e conferência de oferta', () => {
  const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
  it('banco aceita 4 parcelas com 45% de entrada e contrapõe 6 parcelas com juros (nunca mais barato que a oferta do dono)', () => {
    const ok = { entrada: reais(1800), parcelas: 4, valorParcela: parcelaPrice(reais(2200), 0.14, 4) };
    expect(decidirCredor(banco, ok, 0.14)).toEqual({ tipo: 'aceita' });
    const seis = { entrada: reais(1800), parcelas: 6, valorParcela: parcelaPrice(reais(2200), 0.14, 6) };
    const d = decidirCredor(banco, seis, 0.14);
    expect(d.tipo).toBe('contrapoe');
    if (d.tipo === 'contrapoe') {
      expect(d.contra).toMatchObject({ entrada: reais(1800), parcelas: 4 });
      expect(d.contra.valorParcela).toBe(75505);
    }
  });
  it('oferta com desconto presumido, entrada acima da dívida ou à vista incompleto é barrada', () => {
    expect(conferirOferta(banco, { entrada: reais(1000), parcelas: 2, valorParcela: reais(500) })).toMatch(/desconto/);
    expect(conferirOferta(banco, { entrada: reais(5000), parcelas: 0, valorParcela: 0 })).toMatch(/entrada/);
    expect(conferirOferta(banco, { entrada: reais(3000), parcelas: 0, valorParcela: 0 })).toMatch(/à vista/);
    expect(conferirOferta(banco, { entrada: reais(1800), parcelas: 4, valorParcela: 75505 })).toBeNull();
  });
  it('credor recusa oferta muito abaixo do mínimo, em código', () => {
    const joao = donaMaria.dividas.find((d) => d.id === 'joao')!;
    expect(decidirCredor(joao, { entrada: reais(100), parcelas: 0, valorParcela: 0 }, 0).tipo).toBe('recusa');
  });
  it('parcelas de acordos antigos entram como parcelas em curso, e só enquanto durarem', () => {
    const ac = [{ onda: 1, parcelas: 4, valorParcela: 75505 }];
    expect(caixaDaOnda(donaMaria.caixa, ac, 1).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso);
    expect(caixaDaOnda(donaMaria.caixa, ac, 2).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso + 75505);
    expect(caixaDaOnda(donaMaria.caixa, ac, 5).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso + 75505);
    expect(caixaDaOnda(donaMaria.caixa, ac, 6).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso);
  });
});

// Fecha os acordos aceitos, simula o pagamento de cada entrada e avança o mês (o caminho da tela).
async function fecharPagarEAvancar(estado: EstadoCaso) {
  let e = (await rodar(estado, { tipo: 'fechar_acordos' })).estado;
  for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
  return rodar(e, { tipo: 'avancar_mes' });
}

// A resposta do credor chega depois do envio: quem quer decidir ou fechar precisa antes perguntar se alguém respondeu.
const enviarEVer = async (e: EstadoCaso, cenario: 'prazo_primeiro' | 'menor_custo' | 'menos_credores' = 'prazo_primeiro') => rodar((await rodar(e, { tipo: 'aprovar', cenario })).estado, { tipo: 'ver_respostas' });

describe('fluxo de ações (aprovar, contraproposta, fechar acordos, avançar o mês)', () => {
  it('aprovar o recomendado: Enel e banco aceitam, o Sr. João não recebe proposta (espera), textos do Redator passam', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const neg = r.estado.negociacao!;
    expect(neg.propostas.map((p) => [p.credor, p.estado])).toEqual([['Enel', 'aceita'], ['Banco', 'aceita']]);
    expect(neg.propostas[0].mensagem).toContain('Olá, Enel');
    expect(r.eventos.some((x) => x.tipo === 'agent_start' && x.agente === 'redator')).toBe(true);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'conferir_limite')).toBe(true);
    expect(r.eventos.filter((x) => x.tipo === 'tool_result' && x.ferramenta === 'enviar_proposta' && x.origem === 'simulada')).toHaveLength(2);
    expect(r.resposta).toContain('Mandei as propostas (simulado)');
    expect(r.resposta).toContain('respondem depois');
    expect(r.resposta).not.toMatch(/aceit|recus|contrap/i); // a resposta dos credores ainda não aparece
    expect(neg.propostas.every((p) => p.respondida === false)).toBe(true);
    // Há credor fora da Serasa (o Sr. João), e mesmo assim não há botão de pagar fora da Serasa em passo nenhum (decisão do dono, 16/12 13:44).
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Ver se alguém respondeu', 'Ver acordos', 'O que está comprometido?']);
    // fechar ou decidir antes de ver as respostas não pode
    await expect(rodar(r.estado, { tipo: 'fechar_acordos' })).rejects.toThrow(/respostas dos credores/);
    const v = await rodar(r.estado, { tipo: 'ver_respostas' });
    expect(v.estado.negociacao!.propostas.every((p) => p.respondida)).toBe(true);
    expect(v.resposta).toContain('**Aceitaram** (2)');
    expect(v.botoes?.[0]?.rotulo).toBe('Fechar os acordos e pagar');
  });

  it('contraproposta do banco: o dono aceita, cabe no limite, fecha a onda e o plano do mês seguinte já desconta a parcela', async () => {
    const e = await casoComPlano((x) => {
      const banco = x.plano!.cenarios[0].entram.find((o) => o.credor === 'Banco')!;
      banco.parcelas = 6;
      banco.valorParcela = parcelaPrice(reais(2200), 0.14, 6);
    });
    const r1 = await enviarEVer(e);
    const banco = r1.estado.negociacao!.propostas.find((p) => p.credor === 'Banco')!;
    expect(banco.estado).toBe('contraproposta');
    expect(banco.resposta.contra).toMatchObject({ entrada: reais(1800), parcelas: 4, valorParcela: 75505 });
    expect(banco.resposta.texto).toContain('R$ 1800');

    // fechar com contraproposta pendente não pode
    await expect(rodar(r1.estado, { tipo: 'fechar_acordos' })).rejects.toBeInstanceOf(AcaoRecusada);

    const r2 = await rodar(r1.estado, { tipo: 'contraproposta', dividaId: banco.dividaId, decisao: 'aceitar' });
    expect(r2.estado.negociacao!.propostas.find((p) => p.credor === 'Banco')).toMatchObject({ estado: 'aceita', oferta: { parcelas: 4, valorParcela: 75505 } });

    const r3 = await fecharPagarEAvancar(r2.estado);
    expect(r3.estado.onda).toBe(2);
    expect(r3.estado.acordos.map((a) => a.credor)).toEqual(['Enel', 'Banco']);
    expect(r3.estado.dividas.map((d) => d.id)).toEqual(['joao']);
    expect(r3.estado.negociacao).toBeNull();
    // mês 2: o processo recomeça (sem plano pronto), com o caixa do mês já descontando a parcela do acordo: 9.000 - 4.500 - (750 + 755,05) = 2.994,95; limite = 80% = 2.395,96
    const sp = (t: string) => t.replace(/\u00a0/g, ' ');
    expect(r3.plano).toBeNull();
    expect(sp(r3.resposta)).toContain('Mês 2: recomecei com os números atualizados');
    expect(sp(r3.resposta)).toContain(`Caixa livre do mês: ${sp(formatarBRL(reais(9000) - reais(4500) - reais(750) - 75505))}`);
    expect(r3.botoes?.map((b) => b.rotulo)).toContain('Não preciso, pode continuar');
    expect(r3.eventos.some((x) => x.tipo === 'agent_start' && x.agente === 'estrategista')).toBe(false); // recomeçar não chama o modelo
    // seguindo como no começo: fecha o levantamento, escolhe o objetivo e o plano sai com o caixa do mês 2
    const fl = await rodar(r3.estado, { tipo: 'fechar_levantamento' });
    // "Por onde começamos?" é a pergunta de um bloco recolhido: tudo o que a explica vem depois dela, na mesma fala
    const linhasFl = fl.resposta.split('\n');
    const abre = linhasFl.indexOf('?? Por onde começamos?');
    expect(abre).toBeGreaterThan(-1);
    expect(linhasFl.slice(0, abre).join('\n')).not.toContain('pesa mais');
    expect(linhasFl.slice(abre + 1).join('\n')).toContain('pesa mais para decidir quem recebe primeiro');
    expect(linhasFl.slice(abre + 1).join('\n')).toContain('Data crítica');
    const o2 = await rodar(fl.estado, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    expect(o2.plano!.caixaLivre).toBe(reais(9000) - reais(4500) - reais(750) - 75505);
    expect(o2.plano!.limite).toBe(239596);
    expect(o2.plano!.cenarios.find((c) => c.id === o2.plano!.recomendado)!.entram.map((o) => o.credor)).toEqual(['Mercadinho do Sr. João']);
  });

  it('recusar a contraproposta deixa a dívida em aberto para a próxima onda', async () => {
    const e = await casoComPlano((x) => {
      const banco = x.plano!.cenarios[0].entram.find((o) => o.credor === 'Banco')!;
      banco.parcelas = 6;
      banco.valorParcela = parcelaPrice(reais(2200), 0.14, 6);
    });
    const r1 = await enviarEVer(e);
    const r2 = await rodar(r1.estado, { tipo: 'contraproposta', dividaId: 'banco', decisao: 'recusar' });
    const r3 = await rodar(r2.estado, { tipo: 'fechar_acordos' });
    expect(r3.estado.dividas.map((d) => d.id).sort()).toEqual(['banco', 'joao']);
    expect(r3.estado.acordos.map((a) => a.credor)).toEqual(['Enel']);
    expect(r3.estado.onda).toBe(1); // fechar não avança o mês
    // o Sr. João segue fora da Serasa, mas o passo não oferece "Pagar fora da Serasa" nem manda tocar nele
    expect(r3.botoes?.map((b) => b.rotulo) ?? []).not.toContain('Pagar fora da Serasa');
    expect(r3.resposta).not.toContain('Pagar fora da Serasa');
  });

  it('G1: plano adulterado que estoura o limite é barrado e nada é enviado', async () => {
    const e = await casoComPlano((x) => {
      x.plano!.cenarios[0].entram[1].entrada += reais(500); // banco com 500 a mais de entrada: 3.500 no mês 0
    });
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).rejects.toThrow(/passa do limite/);
  });

  it('oferta adulterada com desconto é barrada', async () => {
    const e = await casoComPlano((x) => {
      x.plano!.cenarios[0].entram[1].valorParcela = 100; // total abaixo da dívida
    });
    const llm = new LLMFalso(redatorBom);
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm)).rejects.toBeInstanceOf(AcaoRecusada);
    expect(llm.pedidos).toHaveLength(0); // nem chegou ao modelo
  });

  it('regras de estado: sem plano não aprova; com negociação aberta não aprova de novo; ação desconhecida é rejeitada', async () => {
    const semPlano = await casoComPlano((x) => {
      x.plano = null;
    });
    await expect(rodar(semPlano, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).rejects.toBeInstanceOf(AcaoRecusada);
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    await expect(rodar(r.estado, { tipo: 'aprovar', cenario: 'menor_custo' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'apagar_tudo' })).rejects.toThrow();
  });

  it('voltar ao plano cancela a negociação sem mexer em dívidas nem acordos', async () => {
    const e = await casoComPlano();
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const r2 = await rodar(r1.estado, { tipo: 'voltar_ao_plano' });
    expect(r2.estado.negociacao).toBeNull();
    expect(r2.estado.dividas).toHaveLength(3);
    expect(r2.estado.acordos).toHaveLength(0);
    expect(r2.estado.plano).not.toBeNull();
  });

  it('Guardião no Redator: número inventado é barrado e entra o texto fixo com os números do código', async () => {
    const e = await casoComPlano();
    const llm = new LLMFalso((p) => {
      const ent = JSON.parse(texto(p)) as { dividaId: string }[];
      return JSON.stringify({ cartas: ent.map((x) => ({ dividaId: x.dividaId, proposta: 'Pago R$ 9.999,00 hoje.', respostaDoCredor: 'Aceito.' })) });
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    const p = r.estado.negociacao!.propostas[0];
    expect(p.mensagem).not.toContain('9.999');
    expect(p.mensagem).toMatch(/R\$\s1\.200,00/);
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'G3/G4' && x.acao === 'bloqueou')).toBe(true);
  });

  it('modelo fora do ar: o Redator cai no texto fixo e o fluxo continua', async () => {
    const e = await casoComPlano();
    const llm = new LLMFalso(() => {
      throw new Error('429');
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    expect(r.estado.negociacao!.propostas).toHaveLength(2);
    expect(r.estado.negociacao!.propostas[0].mensagem).toContain('Gostaria de regularizar');
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'redator')).toBe(true);
  });

  it('o credor escreve no idioma da dívida (texto fixo em inglês)', async () => {
    const e = await casoComPlano((x) => {
      x.dividas.find((d) => d.id === 'enel')!.idiomaCredor = 'en';
    });
    const llm = new LLMFalso(() => {
      throw new Error('429');
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    expect(r.estado.negociacao!.propostas[0].mensagem).toContain('I would like to settle');
    expect(r.estado.negociacao!.propostas[0].oferta.oferta).toContain('paid in full');
  });
});

describe('ajuste de cada proposta pelo dono', () => {
  it('ofertaAjustada: parcela é conta de código, com os juros da dívida; entrada que cobre tudo vira à vista; nunca fica abaixo da dívida', async () => {
    const { ofertaAjustada } = await import('../src/core/ajuste');
    const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
    const o = ofertaAjustada(banco, { entrada: reais(1800), parcelas: 4 });
    expect(o).toEqual({ entrada: reais(1800), parcelas: 4, valorParcela: parcelaPrice(reais(2200), 0.14, 4) });
    expect(ofertaAjustada(banco, { entrada: banco.principal, parcelas: 3 })).toEqual({ entrada: banco.principal, parcelas: 0, valorParcela: 0 });
    expect(ofertaAjustada(banco, { entrada: 0, parcelas: 0 })).toEqual({ entrada: banco.principal, parcelas: 0, valorParcela: 0 });
    const sem = { ...banco, taxaMes: null };
    const o2 = ofertaAjustada(sem, { entrada: 0, parcelas: 3 });
    expect(o2.entrada + o2.parcelas * o2.valorParcela).toBeGreaterThanOrEqual(banco.principal);
  });

  it('faixa mostrada ao dono: só "aceite provável" ou "será analisada", sem número do piso', async () => {
    const { faixaDaOferta, ofertaAjustada } = await import('../src/core/ajuste');
    const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
    expect(faixaDaOferta(banco, ofertaAjustada(banco, { entrada: reais(1800), parcelas: 4 }))).toBe('aceite_provavel');
    expect(faixaDaOferta(banco, ofertaAjustada(banco, { entrada: reais(400), parcelas: 12 }))).toBe('sera_analisada');
  });

  it('conferir_ajuste: mostra oferta, total e faixa, não envia nada e não muda o estado', async () => {
    const e = await casoComPlano();
    const antes = JSON.stringify(e);
    const r = await rodar(e, { tipo: 'conferir_ajuste', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 1800, parcelas: 4 }] });
    expect(r.resposta).toMatch(/nada foi enviado/);
    expect(r.resposta).toMatch(/aceite provável/);
    expect(r.resposta).not.toMatch(/piso|mínimo do credor/i);
    expect(r.estado.negociacao).toBeNull();
    expect(JSON.stringify(e)).toBe(antes);
  });

  it('conferir_ajuste avisa quando não cabe no limite do mês (G1) e não lança erro', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'conferir_ajuste', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 3900, parcelas: 1 }] });
    expect(r.resposta).toMatch(/Não cabe: o pior mês usa/);
  });

  it('aprovar com ajuste: a proposta enviada usa a entrada e as parcelas do dono, e a trilha registra o ajuste', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 1800, parcelas: 4 }] });
    const banco = r.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(banco.oferta.entrada).toBe(reais(1800));
    expect(banco.oferta.parcelas).toBe(4);
    expect(banco.oferta.valorParcela).toBe(parcelaPrice(reais(2200), 0.14, 4));
    expect(banco.estado).toBe('aceita');
    expect(r.eventos.some((ev) => ev.tipo === 'tool_result' && ev.ferramenta === 'ajustar_proposta')).toBe(true);
  });

  it('aprovar com ajuste que estoura o limite é barrado pelo Guardião (G1) e nada é enviado', async () => {
    const e = await casoComPlano();
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 3900, parcelas: 1 }] })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('ajuste inválido: entrada acima da dívida e parcelas fora de 0 a 24 são recusados; ajuste de dívida que não está no cenário é ignorado', async () => {
    const e = await casoComPlano();
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 9000, parcelas: 2 }] })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'banco', entradaReais: 100, parcelas: 25 }] })).rejects.toThrow();
    const r = await rodar(e, { tipo: 'conferir_ajuste', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'nao-existe', entradaReais: 1, parcelas: 1 }] });
    expect(r.estado.negociacao).toBeNull();
  });

  it('parcelas encadeadas: a proposta que a dona fixa na primeira dívida muda o que o servidor monta para a seguinte', async () => {
    const e = await casoComPlano();
    const plano = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const bancoSem = plano.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    // a dona parcela a Enel em vez de pagar à vista: sobra mais do limite para o Banco, que é refeito pelo código
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro', ajustes: [{ dividaId: 'enel', entradaReais: 300, parcelas: 3 }] });
    const enel = r.estado.negociacao!.propostas.find((p) => p.dividaId === 'enel')!;
    const banco = r.estado.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;
    expect(enel.oferta.entrada).toBe(reais(300));
    expect(enel.oferta.parcelas).toBe(3);
    expect(banco.oferta.entrada).not.toBe(bancoSem.oferta.entrada);
    expect(banco.oferta.entrada).toBeGreaterThan(bancoSem.oferta.entrada);
    // o servidor refez a conta sozinho, e o que sobrou do limite foi para o Banco: tudo o que sobrou do limite (R$ 3.000 menos os R$ 300 da Enel)
    expect(banco.oferta.entrada).toBe(reais(2700));
  });

  it('aprovar sem ajustes continua igual ao fluxo de antes', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    expect(r.estado.negociacao!.propostas.length).toBeGreaterThan(0);
    expect(r.eventos.some((ev) => ev.tipo === 'tool_result' && ev.ferramenta === 'ajustar_proposta')).toBe(false);
  });
});
