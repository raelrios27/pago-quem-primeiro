import { z } from 'zod';
import { LLMCompat, provedoresDoAmbiente } from '../../../src/agent/compat';
import { LimitePorIp } from '../../../src/agent/limite';
import { construirRotas } from '../../../src/agent/rotas';
import { streamDoTurno } from '../../../src/agent/servidor';
import { extratoDonaMaria } from '../../../src/fixtures/extrato';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const TAMANHO_MAX_BYTES = 100_000;
const Corpo = z.object({ estado: z.unknown().optional(), mensagem: z.string().min(1).max(4000) });

// Mantido entre chamadas da mesma instância: o castigo por modelo e o limite por IP precisam de memória.
const limite = new LimitePorIp(20, 10 * 60_000);
let llm: LLMCompat | null = null;

const json = (corpo: unknown, status: number, extra: Record<string, string> = {}) =>
  Response.json(corpo, { status, headers: extra });

export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido';
  const l = limite.tentar(ip);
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

  if (!llm) {
    const provedores = provedoresDoAmbiente(process.env);
    if (provedores.length === 0) return json({ erro: 'Nenhum modelo de IA configurado neste ambiente.' }, 503);
    llm = new LLMCompat({ provedores, rotas: construirRotas(provedores) });
  }

  const stream = streamDoTurno(
    { estado: corpo.data.estado, mensagem: corpo.data.mensagem },
    { llm, deps: { fetch, extrato: () => extratoDonaMaria } },
  );
  return new Response(stream, {
    headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' },
  });
}
