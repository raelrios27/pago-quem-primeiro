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
  // Um teste por chamada (3 casos em sequência, ~1 a 2 min): os 9 juntos passariam do limite de tempo da função.
  const teste = Number(url.searchParams.get('teste'));
  if (![4, 5, 6].includes(teste)) return Response.json({ erro: 'use ?teste=4, ?teste=5 ou ?teste=6, um por vez' }, { status: 400 });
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
