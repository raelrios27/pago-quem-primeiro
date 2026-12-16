import { ZodError } from 'zod';
import { TodosFalharam } from './compat';
import { AcaoRecusada, executarAcao, type DepsAcao, type EntradaAcao } from './acoes';
import { executarTurno, type DepsTurno, type EntradaTurno } from './maestro';

// Transforma um turno do Maestro em um fluxo de eventos (SSE): a tela vê o orquestrador trabalhando
// e recebe o resultado ao final. Erros viram um evento "erro" com mensagem simples, sem detalhe interno.

export const sse = (obj: unknown): string => `data: ${JSON.stringify(obj)}\n\n`;

function erroParaEvento(e: unknown): Record<string, unknown> {
  if (e instanceof TodosFalharam) {
    return {
      tipo: 'erro',
      codigo: 'modelos_fora_do_ar',
      mensagem: 'Os modelos de IA não responderam agora (limite grátis ou instabilidade). Nada foi enviado a ninguém. Tente de novo em um minuto.',
      detalhe: e.falhas.map((f) => `${f.provedor}/${f.modelo}: ${f.motivo}`),
    };
  }
  if (e instanceof AcaoRecusada) return { tipo: 'erro', codigo: 'acao_recusada', mensagem: e.message, ...(e.botoes ? { botoes: e.botoes } : {}) };
  if (e instanceof ZodError) return { tipo: 'erro', codigo: 'estado_invalido', mensagem: 'O estado do caso veio inválido. Comece um novo caso.' };
  return { tipo: 'erro', codigo: 'erro_interno', mensagem: 'Algo deu errado do nosso lado. Nada foi enviado a ninguém.' };
}

function fluxo(trabalho: (enviar: (o: unknown) => void) => Promise<void>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (o: unknown) => controller.enqueue(enc.encode(sse(o)));
      try {
        await trabalho(enviar);
      } catch (e) {
        enviar(erroParaEvento(e));
      } finally {
        controller.close();
      }
    },
  });
}

export function streamDoTurno(entrada: EntradaTurno, d: Omit<DepsTurno, 'onEvento'>): ReadableStream<Uint8Array> {
  return fluxo(async (enviar) => {
    const r = await executarTurno(entrada, { ...d, onEvento: enviar });
    enviar({ tipo: 'resultado', estado: r.estado, resposta: r.resposta, pergunta: r.pergunta, botoes: r.botoes ?? [], acaoExecutada: r.acaoExecutada, semCartao: r.semCartao, plano: r.plano, modoSeguro: r.modoSeguro, resumo: r.resumo });
  });
}

export function streamDaAcao(entrada: EntradaAcao, d: Omit<DepsAcao, 'onEvento'>): ReadableStream<Uint8Array> {
  return fluxo(async (enviar) => {
    const r = await executarAcao(entrada, { ...d, onEvento: enviar });
    enviar({ tipo: 'resultado', estado: r.estado, resposta: r.resposta, pergunta: null, botoes: r.botoes ?? [], plano: r.plano, modoSeguro: false, resumo: r.resumo });
  });
}
