import { describe, expect, it } from 'vitest';
import { LimitePorIp } from '../src/agent/limite';
import { TodosFalharam } from '../src/agent/compat';
import { LLMFalso } from '../src/agent/fake';
import { sse, streamDoTurno } from '../src/agent/servidor';
import type { ClienteLLM } from '../src/agent/llm';

async function ler(stream: ReadableStream<Uint8Array>): Promise<Array<Record<string, any>>> {
  const texto = await new Response(stream).text();
  return texto
    .split('\n\n')
    .filter(Boolean)
    .map((b) => JSON.parse(b.replace(/^data: /, '')));
}

const deps = { fetch: (async () => new Response('{}')) as unknown as typeof fetch, extrato: () => [] };

describe('streamDoTurno', () => {
  it('manda os eventos do Maestro e fecha com o resultado', async () => {
    const llm = new LLMFalso(() => ({ texto: 'Olá, Maria. Me conte quais contas estão atrasadas.', provedor: 'gemini', modelo: 'g' }));
    const ev = await ler(streamDoTurno({ estado: {}, mensagem: 'Oi' }, { llm, deps }));
    expect(ev[0]).toMatchObject({ tipo: 'agent_start', agente: 'maestro' });
    expect(ev.some((e) => e.tipo === 'llm' && e.provedor === 'gemini')).toBe(true);
    const ultimo = ev.at(-1)!;
    expect(ultimo).toMatchObject({ tipo: 'resultado', modoSeguro: false, resposta: 'Olá, Maria. Me conte quais contas estão atrasadas.' });
    expect(ev.at(-2)).toMatchObject({ tipo: 'done' });
    expect(ultimo.estado.historico).toHaveLength(2);
  });

  it('modelos fora do ar viram um evento de erro com os motivos, sem derrubar o fluxo', async () => {
    const llm: ClienteLLM = {
      async gerar() {
        throw new TodosFalharam([{ provedor: 'gemini', modelo: 'g', motivo: 'limite de uso (429)' }]);
      },
    };
    const ev = await ler(streamDoTurno({ estado: {}, mensagem: 'Oi' }, { llm, deps }));
    expect(ev.at(-1)).toMatchObject({ tipo: 'erro', codigo: 'modelos_fora_do_ar', detalhe: ['gemini/g: limite de uso (429)'] });
  });

  it('estado malformado vira erro de estado inválido, e erro inesperado não vaza o texto interno', async () => {
    const llm = new LLMFalso(() => 'x');
    const ev1 = await ler(streamDoTurno({ estado: { dividas: 'lixo' }, mensagem: 'Oi' }, { llm, deps }));
    expect(ev1.at(-1)).toMatchObject({ tipo: 'erro', codigo: 'estado_invalido' });

    const quebrado: ClienteLLM = {
      async gerar() {
        throw new Error('segredo interno do servidor');
      },
    };
    const ev2 = await ler(streamDoTurno({ estado: {}, mensagem: 'Oi' }, { llm: quebrado, deps }));
    expect(ev2.at(-1)).toMatchObject({ tipo: 'erro', codigo: 'erro_interno' });
    expect(JSON.stringify(ev2)).not.toContain('segredo interno');
  });

  it('formato SSE', () => {
    expect(sse({ a: 1 })).toBe('data: {"a":1}\n\n');
  });
});

describe('LimitePorIp', () => {
  it('barra depois do máximo na janela, conta por IP e libera quando a janela passa', () => {
    let t = 0;
    const l = new LimitePorIp(2, 60_000, () => t);
    expect(l.tentar('a').ok).toBe(true);
    expect(l.tentar('a').ok).toBe(true);
    const barrado = l.tentar('a');
    expect(barrado).toEqual({ ok: false, esperaS: 60 });
    expect(l.tentar('b').ok).toBe(true);
    t = 61_000;
    expect(l.tentar('a').ok).toBe(true);
  });
});
