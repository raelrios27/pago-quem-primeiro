import { formatarBRL } from '../core/money';
import { ROTULO_OBJETIVO } from '../core/objetivo';
import type { Evento } from './trilha';

// Etapas que a dona vê enquanto a Meza trabalha. Cada uma vem de um evento real do servidor, em português simples:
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

const NOME_DO_CENARIO: Record<string, string> = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' };

// O que a dona clicou ou pediu (evento "botao_<ação>"), dito em português simples e com o dado da ação quando há.
const POR_ACAO: Record<string, (a: Dados) => string | null> = {
  conectar: () => 'Conectando às suas contas pelo Open Finance (simulado)',
  ler_email: () => 'Procurando cobranças no seu e-mail (simulado)',
  ler_anexo: (a) => (a.exemplo === 'caderno' ? 'Lendo a foto do caderno' : 'Lendo o boleto em PDF'),
  confirmar_importacao: () => 'Juntando as contas que você marcou',
  adicionar_conta: () => 'Cadastrando a conta que você lançou',
  fechar_levantamento: () => 'Fechando o levantamento e separando quem negocia pela Serasa',
  objetivo: (a) => (typeof a.objetivo === 'string' && a.objetivo in ROTULO_OBJETIVO ? `Montando o plano para "${ROTULO_OBJETIVO[a.objetivo as keyof typeof ROTULO_OBJETIVO]}"` : 'Montando o plano'),
  aprovar: () => 'Preparando o envio das propostas',
  ver_respostas: () => 'Buscando as respostas dos credores (simulado)',
  ver_comprometido: () => 'Somando o que já está comprometido no mês',
  ver_acordos: () => 'Reunindo os seus acordos e propostas',
  cancelar: () => 'Cancelando e avisando os credores (simulado)',
  fechar_acordos: () => 'Fechando os acordos aceitos',
  contraproposta: (a) => (a.decisao === 'aceitar' ? 'Aceitando a contraproposta' : 'Recusando a contraproposta'),
  pagamento: (a) => (a.resultado === 'nao_pago' ? 'Registrando que o pagamento não saiu' : 'Registrando o pagamento (simulado)'),
  avancar_mes: () => 'Virando o mês e puxando tudo de novo',
  voltar_ao_plano: () => 'Voltando ao plano',
  simular_pagamento_direto: () => 'Abrindo o seu extrato para conferir o pagamento',
  como_pagar: () => 'Procurando como pagar quem está fora da Serasa',
};

type Dados = Record<string, unknown>;
const dados = (x: unknown): Dados => (x && typeof x === 'object' ? (x as Dados) : {});
const num = (x: unknown): number | null => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const brl = (x: unknown): string => (num(x) === null ? '' : formatarBRL(x as number));
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const lista = (x: unknown, max = 2): string => {
  const l = Array.isArray(x) ? x.filter((v): v is string => typeof v === 'string') : [];
  return l.length <= max ? l.join(' e ') : `${l.slice(0, max).join(', ')} e mais ${l.length - max}`;
};

type TextoDePasso = { texto: string; tom?: 'alerta' };

// As etapas que um evento representa, em português simples e com o dado real do evento: nada aqui é inventado, e o nome
// técnico da ferramenta nunca aparece na tela. Evento que não diz nada à dona devolve lista vazia.
export function passosDoEvento(e: Evento): TextoDePasso[] {
  switch (e.tipo) {
    case 'agent_start':
      return POR_AGENTE[e.agente] ? [{ texto: POR_AGENTE[e.agente]! }] : [];
    case 'tool_call': {
      if (e.ferramenta === 'enviar_proposta') {
        const a = dados(e.args);
        const credor = typeof a.credor === 'string' ? a.credor : '';
        const oferta = typeof a.oferta === 'string' ? a.oferta : '';
        return [{ texto: credor ? `Enviando a proposta a ${credor} (simulado)${oferta ? `: ${oferta}` : ''}` : 'Enviando a proposta (simulado)' }];
      }
      if (e.ferramenta.startsWith('botao_')) {
        const t = POR_ACAO[e.ferramenta.slice(6)]?.(dados(e.args));
        return t ? [{ texto: t }] : [];
      }
      return POR_FERRAMENTA[e.ferramenta] ? [{ texto: POR_FERRAMENTA[e.ferramenta]! }] : [];
    }
    case 'tool_result': {
      const r = dados(e.resultado);
      switch (e.ferramenta) {
        case 'enviar_proposta':
          return []; // já apareceu na chamada
        case 'conectar_open_finance':
          return [
            { texto: `Encontrando ${plural(num(r.dividas) ?? 0, 'dívida', 'dívidas')} nas suas contas` },
            { texto: `Calculando o caixa livre (${brl(r.caixaLivre)}) e o limite do mês (${brl(r.limite)})` },
          ];
        case 'conferir_limite':
          return num(r.piorMes) !== null && num(r.limite) !== null ? [{ texto: `Conferindo o limite: pior mês ${brl(r.piorMes)} de ${brl(r.limite)}` }] : [{ texto: POR_FERRAMENTA.conferir_limite! }];
        case 'separar_por_parceiro': {
          const pela = Array.isArray(r.negocioPelaSerasa) ? r.negocioPelaSerasa.length : 0;
          const fora = Array.isArray(r.vocePagaDireto) ? r.vocePagaDireto.length : Array.isArray(r.foraDaSerasa) ? r.foraDaSerasa.length : 0;
          return [{ texto: `Separando: ${pela} negociam pela Serasa${fora > 0 ? `, ${fora} você paga direto` : ''}` }];
        }
        case 'definir_objetivo':
          return typeof r.objetivo === 'string' && r.objetivo in ROTULO_OBJETIVO ? [{ texto: `Guardando o objetivo "${ROTULO_OBJETIVO[r.objetivo as keyof typeof ROTULO_OBJETIVO]}"` }] : [];
        case 'propor_contas': {
          const n = Array.isArray(r.achei) ? r.achei.length : 0;
          return [{ texto: n > 0 ? `Li ${plural(n, 'cobrança', 'cobranças')}: ${lista(r.achei)}` : 'Li o material, sem cobrança nova' }];
        }
        case 'confirmar_importacao': {
          const n = Array.isArray(r.adicionadas) ? r.adicionadas.length : 0;
          return [{ texto: n > 0 ? `Adicionando ${plural(n, 'conta', 'contas')}: ${lista(r.adicionadas)}` : POR_FERRAMENTA.confirmar_importacao! }];
        }
        case 'editar_caixa':
          return typeof r.campo === 'string' && num(r.de) !== null && num(r.para) !== null ? [{ texto: `Refazendo o caixa: ${r.campo.toLowerCase()} de ${brl(r.de)} para ${brl(r.para)}` }] : [{ texto: POR_FERRAMENTA.editar_caixa! }];
        case 'adicionar_receita':
          return typeof r.descricao === 'string' && num(r.valorPorMes) !== null ? [{ texto: `Somando a receita "${r.descricao}": ${brl(r.valorPorMes)} por mês` }] : [{ texto: POR_FERRAMENTA.adicionar_receita! }];
        case 'dar_baixa_pelo_extrato':
          return typeof r.credor === 'string' ? [{ texto: `Dando baixa em ${r.credor}${typeof r.valor === 'string' ? `: ${r.valor}` : ''}` }] : [{ texto: POR_FERRAMENTA.dar_baixa_pelo_extrato! }];
        case 'emitir_instrumento':
          return typeof r.credor === 'string' ? [{ texto: `Emitindo o boleto (simulado) de ${r.credor}${typeof r.valor === 'string' ? `: ${r.valor}` : ''}` }] : [];
        case 'conferir_favorecido':
          return typeof r.credor === 'string' ? [{ texto: `Conferindo o favorecido de ${r.credor}` }] : [];
        case 'dividir_pagamento':
          return typeof r.liquidoCredor === 'string' && typeof r.taxa === 'string' ? [{ texto: `Dividindo o pagamento: ${r.liquidoCredor} ao credor e ${r.taxa} de taxa` }] : [];
        case 'buscar_respostas':
          return typeof r.credor === 'string' ? [{ texto: `${r.credor} respondeu: ${r.decisao === 'aceita' ? 'aceitou' : r.decisao === 'contrapoe' ? 'fez uma contraproposta' : 'não aceitou'}` }] : [];
        case 'somar_comprometido':
          return [{ texto: `Somando ${plural(num(r.propostas) ?? 0, 'proposta', 'propostas')}${(num(r.diretos) ?? 0) > 0 ? ` e ${plural(num(r.diretos) ?? 0, 'pagamento direto', 'pagamentos diretos')}` : ''}` }];
        case 'preparar_pagamento_direto': {
          const quem = lista(r.credores);
          return [{ texto: (num(r.boletos) ?? 0) > 0 ? `Montando o boleto e o Pix de ${quem} (exemplo)` : `Montando o Pix de ${quem} (exemplo)` }];
        }
        case 'simular_pix_direto':
          return typeof r.credor === 'string' && typeof r.valor === 'string' ? [{ texto: `Vendo no extrato um Pix de ${r.valor} para ${r.credor} (exemplo)` }] : [];
        case 'cancelar_proposta':
          return typeof r.credor === 'string' ? [{ texto: `Avisando ${r.credor} do cancelamento (simulado)` }] : [];
        case 'liberar_limite':
          return num(r.liberado) !== null ? [{ texto: `Liberando ${brl(r.liberado)} do limite do mês` }] : [];
        default:
          return POR_FERRAMENTA[e.ferramenta] ? [{ texto: POR_FERRAMENTA[e.ferramenta]! }] : [];
      }
    }
    case 'plan': {
      const rec = typeof e.plano.recomendado === 'string' ? NOME_DO_CENARIO[e.plano.recomendado] : undefined;
      return [{ texto: rec ? `Plano pronto: "${rec}" é o recomendado` : 'Montando o plano' }];
    }
    case 'guard':
      return [e.acao === 'bloqueou' ? { texto: 'Barrei algo que não passa nas regras', tom: 'alerta' } : { texto: 'Conferindo as regras de segurança' }];
    default:
      return [];
  }
}

// Compatível com o uso antigo: a primeira etapa do evento, ou null.
export function textoDoPasso(e: Evento): TextoDePasso | null {
  return passosDoEvento(e)[0] ?? null;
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
  let lista = passos;
  let novo = false;
  for (const p of passosDoEvento(e)) {
    if (lista.some((x) => x.texto === p.texto)) continue;
    const id = (lista[lista.length - 1]?.id ?? 0) + 1;
    lista = [...lista, { id, ...p }].slice(-max);
    novo = true;
  }
  return { passos: lista, novo };
}

export function somarPasso(passos: Passo[], e: Evento, max = MAX_PASSOS_NA_TELA): Passo[] {
  return proximoPasso(passos, e, max).passos;
}
