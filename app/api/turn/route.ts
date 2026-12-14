import { z } from 'zod';
import { ipDe, limitePorIp, llmDoAmbiente, TAMANHO_MAX_BYTES } from '../../../src/agent/runtime';
import { streamDoTurno } from '../../../src/agent/servidor';
import { extratoDonaMaria } from '../../../src/fixtures/extrato';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const Corpo = z.object({ estado: z.unknown().optional(), mensagem: z.string().min(1).max(4000) });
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
  if (!corpo.success) return json({ erro: 'Envie uma mensagem de 1 a 4000 caracteres.' }, 400);
  const llm = llmDoAmbiente(process.env);
  if (!llm) return json({ erro: 'Nenhum modelo de IA configurado neste ambiente.' }, 503);

  const stream = streamDoTurno({ estado: corpo.data.estado, mensagem: corpo.data.mensagem }, { llm, deps: { fetch, extrato: () => extratoDonaMaria } });
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' },
  });
}
