import { describe, expect, it } from 'vitest';
import { LLMCompat, TodosFalharam, provedoresDoAmbiente, type Provedor, type Rota } from '../src/agent/compat';
import { TABELA_PADRAO, construirRotas } from '../src/agent/rotas';
import { LLMFalso } from '../src/agent/fake';
import { Trilha } from '../src/agent/trilha';
import { executarLoop } from '../src/agent/loop';
import type { Mensagem, PedidoLLM } from '../src/agent/llm';

const ok = (message: Record<string, unknown>, usage = { prompt_tokens: 10, completion_tokens: 5 }) =>
  new Response(JSON.stringify({ choices: [{ message }], usage }), { status: 200, headers: { 'content-type': 'application/json' } });
const erro = (status: number, corpo = '{"error":"x"}', headers: Record<string, string> = {}) => new Response(corpo, { status, headers });

const A: Provedor = { nome: 'a', baseUrl: 'https://a.test/v1/', chave: 'CHAVE-A', modelos: { principal: 'a-grande', rapido: 'a-pequeno' } };
const B: Provedor = { nome: 'b', baseUrl: 'https://b.test/v1', chave: 'CHAVE-B', modelos: { principal: 'b-grande', rapido: 'b-pequeno' } };

interface Chamada {
  url: string;
  corpo: Record<string, any>;
  auth: string;
}

function montar(respostas: Record<string, Array<() => Response | Promise<Response>>>, provedores = [A, B], rotas?: Record<string, Rota[]>) {
  const chamadas: Chamada[] = [];
  let agora = 1_000_000;
  const fetchFalso = (async (url: string, init: RequestInit) => {
    const host = new URL(url).host;
    chamadas.push({ url, corpo: JSON.parse(String(init.body)), auth: String((init.headers as Record<string, string>).authorization) });
    const fila = respostas[host];
    const proxima = fila?.shift();
    if (!proxima) throw new Error('sem resposta programada');
    return proxima();
  }) as unknown as typeof fetch;
  const llm = new LLMCompat({ provedores, rotas, fetch: fetchFalso, agora: () => agora });
  return { llm, chamadas, avancar: (ms: number) => (agora += ms) };
}

const pedido = (extra: Partial<PedidoLLM> = {}): PedidoLLM => ({
  agente: 'maestro',
  papel: 'principal',
  sistema: 'Você é o maestro.',
  mensagens: [{ papel: 'usuario', conteudo: 'oi' }],
  ...extra,
});

describe('LLMCompat: pedido e resposta', () => {
  it('monta o pedido no formato de chat, com chave e modelo do papel', async () => {
    const { llm, chamadas } = montar({ 'a.test': [() => ok({ content: 'olá' })] });
    const mensagens: Mensagem[] = [
      { papel: 'usuario', conteudo: 'oi' },
      { papel: 'assistente', conteudo: '', chamadas: [{ id: 'c1', nome: 'calculo', args: { x: 1 }, extra: { google: { thought_signature: 'sig' } } }] },
      { papel: 'ferramenta', chamadaId: 'c1', nome: 'calculo', conteudo: '{"ok":true}' },
    ];
    const r = await llm.gerar(
      pedido({ papel: 'rapido', mensagens, ferramentas: [{ nome: 'calculo', descricao: 'faz conta', parametros: { type: 'object', properties: {} } }] }),
    );
    expect(r.texto).toBe('olá');
    expect(r.provedor).toBe('a');
    expect(r.modelo).toBe('a-pequeno');
    expect(r.uso).toEqual({ entrada: 10, saida: 5 });
    const c = chamadas[0];
    expect(c.url).toBe('https://a.test/v1/chat/completions');
    expect(c.auth).toBe('Bearer CHAVE-A');
    expect(c.corpo.model).toBe('a-pequeno');
    expect(c.corpo.messages[0]).toEqual({ role: 'system', content: 'Você é o maestro.' });
    expect(c.corpo.messages[2].content).toBeNull();
    expect(c.corpo.messages[2].tool_calls[0]).toEqual({
      id: 'c1',
      type: 'function',
      function: { name: 'calculo', arguments: '{"x":1}' },
      extra_content: { google: { thought_signature: 'sig' } },
    });
    expect(c.corpo.messages[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"ok":true}' });
    expect(c.corpo.tools[0].function.name).toBe('calculo');
  });

  it('lê chamadas de ferramenta, gera id quando falta e guarda o campo opaco do provedor', async () => {
    const { llm } = montar({
      'a.test': [
        () =>
          ok({
            content: null,
            tool_calls: [
              { id: 'x1', function: { name: 'ler_caixa', arguments: '{"a":2}' }, extra_content: { sig: 1 } },
              { function: { name: 'calculo', arguments: '' } },
            ],
          }),
      ],
    });
    const r = await llm.gerar(pedido());
    expect(r.texto).toBe('');
    expect(r.chamadas[0]).toMatchObject({ id: 'x1', nome: 'ler_caixa', args: { a: 2 }, extra: { sig: 1 } });
    expect(r.chamadas[1].id).toMatch(/^chamada-/);
    expect(r.chamadas[1].args).toEqual({});
  });

  it('argumentos que não são JSON viram marcador, para a validação da ferramenta recusar', async () => {
    const { llm } = montar({ 'a.test': [() => ok({ tool_calls: [{ id: 'z', function: { name: 'calculo', arguments: '{quebrado' } }] })] });
    const r = await llm.gerar(pedido());
    expect(r.chamadas[0].args).toEqual({ _argumentos_ilegiveis: '{quebrado' });
  });

  it('modo JSON só sem ferramentas', async () => {
    const { llm, chamadas } = montar({ 'a.test': [() => ok({ content: '{}' }), () => ok({ content: '{}' })] });
    await llm.gerar(pedido({ json: true }));
    await llm.gerar(pedido({ json: true, ferramentas: [{ nome: 't', descricao: 'd', parametros: { type: 'object' } }] }));
    expect(chamadas[0].corpo.response_format).toEqual({ type: 'json_object' });
    expect(chamadas[1].corpo.response_format).toBeUndefined();
    expect(chamadas[1].corpo.tool_choice).toBe('auto');
  });
});

describe('LLMCompat: troca de provedor', () => {
  it('429 passa ao próximo, e o primeiro fica de castigo até o fim da espera', async () => {
    const { llm, chamadas, avancar } = montar({
      'a.test': [() => erro(429, '{}', { 'retry-after': '30' }), () => ok({ content: 'a voltou' })],
      'b.test': [() => ok({ content: 'do b' }), () => ok({ content: 'do b de novo' })],
    });
    const r1 = await llm.gerar(pedido());
    expect(r1.provedor).toBe('b');
    expect(r1.falhas).toEqual([{ provedor: 'a', modelo: 'a-grande', motivo: 'limite de uso (429)' }]);

    const r2 = await llm.gerar(pedido()); // a está de castigo: nem é chamado
    expect(r2.provedor).toBe('b');
    expect(r2.falhas).toBeUndefined();
    expect(chamadas.map((c) => new URL(c.url).host)).toEqual(['a.test', 'b.test', 'b.test']);

    avancar(31_000);
    const r3 = await llm.gerar(pedido()); // castigo acabou: a volta a ser a primeira
    expect(r3.provedor).toBe('a');
  });

  it('castigo é por modelo: 429 no grande não tira o pequeno do ar', async () => {
    const { llm } = montar({
      'a.test': [() => erro(429), () => ok({ content: 'pequeno ok' })],
      'b.test': [() => ok({ content: 'b' })],
    });
    await llm.gerar(pedido({ papel: 'principal' }));
    const r = await llm.gerar(pedido({ papel: 'rapido' }));
    expect(r.provedor).toBe('a');
  });

  it.each([
    ['chave recusada', () => erro(401), 'chave recusada (HTTP 401)'],
    ['erro 500', () => erro(503), 'erro do provedor (HTTP 503)'],
    ['pedido recusado', () => erro(400, 'tools não suportadas'), 'pedido recusado (HTTP 400): tools não suportadas'],
    ['resposta vazia', () => new Response('{"choices":[]}', { status: 200 }), 'resposta vazia ou fora do formato'],
    ['corpo ilegível', () => new Response('não é json', { status: 200 }), 'resposta ilegível'],
  ])('%s: passa ao próximo e registra o motivo', async (_n, resposta, motivo) => {
    const { llm } = montar({ 'a.test': [resposta], 'b.test': [() => ok({ content: 'b' })] });
    const r = await llm.gerar(pedido());
    expect(r.provedor).toBe('b');
    expect(r.falhas?.[0].motivo).toBe(motivo);
  });

  it('falha de rede e tempo esgotado também trocam', async () => {
    const { llm } = montar({
      'a.test': [
        () => {
          throw new Error('ECONNRESET');
        },
      ],
      'b.test': [() => ok({ content: 'b' })],
    });
    const r = await llm.gerar(pedido());
    expect(r.provedor).toBe('b');
    expect(r.falhas?.[0].motivo).toBe('sem conexão');
  });

  it('se todos falham, lança erro com os motivos e sem vazar chave', async () => {
    const { llm } = montar({ 'a.test': [() => erro(429)], 'b.test': [() => erro(401, 'Bearer CHAVE-B inválida')] });
    const e = await llm.gerar(pedido()).catch((x) => x);
    expect(e).toBeInstanceOf(TodosFalharam);
    expect(e.falhas.map((f: { provedor: string }) => f.provedor)).toEqual(['a', 'b']);
    expect(e.message).toContain('a (limite de uso (429))');
    expect(e.message).toContain('b (chave recusada (HTTP 401))');
    expect(e.message).not.toContain('CHAVE');
  });

  it('se todos estão de castigo, tenta todos mesmo assim em vez de desistir', async () => {
    const { llm, chamadas } = montar({
      'a.test': [() => erro(429), () => ok({ content: 'a ok' })],
      'b.test': [() => erro(429)],
    });
    await expect(llm.gerar(pedido())).rejects.toBeInstanceOf(TodosFalharam);
    const r = await llm.gerar(pedido());
    expect(r.provedor).toBe('a');
    expect(chamadas).toHaveLength(3);
  });

  it('sem provedor nenhum configurado, o erro diz isso', async () => {
    const llm = new LLMCompat({ provedores: [] });
    await expect(llm.gerar(pedido())).rejects.toThrow('nenhum configurado');
  });
});

describe('provedoresDoAmbiente', () => {
  it('só entram os provedores com chave, na ordem pedida', () => {
    const l = provedoresDoAmbiente({ GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm' });
    expect(l.map((p) => p.nome)).toEqual(['gemini', 'groq']);
    expect(provedoresDoAmbiente({ GROQ_API_KEY: 'g', GEMINI_API_KEY: 'm', LLM_ORDEM: 'groq, gemini' }).map((p) => p.nome)).toEqual(['groq', 'gemini']);
    expect(provedoresDoAmbiente({ GROQ_API_KEY: 'g' }).map((p) => p.nome)).toEqual(['groq']);
    expect(provedoresDoAmbiente({})).toEqual([]);
  });

  it('ignora nome desconhecido e repetido, e aceita troca de modelo por variável', () => {
    const l = provedoresDoAmbiente({ GEMINI_API_KEY: 'm', LLM_ORDEM: 'xpto,gemini,gemini', GEMINI_MODELO_PRINCIPAL: 'gemini-9' });
    expect(l).toHaveLength(1);
    expect(l[0].modelos.principal).toBe('gemini-9');
    expect(l[0].modelos.rapido).toBe('gemini-3.1-flash-lite');
  });
});

describe('trilha mostra quem respondeu', () => {
  it('o laço emite o evento llm com provedor, modelo e trocas', async () => {
    const llm = new LLMFalso(() => ({
      texto: 'pronto',
      provedor: 'groq',
      modelo: 'gpt-oss',
      falhas: [{ provedor: 'gemini', modelo: 'g', motivo: 'limite de uso (429)' }],
    }));
    const trilha = new Trilha();
    const ctx = { llm, deps: {} as never, trilha, prov: new Set<string>() } as never;
    await executarLoop(ctx, { agente: 'maestro', papel: 'principal', sistema: 's', mensagens: [{ papel: 'usuario', conteudo: 'oi' }], catalogo: {}, maxPassos: 2 });
    expect(trilha.eventos).toContainEqual({ tipo: 'llm', agente: 'maestro', provedor: 'groq', modelo: 'gpt-oss', trocou: ['gemini: limite de uso (429)'] });
  });
});

describe('rotas por agente', () => {
  it('cada agente usa a sua cadeia, com o modelo dele, e agente sem rota cai na cadeia padrão', async () => {
    const rotas = {
      estrategista: [
        { provedor: A, modelo: 'a-forte' },
        { provedor: A, modelo: 'a-grande' },
        { provedor: B, modelo: 'b-grande' },
      ],
    };
    const { llm, chamadas } = montar(
      { 'a.test': [() => erro(429), () => ok({ content: 'lite respondeu' }), () => ok({ content: 'padrão' })] },
      [A, B],
      rotas,
    );
    const r1 = await llm.gerar(pedido({ agente: 'estrategista' }));
    expect(r1.provedor).toBe('a');
    expect(r1.modelo).toBe('a-grande'); // o forte deu 429, assumiu o Lite do mesmo provedor
    expect(r1.falhas).toEqual([{ provedor: 'a', modelo: 'a-forte', motivo: 'limite de uso (429)' }]);

    const r2 = await llm.gerar(pedido({ agente: 'maestro' })); // sem rota: cadeia padrão pelo papel
    expect(r2.modelo).toBe('a-grande');
    expect(chamadas.map((c) => c.corpo.model)).toEqual(['a-forte', 'a-grande', 'a-grande']);
  });

  it('o castigo é do par provedor/modelo: o forte fica de castigo e o Lite do mesmo provedor segue livre', async () => {
    const rotas = {
      estrategista: [
        { provedor: A, modelo: 'a-forte' },
        { provedor: A, modelo: 'a-grande' },
      ],
    };
    const { llm, chamadas } = montar({ 'a.test': [() => erro(429), () => ok({ content: '1' }), () => ok({ content: '2' })] }, [A, B], rotas);
    await llm.gerar(pedido({ agente: 'estrategista' }));
    await llm.gerar(pedido({ agente: 'estrategista' }));
    expect(chamadas.map((c) => c.corpo.model)).toEqual(['a-forte', 'a-grande', 'a-grande']);
  });
});

describe('construirRotas', () => {
  const gemini: Provedor = { nome: 'gemini', baseUrl: 'https://g.test', chave: 'k', modelos: { principal: 'x', rapido: 'y' } };
  const groq: Provedor = { nome: 'groq', baseUrl: 'https://q.test', chave: 'k', modelos: { principal: 'x', rapido: 'y' } };

  it('com os dois provedores, cada agente tem Gemini primeiro e Groq por último', () => {
    const r = construirRotas([gemini, groq]);
    expect(Object.keys(r).sort()).toEqual(['estrategista', 'leitor', 'maestro', 'redator']);
    expect(r.estrategista.map((e) => `${e.provedor.nome}/${e.modelo}`)).toEqual(['gemini/gemini-3.8-flash', 'gemini/gemini-3.5-flash-lite', 'groq/openai/gpt-oss-120b']);
    expect(r.leitor.at(-1)?.provedor.nome).toBe('groq');
  });

  it('provedor sem chave sai da cadeia; sem nenhum, não há rotas', () => {
    expect(construirRotas([groq]).maestro.map((e) => e.provedor.nome)).toEqual(['groq']);
    expect(construirRotas([])).toEqual({});
  });

  it('o Maestro, que chama várias vezes por turno, não usa o modelo de cota pequena', () => {
    expect(TABELA_PADRAO.maestro[0].modelo).not.toBe('gemini-3.8-flash');
  });
});
