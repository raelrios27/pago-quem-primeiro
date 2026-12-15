import { z } from 'zod';
import { caixaLivre, limite } from '../core/cash';
import { CategoriaIdSchema, RespostaCoberturaSchema, categoria, dividaDaCobertura, dividasDaCategoria } from '../core/cobertura';
import { Proveniencia } from '../core/guardian';
import { formatarBRL, reais, type Cents } from '../core/money';
import { ObjetivoSchema, ROTULO_OBJETIVO, type Objetivo } from '../core/objetivo';
import { RESPONSAVEL, dataBR, diasEntre, DATA_DA_SIMULACAO, totalDasContas, situacaoDoVencimento } from '../core/retrato';
import { CAIXA_DO_RETRATO, CONTAS_DONA_MARIA, dividasDoRetrato } from '../fixtures/retrato';
import { TodosFalharam } from './compat';
import { cnpjSinteticoDe, conferirFavorecido, consultarCnpjSimulado, formatarCnpj } from '../core/cnpj';
import { ROTULO_FAIXA, faixaDaOferta, ofertaAjustada } from '../core/ajuste';
import { ofertaPorTotal } from '../core/proposta';
import { caixaDaOnda, conferirOferta, decidirCredor, paraOferta, type OfertaSimples } from '../core/negociacao';
import { descreverOferta } from '../core/resumo';
import type { Divida, Idioma } from '../core/types';
import { cabeNoLimite, desembolsoPorMes } from '../core/wave';
import { ROTULO_TAXA, dividirPagamento } from '../core/taxa';
import { EstadoCasoSchema, type EstadoCaso, type OfertaVisivelSchema, type OrigemImportacao, type PlanoVisivel, type PropostaVisivel } from './estado';
import { planejar } from './estrategista';
import type { ClienteLLM } from './llm';
import type { Deps } from './ferramentas';
import type { CtxAgente } from './loop';
import { redigirCartas, descreverOfertaNoIdioma } from './redator';
import { consultarCnpjBrasilApi } from './receita';
import { lerDocumentos } from './importacao';
import { mesmoCredor } from './leitor';
import { SaidaInvalida } from './subagente';
import { usarFerramenta } from './loop';
import type { Documento } from '../fixtures/importacoes';
import { Trilha, type Evento, type ResumoTurno } from './trilha';

// Ações do dono por botão. A decisão e as contas são código; o modelo só escreve os textos (Redator).
// O estado vem do cliente e é revalidado a cada ação: oferta que pague menos que a dívida ou que estoure o limite é barrada (G1).

// O dono ajusta entrada (em reais) e número de parcelas; a parcela é conta de código.
// Com totalReais, o dono escolheu quanto paga no total (à vista ou parcelado); sem ele vale o jeito antigo (entrada + parcelas com juros).
const AjusteSchema = z.object({
  dividaId: z.string().min(1).max(80),
  entradaReais: z.number().min(0).max(10_000_000),
  parcelas: z.number().int().min(0).max(24),
  totalReais: z.number().positive().max(10_000_000).optional(),
});
const CenarioAcao = z.enum(['prazo_primeiro', 'menor_custo', 'menos_credores']);

export const AcaoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('aprovar'), cenario: CenarioAcao, ajustes: z.array(AjusteSchema).max(30).optional() }),
  z.object({ tipo: z.literal('conferir_ajuste'), cenario: CenarioAcao, ajustes: z.array(AjusteSchema).max(30) }),
  z.object({ tipo: z.literal('contraproposta'), dividaId: z.string().min(1).max(80), decisao: z.enum(['aceitar', 'recusar']) }),
  z.object({ tipo: z.literal('voltar_ao_plano') }),
  // Pagamento simulado: fechar os acordos aceitos, marcar cada pagamento e avançar o mês.
  z.object({ tipo: z.literal('fechar_acordos') }),
  z.object({
    tipo: z.literal('pagamento'),
    dividaId: z.string().min(1).max(80),
    resultado: z.enum(['pago', 'nao_pago']),
    adulterado: z.boolean().optional(),
    // Credor na rede: pagar pela conta digital (divide na hora) ou por fora (direto ao credor, com confirmação dos dois lados).
    meio: z.enum(['conta_serasa', 'por_fora']).optional(),
    comprovante: z.string().trim().min(3).max(80).optional(),
  }),
  // Cadastro do credor: consulta o CNPJ na BrasilAPI (API real, dados públicos). Não guarda nada no estado.
  z.object({ tipo: z.literal('consultar_cnpj'), cnpj: z.string().trim().min(1).max(24) }),
  // O credor confirma (ou nega) que recebeu um pagamento feito por fora.
  z.object({ tipo: z.literal('credor_confirma'), movimentoId: z.string().min(1).max(40), recebeu: z.boolean() }),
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
    vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  // Jornada nova: conexão bancária simulada, caixa editável com registro, receita extra e o objetivo do dono.
  z.object({ tipo: z.literal('conectar') }),
  // Lado do credor (simulado): a aba "Ver como credor" controla a resposta; a Dona Maria pode mandar uma nova proposta.
  z.object({ tipo: z.literal('credor_responde'), dividaId: z.string().min(1).max(80), decisao: z.enum(['aceitar', 'contrapropor', 'recusar']), entradaReais: z.number().min(0).max(10_000_000).optional(), parcelas: z.number().int().min(0).max(24).optional() }),
  z.object({ tipo: z.literal('nova_proposta'), dividaId: z.string().min(1).max(80), entradaReais: z.number().min(0).max(10_000_000), parcelas: z.number().int().min(0).max(24), totalReais: z.number().positive().max(10_000_000).optional() }),
  z.object({ tipo: z.literal('editar_caixa'), campo: z.enum(['entradas', 'saidasEssenciais', 'parcelasEmCurso']), valorReais: z.number().min(0).max(10_000_000) }),
  z.object({ tipo: z.literal('adicionar_receita'), descricao: z.string().trim().min(1).max(60), valorReais: z.number().positive().max(10_000_000) }),
  z.object({ tipo: z.literal('objetivo'), objetivo: ObjetivoSchema }),
  // Levantamento além do banco (tudo simulado e com confirmação): o agente lê o e-mail ou uma foto de exemplo e propõe contas novas.
  z.object({ tipo: z.literal('ler_email') }),
  z.object({ tipo: z.literal('ler_foto'), exemplo: z.enum(['caderno', 'boleto']) }),
  z.object({ tipo: z.literal('confirmar_importacao') }),
  z.object({ tipo: z.literal('descartar_importacao') }),
  z.object({ tipo: z.literal('fechar_levantamento') }),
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
  agora?: () => Date; // relógio injetável: o registro do caixa grava a hora real
}
// Botões que o agente oferece junto da resposta (ele abre a conversa e propõe o próximo passo).
export interface BotaoSugerido {
  rotulo: string;
  acao: Acao;
}
export interface ResultadoAcao {
  estado: EstadoCaso;
  resposta: string;
  botoes?: BotaoSugerido[];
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
    if (a && a.totalReais === undefined && a.entradaReais * 100 > div.principal) throw new AcaoRecusada(`A entrada de ${div.credorNome} passa do valor da dívida.`);
    const oferta = !a ? simples(o) : a.totalReais !== undefined ? ofertaPorTotal({ total: Math.round(a.totalReais * 100), entrada: Math.round(a.entradaReais * 100), parcelas: a.parcelas }) : ofertaAjustada(div, { entrada: Math.round(a.entradaReais * 100), parcelas: a.parcelas });
    return { div, oferta, ajustada: a !== undefined, daDona: a?.totalReais !== undefined };
  });
}

const RESPONDEU = { aceita: 'aceita', contrapoe: 'contraproposta', recusa: 'recusada' } as const;

function propostaVisivel(div: Divida, oferta: OfertaSimples, dec: ReturnType<typeof decidirCredor>, carta: { proposta: string; respostaDoCredor: string }): PropostaVisivel {
  const tipo = dec.tipo === 'aceita' ? 'aceita' : dec.tipo === 'contrapoe' ? 'contrapoe' : 'recusa';
  return {
    dividaId: div.id,
    credor: div.credorNome,
    idioma: div.idiomaCredor,
    oferta: visivel(div, oferta, div.idiomaCredor),
    mensagem: carta.proposta,
    resposta: { tipo, texto: carta.respostaDoCredor, contra: dec.tipo === 'contrapoe' ? visivel(div, dec.contra, div.idiomaCredor) : null },
    estado: RESPONDEU[tipo],
  };
}

const menorEntrada = (c: NonNullable<EstadoCaso['caixa']>): Cents => (c.entradasUltimos3Meses.length > 0 ? Math.min(...c.entradasUltimos3Meses) : 0);

function registrar(estado: EstadoCaso, d: DepsAcao, campo: string, de: Cents | null, para: Cents, responsavel: string, motivo?: string): void {
  const quando = (d.agora?.() ?? new Date()).toISOString();
  estado.logCaixa = [...estado.logCaixa, { quando, campo, de, para, responsavel, ...(motivo ? { motivo } : {}) }].slice(-200);
}

// Depois de mudar o caixa, o plano que estava na tela é refeito só com código (sem gastar cota do modelo).
async function atualizarSugestoes(ctx: CtxAgente, estado: EstadoCaso): Promise<string> {
  if (!estado.plano || estado.dividas.length === 0) return '';
  const pr = await planejar(ctx, estado, { usarModelo: false });
  estado.plano = pr.visivel;
  ctx.trilha.emitir({ tipo: 'plan', plano: pr.visivel });
  return ` Atualizei as sugestões com o novo caixa: o limite do mês agora é ${formatarBRL(pr.limite)}.`;
}

const BOTOES_OBJETIVO: BotaoSugerido[] = (['evitar_corte', 'menor_custo', 'menos_credores', 'decidir_por_mim'] as const).map((o) => ({ rotulo: ROTULO_OBJETIVO[o], acao: { tipo: 'objetivo', objetivo: o } }));

const ROTULO_ORIGEM: Record<OrigemImportacao, string> = { email: 'Procurar no meu e-mail (simulado)', foto_caderno: 'Foto do meu caderno (exemplo)', foto_boleto: 'Foto de um boleto (exemplo)' };
const ACAO_DA_ORIGEM: Record<OrigemImportacao, Acao> = { email: { tipo: 'ler_email' }, foto_caderno: { tipo: 'ler_foto', exemplo: 'caderno' }, foto_boleto: { tipo: 'ler_foto', exemplo: 'boleto' } };
const TITULO_ORIGEM: Record<OrigemImportacao, string> = { email: 'o seu e-mail', foto_caderno: 'a foto do caderno', foto_boleto: 'a foto do boleto' };

// O que ainda dá para a dona pedir ao agente ler, mais a saída "pode seguir".
function botoesDoLevantamento(estado: EstadoCaso): BotaoSugerido[] {
  const faltam = (['email', 'foto_caderno', 'foto_boleto'] as const).filter((o) => !estado.importacoesFeitas.includes(o));
  return [
    ...faltam.map((o) => ({ rotulo: ROTULO_ORIGEM[o], acao: ACAO_DA_ORIGEM[o] })),
    { rotulo: estado.importacoesFeitas.length > 0 ? 'Está completo, continuar' : 'Não preciso, continuar', acao: { tipo: 'fechar_levantamento' } as Acao },
  ];
}

const mesmoCredorEValor = (a: Divida, b: Divida) => a.principal === b.principal && mesmoCredor(a.credorNome, b.credorNome);
const nContas = (k: number) => `${k} ${k === 1 ? 'conta' : 'contas'}`;

export async function executarAcao(entrada: EntradaAcao, d: DepsAcao): Promise<ResultadoAcao> {
  const acao = AcaoSchema.parse(entrada.acao);
  const estado = EstadoCasoSchema.parse(entrada.estado ?? {});
  const trilha = new Trilha(d.onEvento);
  const ctx: CtxAgente = { llm: d.llm, deps: d.deps, trilha, prov: new Proveniencia() };
  const i = estado.idioma;
  let resposta = '';
  let botoes: BotaoSugerido[] | undefined;
  trilha.emitir({ tipo: 'tool_call', agente: 'dono', ferramenta: `botao_${acao.tipo}`, args: acao });

  if (acao.tipo === 'aprovar') {
    if (estado.negociacao) throw new AcaoRecusada('Já existe uma negociação aberta. Responda as contrapropostas ou volte ao plano.');
    const cen = estado.plano?.cenarios.find((c) => c.id === acao.cenario);
    if (!estado.plano || !cen) throw new AcaoRecusada('Monte o plano primeiro, conversando com o agente.');
    if (cen.entram.length === 0) throw new AcaoRecusada('Este cenário não tem nenhuma oferta para enviar.');
    const lim = limiteDaOnda(estado);
    const pares = ofertasComAjustes(estado, cen, acao.ajustes).map((p) => {
      const erro = conferirOferta(p.div, p.oferta, { dona: p.daDona });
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
    const q = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;
    resposta = T(i, {
      pt: `Mandei ${propostas.length === 1 ? 'a proposta' : `${propostas.length} propostas`}. É tudo simulado, nada saiu de verdade.\nRespostas: ${q(n('aceita'), 'aceita', 'aceitas')}, ${q(n('contraproposta'), 'contraproposta', 'contrapropostas')}, ${q(n('recusada'), 'recusada', 'recusadas')}.${n('contraproposta') > 0 ? '\nFalta você decidir as contrapropostas.' : ''}`,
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
  } else if (acao.tipo === 'credor_responde') {
    // Lado do credor (SIMULADO): o dono da demonstração escolhe como o credor responde. A conta da contraproposta é código.
    const neg = estado.negociacao;
    const p = neg?.propostas.find((x) => x.dividaId === acao.dividaId);
    if (!neg || !p) throw new AcaoRecusada('Ainda não há proposta para este credor. Aprove um cenário para as propostas chegarem.');
    if (p.resposta.tipo === 'contrapoe' && p.estado !== 'contraproposta') throw new AcaoRecusada('A Dona Maria já respondeu a esta contraproposta. Para recomeçar, ela manda uma nova proposta.');
    const div = estado.dividas.find((x) => x.id === p.dividaId);
    if (!div) throw new AcaoRecusada('A dívida não está mais no caso.');
    if (acao.decisao === 'aceitar') {
      const outras = neg.propostas.filter((x) => x.estado === 'aceita' && x.dividaId !== p.dividaId).map((x) => paraOferta(x.dividaId, simples(x.oferta)));
      conferirLimite(ctx, [...outras, paraOferta(div.id, simples(p.oferta))], limiteDaOnda(estado), 'aceite do credor');
      p.resposta = { tipo: 'aceita', texto: `Recebemos a proposta e aceitamos: ${p.oferta.oferta}. Registrado no nosso sistema (simulado).`, contra: null };
      p.estado = 'aceita';
      resposta = `${p.credor} aceitou: ${p.oferta.oferta}.\nQuando todas as respostas estiverem decididas, você fecha os acordos e escolhe como pagar.`;
    } else if (acao.decisao === 'recusar') {
      p.resposta = { tipo: 'recusa', texto: 'Analisamos a proposta e, por ora, não podemos aceitá-la nestas condições (simulado).', contra: null };
      p.estado = 'recusada';
      resposta = `${p.credor} recusou. Você pode mandar uma nova proposta ou deixar essa dívida para o mês seguinte.`;
    } else {
      if (acao.entradaReais === undefined || acao.parcelas === undefined) throw new AcaoRecusada('Diga a entrada (em reais) e o número de parcelas da contraproposta.');
      const contra = ofertaAjustada(div, { entrada: Math.round(acao.entradaReais * 100), parcelas: acao.parcelas });
      const erro = conferirOferta(div, contra);
      if (erro) {
        trilha.emitir({ tipo: 'guard', regra: 'oferta', motivo: `contraproposta de "${div.credorNome}" barrada: ${erro}`, acao: 'bloqueou' });
        throw new AcaoRecusada(`A contraproposta não é válida: ${erro}.`);
      }
      const igual = contra.entrada === p.oferta.entrada && contra.parcelas === p.oferta.parcelas && contra.valorParcela === p.oferta.valorParcela;
      if (igual) throw new AcaoRecusada('Essa contraproposta é igual à proposta da Dona Maria. Mude a entrada ou as parcelas, ou clique em aceitar.');
      const v = visivel(div, contra, div.idiomaCredor);
      p.resposta = { tipo: 'contrapoe', texto: `Não conseguimos aceitar como veio, mas topamos: ${v.oferta}.`, contra: v };
      p.estado = 'contraproposta';
      resposta = `${p.credor} contrapôs: ${v.oferta}.\nSó entra se couber no limite do mês. Você pode aceitar, recusar ou mandar outra proposta.`;
      botoes = [
        { rotulo: 'Aceitar a contraproposta', acao: { tipo: 'contraproposta', dividaId: p.dividaId, decisao: 'aceitar' } },
        { rotulo: 'Recusar a contraproposta', acao: { tipo: 'contraproposta', dividaId: p.dividaId, decisao: 'recusar' } },
      ];
    }
    trilha.emitir({ tipo: 'tool_result', agente: 'credor', ferramenta: 'responder_proposta', resultado: { credor: p.credor, decisao: acao.decisao, simulado: true, escolhidoNaAbaDoCredor: true }, origem: 'simulada', ms: 0 });
  } else if (acao.tipo === 'nova_proposta') {
    // A Dona Maria recomeça a conversa com um credor: nova oferta, mesma checagem (G1), o credor responde de novo.
    const neg = estado.negociacao;
    const idx = neg ? neg.propostas.findIndex((x) => x.dividaId === acao.dividaId) : -1;
    if (!neg || idx < 0) throw new AcaoRecusada('Ainda não há proposta para este credor. Aprove um cenário primeiro.');
    const anterior = neg.propostas[idx]!;
    if (anterior.estado === 'aceita') throw new AcaoRecusada('Essa proposta já foi aceita. Para mudar, cancele e volte ao plano.');
    const div = estado.dividas.find((x) => x.id === anterior.dividaId);
    if (!div) throw new AcaoRecusada('A dívida não está mais no caso.');
    const daDona = acao.totalReais !== undefined;
    const oferta = daDona ? ofertaPorTotal({ total: Math.round(acao.totalReais! * 100), entrada: Math.round(acao.entradaReais * 100), parcelas: acao.parcelas }) : ofertaAjustada(div, { entrada: Math.round(acao.entradaReais * 100), parcelas: acao.parcelas });
    const erro = conferirOferta(div, oferta, { dona: daDona });
    if (erro) {
      trilha.emitir({ tipo: 'guard', regra: 'oferta', motivo: `nova oferta de "${div.credorNome}" barrada: ${erro}`, acao: 'bloqueou' });
      throw new AcaoRecusada(`A nova proposta não é válida: ${erro}.`);
    }
    const fechadas = neg.propostas.filter((x) => x.estado === 'aceita').map((x) => paraOferta(x.dividaId, simples(x.oferta)));
    conferirLimite(ctx, [...fechadas, paraOferta(div.id, oferta)], limiteDaOnda(estado), 'nova proposta');
    trilha.emitir({ tipo: 'tool_call', agente: 'maestro', ferramenta: 'enviar_proposta', args: { credor: div.credorNome, oferta: descreverOferta(paraOferta(div.id, oferta)), nova: true } });
    const dec = decidirCredor(div, oferta, div.taxaMes ?? 0);
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'enviar_proposta', resultado: { credor: div.credorNome, decisao: dec.tipo, simulado: true }, origem: 'simulada', ms: 0 });
    const carta = (await redigirCartas(ctx, [{ divida: div, oferta, decisao: dec }])).get(div.id)!;
    const nova = propostaVisivel(div, oferta, dec, carta);
    neg.propostas = neg.propostas.map((x, k) => (k === idx ? nova : x));
    resposta = `Mandei uma nova proposta a ${div.credorNome}: ${nova.oferta.oferta}.\n${nova.estado === 'aceita' ? 'Eles aceitaram. Quando todas estiverem decididas, é só fechar os acordos.' : nova.estado === 'contraproposta' ? 'Eles contrapuseram. Falta você decidir.' : 'Eles recusaram. Você pode tentar outra oferta ou deixar para o mês seguinte.'}`;
  } else if (acao.tipo === 'conferir_ajuste') {
    // Só confere: não envia nada e não muda o estado. Mostra se cabe no limite (G1) e a faixa, sem expor o piso do credor.
    const cen = estado.plano?.cenarios.find((c) => c.id === acao.cenario);
    if (!estado.plano || !cen) throw new AcaoRecusada('Monte o plano primeiro, conversando com o agente.');
    const lim = limiteDaOnda(estado);
    const itens = ofertasComAjustes(estado, cen, acao.ajustes);
    const linhas: string[] = [];
    for (const p of itens) {
      const erro = conferirOferta(p.div, p.oferta, { dona: p.daDona });
      const total = p.oferta.entrada + p.oferta.parcelas * p.oferta.valorParcela;
      linhas.push(erro ? `- ${p.div.credorNome}: ajuste inválido (${erro}).` : `- ${p.div.credorNome}: ${descreverOferta(paraOferta(p.div.id, p.oferta))}, total ${formatarBRL(total)}. Faixa: ${ROTULO_FAIXA[faixaDaOferta(p.div, p.oferta)]}.`);
    }
    const pares = itens.map((p) => paraOferta(p.div.id, p.oferta));
    const pior = Math.max(0, ...desembolsoPorMes(pares));
    const cabe = cabeNoLimite(pares, lim);
    trilha.emitir({ tipo: 'tool_result', agente: 'guardiao', ferramenta: 'conferir_limite', resultado: { limite: lim, piorMes: pior, cabe }, origem: 'codigo', ms: 0 });
    resposta = `Conferi com os seus ajustes (nada foi enviado):\n${linhas.join('\n')}\n${cabe ? `Cabe no limite: o pior mês usa ${formatarBRL(pior)} de ${formatarBRL(lim)}.` : `Não cabe: o pior mês usa ${formatarBRL(pior)} e o limite é ${formatarBRL(lim)}. Diminua a entrada ou aumente as parcelas.`}`;
  } else if (acao.tipo === 'cobertura') {
    // Cobertura: tudo em código, sem modelo. "tenho" lança a dívida, "não sei" vira lacuna marcada no plano.
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de mudar as dívidas.');
    const cat = categoria(acao.categoria);
    const jaLancadas = dividasDaCategoria(estado.dividas, acao.categoria);
    if (acao.resposta === 'tenho') {
      if (!acao.credorNome || !acao.valorReais) throw new AcaoRecusada('Diga com quem é a dívida e quanto é, em reais.');
      if (estado.dividas.length >= 30) throw new AcaoRecusada('O caso já tem o máximo de dívidas.');
      const n = Math.max(0, ...jaLancadas.map((d) => Number(d.id.split('-').at(-1)) || 0)) + 1;
      const nova = dividaDaCobertura(acao.categoria, n, { credorNome: acao.credorNome, valorReais: acao.valorReais, taxaMesPct: acao.taxaMesPct, uniao: acao.uniao, vencimento: acao.vencimento });
      estado.dividas = [...estado.dividas, nova];
      estado.cobertura = { ...estado.cobertura, [acao.categoria]: 'tenho' };
      trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'lancar_divida', resultado: { categoria: cat.titulo, credor: nova.credorNome, selo: nova.selo, prazoDuro: nova.prazoDuro }, origem: 'codigo', ms: 0 });
      if (nova.prazoDuro) trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'regras_editais', resultado: { prazoDuro: nova.prazoDuro }, origem: 'codigo', ms: 0 });
      const descartou = estado.plano !== null;
      estado.plano = null;
      resposta = T(i, {
        pt: `Anotei a dívida com ${nova.credorNome} (${formatarBRL(nova.principal)}). Ela vem de você, então eu não consigo conferir.${nova.prazoDuro ? `\nTem prazo duro: ${nova.prazoDuro.motivo}.` : ''}${descartou ? '\nComo as dívidas mudaram, o plano anterior caiu. Me diga de novo o que pesa mais.' : ''}`,
        en: `Logged the debt with ${nova.credorNome} (${formatarBRL(nova.principal)}), marked as stated by you.${descartou ? ' The previous plan was discarded because the debts changed.' : ''}`,
        es: `Registré la deuda con ${nova.credorNome} (${formatarBRL(nova.principal)}), marcada como dicha por ti.${descartou ? ' El plan anterior se descartó porque las deudas cambiaron.' : ''}`,
      });
    } else {
      if (jaLancadas.length > 0) throw new AcaoRecusada(`Já há dívida lançada em "${cat.titulo}". Remova a dívida antes de mudar a resposta.`);
      estado.cobertura = { ...estado.cobertura, [acao.categoria]: acao.resposta };
      trilha.emitir({ tipo: 'tool_result', agente: 'cobertura', ferramenta: 'marcar_resposta', resultado: { categoria: cat.titulo, resposta: acao.resposta }, origem: 'codigo', ms: 0 });
      const gov = acao.categoria === 'impostos' && acao.resposta === 'nao_sei';
      resposta = T(i, {
        pt: acao.resposta === 'nao_tenho' ? `Anotei: sem dívida em "${cat.titulo}".` : `Deixei "${cat.titulo}" como não verificado.${gov ? ' Dívida com o governo: vale conferir no Regularize (PGFN) e no e-CAC (Receita Federal).' : ` Dá para conferir em: ${cat.ondeConferir}.`}\nO plano vai avisar que usa dados incompletos.`,
        en: acao.resposta === 'nao_tenho' ? `Noted: no debt in "${cat.titulo}".` : `Noted as a gap: "${cat.titulo}" not verified. The plan will say it uses incomplete data.`,
        es: acao.resposta === 'nao_tenho' ? `Anotado: sin deuda en "${cat.titulo}".` : `Anotado como laguna: "${cat.titulo}" no verificado. El plan avisará que usa datos incompletos.`,
      });
    }
  } else if (acao.tipo === 'conectar') {
    // Conexão bancária SIMULADA: traz contas, caixa e as dívidas que fontes registradas mostram. Tudo em código, sem modelo.
    if (estado.retrato || estado.caixa || estado.dividas.length > 0 || estado.negociacao) throw new AcaoRecusada('Já há um caso em andamento. Use "Novo caso" para conectar de novo.');
    estado.retrato = { contas: CONTAS_DONA_MARIA.map((c) => ({ ...c })), conectadoEm: (d.agora?.() ?? new Date()).toISOString(), fonte: 'open_finance_simulado' };
    estado.caixa = structuredClone(CAIXA_DO_RETRATO);
    estado.dividas = dividasDoRetrato();
    registrar(estado, d, 'Entradas do mês (menor dos 3 últimos meses)', null, menorEntrada(estado.caixa), RESPONSAVEL.conexao);
    registrar(estado, d, 'Saídas essenciais do mês', null, estado.caixa.saidasEssenciais, RESPONSAVEL.conexao);
    registrar(estado, d, 'Parcelas que você já paga', null, estado.caixa.parcelasEmCurso, RESPONSAVEL.conexao);
    const cx = caixaLivre(estado.caixa);
    const lim = limite(cx);
    const total = estado.dividas.reduce((s, x) => s + x.principal, 0);
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'conectar_open_finance', resultado: { contas: estado.retrato.contas.length, dividas: estado.dividas.length, caixaLivre: cx, limite: lim }, origem: 'simulada', ms: 0 });
    const urgentes = estado.dividas.filter((x) => x.prazoDuro).map((x) => {
      const dias = diasEntre(DATA_DA_SIMULACAO, x.prazoDuro!.data);
      return `${x.credorNome}, com ${x.prazoDuro!.motivo} em ${dataBR(x.prazoDuro!.data)}${dias >= 0 ? ` (faltam ${dias} dias)` : ' (o prazo já passou)'}`;
    });
    const saldo = totalDasContas(estado.retrato.contas);
    resposta = [
      'Conectei o seu banco pelo Open Finance (simulado). Puxei:',
      `• ${estado.retrato.contas.length} contas, com ${formatarBRL(saldo)} de saldo no total`,
      `• entradas e saídas dos últimos 3 meses: sobram ${formatarBRL(cx)} por mês e eu uso até ${formatarBRL(lim)}`,
      `• as parcelas que você já paga: ${formatarBRL(estado.caixa.parcelasEmCurso)} por mês`,
      `• ${estado.dividas.length} ${estado.dividas.length === 1 ? 'dívida que o banco já conhece' : 'dívidas que o banco já conhece'}: ${formatarBRL(total)} no total${urgentes.length > 0 ? `. A mais urgente: ${urgentes[0]}` : ''}`,
      'Conta de consumo, boleto e caderno nem sempre passam pelo banco. Quer que eu procure o que falta?',
    ].join('\n');
    botoes = botoesDoLevantamento(estado);
  } else if (acao.tipo === 'editar_caixa') {
    if (!estado.caixa) throw new AcaoRecusada('Ainda não há caixa. Conecte as suas contas ou conte a situação na conversa.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de mudar o caixa.');
    const c = estado.caixa;
    const novo = reais(acao.valorReais);
    let de: Cents;
    let nome: string;
    if (acao.campo === 'entradas') {
      de = menorEntrada(c);
      nome = 'Entradas do mês (menor dos 3 últimos meses)';
      if (de !== novo) c.entradasUltimos3Meses = c.entradasUltimos3Meses.map(() => novo);
    } else if (acao.campo === 'saidasEssenciais') {
      de = c.saidasEssenciais;
      nome = 'Saídas essenciais do mês';
      c.saidasEssenciais = novo;
    } else {
      de = c.parcelasEmCurso;
      nome = 'Parcelas que você já paga';
      c.parcelasEmCurso = novo;
    }
    if (de === novo) throw new AcaoRecusada('Esse valor já é o que está no caixa.');
    registrar(estado, d, nome, de, novo, RESPONSAVEL.dono);
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'editar_caixa', resultado: { campo: nome, de, para: novo }, origem: 'codigo', ms: 0 });
    const cx = caixaLivre(c);
    resposta = `Anotei: ${nome} passou de ${formatarBRL(de)} para ${formatarBRL(novo)}, registrado por você. O caixa livre agora é ${formatarBRL(cx)}, com limite de ${formatarBRL(limite(cx))}.${await atualizarSugestoes(ctx, estado)}`;
  } else if (acao.tipo === 'adicionar_receita') {
    if (!estado.caixa) throw new AcaoRecusada('Ainda não há caixa. Conecte as suas contas ou conte a situação na conversa.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de mudar o caixa.');
    if (estado.receitasExtras.length >= 10) throw new AcaoRecusada('O caso já tem o máximo de receitas extras.');
    const c = estado.caixa;
    const valor = reais(acao.valorReais);
    const antes = menorEntrada(c);
    c.entradasUltimos3Meses = c.entradasUltimos3Meses.map((e) => e + valor);
    estado.receitasExtras = [...estado.receitasExtras, { descricao: acao.descricao, valor }];
    registrar(estado, d, 'Entradas do mês (menor dos 3 últimos meses)', antes, menorEntrada(c), RESPONSAVEL.dono, `Receita extra: ${acao.descricao}`);
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'adicionar_receita', resultado: { descricao: acao.descricao, valorPorMes: valor }, origem: 'codigo', ms: 0 });
    const cx = caixaLivre(c);
    resposta = `Somei "${acao.descricao}" (${formatarBRL(valor)} por mês) às suas entradas. Como não vem do banco, eu não consigo conferir. O caixa livre agora é ${formatarBRL(cx)}, com limite de ${formatarBRL(limite(cx))}.${await atualizarSugestoes(ctx, estado)}`;
  } else if (acao.tipo === 'objetivo') {
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de pedir novas sugestões.');
    if (!estado.caixa || estado.dividas.length === 0) throw new AcaoRecusada('Faltam dívidas ou caixa. Conecte as suas contas ou conte a situação na conversa.');
    estado.objetivo = acao.objetivo;
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'definir_objetivo', resultado: { objetivo: acao.objetivo }, origem: 'codigo', ms: 0 });
    // O modelo escolhe prazo e piso a serviço do objetivo. Se os modelos estiverem fora do ar, o código monta o plano sozinho.
    let pr;
    try {
      pr = await planejar(ctx, estado, { usarModelo: true });
    } catch (e) {
      if (!(e instanceof TodosFalharam)) throw e;
      trilha.emitir({ tipo: 'guard', regra: 'modelos', motivo: 'o Estrategista não respondeu: o código montou o plano sozinho, com os prazos padrão', acao: 'alerta' });
      pr = await planejar(ctx, estado, { usarModelo: false });
    }
    estado.plano = pr.visivel;
    trilha.emitir({ tipo: 'plan', plano: pr.visivel });
    const pl = pr.visivel;
    const linhas = pl.sugestoes.map((id, k) => `${k + 1}) ${NOME_CENARIO[id]}${k === 0 ? ' (recomendada)' : ''}: ${pl.motivos[id] ?? ''}`);
    const abertura = acao.objetivo === 'decidir_por_mim' ? 'Combinado, eu decido.' : `Entendi: o mais importante para você é ${ROTULO_OBJETIVO[acao.objetivo].toLowerCase()}.`;
    const jeitos = pl.sugestoes.length > 1 ? 'Montei 2 jeitos de pagar para você comparar.' : 'Pelo seu caixa deste mês, só existe um jeito de pagar.';
    resposta = `${abertura}\n${jeitos} Os valores são calculados, não chutados, e já cabem no seu limite. Nada foi enviado ainda.`;
  } else if (acao.tipo === 'ler_email' || acao.tipo === 'ler_foto') {
    // Leitura simulada de documentos de exemplo. O modelo lê; o código confere; nada entra no caso sem a confirmação da dona.
    const origem: OrigemImportacao = acao.tipo === 'ler_email' ? 'email' : acao.exemplo === 'caderno' ? 'foto_caderno' : 'foto_boleto';
    if (!estado.retrato) throw new AcaoRecusada('Primeiro conecte as suas contas. Depois eu procuro o que falta.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de acrescentar dívidas.');
    if (estado.importacoesFeitas.includes(origem)) throw new AcaoRecusada(`Eu já li ${TITULO_ORIGEM[origem]} neste caso.`);
    let docs: Documento[];
    if (acao.tipo === 'ler_email') {
      docs = ((await usarFerramenta(ctx, 'leitor', 'ler_caixa_de_entrada', {})).dados as { emails: Documento[] }).emails;
    } else {
      docs = [((await usarFerramenta(ctx, 'leitor', 'ler_foto', { exemplo: acao.exemplo })).dados as { documento: Documento }).documento];
    }
    let r;
    try {
      r = await lerDocumentos(ctx, docs, estado.dividas);
    } catch (e) {
      if (e instanceof TodosFalharam || e instanceof SaidaInvalida) {
        throw new AcaoRecusada('Não consegui ler agora: os modelos de IA não responderam direito. Nada foi adicionado. Tente de novo em instantes, ou use "Falta alguma dívida?" para lançar na mão.');
      }
      throw e;
    }
    estado.importacao = { origem, itens: r.itens, ignorados: r.ignorados, repetidas: r.repetidas, duvidas: r.duvidas, leitura: docs.map((x) => ({ titulo: x.titulo, de: x.endereco ? `${x.de} <${x.endereco}>` : x.de, texto: x.texto })) };
    trilha.emitir({ tipo: 'tool_result', agente: 'leitor', ferramenta: 'propor_contas', resultado: { origem, achei: r.itens.map((x) => x.credorNome), repetidas: r.repetidas, ignorados: r.ignorados.length, duvidas: r.duvidas.length }, origem: 'codigo', ms: 0 });
    const soma = r.itens.reduce((t, x) => t + x.principal, 0);
    const o = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;
    const ignoradosSuspeitos = r.ignorados.filter((x) => x.suspeito).length;
    const ignoradosOutros = r.ignorados.length - ignoradosSuspeitos;
    const notas = [
      r.repetidas.length > 0 ? `Já estava na lista, não repeti: ${r.repetidas.join(', ')}.` : '',
      ignoradosSuspeitos > 0 ? `Barrei ${o(ignoradosSuspeitos, 'mensagem suspeita', 'mensagens suspeitas')} (parece golpe).` : '',
      ignoradosOutros > 0 ? `Deixei de fora ${o(ignoradosOutros, 'item que não é cobrança', 'itens que não são cobrança')}.` : '',
      r.duvidas.length > 0 ? `${o(r.duvidas.length, 'valor que não consegui ler', 'valores que não consegui ler')}: você pode lançar na mão em "Falta alguma dívida?".` : '',
    ].filter(Boolean);
    if (r.itens.length === 0) {
      estado.importacao = null;
      estado.importacoesFeitas = [...estado.importacoesFeitas, origem];
      resposta = [`Li ${origem === 'email' ? `${docs.length} e-mails` : 'a foto'} e não achei cobrança nova.`, ...notas, 'Quer que eu procure em outro lugar?'].join('\n');
      botoes = botoesDoLevantamento(estado);
    } else {
      resposta = [
        origem === 'email' ? `Li ${docs.length} e-mails da sua caixa de entrada (de exemplo).` : `Li ${origem === 'foto_caderno' ? 'a foto do caderno' : 'a foto do boleto'} (de exemplo, a leitura é simulada).`,
        `Achei ${o(r.itens.length, 'cobrança nova', 'cobranças novas')}: ${formatarBRL(soma)} no total.`,
        ...notas,
        'Só entram na sua lista se você confirmar.',
      ].join('\n');
      botoes = [
        { rotulo: `Adicionar ${nContas(r.itens.length)}`, acao: { tipo: 'confirmar_importacao' } },
        { rotulo: 'Agora não', acao: { tipo: 'descartar_importacao' } },
      ];
    }
  } else if (acao.tipo === 'confirmar_importacao') {
    const imp = estado.importacao;
    if (!imp || imp.itens.length === 0) throw new AcaoRecusada('Não há contas esperando a sua confirmação.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de acrescentar dívidas.');
    if (estado.dividas.length + imp.itens.length > 30) throw new AcaoRecusada('O caso passaria do máximo de dívidas.');
    // O estado vem do cliente: confere de novo que nenhuma já está na lista e que o id não repete.
    const ids = new Set(estado.dividas.map((x) => x.id));
    const novas = imp.itens
      .filter((x) => !estado.dividas.some((e) => mesmoCredorEValor(e, x)))
      .map((x) => {
        let id = x.id;
        for (let n = 2; ids.has(id); n++) id = `${x.id}-${n}`;
        ids.add(id);
        return { ...x, id, credorId: id };
      });
    if (novas.length === 0) throw new AcaoRecusada('Essas contas já estão na lista.');
    estado.dividas = [...estado.dividas, ...novas];
    estado.importacoesFeitas = [...new Set([...estado.importacoesFeitas, imp.origem])];
    estado.importacao = null;
    const descartou = estado.plano !== null;
    estado.plano = null;
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'confirmar_importacao', resultado: { origem: imp.origem, adicionadas: novas.map((x) => x.credorNome) }, origem: 'codigo', ms: 0 });
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    const urgente = novas.find((x) => x.prazoDuro);
    resposta = [
      `Adicionei ${nContas(novas.length)}. Agora são ${estado.dividas.length} dívidas, ${formatarBRL(total)} no total.`,
      urgente?.prazoDuro ? `${urgente.credorNome} tem prazo duro: ${urgente.prazoDuro.motivo} em ${dataBR(urgente.prazoDuro.data)}.` : '',
      descartou ? 'Como as dívidas mudaram, o plano anterior caiu.' : '',
      botoesDoLevantamento(estado).length > 1 ? 'Quer que eu procure em mais algum lugar?' : 'Já olhei tudo o que eu sabia olhar.',
    ].filter(Boolean).join('\n');
    botoes = botoesDoLevantamento(estado);
  } else if (acao.tipo === 'descartar_importacao') {
    if (!estado.importacao) throw new AcaoRecusada('Não há contas esperando a sua confirmação.');
    estado.importacao = null;
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'descartar_importacao', resultado: { descartou: true }, origem: 'codigo', ms: 0 });
    resposta = 'Tudo bem, não adicionei nada. A sua lista continua como estava.';
    botoes = botoesDoLevantamento(estado);
  } else if (acao.tipo === 'fechar_levantamento') {
    if (!estado.caixa || estado.dividas.length === 0) throw new AcaoRecusada('Faltam dívidas ou caixa. Conecte as suas contas ou conte a situação na conversa.');
    if (estado.importacao) throw new AcaoRecusada('Antes, diga se eu adiciono as contas que achei.');
    const cx = caixaLivre(estado.caixa);
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    resposta = `Fechado o levantamento: ${estado.dividas.length} dívidas, ${formatarBRL(total)} no total. Eu uso até ${formatarBRL(limite(cx))} por mês.\nO que pesa mais para você agora?`;
    botoes = BOTOES_OBJETIVO;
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
    resposta = `Fechei ${fechadas.length} ${fechadas.length === 1 ? 'acordo' : 'acordos'}. Agora falta pagar a entrada de cada um. É tudo simulado: nenhum dinheiro se move.\n${linhas.join('\n')}`;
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
      const meio = a.caminho === 'rede' ? (acao.meio ?? 'conta_serasa') : null;
      if (a.caminho === 'informal' && acao.meio === 'conta_serasa') throw new AcaoRecusada('Este credor combinou de palavra e não está na rede: não dá para pagar pela conta Serasa. Pague direto a ele e marque "Paguei".');
      if (meio === 'por_fora' && acao.adulterado) throw new AcaoRecusada('O teste de boleto adulterado vale só para o pagamento pela conta Serasa, onde o Guardião confere o favorecido.');
      if (meio === 'por_fora' && !acao.comprovante) throw new AcaoRecusada('Para pagar por fora, informe a referência do comprovante (por exemplo, o Pix feito direto ao credor).');
      if (meio === 'conta_serasa') {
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
      trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'registrar_pagamento', resultado: { credor: a.credor, item: nomeItem, valor: formatarBRL(valor), caminho: a.caminho, meio }, origem: 'simulada', ms: 0 });
      const faltam = a.parcelas - a.pagas;
      let sobreOMeio = '';
      if (meio) {
        const { taxa, liquidoCredor } = dividirPagamento(valor);
        const mov = { id: `mov-${estado.movimentos.length + 1}`, dividaId: a.dividaId, credor: a.credor, item: nomeItem.replace(/^a /, ''), onda: estado.onda, valor, meio, taxa, liquidoCredor, status: meio === 'conta_serasa' ? ('concluido' as const) : ('aguardando_credor' as const), comprovante: meio === 'por_fora' ? (acao.comprovante ?? null) : null, quando: (d.agora?.() ?? new Date()).toISOString() };
        estado.movimentos = [...estado.movimentos, mov];
        trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: meio === 'conta_serasa' ? 'dividir_pagamento' : 'registrar_pagamento_por_fora', resultado: { credor: a.credor, valor: formatarBRL(valor), taxa: formatarBRL(taxa), liquidoCredor: formatarBRL(liquidoCredor), taxaPct: ROTULO_TAXA, status: mov.status }, origem: 'simulada', ms: 0 });
        sobreOMeio = meio === 'conta_serasa'
          ? ` Pela conta Serasa a divisão é na hora: ${a.credor} recebe ${formatarBRL(liquidoCredor)} (repasse no dia seguinte) e a Serasa fica com ${formatarBRL(taxa)} de taxa, cobrada do credor (${ROTULO_TAXA}). A dívida já baixou.`
              : ` Pagamento por fora anotado (comprovante: "${acao.comprovante}"). Só vale quando ${a.credor} confirmar que recebeu. Aí a taxa de ${formatarBRL(taxa)} é cobrada do credor (${ROTULO_TAXA}).`;
      }
      resposta = `Registrei ${nomeItem} de ${a.credor} (${formatarBRL(valor)}) como paga. É simulado: nenhum dinheiro se moveu.${sobreOMeio ? `\n${sobreOMeio.trim()}` : ''}${a.caminho === 'informal' ? '\nComo foi combinado fora da rede, quem confirma é você: o app não consegue conferir.' : ''}\n${a.situacao === 'quitado' ? (meio === 'por_fora' ? 'Do seu lado, o acordo está quitado. A baixa vale quando o credor confirmar.' : 'Acordo quitado.') : item === 'entrada' ? `Restam ${faltam} ${faltam === 1 ? 'parcela' : 'parcelas'} de ${formatarBRL(a.valorParcela)}.` : `Restam ${faltam} ${faltam === 1 ? 'parcela' : 'parcelas'}.`}`;
    }
  } else if (acao.tipo === 'consultar_cnpj') {
    trilha.emitir({ tipo: 'tool_call', agente: 'maestro', ferramenta: 'consultar_cnpj', args: { cnpj: formatarCnpj(acao.cnpj.replace(/\D/g, '')) } });
    const c = await consultarCnpjBrasilApi(acao.cnpj, d.deps);
    const exemplo = estado.dividas.some((x) => (x.credorDoc ?? '').replace(/\D/g, '') === acao.cnpj.replace(/\D/g, ''));
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'consultar_cnpj', resultado: c, origem: c.ok ? 'real' : 'simulada', ms: 0 });
    if (c.ok) {
      resposta = `Consultei o CNPJ ${c.cnpj} na BrasilAPI (dados públicos da Receita Federal): ${c.nomeOmitido ? 'empresa individual, nome omitido por privacidade' : (c.razaoSocial ?? 'razão social não informada')}, situação cadastral ${c.situacao ?? 'não informada'}${c.atividade ? `, atividade principal: ${c.atividade}` : ''}${c.local ? `, em ${c.local}` : ''}. Só leio esses campos e não guardo nada.`;
    } else if (c.motivo === 'cnpj_invalido') {
      resposta = `Esse CNPJ não é válido (${c.detalhe}). Confira os 14 dígitos.`;
    } else if (c.motivo === 'nao_encontrado') {
      resposta = exemplo
        ? 'Esse é o CNPJ de exemplo do credor, inventado (com dígitos válidos), então a Receita não o conhece. É assim mesmo numa demo com dados fictícios. Para ver a consulta ao vivo, digite o CNPJ de uma empresa real.'
        : `A Receita não tem esse CNPJ (${c.detalhe}). Confira os dígitos.`;
    } else {
      resposta = `Não consegui consultar a BrasilAPI agora (${c.detalhe}). O cadastro simulado continua valendo e nada foi guardado.`;
    }
  } else if (acao.tipo === 'credor_confirma') {
    // Confirmação dupla do pagamento por fora: a Dona Maria disse que pagou; só vale quando o credor confirma.
    const m = estado.movimentos.find((x) => x.id === acao.movimentoId);
    if (!m) throw new AcaoRecusada('Não achei esse pagamento.');
    if (m.meio !== 'por_fora') throw new AcaoRecusada('Esse pagamento foi feito pela conta Serasa e já está confirmado pela plataforma.');
    if (m.status !== 'aguardando_credor') throw new AcaoRecusada('O credor já respondeu a este pagamento.');
    if (acao.recebeu) {
      m.status = 'concluido';
      resposta = `${m.credor} confirmou que recebeu ${formatarBRL(m.valor)} (${m.item}). Os dois lados concordam, então a baixa vale. A taxa de ${formatarBRL(m.taxa)} fica para a Serasa cobrar do credor.`;
    } else {
      m.status = 'contestado';
      resposta = `Divergência: a Dona Maria diz que pagou ${formatarBRL(m.valor)} a ${m.credor} (${m.item}), mas o credor diz que não recebeu. No produto real a baixa ficaria suspensa até os dois concordarem; nesta demo o acordo segue como pago do lado dela. Vale conferir o comprovante ("${m.comprovante ?? 'sem referência'}") com o credor.`;
    }
    trilha.emitir({ tipo: 'tool_result', agente: 'credor', ferramenta: 'confirmar_recebimento', resultado: { credor: m.credor, item: m.item, valor: formatarBRL(m.valor), recebeu: acao.recebeu, taxaAApurar: acao.recebeu ? formatarBRL(m.taxa) : null }, origem: 'simulada', ms: 0 });
    if (!acao.recebeu) trilha.emitir({ tipo: 'guard', regra: 'confirmacao_dupla', motivo: `divergência: a Dona Maria diz que pagou ${m.credor} por fora e o credor diz que não recebeu`, acao: 'alerta' });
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
      extra = ` Montei o plano das dívidas que sobraram, com limite de ${formatarBRL(pr.limite)}.`;
    }
    resposta = `Avancei para o mês ${estado.onda}. ${vencem.length > 0 ? `Vencem: ${vencem.join('; ')}. Marque cada uma como paga ou não paga.` : 'Nenhuma parcela vence neste mês.'}${extra}`;
  }

  estado.historico = [...estado.historico, { papel: 'agente' as const, texto: resposta }].slice(-20);
  const resumo = trilha.resumo();
  trilha.emitir({ tipo: 'done', resumo });
  return { estado, resposta, botoes, plano: estado.plano, eventos: trilha.eventos, resumo };
}
