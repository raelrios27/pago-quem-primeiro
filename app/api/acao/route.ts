import { z } from 'zod';
import { ipDe, limitePorIp, llmDoAmbiente, SEM_MODELO, TAMANHO_MAX_BYTES } from '../../../src/agent/runtime';
import { streamDaAcao } from '../../../src/agent/servidor';
import { extratoDonaMaria } from '../../../src/fixtures/extrato';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const Corpo = z.object({ estado: z.unknown(), acao: z.unknown() });
const json = (corpo: unknown, status: number, extra: Record<string, string> = {}) => Response.json(corpo, { status, headers: extra });

export async function POST(req: Request) {
  const l = limitePorIp.tentar(ipDe(req));
  if (!l.ok) return json({ erro: `Muitos pedidos. Tente de novo em ${l.esperaS} s.` }, 429, { 'retry-after': String(l.esperaS) });
  if (Number(req.headers.get('content-length') ?? 0) > TAMANHO_MAX_BYTES) return json({ erro: 'Pedido grande demais.' }, 413);
  let bruto: unknown;
  try {
    bruto = await req.json();
  } catch {
    return json({ erro: 'Pedido ilegível.' }, 400);
  }
  const corpo = Corpo.safeParse(bruto);
  if (!corpo.success) return json({ erro: 'Pedido inválido.' }, 400);
  // Sem chave, as ações que não usam modelo seguem funcionando; as que usam caem no aviso de "modelos fora do ar".
  const llm = llmDoAmbiente(process.env) ?? SEM_MODELO;

  const stream = streamDaAcao({ estado: corpo.data.estado, acao: corpo.data.acao }, { llm, deps: { fetch, extrato: () => extratoDonaMaria } });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' },
  });
}
