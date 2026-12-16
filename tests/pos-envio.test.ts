import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import type { EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { PedidoLLM } from '../src/agent/llm';
import { SEM_MODELO } from '../src/agent/runtime';
import { resolverPedido } from '../src/agent/intencoes';
import { extratoDonaMaria } from '../src/fixtures/extrato';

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

async function enviado(): Promise<{ estado: EstadoCaso; resposta: string; botoes: { rotulo: string; acao: { tipo: string } }[] }> {
  const c = (await semModelo({}, { tipo: 'conectar' })).estado;
  const o = (await semModelo(c, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
  const r = await rodar(o, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
  return { estado: r.estado, resposta: r.resposta, botoes: (r.botoes ?? []) as never };
}

describe('depois de mandar as propostas: a resposta chega depois e a dona vai buscar', () => {
  it('a última fala confirma o envio, diz quem não recebeu nada e que as respostas vêm depois, com no máximo 3 passos', async () => {
    const r = await enviado();
    expect(r.resposta).toContain('(simulado)');
    expect(r.resposta).toContain('Enel');
    expect(r.resposta).toContain('respondem depois');
    expect(r.resposta).not.toMatch(/aceit|recus|contrap/i);
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.botoes.map((b) => b.rotulo)).toEqual(['Ver se alguém respondeu', 'Ver acordos', 'O que está comprometido?']);
    expect(r.botoes.length).toBeLessThanOrEqual(3);
  });

  it('quem está fora da Serasa aparece como "sem proposta, você paga direto" e fica guardado no estado', async () => {
    const r = await enviado();
    const neg = r.estado.negociacao!;
    const donaMaria = neg.propostas.map((p) => p.credor);
    expect(donaMaria).not.toContain('Sr. João (mercadinho)');
    if (neg.diretos.length > 0) {
      expect(r.resposta).toContain('Sem proposta (fora da Serasa)');
      expect(r.resposta).toContain('não mandei nada');
      expect(neg.diretos.every((d) => !donaMaria.includes(d.credor))).toBe(true);
    } else {
      expect(r.resposta).not.toContain('Sem proposta');
    }
  });

  it('antes de ver as respostas: não dá para decidir contraproposta nem fechar acordos', async () => {
    const r = await enviado();
    expect(r.estado.negociacao!.propostas.every((p) => p.respondida === false)).toBe(true);
    await expect(rodar(r.estado, { tipo: 'fechar_acordos' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(r.estado, { tipo: 'contraproposta', dividaId: r.estado.negociacao!.propostas[0]!.dividaId, decisao: 'aceitar' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('ver_respostas mostra as respostas agrupadas, marca todas como vistas e troca os passos para fechar e pagar', async () => {
    const r = await enviado();
    const v = await rodar(r.estado, { tipo: 'ver_respostas' });
    expect(v.estado.negociacao!.propostas.every((p) => p.respondida)).toBe(true);
    expect(v.resposta).toContain('**Aceitaram**');
    expect(v.resposta).toContain('**Próximo passo**');
    expect(v.resposta).not.toMatch(/[—–]/);
    expect(v.botoes?.map((b) => b.rotulo)[0]).toBe('Fechar os acordos e pagar');
    expect(v.botoes!.length).toBeLessThanOrEqual(3);
    // perguntar de novo não estraga nada
    const de_novo = await rodar(v.estado, { tipo: 'ver_respostas' });
    expect(de_novo.resposta).toContain('Estas são as respostas que já chegaram');
    // e agora dá para fechar
    const f = await rodar(v.estado, { tipo: 'fechar_acordos' });
    expect(f.estado.acordos.length).toBeGreaterThan(0);
  });

  it('o que está comprometido soma propostas e valores reservados e compara com o limite, sem revelar resposta antes da hora', async () => {
    const r = await enviado();
    const c = await rodar(r.estado, { tipo: 'ver_comprometido' });
    expect(c.resposta).toContain('**Comprometido (limite de R$');
    expect(c.resposta).toContain('aguardando resposta');
    expect(c.resposta).toMatch(/Pior mês: R\$/);
    expect(c.resposta).toContain('Só vira acordo quando o credor aceita');
    expect(c.resposta).not.toMatch(/[—–]/);
    expect(c.estado.negociacao!.propostas.every((p) => p.respondida === false)).toBe(true); // perguntar o que está comprometido não mostra respostas
    expect(c.botoes!.length).toBeLessThanOrEqual(3);
  });

  it('sem proposta enviada, nada para ver nem para somar', async () => {
    const c = (await semModelo({}, { tipo: 'conectar' })).estado;
    await expect(rodar(c, { tipo: 'ver_respostas' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(c, { tipo: 'ver_comprometido' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('não há mais "Mudar uma proposta": o botão e a ação saíram', async () => {
    const r = await enviado();
    expect(r.botoes.map((b) => b.rotulo)).not.toContain('Mudar uma proposta');
    await expect(rodar(r.estado, { tipo: 'abrir_propostas' })).rejects.toBeInstanceOf(Error);
  });

  it('pelo chat: "alguém respondeu?" e "o que está comprometido?" viram as mesmas ações, sem pedir confirmação', async () => {
    const r = await enviado();
    const a = resolverPedido(r.estado, { intencao: 'ver_respostas' });
    const b = resolverPedido(r.estado, { intencao: 'ver_comprometido' });
    expect(a).toMatchObject({ ok: true, confirmar: false, acao: { tipo: 'ver_respostas' } });
    expect(b).toMatchObject({ ok: true, confirmar: false, acao: { tipo: 'ver_comprometido' } });
  });
});
