import { provedoresDoAmbiente } from '../../../src/agent/compat';
import { listarModelos, sondar } from '../../../src/agent/saude';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Guarda o último resultado por 2 minutos, para visitas repetidas não gastarem a cota grátis.
let cache: { em: number; corpo: Record<string, unknown> } | null = null;

export async function GET() {
  const provedores = provedoresDoAmbiente(process.env);
  if (provedores.length === 0) {
    return Response.json({ configurados: [], aviso: 'nenhuma chave configurada (GEMINI_API_KEY, GROQ_API_KEY)' });
  }
  if (cache && Date.now() - cache.em < 120_000) return Response.json({ ...cache.corpo, emCache: true });

  const [sondas, catalogos] = await Promise.all([sondar(provedores), Promise.all(provedores.map((p) => listarModelos(p)))]);
  const corpo = {
    configurados: provedores.map((p) => p.nome),
    quando: new Date().toISOString(),
    sondas,
    catalogo: Object.fromEntries(provedores.map((p, i) => [p.nome, catalogos[i]])),
  };
  cache = { em: Date.now(), corpo };
  return Response.json(corpo);
}
