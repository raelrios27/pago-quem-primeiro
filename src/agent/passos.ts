import type { Evento } from './trilha';

// Etapas que a dona vê enquanto o Lume trabalha. Cada uma vem de um evento real do servidor, em português simples:
// nada aqui é inventado para parecer ocupado, e o nome técnico da ferramenta nunca aparece na tela.

export interface Passo {
  id: number;
  texto: string;
  tom?: 'alerta';
}

const POR_AGENTE: Record<string, string> = {
  maestro: 'Entendendo o seu pedido',
  leitor: 'Lendo as informações',
  estrategista: 'Escolhendo prazos e entradas',
  redator: 'Escrevendo a resposta',
};

const POR_FERRAMENTA: Record<string, string> = {
  chamar_leitor: 'Lendo os documentos e as mensagens',
  ler_caixa: 'Calculando o seu caixa livre',
  chamar_estrategista: 'Comparando os cenários',
  perguntar_dono: 'Preparando uma pergunta para você',
  conferir_limite: 'Conferindo o limite do mês',
  conectar_open_finance: 'Conectando as contas (simulado)',
  propor_contas: 'Lendo as cobranças',
  dar_baixa_pelo_extrato: 'Conferindo o extrato',
  definir_objetivo: 'Guardando o seu objetivo',
  separar_por_parceiro: 'Separando quem negocia pela Serasa',
  confirmar_importacao: 'Adicionando as contas que você marcou',
  adicionar_conta: 'Cadastrando a conta',
  editar_caixa: 'Refazendo as contas do caixa',
  adicionar_receita: 'Refazendo as contas do caixa',
  lancar_divida: 'Anotando a sua resposta',
  marcar_resposta: 'Anotando a sua resposta',
  regras_editais: 'Conferindo os prazos do credor',
  responder_proposta: 'Registrando a resposta do credor (simulado)',
  ajustar_proposta: 'Aplicando o seu ajuste',
  buscar_respostas: 'Buscando as respostas dos credores (simulado)',
};

// Devolve o texto da etapa que o evento representa, ou null quando o evento não diz nada à dona.
export function textoDoPasso(e: Evento): { texto: string; tom?: 'alerta' } | null {
  switch (e.tipo) {
    case 'agent_start':
      return POR_AGENTE[e.agente] ? { texto: POR_AGENTE[e.agente]! } : null;
    case 'tool_call': {
      if (e.ferramenta === 'enviar_proposta') {
        const credor = (e.args as { credor?: unknown } | null)?.credor;
        return { texto: typeof credor === 'string' && credor ? `Enviando a proposta a ${credor} (simulado)` : 'Enviando a proposta (simulado)' };
      }
      const t = POR_FERRAMENTA[e.ferramenta];
      return t ? { texto: t } : null;
    }
    case 'tool_result': {
      if (e.ferramenta === 'enviar_proposta') return null; // já apareceu na chamada
      const t = POR_FERRAMENTA[e.ferramenta];
      return t ? { texto: t } : null;
    }
    case 'plan':
      return { texto: 'Montando o plano' };
    case 'guard':
      return e.acao === 'bloqueou' ? { texto: 'Barrei algo que não passa nas regras', tom: 'alerta' } : { texto: 'Conferindo as regras de segurança' };
    default:
      return null;
  }
}

// Tempo que cada etapa fica na tela antes da próxima (ou da resposta). É ritmo de leitura: as etapas são reais,
// o atraso é só para dar para acompanhar (decisão do dono, 15/12 19:58).
export const ATRASO_DO_PASSO_MS = 2000;
// Passa disso, as etapas continuam aparecendo, mas sem esperar: a conta de espera não cresce sem fim.
export const MAX_PASSOS_COM_ATRASO = 5;
export const MAX_PASSOS_NA_TELA = 6;

// Soma a etapa do evento à lista. Etapa que já apareceu neste turno não entra de novo; a lista guarda as últimas.
// `novo` diz se algo entrou, para quem controla o ritmo saber se vale esperar.
export function proximoPasso(passos: Passo[], e: Evento, max = MAX_PASSOS_NA_TELA): { passos: Passo[]; novo: boolean } {
  const p = textoDoPasso(e);
  if (!p || passos.some((x) => x.texto === p.texto)) return { passos, novo: false };
  const id = (passos[passos.length - 1]?.id ?? 0) + 1;
  return { passos: [...passos, { id, ...p }].slice(-max), novo: true };
}

export function somarPasso(passos: Passo[], e: Evento, max = MAX_PASSOS_NA_TELA): Passo[] {
  return proximoPasso(passos, e, max).passos;
}

// Quanto dura o "..." antes de a resposta aparecer: um pouco mais para texto longo, nunca mais que pouco mais de 1 segundo.
export function duracaoDigitando(texto: string): number {
  return Math.round(Math.min(1100, 450 + texto.length * 1.1));
}
