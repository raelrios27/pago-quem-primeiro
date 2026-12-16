import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import type { EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM, PedidoLLM } from '../src/agent/llm';
import { SEM_MODELO } from '../src/agent/runtime';
import { reais } from '../src/core/money';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const deps: Deps = {
  fetch: async () => {
    throw new Error('sem rede nos testes');
  },
  extrato: () => extratoDonaMaria,
};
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
const redator = () => new LLMFalso(redatorBom);
const rodar = (estado: unknown, acao: unknown, llm: ClienteLLM = redator()) => executarAcao({ estado, acao }, { llm, deps });

// Dona Maria conectada, objetivo "evitar corte" (plano só por código) e cenário aprovado: Enel à vista e Banco em 4 parcelas, ambos aceitos.
async function comPropostas(): Promise<EstadoCaso> {
  const c = (await rodar({}, { tipo: 'conectar' }, SEM_MODELO)).estado;
  const o = (await rodar(c, { tipo: 'objetivo', objetivo: 'evitar_corte' }, SEM_MODELO)).estado;
  const enviado = (await rodar(o, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).estado;
  return (await rodar(enviado, { tipo: 'ver_respostas' })).estado; // a resposta dos credores só aparece quando a dona pergunta
}
const doBanco = (e: EstadoCaso) => e.negociacao!.propostas.find((p) => p.dividaId === 'banco')!;

describe('lado do credor (simulado): aceitar, contrapropor, recusar', () => {
  it('o ponto de partida: Enel e Banco aceitaram a proposta da Dona Maria', async () => {
    const e = await comPropostas();
    expect(e.negociacao!.propostas.map((p) => [p.credor, p.estado])).toEqual([['Enel', 'aceita'], ['Banco', 'aceita']]);
  });

  it('o credor contrapõe: a parcela é conta de código, a Dona Maria vê a contraproposta e o fechamento fica travado', async () => {
    const e = await comPropostas();
    const r = await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'contrapropor', entradaReais: 1000, parcelas: 6 }, SEM_MODELO);
    const p = doBanco(r.estado);
    expect(p.estado).toBe('contraproposta');
    expect(p.resposta.tipo).toBe('contrapoe');
    expect(p.resposta.contra).toMatchObject({ entrada: reais(1000), parcelas: 6 });
    const c = p.resposta.contra!;
    expect(c.entrada + c.parcelas * c.valorParcela).toBeGreaterThanOrEqual(reais(4000)); // nunca paga menos que a dívida
    expect(p.oferta.parcelas).toBe(4); // a proposta original da Dona Maria continua registrada
    expect(r.resposta).toContain('contrapôs');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.botoes?.map((b) => b.acao)).toEqual([
      { tipo: 'contraproposta', dividaId: 'banco', decisao: 'aceitar' },
      { tipo: 'contraproposta', dividaId: 'banco', decisao: 'recusar' },
    ]);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'responder_proposta' && x.origem === 'simulada')).toBe(true);
    await expect(rodar(r.estado, { tipo: 'fechar_acordos' }, SEM_MODELO)).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('a Dona Maria aceita a contraproposta: entra no acordo e cabe no limite', async () => {
    const e = await comPropostas();
    const c = (await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'contrapropor', entradaReais: 1000, parcelas: 6 }, SEM_MODELO)).estado;
    const r = await rodar(c, { tipo: 'contraproposta', dividaId: 'banco', decisao: 'aceitar' }, SEM_MODELO);
    expect(doBanco(r.estado)).toMatchObject({ estado: 'aceita', oferta: { entrada: reais(1000), parcelas: 6 } });
  });

  it('depois que a Dona Maria respondeu à contraproposta, o credor não muda a resposta; ela recomeça com uma nova proposta', async () => {
    const e = await comPropostas();
    const c = (await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'contrapropor', entradaReais: 1000, parcelas: 6 }, SEM_MODELO)).estado;
    const rec = (await rodar(c, { tipo: 'contraproposta', dividaId: 'banco', decisao: 'recusar' }, SEM_MODELO)).estado;
    await expect(rodar(rec, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'aceitar' }, SEM_MODELO)).rejects.toThrow('já respondeu');
    const nova = await rodar(rec, { tipo: 'nova_proposta', dividaId: 'banco', entradaReais: 1800, parcelas: 4 });
    expect(doBanco(nova.estado)).toMatchObject({ estado: 'aceita', oferta: { entrada: reais(1800), parcelas: 4 } });
    expect(doBanco(nova.estado).mensagem).toContain('Olá, Banco'); // carta nova, escrita para a nova oferta
    expect(nova.resposta).toContain('Nova proposta enviada (simulado)');
  });

  it('o credor recusa e depois muda de ideia e aceita: o estado acompanha', async () => {
    const e = await comPropostas();
    const rec = await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'recusar' }, SEM_MODELO);
    expect(doBanco(rec.estado)).toMatchObject({ estado: 'recusada' });
    expect(rec.resposta).toContain('nova proposta');
    const ace = await rodar(rec.estado, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'aceitar' }, SEM_MODELO);
    expect(doBanco(ace.estado)).toMatchObject({ estado: 'aceita', resposta: { tipo: 'aceita' } });
  });

  it('contraproposta igual à proposta, sem números ou de credor inexistente é barrada', async () => {
    const e = await comPropostas();
    await expect(rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'contrapropor', entradaReais: 1800, parcelas: 4 }, SEM_MODELO)).rejects.toThrow('igual à proposta');
    await expect(rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'contrapropor' }, SEM_MODELO)).rejects.toThrow('entrada');
    await expect(rodar(e, { tipo: 'credor_responde', dividaId: 'nao-existe', decisao: 'aceitar' }, SEM_MODELO)).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('sem negociação aberta o credor não tem o que responder', async () => {
    const c = (await rodar({}, { tipo: 'conectar' }, SEM_MODELO)).estado;
    await expect(rodar(c, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'aceitar' }, SEM_MODELO)).rejects.toThrow('Aprove um cenário');
  });
});

describe('nova proposta da Dona Maria', () => {
  it('uma oferta que estoura o limite do mês é barrada pelo guardião (G1), e nada muda', async () => {
    const e = await comPropostas();
    const rec = (await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'recusar' }, SEM_MODELO)).estado;
    // Enel aceita (R$ 1.200) + entrada de R$ 3.500 passa dos R$ 3.000
    await expect(rodar(rec, { tipo: 'nova_proposta', dividaId: 'banco', entradaReais: 3500, parcelas: 2 })).rejects.toThrow('limite do mês');
    expect(doBanco(rec).estado).toBe('recusada');
  });

  it('não recomeça uma proposta que já foi aceita', async () => {
    const e = await comPropostas();
    await expect(rodar(e, { tipo: 'nova_proposta', dividaId: 'banco', entradaReais: 1800, parcelas: 4 })).rejects.toThrow('já foi aceita');
  });

  it('a política do credor simulado ainda decide a nova oferta: parcelar a Enel é contraproposta ou recusa, nunca aceite', async () => {
    const e = await comPropostas();
    const rec = (await rodar(e, { tipo: 'credor_responde', dividaId: 'enel', decisao: 'recusar' }, SEM_MODELO)).estado;
    const r = await rodar(rec, { tipo: 'nova_proposta', dividaId: 'enel', entradaReais: 400, parcelas: 3 });
    expect(r.estado.negociacao!.propostas.find((p) => p.dividaId === 'enel')!.estado).not.toBe('aceita');
  });

  it('com os modelos fora do ar a nova proposta sai com a carta padrão do código', async () => {
    const e = await comPropostas();
    const rec = (await rodar(e, { tipo: 'credor_responde', dividaId: 'banco', decisao: 'recusar' }, SEM_MODELO)).estado;
    const r = await rodar(rec, { tipo: 'nova_proposta', dividaId: 'banco', entradaReais: 1800, parcelas: 4 }, SEM_MODELO);
    expect(doBanco(r.estado).mensagem.length).toBeGreaterThan(20);
    expect(doBanco(r.estado).estado).toBe('aceita');
  });
});
