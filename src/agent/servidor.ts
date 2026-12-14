import { ZodError } from 'zod';
import { TodosFalharam } from './compat';
import { executarTurno, type DepsTurno, type EntradaTurno } from './maestro';

// Transforma um turno do Maestro em um fluxo de eventos (SSE): a tela vê o orquestrador trabalhando
// e recebe o resultado ao final. Erros viram um evento "erro" com mensagem simples, sem detalhe interno.

export const sse = (obj: unknown): string => `data: ${JSON.stringify(obj)}\n\n`;

export function streamDoTurno(entrada: EntradaTurno, d: Omit<DepsTurno, 'onEvento'>): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const enviar = (o: unknown) => controller.enqueue(enc.encode(sse(o)));
      try {
        const r = await executarTurno(entrada, { ...d, onEvento: enviar });
        enviar({ tipo: 'resultado', estado: r.estado, resposta: r.resposta, pergunta: r.pergunta, plano: r.plano, modoSeguro: r.modoSeguro, resumo: r.resumo });
      } catch (e) {
        if (e instanceof TodosFalharam) {
          enviar({
            tipo: 'erro',
            codigo: 'modelos_fora_do_ar',
            mensagem: 'Os modelos de IA não responderam agora (limite grátis ou instabilidade). Nada foi enviado a ninguém. Tente de novo em um minuto.',
            detalhe: e.falhas.map((f) => `${f.provedor}/${f.modelo}: ${f.motivo}`),
          });
        } else if (e instanceof ZodError) {
          enviar({ tipo: 'erro', codigo: 'estado_invalido', mensagem: 'O estado do caso veio inválido. Comece um novo caso.' });
        } else {
          enviar({ tipo: 'erro', codigo: 'erro_interno', mensagem: 'Algo deu errado do nosso lado. Nada foi enviado a ninguém.' });
        }
      } finally {
        controller.close();
      }
    },
  });
}
