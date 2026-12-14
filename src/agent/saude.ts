import { LLMCompat, TodosFalharam, type Provedor, type Rota } from './compat';

// Sonda de saúde: uma chamada mínima, com uma ferramenta de teste, a cada par provedor/modelo das rotas.
// Serve para confirmar, com a chave real, que o provedor responde e aceita chamada de ferramenta.

export interface Alvo {
  provedor: Provedor;
  modelo: string;
  agentes: string[]; // quem usa este modelo
}

export interface Sonda {
  provedor: string;
  modelo: string;
  agentes: string[];
  ok: boolean; // o provedor respondeu
  chamouFerramenta: boolean; // e usou a ferramenta como pedido
  ms: number;
  motivo?: string;
}

// Cada par provedor/modelo das rotas, uma vez só, com a lista de agentes que o usam.
export function alvosDasRotas(rotas: Record<string, Rota[]>): Alvo[] {
  const mapa = new Map<string, Alvo>();
  for (const [agente, etapas] of Object.entries(rotas)) {
    for (const r of etapas) {
      const k = `${r.provedor.nome}/${r.modelo}`;
      const alvo = mapa.get(k) ?? { provedor: r.provedor, modelo: r.modelo, agentes: [] };
      alvo.agentes.push(agente);
      mapa.set(k, alvo);
    }
  }
  return [...mapa.values()];
}

export async function sondar(alvos: Alvo[], opcoes: { fetch?: typeof fetch } = {}): Promise<Sonda[]> {
  return Promise.all(
    alvos.map(async ({ provedor: p, modelo, agentes }): Promise<Sonda> => {
      const base = { provedor: p.nome, modelo, agentes };
      const t0 = Date.now();
      try {
        const so = { ...p, modelos: { principal: modelo, rapido: modelo } };
        const llm = new LLMCompat({ provedores: [so], fetch: opcoes.fetch, timeoutMs: 30_000 });
        const r = await llm.gerar({
          agente: 'sonda',
          papel: 'principal',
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
export async function listarModelos(p: Provedor, esperados: string[], f: typeof fetch = fetch): Promise<Catalogo> {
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
    const faltando = [...new Set(esperados)].filter((m) => !ids.includes(m));
    return { ids, faltando };
  } catch {
    return { erro: 'sem conexão' };
  }
}
