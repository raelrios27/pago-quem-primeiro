import { timingSafeEqual } from 'node:crypto';
import { provedoresDoAmbiente } from '../../../src/agent/compat';
import { construirRotas } from '../../../src/agent/rotas';
import { alvosDasRotas, listarModelos, sondar } from '../../../src/agent/saude';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// A sonda gasta cota grátis (o Gemini 3.8 Flash tem só 20 pedidos por dia), então só roda com a senha do admin.
// Sem senha, a rota mostra apenas a configuração e se os modelos existem na conta (chamada que não gasta cota de geração).
const cache = new Map<string, { em: number; corpo: Record<string, unknown> }>();

function senhaOk(recebida: string | null, esperada: string | undefined): boolean {
  if (!recebida || !esperada) return false;
  const a = Buffer.from(recebida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const provedores = provedoresDoAmbiente(process.env);
  if (provedores.length === 0) {
    return Response.json({ configurados: [], aviso: 'nenhuma chave configurada (GEMINI_API_KEY, GROQ_API_KEY)' });
  }
  const recebida = new URL(req.url).searchParams.get('token');
  const completo = senhaOk(recebida, process.env.ADMIN_TOKEN);
  // Diz por que a sonda não rodou, sem revelar a senha: só se ela existe no servidor e quantos caracteres vieram.
  const aviso = completo
    ? undefined
    : !process.env.ADMIN_TOKEN
      ? 'ADMIN_TOKEN não está configurada neste deploy'
      : recebida
        ? `senha incorreta (recebi ${recebida.length} caracteres)`
        : 'a sonda com chamada de ferramenta exige ?token= (senha do admin)';
  const chave = completo ? 'completo' : 'publico';
  const guardado = cache.get(chave);
  if (guardado && Date.now() - guardado.em < 120_000) return Response.json({ ...guardado.corpo, emCache: true, ...(aviso ? { aviso } : {}) });

  const rotas = construirRotas(provedores);
  const alvos = alvosDasRotas(rotas);
  const catalogos = await Promise.all(
    provedores.map((p) =>
      listarModelos(
        p,
        alvos.filter((a) => a.provedor.nome === p.nome).map((a) => a.modelo),
      ),
    ),
  );
  const corpo: Record<string, unknown> = {
    configurados: provedores.map((p) => p.nome),
    quando: new Date().toISOString(),
    rotas: Object.fromEntries(Object.entries(rotas).map(([agente, etapas]) => [agente, etapas.map((r) => `${r.provedor.nome}/${r.modelo}`)])),
    modelosQueFaltam: Object.fromEntries(provedores.map((p, i) => [p.nome, 'faltando' in catalogos[i] ? catalogos[i].faltando : catalogos[i]])),
    ...(completo ? { sondas: await sondar(alvos) } : {}),
  };
  cache.set(chave, { em: Date.now(), corpo });
  return Response.json({ ...corpo, ...(aviso ? { aviso } : {}) });
}
