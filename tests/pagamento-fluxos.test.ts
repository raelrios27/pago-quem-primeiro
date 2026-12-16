import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import type { EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM, PedidoLLM } from '../src/agent/llm';
import { SEM_MODELO } from '../src/agent/runtime';
import { reais } from '../src/core/money';
import { dividirPagamento, TAXA_DA_PLATAFORMA } from '../src/core/taxa';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const deps: Deps = {
  fetch: async () => {
    throw new Error('sem rede nos testes');
  },
  extrato: () => extratoDonaMaria,
};
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;
const redator = () =>
  new LLMFalso((p) => {
    const ent = JSON.parse(texto(p)) as { dividaId: string; credor: string }[];
    return JSON.stringify({ cartas: ent.map((e) => ({ dividaId: e.dividaId, proposta: `Olá, ${e.credor}. Segue a proposta.`, respostaDoCredor: 'Aceito.' })) });
  });
const rodar = (estado: unknown, acao: unknown, llm: ClienteLLM = SEM_MODELO) => executarAcao({ estado, acao }, { llm, deps, agora: () => new Date('2026-12-15T15:00:00.000Z') });

// Conectada, objetivo, aprovado e acordos fechados: Enel (à vista) e Banco (entrada + 4 parcelas) aguardando pagamento.
async function comAcordos(): Promise<EstadoCaso> {
  const c = (await rodar({}, { tipo: 'conectar' })).estado;
  const o = (await rodar(c, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
  const a = (await rodar(o, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, redator())).estado;
  const vistas = (await rodar(a, { tipo: 'ver_respostas' })).estado;
  return (await rodar(vistas, { tipo: 'fechar_acordos' })).estado;
}

describe('a taxa da plataforma', () => {
  it('taxa e líquido do credor somam sempre o valor pago, em centavos inteiros', () => {
    for (const v of [1, 3, 99, 100, 12345, 755_05, 120_000, 482_020]) {
      const d = dividirPagamento(v);
      expect(d.taxa + d.liquidoCredor).toBe(v);
      expect(Number.isInteger(d.taxa)).toBe(true);
      expect(d.taxa).toBe(Math.round(v * TAXA_DA_PLATAFORMA));
    }
    expect(dividirPagamento(reais(1200))).toEqual({ taxa: reais(120), liquidoCredor: reais(1080) });
  });
});

describe('pagar pela conta digital Serasa (fluxo 1)', () => {
  it('divide na hora: líquido ao credor, taxa à plataforma, baixa registrada; é o padrão quando o meio não é dito', async () => {
    const e = await comAcordos();
    const r = await rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago' });
    expect(r.estado.movimentos).toHaveLength(1);
    expect(r.estado.movimentos[0]).toMatchObject({ credor: 'Enel', meio: 'conta_serasa', status: 'concluido', valor: reais(1200), taxa: reais(120), liquidoCredor: reais(1080), comprovante: null, item: 'entrada', quando: '2026-12-15T15:00:00.000Z' });
    expect(r.estado.acordos.find((a) => a.dividaId === 'enel')!.situacao).toBe('quitado');
    const t = r.resposta.replace(/ /g, ' ');
    expect(t).toContain('R$ 1.080,00');
    expect(t).toContain('no dia seguinte');
    expect(t).toContain('hipótese de demonstração');
    expect(t).not.toMatch(/[—–]/);
  });

  it('o Guardião (G12) continua barrando o boleto adulterado, e nada é registrado', async () => {
    const e = await comAcordos();
    await expect(rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'conta_serasa', adulterado: true })).rejects.toThrow('G12');
    expect(e.movimentos).toHaveLength(0);
  });
});

describe('pagar por fora (fluxo 2): confirmação dos dois lados', () => {
  it('sem comprovante não registra', async () => {
    const e = await comAcordos();
    await expect(rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'por_fora' })).rejects.toThrow('comprovante');
  });

  it('o pagamento fica aguardando o credor, com a mesma taxa; o teste de boleto adulterado não vale aqui', async () => {
    const e = await comAcordos();
    await expect(rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'por_fora', comprovante: 'Pix de exemplo', adulterado: true })).rejects.toBeInstanceOf(AcaoRecusada);
    const r = await rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'por_fora', comprovante: 'Pix de exemplo' });
    expect(r.estado.movimentos[0]).toMatchObject({ meio: 'por_fora', status: 'aguardando_credor', taxa: reais(120), liquidoCredor: reais(1080), comprovante: 'Pix de exemplo' });
    expect(r.resposta).toContain('Só vale quando');
  });

  it('o credor confirma: o pagamento conclui e a taxa fica a repassar à Serasa; não confirma duas vezes', async () => {
    const e = await comAcordos();
    const p = (await rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'por_fora', comprovante: 'Pix de exemplo' })).estado;
    const id = p.movimentos[0]!.id;
    const r = await rodar(p, { tipo: 'credor_confirma', movimentoId: id, recebeu: true });
    expect(r.estado.movimentos[0]!.status).toBe('concluido');
    expect(r.resposta.replace(/ /g, ' ')).toContain('R$ 120,00');
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'confirmar_recebimento')).toBe(true);
    await expect(rodar(r.estado, { tipo: 'credor_confirma', movimentoId: id, recebeu: true })).rejects.toThrow('já respondeu');
  });

  it('o credor diz que não recebeu: vira divergência e o Guardião alerta', async () => {
    const e = await comAcordos();
    const p = (await rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'por_fora', comprovante: 'Pix de exemplo' })).estado;
    const r = await rodar(p, { tipo: 'credor_confirma', movimentoId: p.movimentos[0]!.id, recebeu: false });
    expect(r.estado.movimentos[0]!.status).toBe('contestado');
    expect(r.resposta).toContain('Divergência');
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'confirmacao_dupla')).toBe(true);
  });

  it('pagamento feito pela conta Serasa não precisa de confirmação do credor, e movimento que não existe é barrado', async () => {
    const e = await comAcordos();
    const p = (await rodar(e, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago' })).estado;
    await expect(rodar(p, { tipo: 'credor_confirma', movimentoId: p.movimentos[0]!.id, recebeu: true })).rejects.toThrow('conta Serasa');
    await expect(rodar(p, { tipo: 'credor_confirma', movimentoId: 'mov-99', recebeu: true })).rejects.toThrow('Não achei');
  });
});

describe('credor fora da rede (combinado de palavra)', () => {
  it('não passa pela conta Serasa, não gera movimento nem taxa: continua como antes', async () => {
    const e = await comAcordos();
    // simula um acordo informal aguardando pagamento
    const informal = structuredClone(e);
    const a = informal.acordos.find((x) => x.dividaId === 'enel')!;
    a.caminho = 'informal';
    a.instrumento = null;
    await expect(rodar(informal, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago', meio: 'conta_serasa' })).rejects.toThrow('não está na rede');
    const r = await rodar(informal, { tipo: 'pagamento', dividaId: 'enel', resultado: 'pago' });
    expect(r.estado.movimentos).toHaveLength(0);
    expect(r.resposta).toContain('o app não consegue conferir');
  });
});

describe('não pagar', () => {
  it('não gera movimento nenhum', async () => {
    const e = await comAcordos();
    const r = await rodar(e, { tipo: 'pagamento', dividaId: 'banco', resultado: 'nao_pago' });
    expect(r.estado.movimentos).toHaveLength(0);
  });
});
