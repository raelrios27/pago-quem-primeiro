import { z } from 'zod';
import { caixaLivre, limite } from '../core/cash';
import { CategoriaIdSchema, RespostaCoberturaSchema, categoria, dividaDaCobertura, dividasDaCategoria } from '../core/cobertura';
import { Proveniencia } from '../core/guardian';
import { formatarBRL, type Cents } from '../core/money';
import { cnpjSinteticoDe, conferirFavorecido, consultarCnpjSimulado, formatarCnpj } from '../core/cnpj';
import { ROTULO_FAIXA, faixaDaOferta, ofertaAjustada } from '../core/ajuste';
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

// O dono ajusta entrada (em reais) e número de parcelas; a parcela é conta de código.
const AjusteSchema = z.object({
  dividaId: z.string().min(1).max(80),
  entradaReais: z.number().min(0).max(10_000_000),
  parcelas: z.number().int().min(0).max(24),
});
const CenarioAcao = z.enum(['prazo_primeiro', 'menor_custo', 'menos_credores']);

export const AcaoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('aprovar'), cenario: CenarioAcao, ajustes: z.array(AjusteSchema).max(30).optional() }),
  z.object({ tipo: z.literal('conferir_ajuste'), cenario: CenarioAcao, ajustes: z.array(AjusteSchema).max(30) }),
  z.object({ tipo: z.literal('contraproposta'), dividaId: z.string().min(1).max(80), decisao: z.enum(['aceitar', 'recusar']) }),
  z.object({ tipo: z.literal('proxima_onda') }),
  z.object({ tipo: z.literal('voltar_ao_plano') }),
  // Pagamento simulado: fechar os acordos aceitos, marcar cada pagamento e avançar o mês.
  z.object({ tipo: z.literal('fechar_acordos') }),
  z.object({ tipo: z.literal('pagamento'), dividaId: z.string().min(1).max(80), resultado: z.enum(['pago', 'nao_pago']), adulterado: z.boolean().optional() }),
  z.object({ tipo: z.literal('avancar_mes') }),
  z.object({
    tipo: z.literal('cobertura'),
    categoria: CategoriaIdSchema,
    resposta: RespostaCoberturaSchema,
    // Só para "tenho": a dívida que a pergunta abre. Valor em reais, taxa em % ao mês (opcional).
    credorNome: z.string().trim().min(1).max(80).optional(),
    valorReais: z.number().positive().max(10_000_000).optional(),
    taxaMesPct: z.number().min(0).max(100).nullable().optional(),
    uniao: z.boolean().optional(),
  }),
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

// Ofertas do cenário com os ajustes do dono por cima. Só ajusta dívida que já está no cenário.
function ofertasComAjustes(estado: EstadoCaso, cen: NonNullable<EstadoCaso['plano']>['cenarios'][number], ajustes: z.infer<typeof AjusteSchema>[] | undefined) {
  return cen.entram.map((o) => {
    const div = estado.dividas.find((x) => x.id === o.dividaId);
    if (!div) throw new AcaoRecusada('O plano cita uma dívida que não está no caso. Peça um plano novo.');
    const a = ajustes?.find((x) => x.dividaId === o.dividaId);
    if (a && a.entradaReais * 100 > div.principal) throw new AcaoRecusada(`A entrada de ${div.credorNome} passa do valor da dívida.`);
    const oferta = a ? ofertaAjustada(div, { entrada: Math.round(a.entradaReais * 100), parcelas: a.parcelas }) : simples(o);
    return { div, oferta, ajustada: a !== undefined };
  });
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
    const pares = ofertasComAjustes(estado, cen, acao.ajustes).map((p) => {
      const erro = conferirOferta(p.div, p.oferta);
      if (erro) {
        trilha.emitir({ tipo: 'guard', regra: 'oferta', motivo: `oferta de "${p.div.credorNome}" barrada: ${erro}`, acao: 'bloqueou' });
        throw new AcaoRecusada(p.ajustada ? `O ajuste de ${p.div.credorNome} não é válido: ${erro}.` : 'Uma das ofertas do plano não é válida. Peça um plano novo.');
      }
      if (p.ajustada) trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'ajustar_proposta', resultado: { credor: p.div.credorNome, oferta: descreverOferta(paraOferta(p.div.id, p.oferta)) }, origem: 'codigo', ms: 0 });
      return { div: p.div, oferta: p.oferta };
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
  } else if (acao.tipo === 'conferir_ajuste') {
    // Só confere: não envia nada e não muda o estado. Mostra se cabe no limite (G1) e a faixa, sem expor o piso do credor.
    const cen = estado.plano?.cenarios.find((c) => c.id === acao.cenario);
    if (!estado.plano || !cen) throw new AcaoRecusada('Monte o plano primeiro, conversando com o agente.');
    const lim = limiteDaOnda(estado);
    const itens = ofertasComAjustes(estado, cen, acao.ajustes);
    const linhas: string[] = [];
    for (const p of itens) {
      const erro = conferirOferta(p.div, p.oferta);
      const total = p.oferta.entrada + p.oferta.parcelas * p.oferta.valorParcela;
      linhas.push(erro ? `- ${p.div.credorNome}: ajuste inválido (${erro}).` : `- ${p.div.credorNome}: ${descreverOferta(paraOferta(p.div.id, p.oferta))}, total ${formatarBRL(total)}. Faixa: ${ROTULO_FAIXA[faixaDaOferta(p.div, p.oferta)]}.`);
    }
    const pares = itens.map((p) => paraOferta(p.div.id, p.oferta));
    const pior = Math.max(0, ...desembolsoPorMes(pares));
    const cabe = cabeNoLimite(pares, lim);
    trilha.emitir({ tipo: 'tool_result', agente: 'guardiao', ferramenta: 'conferir_limite', resultado: { limite: lim, piorMes: pior, cabe }, origem: 'codigo', ms: 0 });
    resposta = `Conferi o cenário "${NOME_CENARIO[acao.cenario]}" com os seus ajustes (nada foi enviado):\n${linhas.join('\n')}\n${cabe ? `Cabe no limite do mês: o pior mês usa ${formatarBRL(pior)} de ${formatarBRL(lim)}.` : `Não cabe no limite do mês: o pior mês usa ${formatarBRL(pior)} e o limite é ${formatarBRL(lim)}. Reduza a entrada ou aumente as parcelas.`}`;
  } else if (acao.tipo === 'cobertura') {
    // Cobertura: tudo em código, sem modelo. "tenho" lança a dívida, "não sei" vira lacuna marcada no plano.
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de mudar as dívidas.');
    const cat = categoria(acao.categoria);
    const jaLancadas = dividasDaCategoria(estado.dividas, acao.categoria);
    if (acao.resposta === 'tenho') {
      if (!acao.credorNome || !acao.valorReais) throw new AcaoRecusada('Diga com quem é a dívida e quanto é, em reais.');
      if (estado.dividas.length >= 30) throw new AcaoRecusada('O caso já tem o máximo de dívidas.');
      const n = Math.max(0, ...jaLancadas.map((d) => Number(d.id.split('-').at(-1)) || 0)) + 1;
      const nova = dividaDaCobertura(acao.categoria, n, { credorNome: acao.credorNome, valorReais: acao.valorReais, taxaMesPct: acao.taxaMesPct, uniao: acao.uniao });
      estado.dividas = [...estado.dividas, nova];
      estado.cobertura = { ...estado.cobertura, [acao.categoria]: 'tenho' };
      trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'lancar_divida', resultado: { categoria: cat.titulo, credor: nova.credorNome, selo: nova.selo, prazoDuro: nova.prazoDuro }, origem: 'codigo', ms: 0 });
      if (nova.prazoDuro) trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'regras_editais', resultado: { prazoDuro: nova.prazoDuro }, origem: 'codigo', ms: 0 });
      const descartou = estado.plano !== null;
      estado.plano = null;
      resposta = T(i, {
        pt: `Lancei a dívida com ${nova.credorNome} (${formatarBRL(nova.principal)}), marcada como dita por você.${nova.prazoDuro ? ` Ela tem prazo duro: ${nova.prazoDuro.motivo}.` : ''}${descartou ? ' O plano anterior foi descartado porque as dívidas mudaram: peça um plano novo.' : ''}`,
        en: `Logged the debt with ${nova.credorNome} (${formatarBRL(nova.principal)}), marked as stated by you.${descartou ? ' The previous plan was discarded because the debts changed.' : ''}`,
        es: `Registré la deuda con ${nova.credorNome} (${formatarBRL(nova.principal)}), marcada como dicha por ti.${descartou ? ' El plan anterior se descartó porque las deudas cambiaron.' : ''}`,
      });
    } else {
      if (jaLancadas.length > 0) throw new AcaoRecusada(`Já há dívida lançada em "${cat.titulo}". Remova a dívida antes de mudar a resposta.`);
      estado.cobertura = { ...estado.cobertura, [acao.categoria]: acao.resposta };
      trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'marcar_resposta', resultado: { categoria: cat.titulo, resposta: acao.resposta }, origem: 'codigo', ms: 0 });
      const gov = acao.categoria === 'impostos' && acao.resposta === 'nao_sei';
      resposta = T(i, {
        pt: acao.resposta === 'nao_tenho' ? `Anotei: sem dívida em "${cat.titulo}".` : `Anotei como lacuna: "${cat.titulo}" não verificado.${gov ? ' Dívida com o governo: não verificada. Confira no Regularize (PGFN) e no e-CAC (Receita Federal).' : ` Onde conferir: ${cat.ondeConferir}.`} O plano vai avisar que usa dados incompletos.`,
        en: acao.resposta === 'nao_tenho' ? `Noted: no debt in "${cat.titulo}".` : `Noted as a gap: "${cat.titulo}" not verified. The plan will say it uses incomplete data.`,
        es: acao.resposta === 'nao_tenho' ? `Anotado: sin deuda en "${cat.titulo}".` : `Anotado como laguna: "${cat.titulo}" no verificado. El plan avisará que usa datos incompletos.`,
      });
    }
  } else if (acao.tipo === 'voltar_ao_plano') {
    if (!estado.negociacao) throw new AcaoRecusada('Não há negociação aberta.');
    estado.negociacao = null;
    resposta = T(i, { pt: 'Negociação cancelada. O plano continua na tela: escolha outro cenário se quiser.', en: 'Negotiation cancelled. The plan is still on screen: pick another scenario if you like.', es: 'Negociación cancelada. El plan sigue en pantalla: elige otro escenario si quieres.' });
  } else if (acao.tipo === 'fechar_acordos') {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Não há negociação para fechar.');
    if (neg.propostas.some((x) => x.estado === 'contraproposta')) throw new AcaoRecusada('Ainda há contrapropostas sem resposta. Aceite ou recuse cada uma.');
    const fechadas = neg.propostas.filter((x) => x.estado === 'aceita');
    if (fechadas.length === 0) throw new AcaoRecusada('Nenhum credor aceitou. Volte ao plano e escolha outro cenário.');
    const linhas: string[] = [];
    for (const p of fechadas) {
      const div = estado.dividas.find((x) => x.id === p.dividaId);
      if (!div) throw new AcaoRecusada('A dívida de um acordo não está mais no caso.');
      const rede = div.tipoCredor !== 'informal';
      const cnpj = cnpjSinteticoDe(div.credorNome);
      const semEntrada = p.oferta.entrada === 0;
      estado.acordos.push({
        dividaId: div.id, credor: p.credor, entrada: p.oferta.entrada, parcelas: p.oferta.parcelas, valorParcela: p.oferta.valorParcela, onda: estado.onda,
        caminho: rede ? 'rede' : 'informal',
        situacao: semEntrada ? (p.oferta.parcelas > 0 ? 'em_dia' : 'quitado') : 'aguardando_pagamento',
        entradaPaga: semEntrada, pagas: 0, vencidaPendente: false,
        instrumento: rede ? { tipo: 'boleto_simulado', favorecidoNome: div.credorNome, favorecidoCnpj: cnpj } : null,
        divida: div,
      });
      if (rede) {
        const c = consultarCnpjSimulado(cnpj, div.credorNome);
        trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'cnpj', resultado: c, origem: 'simulada', ms: 0 });
        trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'emitir_instrumento', resultado: { credor: div.credorNome, tipo: 'boleto simulado', favorecido: formatarCnpj(cnpj), valor: formatarBRL(p.oferta.entrada) }, origem: 'simulada', ms: 0 });
      }
      linhas.push(`- ${div.credorNome}: entrada de ${formatarBRL(p.oferta.entrada)}${rede ? ' (boleto simulado, favorecido conferido contra o CNPJ do credor)' : ' (combinado fora da rede: você confirma com "Paguei")'}.`);
    }
    const ids = new Set(fechadas.map((p) => p.dividaId));
    estado.dividas = estado.dividas.filter((x) => !ids.has(x.id));
    estado.negociacao = null;
    estado.plano = null;
    resposta = `Fechei ${fechadas.length} acordo(s) (simulado). Cada um fica aguardando pagamento e mantém a reserva no caixa do mês:\n${linhas.join('\n')}\nNa aba Pagamentos, simule o pagamento da entrada (ou o não pagamento). Depois avance o mês para as parcelas vencerem.`;
  } else if (acao.tipo === 'pagamento') {
    const a = estado.acordos.find((x) => x.dividaId === acao.dividaId && (x.situacao === 'aguardando_pagamento' || x.vencidaPendente));
    if (!a) throw new AcaoRecusada('Não há pagamento aberto para este acordo.');
    const item = a.situacao === 'aguardando_pagamento' ? 'entrada' : 'parcela';
    const valor = item === 'entrada' ? a.entrada : a.valorParcela;
    const nomeItem = item === 'entrada' ? 'a entrada' : `a parcela ${a.pagas + 1} de ${a.parcelas}`;
    if (acao.resultado === 'nao_pago') {
      // O não pagamento de qualquer item derruba o acordo: libera a reserva, a dívida volta e o plano é refeito.
      // HIPÓTESE de demonstração: a dívida volta pelo valor original menos o que já foi pago, sem multa.
      if (!a.divida) throw new AcaoRecusada('Este acordo não guarda a dívida de origem: não dá para refazer o plano.');
      const pago = (a.entradaPaga ? a.entrada : 0) + a.pagas * a.valorParcela;
      const saldo = Math.max(0, a.divida.principal - pago);
      a.situacao = 'derrubado';
      a.vencidaPendente = false;
      if (saldo > 0) estado.dividas.push({ ...a.divida, principal: saldo });
      trilha.emitir({ tipo: 'guard', regra: 'pagamento', motivo: `${nomeItem} de "${a.credor}" não foi paga: o acordo caiu e a reserva foi liberada`, acao: 'alerta' });
      let extra = '';
      if (estado.dividas.length > 0) {
        const pr = await planejar(ctx, estado, { usarModelo: false });
        estado.plano = pr.visivel;
        trilha.emitir({ tipo: 'plan', plano: pr.visivel });
        extra = ` Refiz o plano com o limite de ${formatarBRL(pr.limite)} (só com código, sem modelo): recomendado "${NOME_CENARIO[pr.visivel.recomendado]}".`;
      }
      resposta = `Você marcou que ${nomeItem} de ${a.credor} (${formatarBRL(valor)}) não foi paga. O acordo caiu e a reserva foi liberada. ${saldo > 0 ? `A dívida volta com saldo de ${formatarBRL(saldo)} (valor original menos o que já foi pago, sem multa: hipótese de demonstração).` : 'O que já foi pago cobre a dívida original, então ela não volta.'}${extra}`;
    } else {
      if (a.caminho === 'rede') {
        const original = cnpjSinteticoDe(a.divida?.credorNome ?? a.credor);
        // Demonstração do G12: "boleto adulterado" troca o favorecido por outro CNPJ, e o Guardião barra.
        const usado = acao.adulterado ? cnpjSinteticoDe(`${a.credor} (favorecido trocado)`) : a.instrumento?.favorecidoCnpj ?? '';
        const conf = conferirFavorecido(usado, original);
        if (!conf.ok) {
          trilha.emitir({ tipo: 'guard', regra: 'G12', motivo: `pagamento a "${a.credor}" barrado: ${conf.motivo}`, acao: 'bloqueou' });
          throw new AcaoRecusada(`Pagamento barrado pelo Guardião (G12): ${conf.motivo}. Nada foi pago. Peça um boleto novo ao credor, direto pelo canal oficial dele.`);
        }
        trilha.emitir({ tipo: 'tool_result', agente: 'guardiao', ferramenta: 'conferir_favorecido', resultado: { credor: a.credor, favorecido: formatarCnpj(usado), confere: true }, origem: 'codigo', ms: 0 });
      }
      if (item === 'entrada') {
        a.entradaPaga = true;
        a.situacao = a.parcelas > 0 ? 'em_dia' : 'quitado';
      } else {
        a.pagas += 1;
        a.vencidaPendente = false;
        if (a.pagas >= a.parcelas) a.situacao = 'quitado';
      }
      trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'registrar_pagamento', resultado: { credor: a.credor, item: nomeItem, valor: formatarBRL(valor), caminho: a.caminho }, origem: 'simulada', ms: 0 });
      const faltam = a.parcelas - a.pagas;
      resposta = `Registrei ${nomeItem} de ${a.credor} (${formatarBRL(valor)}) como paga (simulado, nenhum dinheiro se moveu).${a.caminho === 'informal' ? ' Como foi combinado fora da rede, quem confirma é você: o app não consegue conferir.' : ''}${a.situacao === 'quitado' ? ' Acordo quitado.' : item === 'entrada' ? ` Restam ${faltam} parcela(s) de ${formatarBRL(a.valorParcela)}.` : ` Restam ${faltam} parcela(s).`}`;
    }
  } else if (acao.tipo === 'avancar_mes') {
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche os acordos ou volte ao plano antes de avançar o mês.');
    if (estado.acordos.length === 0) throw new AcaoRecusada('Não há acordos para acompanhar.');
    if (estado.acordos.some((x) => x.situacao === 'aguardando_pagamento')) throw new AcaoRecusada('Há entrada aguardando pagamento. Marque como paga ou não paga antes de avançar o mês.');
    if (estado.acordos.some((x) => x.vencidaPendente)) throw new AcaoRecusada('Há parcela vencida sem resposta. Marque como paga ou não paga antes de avançar o mês.');
    if (estado.onda >= 12) throw new AcaoRecusada('A demonstração vai até o mês 12.');
    estado.onda += 1;
    const vencem: string[] = [];
    for (const x of estado.acordos) {
      const k = estado.onda - x.onda;
      if (x.situacao === 'em_dia' && k >= 1 && k <= x.parcelas) {
        x.vencidaPendente = true;
        vencem.push(`${x.credor}: parcela ${k} de ${x.parcelas}, ${formatarBRL(x.valorParcela)}`);
      }
    }
    let extra = '';
    if (estado.dividas.length > 0) {
      const pr = await planejar(ctx, estado, { usarModelo: false });
      estado.plano = pr.visivel;
      trilha.emitir({ tipo: 'plan', plano: pr.visivel });
      extra = ` Montei o plano das dívidas que sobraram para o mês ${estado.onda}, com limite de ${formatarBRL(pr.limite)} (só com código, sem modelo).`;
    }
    resposta = `Avancei para o mês ${estado.onda}. ${vencem.length > 0 ? `Vencem: ${vencem.join('; ')}. Marque cada uma como paga ou não paga na aba Pagamentos.` : 'Nenhuma parcela vence neste mês.'}${extra}`;
  } else {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Não há negociação para fechar.');
    if (neg.propostas.some((x) => x.estado === 'contraproposta')) throw new AcaoRecusada('Ainda há contrapropostas sem resposta. Aceite ou recuse cada uma.');
    const fechadas = neg.propostas.filter((x) => x.estado === 'aceita');
    if (fechadas.length === 0) throw new AcaoRecusada('Nenhum credor aceitou. Volte ao plano e escolha outro cenário.');
    for (const p of fechadas) estado.acordos.push({ dividaId: p.dividaId, credor: p.credor, entrada: p.oferta.entrada, parcelas: p.oferta.parcelas, valorParcela: p.oferta.valorParcela, onda: estado.onda, caminho: 'rede', situacao: 'em_dia', entradaPaga: true, pagas: 0, vencidaPendente: false, instrumento: null, divida: null });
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
