import { describe, expect, it } from 'vitest';
import { sondar } from '../src/agent/saude';
import type { Provedor } from '../src/agent/compat';

const prov = (nome: string): Provedor => ({ nome, baseUrl: `https://${nome}.test/v1`, chave: 'SEGREDO', modelos: { principal: `${nome}-g`, rapido: `${nome}-p` } });
const json = (message: Record<string, unknown>) => new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });

describe('sondar', () => {
  it('testa cada provedor e papel e distingue quem usou a ferramenta de quem só respondeu texto', async () => {
    const f = (async (url: string, init: RequestInit) => {
      const corpo = JSON.parse(String(init.body));
      if (url.startsWith('https://a.test')) return json({ tool_calls: [{ id: '1', function: { name: 'eco', arguments: '{"texto":"ok"}' } }] });
      if (corpo.model === 'b-g') return json({ content: 'ok' });
      return new Response('{}', { status: 429 });
    }) as unknown as typeof fetch;

    const r = await sondar([prov('a'), prov('b')], { fetch: f });
    expect(r).toHaveLength(4);
    expect(r.filter((s) => s.provedor === 'a').every((s) => s.ok && s.chamouFerramenta)).toBe(true);
    expect(r.find((s) => s.modelo === 'b-g')).toMatchObject({ ok: true, chamouFerramenta: false, motivo: 'respondeu, mas não chamou a ferramenta' });
    expect(r.find((s) => s.modelo === 'b-p')).toMatchObject({ ok: false, motivo: 'limite de uso (429)' });
  });

  it('o resultado não contém a chave', async () => {
    const f = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    const r = await sondar([prov('a')], { fetch: f });
    expect(JSON.stringify(r)).not.toContain('SEGREDO');
  });
});
