import type { z } from 'zod';
import { extrairJson, type Mensagem, type Papel } from './llm';
import { daRegistro, executarLoop, type CtxAgente, type FerramentaDoLoop } from './loop';

// Contrato do subagente: chamada própria ao modelo, prompt próprio, lista fechada de ferramentas
// e saída em JSON validada por esquema. Saída fora do formato é rejeitada e refeita uma vez.

export interface DefSubagente<S extends z.ZodType> {
  nome: string;
  papel: Papel;
  sistema: string;
  ferramentas: string[]; // nomes do REGISTRO
  saida: S;
  maxPassos?: number;
}

export class SaidaInvalida extends Error {
  constructor(
    public readonly agente: string,
    public readonly detalhe: string,
  ) {
    super(`saída inválida do subagente ${agente}: ${detalhe}`);
  }
}

// Dado de entrada que não é instrução. O texto não consegue fechar o delimitador.
export function bloco(tag: string, texto: string): string {
  const seguro = texto.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<${tag}>\n${seguro}\n</${tag}>`;
}

export async function rodarSubagente<S extends z.ZodType>(
  ctx: CtxAgente,
  def: DefSubagente<S>,
  entrada: string,
): Promise<z.infer<S>> {
  ctx.trilha.emitir({ tipo: 'agent_start', agente: def.nome });
  const catalogo: Record<string, FerramentaDoLoop> = {};
  for (const n of def.ferramentas) catalogo[n] = daRegistro(n, ctx.deps);

  const mensagens: Mensagem[] = [{ papel: 'usuario', conteudo: entrada }];
  let erro = '';
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const r = await executarLoop(ctx, {
      agente: def.nome,
      papel: def.papel,
      sistema: def.sistema,
      mensagens,
      catalogo,
      maxPassos: def.maxPassos ?? 4,
      json: true,
    });
    try {
      const bruto = extrairJson(r.texto);
      const ok = def.saida.safeParse(bruto);
      if (ok.success) return ok.data;
      erro = ok.error.issues.map((i) => `${i.path.join('.') || 'raiz'}: ${i.message}`).join('; ');
    } catch (e) {
      erro = e instanceof Error ? e.message : String(e);
    }
    ctx.trilha.emitir({ tipo: 'guard', regra: 'esquema', motivo: `${def.nome}: ${erro}`, acao: 'reformulou' });
    mensagens.push({ papel: 'usuario', conteudo: `Sua saída foi rejeitada: ${erro}. Responda só com o JSON no formato pedido.` });
  }
  throw new SaidaInvalida(def.nome, erro);
}
