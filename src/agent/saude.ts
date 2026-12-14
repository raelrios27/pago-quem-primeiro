import { LLMCompat, TodosFalharam, type Provedor } from './compat';
import type { Papel } from './llm';

// Sonda de saúde: uma chamada mínima, com uma ferramenta de teste, a cada provedor e papel.
// Serve para confirmar, com a chave real, que o provedor responde e aceita chamada de ferramenta.

export interface Sonda {
  provedor: string;
  papel: Papel;
  modelo: string;
  ok: boolean; // o provedor respondeu
  chamouFerramenta: boolean; // e usou a ferramenta como pedido
  ms: number;
  motivo?: string;
}

export async function sondar(provedores: Provedor[], opcoes: { fetch?: typeof fetch } = {}): Promise<Sonda[]> {
  const alvos = provedores.flatMap((p) => (['principal', 'rapido'] as const).map((papel) => ({ p, papel })));
  return Promise.all(
    alvos.map(async ({ p, papel }): Promise<Sonda> => {
      const base = { provedor: p.nome, papel, modelo: p.modelos[papel] };
      const t0 = Date.now();
      try {
        const llm = new LLMCompat({ provedores: [p], fetch: opcoes.fetch, timeoutMs: 30_000 });
        const r = await llm.gerar({
          agente: 'sonda',
          papel,
          sistema: 'Você testa a conexão. Chame a ferramenta eco com texto "ok". Não escreva mais nada.',
          mensagens: [{ papel: 'usuario', conteudo: 'Teste.' }],
          ferramentas: [
            {
              nome: 'eco',
              descricao: 'Devolve o texto recebido.',
              parametros: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
            },
          ],
        });
        const chamou = r.chamadas.some((c) => c.nome === 'eco');
        return {
          ...base,
          ok: true,
          chamouFerramenta: chamou,
          ms: Date.now() - t0,
          ...(chamou ? {} : { motivo: 'respondeu, mas não chamou a ferramenta' }),
        };
      } catch (e) {
        const motivo = e instanceof TodosFalharam ? (e.falhas[0]?.motivo ?? 'falhou') : 'falhou';
        return { ...base, ok: false, chamouFerramenta: false, ms: Date.now() - t0, motivo };
      }
    }),
  );
}

export type Catalogo = { ids: string[]; faltando: string[] } | { erro: string };

// Pergunta ao provedor quais modelos a chave enxerga e aponta os configurados que não aparecem.
// Evita adivinhar nome de modelo: o que não existir na conta fica visível na hora.
export async function listarModelos(p: Provedor, f: typeof fetch = fetch): Promise<Catalogo> {
  try {
    const res = await f(`${p.baseUrl.replace(/\/+$/, '')}/models`, {
      headers: { authorization: `Bearer ${p.chave}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { erro: `HTTP ${res.status}` };
    const dados = (await res.json()) as { data?: Array<{ id?: unknown }> };
    const ids = (dados.data ?? [])
      .map((m) => String(m.id ?? '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort();
    const faltando = [...new Set(Object.values(p.modelos))].filter((m) => !ids.includes(m));
    return { ids, faltando };
  } catch {
    return { erro: 'sem conexão' };
  }
}
