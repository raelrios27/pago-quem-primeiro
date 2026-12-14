import { describe, expect, it } from 'vitest';
import { listarModelos, sondar } from '../src/agent/saude';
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

describe('listarModelos', () => {
  it('lista os ids sem o prefixo models/ e aponta os modelos configurados que a conta não enxerga', async () => {
    const f = (async (url: string, init: RequestInit) => {
      expect(url).toBe('https://a.test/v1/models');
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer SEGREDO');
      return new Response(JSON.stringify({ data: [{ id: 'models/a-g' }, { id: 'outro' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await listarModelos(prov('a'), f);
    expect(r).toEqual({ ids: ['a-g', 'outro'], faltando: ['a-p'] });
  });

  it('erro de HTTP ou de rede vira um motivo curto, sem vazar a chave', async () => {
    const f401 = (async () => new Response('{}', { status: 401 })) as unknown as typeof fetch;
    expect(await listarModelos(prov('a'), f401)).toEqual({ erro: 'HTTP 401' });
    const fRede = (async () => {
      throw new Error('ECONNRESET SEGREDO');
    }) as unknown as typeof fetch;
    expect(await listarModelos(prov('a'), fRede)).toEqual({ erro: 'sem conexão' });
  });
});
