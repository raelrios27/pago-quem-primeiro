import { z } from 'zod';
import { caixaLivre, limite } from '../core/cash';
import { Proveniencia } from '../core/guardian';
import { formatarBRL, type Cents } from '../core/money';
import { caixaDaOnda, conferirOferta, decidirCredor, paraOferta, type OfertaSimples } from '../core/negociacao';
import { descreverOferta } from '../core/resumo';
import type { Divida, Idioma } from '../core/types';
import { cabeNoLimite, desembolsoPorMes } from '../core/wave';
import { EstadoCasoSchema, type EstadoCaso, type OfertaVisivelSchema, type PlanoVisivel, type PropostaVisivel } from './estado';
import { planejar } from './estrategista';
import type { ClienteLLM } from './llm';
import type { Deps } from './ferramentas';
import type { CtxAgente } from './loop';
import { redigirCartas, descreverOfertaNoIdioma } from './redator';
import { Trilha, type Evento, type ResumoTurno } from './trilha';

// Ações do dono por botão. A decisão e as contas são código; o modelo só escreve os textos (Redator).
// O estado vem do cliente e é revalidado a cada ação: oferta que pague menos que a dívida ou que estoure o limite é barrada (G1).

export const AcaoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('aprovar'), cenario: z.enum(['prazo_primeiro', 'menor_custo', 'menos_credores']) }),
  z.object({ tipo: z.literal('contraproposta'), dividaId: z.string().min(1).max(80), decisao: z.enum(['aceitar', 'recusar']) }),
  z.object({ tipo: z.literal('proxima_onda') }),
  z.object({ tipo: z.literal('voltar_ao_plano') }),
]);
export type Acao = z.infer<typeof AcaoSchema>;

// Recusa por regra de negócio: a mensagem é para o dono, em linguagem simples, e o estado não muda.
export class AcaoRecusada extends Error {}

export interface EntradaAcao {
  estado: unknown;
  acao: unknown;
}
export interface DepsAcao {
  llm: ClienteLLM;
  deps: Deps;
  onEvento?: (e: Evento) => void;
}
export interface ResultadoAcao {
  estado: EstadoCaso;
  resposta: string;
  plano: PlanoVisivel | null;
  eventos: Evento[];
  resumo: ResumoTurno;
}

type OfertaVisivel = z.infer<typeof OfertaVisivelSchema>;

const T = (i: Idioma, m: { pt: string; en: string; es: string }) => m[i];
const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;

const simples = (o: { entrada: Cents; parcelas: number; valorParcela: Cents }): OfertaSimples => ({ entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela });
const visivel = (d: Divida, o: OfertaSimples, i: Idioma): OfertaVisivel => ({
  dividaId: d.id,
  credor: d.credorNome,
  oferta: descreverOfertaNoIdioma(i, o),
  entrada: o.entrada,
  parcelas: o.parcelas,
  valorParcela: o.valorParcela,
});

function limiteDaOnda(estado: EstadoCaso): Cents {
  if (!estado.caixa) throw new AcaoRecusada('Falta ler o caixa. Conte as dívidas na conversa primeiro.');
  return limite(caixaLivre(caixaDaOnda(estado.caixa, estado.acordos, estado.onda)));
}

// G1 no que o dono aprova: a soma das ofertas abertas não passa do limite em nenhum mês, mesmo que todas sejam aceitas.
function conferirLimite(ctx: CtxAgente, ofertas: ReturnType<typeof paraOferta>[], lim: Cents, o: string): void {
  const uso = desembolsoPorMes(ofertas);
  if (!cabeNoLimite(ofertas, lim)) {
    const faltam = Math.max(...uso) - lim;
    ctx.trilha.emitir({ tipo: 'guard', regra: 'G1', motivo: `${o}: a soma das ofertas passaria do limite em ${formatarBRL(faltam)}`, acao: 'bloqueou' });
    throw new AcaoRecusada(`Isso passa do limite do mês (${formatarBRL(lim)}) em ${formatarBRL(faltam)}. Nada foi enviado.`);
  }
  ctx.trilha.emitir({ tipo: 'tool_result', agente: 'guardiao', ferramenta: 'conferir_limite', resultado: { limite: lim, piorMes: Math.max(0, ...uso), cabe: true }, origem: 'codigo', ms: 0 });
}

export async function executarAcao(entrada: EntradaAcao, d: DepsAcao): Promise<ResultadoAcao> {
  const acao = AcaoSchema.parse(entrada.acao);
  const estado = EstadoCasoSchema.parse(entrada.estado ?? {});
  const trilha = new Trilha(d.onEvento);
  const ctx: CtxAgente = { llm: d.llm, deps: d.deps, trilha, prov: new Proveniencia() };
  const i = estado.idioma;
  let resposta = '';
  trilha.emitir({ tipo: 'tool_call', agente: 'dono', ferramenta: `botao_${acao.tipo}`, args: acao });

  if (acao.tipo === 'aprovar') {
    if (estado.negociacao) throw new AcaoRecusada('Já existe uma negociação aberta. Responda as contrapropostas ou volte ao plano.');
    const cen = estado.plano?.cenarios.find((c) => c.id === acao.cenario);
    if (!estado.plano || !cen) throw new AcaoRecusada('Monte o plano primeiro, conversando com o agente.');
    if (cen.entram.length === 0) throw new AcaoRecusada('Este cenário não tem nenhuma oferta para enviar.');
    const lim = limiteDaOnda(estado);
    const pares = cen.entram.map((o) => {
      const div = estado.dividas.find((x) => x.id === o.dividaId);
      if (!div) throw new AcaoRecusada('O plano cita uma dívida que não está no caso. Peça um plano novo.');
      const erro = conferirOferta(div, simples(o));
      if (erro) {
        trilha.emitir({ tipo: 'guard', regra: 'oferta', motivo: `oferta de "${div.credorNome}" barrada: ${erro}`, acao: 'bloqueou' });
        throw new AcaoRecusada('Uma das ofertas do plano não é válida. Peça um plano novo.');
      }
      return { div, oferta: simples(o) };
    });
    conferirLimite(ctx, pares.map((p) => paraOferta(p.div.id, p.oferta)), lim, 'aprovação');

    // Credor simulado: a decisão é código. Nada sai de verdade.
    const decisoes = pares.map((p) => {
      trilha.emitir({ tipo: 'tool_call', agente: 'maestro', ferramenta: 'enviar_proposta', args: { credor: p.div.credorNome, oferta: descreverOferta(paraOferta(p.div.id, p.oferta)) } });
      const dec = decidirCredor(p.div, p.oferta, p.div.taxaMes ?? 0);
      trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'enviar_proposta', resultado: { credor: p.div.credorNome, decisao: dec.tipo, simulado: true }, origem: 'simulada', ms: 0 });
      return { ...p, decisao: dec };
    });

    const cartas = await redigirCartas(ctx, decisoes.map((x) => ({ divida: x.div, oferta: x.oferta, decisao: x.decisao })));
    const propostas: PropostaVisivel[] = decisoes.map((x) => {
      const c = cartas.get(x.div.id)!;
      const contra = x.decisao.tipo === 'contrapoe' ? visivel(x.div, x.decisao.contra, x.div.idiomaCredor) : null;
      return {
        dividaId: x.div.id,
        credor: x.div.credorNome,
        idioma: x.div.idiomaCredor,
        oferta: visivel(x.div, x.oferta, x.div.idiomaCredor),
        mensagem: c.proposta,
        resposta: { tipo: x.decisao.tipo === 'aceita' ? 'aceita' : x.decisao.tipo === 'contrapoe' ? 'contrapoe' : 'recusa', texto: c.respostaDoCredor, contra },
        estado: x.decisao.tipo === 'aceita' ? 'aceita' : x.decisao.tipo === 'contrapoe' ? 'contraproposta' : 'recusada',
      };
    });
    estado.negociacao = { cenario: acao.cenario, propostas };
    const n = (e: PropostaVisivel['estado']) => propostas.filter((p) => p.estado === e).length;
    resposta = T(i, {
      pt: `Cenário "${NOME_CENARIO[acao.cenario]}" aprovado. Enviei ${propostas.length} propostas (simulado, nada saiu de verdade): ${n('aceita')} aceita(s), ${n('contraproposta')} contraproposta(s), ${n('recusada')} recusada(s).${n('contraproposta') > 0 ? ' Decida as contrapropostas na aba Propostas.' : ' Veja as respostas na aba Propostas.'}`,
      en: `Scenario "${NOME_CENARIO[acao.cenario]}" approved. I sent ${propostas.length} proposals (simulated, nothing really left): ${n('aceita')} accepted, ${n('contraproposta')} counteroffer(s), ${n('recusada')} refused.`,
      es: `Escenario "${NOME_CENARIO[acao.cenario]}" aprobado. Envié ${propostas.length} propuestas (simulado, nada salió de verdad): ${n('aceita')} aceptada(s), ${n('contraproposta')} contraoferta(s), ${n('recusada')} rechazada(s).`,
    });
  } else if (acao.tipo === 'contraproposta') {
    const neg = estado.negociacao;
    const p = neg?.propostas.find((x) => x.dividaId === acao.dividaId && x.estado === 'contraproposta');
    if (!neg || !p || !p.resposta.contra) throw new AcaoRecusada('Não há contraproposta aberta para esta dívida.');
    if (acao.decisao === 'recusar') {
      p.estado = 'recusada';
      resposta = T(i, {
        pt: `Contraproposta de ${p.credor} recusada. A dívida continua em aberto e entra na próxima onda.`,
        en: `Counteroffer from ${p.credor} declined. The debt stays open for the next wave.`,
        es: `Contraoferta de ${p.credor} rechazada. La deuda sigue abierta para la próxima onda.`,
      });
    } else {
      const div = estado.dividas.find((x) => x.id === p.dividaId);
      if (!div) throw new AcaoRecusada('A dívida não está mais no caso.');
      const contra = simples(p.resposta.contra);
      const erro = conferirOferta(div, contra);
      if (erro) throw new AcaoRecusada('A contraproposta não é válida.');
      const fechadas = neg.propostas.filter((x) => x.estado === 'aceita').map((x) => paraOferta(x.dividaId, simples(x.oferta)));
      conferirLimite(ctx, [...fechadas, paraOferta(div.id, contra)], limiteDaOnda(estado), 'contraproposta');
      p.oferta = p.resposta.contra;
      p.estado = 'aceita';
      resposta = T(i, {
        pt: `Contraproposta de ${p.credor} aceita: ${p.oferta.oferta}. Cabe no limite do mês.`,
        en: `Counteroffer from ${p.credor} accepted: ${p.oferta.oferta}. It fits the monthly limit.`,
        es: `Contraoferta de ${p.credor} aceptada: ${p.oferta.oferta}. Cabe en el límite del mes.`,
      });
    }
  } else if (acao.tipo === 'voltar_ao_plano') {
    if (!estado.negociacao) throw new AcaoRecusada('Não há negociação aberta.');
    estado.negociacao = null;
    resposta = T(i, { pt: 'Negociação cancelada. O plano continua na tela: escolha outro cenário se quiser.', en: 'Negotiation cancelled. The plan is still on screen: pick another scenario if you like.', es: 'Negociación cancelada. El plan sigue en pantalla: elige otro escenario si quieres.' });
  } else {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Não há negociação para fechar.');
    if (neg.propostas.some((x) => x.estado === 'contraproposta')) throw new AcaoRecusada('Ainda há contrapropostas sem resposta. Aceite ou recuse cada uma.');
    const fechadas = neg.propostas.filter((x) => x.estado === 'aceita');
    if (fechadas.length === 0) throw new AcaoRecusada('Nenhum credor aceitou. Volte ao plano e escolha outro cenário.');
    for (const p of fechadas) estado.acordos.push({ dividaId: p.dividaId, credor: p.credor, entrada: p.oferta.entrada, parcelas: p.oferta.parcelas, valorParcela: p.oferta.valorParcela, onda: estado.onda });
    const ids = new Set(fechadas.map((p) => p.dividaId));
    estado.dividas = estado.dividas.filter((x) => !ids.has(x.id));
    estado.negociacao = null;
    estado.plano = null;
    estado.onda += 1;
    if (estado.dividas.length === 0) {
      resposta = T(i, { pt: 'Onda fechada. Todas as dívidas têm acordo. As parcelas dos acordos contam como parcelas em curso nos próximos meses.', en: 'Wave closed. Every debt has an agreement.', es: 'Onda cerrada. Todas las deudas tienen acuerdo.' });
    } else {
      const pr = await planejar(ctx, estado, { usarModelo: false });
      estado.plano = pr.visivel;
      trilha.emitir({ tipo: 'plan', plano: pr.visivel });
      const rec = pr.centrais[pr.visivel.recomendado];
      resposta = T(i, {
        pt: `Onda fechada. No mês seguinte (onda ${estado.onda}) o limite é ${formatarBRL(pr.limite)}, já descontando as parcelas dos acordos. Montei o plano das dívidas que sobraram (só com código, sem modelo): recomendado "${NOME_CENARIO[pr.visivel.recomendado]}" com ${rec.onda.entram.length} oferta(s).`,
        en: `Wave closed. Next month (wave ${estado.onda}) the limit is ${formatarBRL(pr.limite)}, after the installments of the agreements. I built the plan for the remaining debts.`,
        es: `Onda cerrada. El mes siguiente (onda ${estado.onda}) el límite es ${formatarBRL(pr.limite)}, descontando las cuotas de los acuerdos. Armé el plan de las deudas restantes.`,
      });
    }
  }

  estado.historico = [...estado.historico, { papel: 'agente' as const, texto: resposta }].slice(-20);
  const resumo = trilha.resumo();
  trilha.emitir({ tipo: 'done', resumo });
  return { estado, resposta, plano: estado.plano, eventos: trilha.eventos, resumo };
}
