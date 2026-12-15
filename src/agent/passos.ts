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

// Soma a etapa do evento à lista: repetida em seguida não entra, e só as últimas ficam (a tela é pequena).
export function somarPasso(passos: Passo[], e: Evento, max = 4): Passo[] {
  const p = textoDoPasso(e);
  if (!p) return passos;
  const ultimo = passos[passos.length - 1];
  if (ultimo && ultimo.texto === p.texto) return passos;
  const id = (ultimo?.id ?? 0) + 1;
  return [...passos, { id, ...p }].slice(-max);
}
