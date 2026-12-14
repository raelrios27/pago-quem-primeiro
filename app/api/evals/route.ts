import { rodarEvals } from '../../../src/agent/evals';
import { llmDoAmbiente, senhaOk } from '../../../src/agent/runtime';
import { extratoDonaMaria } from '../../../src/fixtures/extrato';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// Os evals gastam cota grátis dos modelos: só rodam com a senha do admin, um por vez.
let emAndamento = false;

export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!senhaOk(url.searchParams.get('token'), process.env.ADMIN_TOKEN)) return Response.json({ erro: 'exige ?token= (senha do admin)' }, { status: 401 });
  const t = url.searchParams.get('teste');
  const teste = t === null ? undefined : Number(t);
  if (teste !== undefined && ![4, 5, 6].includes(teste)) return Response.json({ erro: 'use ?teste=4, 5 ou 6 (ou nenhum, para todos)' }, { status: 400 });
  const llm = llmDoAmbiente(process.env);
  if (!llm) return Response.json({ erro: 'Nenhum modelo de IA configurado neste ambiente.' }, { status: 503 });
  if (emAndamento) return Response.json({ erro: 'já há um eval rodando neste servidor' }, { status: 409 });
  emAndamento = true;
  try {
    const relatorio = await rodarEvals(llm, { fetch, extrato: () => extratoDonaMaria }, teste);
    return Response.json({ geradoEm: new Date().toISOString(), ...relatorio });
  } finally {
    emAndamento = false;
  }
}
