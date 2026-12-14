import { timingSafeEqual } from 'node:crypto';
import { LLMCompat, provedoresDoAmbiente } from './compat';
import { LimitePorIp } from './limite';
import { construirRotas } from './rotas';

// Estado de processo compartilhado pelas rotas: o castigo por modelo e o limite por IP precisam de memória entre chamadas.
export const limitePorIp = new LimitePorIp(40, 10 * 60_000);
export const TAMANHO_MAX_BYTES = 120_000;

let llm: LLMCompat | null = null;
export function llmDoAmbiente(env: Record<string, string | undefined>): LLMCompat | null {
  if (llm) return llm;
  const provedores = provedoresDoAmbiente(env);
  if (provedores.length === 0) return null;
  llm = new LLMCompat({ provedores, rotas: construirRotas(provedores) });
  return llm;
}

export const ipDe = (req: Request): string => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'desconhecido';

export function senhaOk(recebida: string | null, esperada: string | undefined): boolean {
  if (!recebida || !esperada) return false;
  const a = Buffer.from(recebida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}
