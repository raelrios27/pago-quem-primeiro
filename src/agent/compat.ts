import { z } from 'zod';
import type { ChamadaDeFerramenta, ClienteLLM, FalhaDeProvedor, Mensagem, Papel, PedidoLLM, RespostaLLM } from './llm';

// Adaptador único para qualquer provedor que fale a API de chat da OpenAI (Gemini, Groq, OpenRouter...).
// Recebe uma lista ordenada de provedores. Se um falha, passa ao próximo e deixa o que falhou "de castigo"
// por um tempo, para não perder uma tentativa em cada passo do agente.

export interface Provedor {
  nome: string;
  baseUrl: string;
  chave: string;
  modelos: Record<Papel, string>;
}

// Uma etapa da cadeia de um agente: qual provedor e qual modelo dele.
export interface Rota {
  provedor: Provedor;
  modelo: string;
}

export interface OpcoesCompat {
  provedores: Provedor[];
  rotas?: Record<string, Rota[]>; // por agente; sem rota, vale a cadeia padrão (todos os provedores, modelo do papel)
  fetch?: typeof fetch;
  agora?: () => number;
  timeoutMs?: number;
  temperatura?: number;
}

export class TodosFalharam extends Error {
  constructor(public readonly falhas: FalhaDeProvedor[]) {
    super(`nenhum provedor de modelo respondeu: ${falhas.map((f) => `${f.provedor} (${f.motivo})`).join('; ') || 'nenhum configurado'}`);
  }
}

class Falha extends Error {
  constructor(
    mensagem: string,
    readonly esperaMs: number,
  ) {
    super(mensagem);
  }
}

const RespostaSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullish(),
          tool_calls: z
            .array(
              z.object({
                id: z.string().nullish(),
                function: z.object({ name: z.string(), arguments: z.union([z.string(), z.record(z.string(), z.unknown())]).nullish() }),
                extra_content: z.unknown().optional(),
              }),
            )
            .nullish(),
        }),
      }),
    )
    .min(1),
  usage: z.object({ prompt_tokens: z.number().optional(), completion_tokens: z.number().optional() }).nullish(),
});

let seq = 0;

function paraProvedor(m: Mensagem): Record<string, unknown> {
  if (m.papel === 'usuario') return { role: 'user', content: m.conteudo };
  if (m.papel === 'ferramenta') return { role: 'tool', tool_call_id: m.chamadaId, content: m.conteudo };
  const chamadas = m.chamadas ?? [];
  if (chamadas.length === 0) return { role: 'assistant', content: m.conteudo };
  return {
    role: 'assistant',
    content: m.conteudo === '' ? null : m.conteudo,
    tool_calls: chamadas.map((c) => ({
      id: c.id,
      type: 'function',
      function: { name: c.nome, arguments: JSON.stringify(c.args) },
      ...(c.extra !== undefined ? { extra_content: c.extra } : {}),
    })),
  };
}

function lerArgs(bruto: string | Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (bruto == null || bruto === '') return {};
  if (typeof bruto !== 'string') return bruto;
  try {
    const v: unknown = JSON.parse(bruto);
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* cai no marcador abaixo */
  }
  // A validação da ferramenta recusa e o modelo recebe o erro para tentar de novo.
  return { _argumentos_ilegiveis: bruto.slice(0, 200) };
}

export class LLMCompat implements ClienteLLM {
  private readonly provedores: Provedor[];
  private readonly rotas: Record<string, Rota[]>;
  private readonly f: typeof fetch;
  private readonly agora: () => number;
  private readonly timeoutMs: number;
  private readonly temperatura: number;
  private readonly castigo = new Map<string, number>(); // provedor/modelo -> ms até poder tentar de novo

  constructor(o: OpcoesCompat) {
    this.provedores = o.provedores;
    this.rotas = o.rotas ?? {};
    this.f = o.fetch ?? fetch;
    this.agora = o.agora ?? Date.now;
    this.timeoutMs = o.timeoutMs ?? 45_000;
    this.temperatura = o.temperatura ?? 0.2;
  }

  private chave(r: Rota): string {
    return `${r.provedor.nome}/${r.modelo}`;
  }

  async gerar(pedido: PedidoLLM): Promise<RespostaLLM> {
    const agora = this.agora();
    const candidatas: Rota[] = this.rotas[pedido.agente] ?? this.provedores.map((p) => ({ provedor: p, modelo: p.modelos[pedido.papel] }));
    const livres = candidatas.filter((r) => (this.castigo.get(this.chave(r)) ?? 0) <= agora);
    // Se todas estão de castigo, tenta todas mesmo assim: melhor tentar do que desistir.
    const ordem = livres.length > 0 ? livres : candidatas;
    const falhas: FalhaDeProvedor[] = [];

    for (const r of ordem) {
      try {
        const resp = await this.tentar(r, pedido);
        return { ...resp, provedor: r.provedor.nome, modelo: r.modelo, ...(falhas.length > 0 ? { falhas } : {}) };
      } catch (e) {
        const falha = e instanceof Falha ? e : new Falha('erro inesperado', 30_000);
        this.castigo.set(this.chave(r), this.agora() + falha.esperaMs);
        falhas.push({ provedor: r.provedor.nome, modelo: r.modelo, motivo: falha.message });
      }
    }
    throw new TodosFalharam(falhas);
  }

  private async tentar({ provedor: p, modelo }: Rota, pedido: PedidoLLM): Promise<Omit<RespostaLLM, 'provedor' | 'modelo' | 'falhas'>> {
    const corpo: Record<string, unknown> = {
      model: modelo,
      temperature: this.temperatura,
      messages: [{ role: 'system', content: pedido.sistema }, ...pedido.mensagens.map(paraProvedor)],
    };
    if (pedido.ferramentas && pedido.ferramentas.length > 0) {
      corpo.tools = pedido.ferramentas.map((t) => ({ type: 'function', function: { name: t.nome, description: t.descricao, parameters: t.parametros } }));
      corpo.tool_choice = 'auto';
    } else if (pedido.json) {
      // Modo JSON do provedor só sem ferramentas: junto delas alguns provedores recusam o pedido.
      corpo.response_format = { type: 'json_object' };
    }

    let res: Response;
    try {
      res = await this.f(`${p.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${p.chave}` },
        body: JSON.stringify(corpo),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (e) {
      const demorou = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw new Falha(demorou ? 'demorou demais' : 'sem conexão', 30_000);
    }

    if (!res.ok) {
      const status = res.status;
      if (status === 429) {
        const ra = Number(res.headers.get('retry-after'));
        throw new Falha('limite de uso (429)', Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 600_000) : 60_000);
      }
      if (status === 401 || status === 403) throw new Falha(`chave recusada (HTTP ${status})`, 600_000);
      if (status >= 500) throw new Falha(`erro do provedor (HTTP ${status})`, 30_000);
      const txt = (await res.text().catch(() => '')).slice(0, 200);
      throw new Falha(`pedido recusado (HTTP ${status}): ${txt}`, 300_000);
    }

    let dados: unknown;
    try {
      dados = await res.json();
    } catch {
      throw new Falha('resposta ilegível', 30_000);
    }
    const ok = RespostaSchema.safeParse(dados);
    if (!ok.success) throw new Falha('resposta vazia ou fora do formato', 30_000);

    const msg = ok.data.choices[0].message;
    const chamadas: ChamadaDeFerramenta[] = (msg.tool_calls ?? []).map((c) => ({
      id: c.id || `chamada-${++seq}`,
      nome: c.function.name,
      args: lerArgs(c.function.arguments),
      ...(c.extra_content !== undefined ? { extra: c.extra_content } : {}),
    }));
    return {
      texto: msg.content ?? '',
      chamadas,
      uso: { entrada: ok.data.usage?.prompt_tokens ?? 0, saida: ok.data.usage?.completion_tokens ?? 0 },
    };
  }
}

// Catálogo de provedores conhecidos. Modelos são HIPÓTESE até a primeira chamada real; cada um pode ser trocado por variável de ambiente.
const CATALOGO: Record<string, { baseUrl: string; chaveEnv: string; padrao: Record<Papel, string>; modeloEnv: Record<Papel, string> }> = {
  gemini: {
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    chaveEnv: 'GEMINI_API_KEY',
    padrao: { principal: 'gemini-3.5-flash-lite', rapido: 'gemini-3.1-flash-lite' },
    modeloEnv: { principal: 'GEMINI_MODELO_PRINCIPAL', rapido: 'GEMINI_MODELO_RAPIDO' },
  },
  groq: {
    baseUrl: 'https://api.groq.com/openai/v1',
    chaveEnv: 'GROQ_API_KEY',
    padrao: { principal: 'openai/gpt-oss-120b', rapido: 'openai/gpt-oss-20b' },
    modeloEnv: { principal: 'GROQ_MODELO_PRINCIPAL', rapido: 'GROQ_MODELO_RAPIDO' },
  },
};

// Monta a lista na ordem de LLM_ORDEM (padrão: gemini,groq), só com os provedores que têm chave.
export function provedoresDoAmbiente(env: Record<string, string | undefined>): Provedor[] {
  const ordem = (env.LLM_ORDEM ?? 'gemini,groq')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const lista: Provedor[] = [];
  for (const nome of ordem) {
    const c = CATALOGO[nome];
    const chave = c ? env[c.chaveEnv]?.trim() : undefined;
    if (!c || !chave || lista.some((p) => p.nome === nome)) continue;
    lista.push({
      nome,
      baseUrl: c.baseUrl,
      chave,
      modelos: {
        principal: env[c.modeloEnv.principal]?.trim() || c.padrao.principal,
        rapido: env[c.modeloEnv.rapido]?.trim() || c.padrao.rapido,
      },
    });
  }
  return lista;
}
