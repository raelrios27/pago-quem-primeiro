import { z } from 'zod';
import { FRACAO_COMPROMETIVEL, caixaLivre, limite } from '../core/cash';
import { CategoriaIdSchema, RespostaCoberturaSchema, categoria, dividaDaCobertura, dividasDaCategoria } from '../core/cobertura';
import { Proveniencia } from '../core/guardian';
import { formatarBRL, reais, type Cents } from '../core/money';
import { DETALHE_OBJETIVO, ObjetivoSchema, ROTULO_OBJETIVO, type Objetivo } from '../core/objetivo';
import { RESPONSAVEL, dataBR, diasEntre, DATA_DA_SIMULACAO, situacaoDoVencimento } from '../core/retrato';
import { CAIXA_DO_RETRATO, CONTAS_DONA_MARIA, dividasDoRetrato } from '../fixtures/retrato';
import { TodosFalharam } from './compat';
import { cnpjSinteticoDe, cnpjValido, conferirFavorecido, consultarCnpjSimulado, formatarCnpj, soDigitos } from '../core/cnpj';
import { ROTULO_FAIXA, faixaDaOferta, ofertaAjustada } from '../core/ajuste';
import { ofertaPorTotal } from '../core/proposta';
import { caixaDaOnda, conferirOferta, decidirCredor, paraOferta, type OfertaSimples } from '../core/negociacao';
import { descreverOferta } from '../core/resumo';
import { ehParceiro, podeVirarLead } from '../core/parceiros';
import { dadosParaPagarDireto } from '../core/pagarDireto';
import { acharPagamento } from '../core/baixa';
import { DividaSchema, TipoCredorSchema, type Divida, type Idioma } from '../core/types';
import { refazerCenario } from '../core/parcelamento';
import { cabeNoLimite, desembolsoPorMes } from '../core/wave';
import { ROTULO_TAXA, dividirPagamento } from '../core/taxa';
import { EstadoCasoSchema, type ContaIncompleta, type EstadoCaso, type LinhaPagamento, type OfertaVisivelSchema, type OrigemImportacao, type PlanoVisivel, type PropostaVisivel } from './estado';
import { planejar } from './estrategista';
import type { ClienteLLM } from './llm';
import type { Deps } from './ferramentas';
import type { CtxAgente } from './loop';
import { redigirCartas, descreverOfertaNoIdioma } from './redator';
import { consultarCnpjBrasilApi, nomeDoCredorPelaRazaoSocial, tipoCredorPelaAtividade, type ConsultaCnpj } from './receita';
import { lerDocumentos } from './importacao';
import { mesmoCredor, slug } from './leitor';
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
  // Depois do envio: ver as respostas dos credores (chegam depois), ver o que está comprometido, ver os acordos e cancelar um ou mais.
  z.object({ tipo: z.literal('ver_respostas') }),
  z.object({ tipo: z.literal('ver_comprometido') }),
  z.object({ tipo: z.literal('ver_acordos') }),
  z.object({ tipo: z.literal('cancelar'), dividaIds: z.array(z.string().min(1).max(80)).min(1).max(30) }),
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
  z.object({ tipo: z.literal('ler_anexo'), exemplo: z.enum(['caderno', 'boleto_pdf']) }),
  // Conta lançada na mão, ou completada: com `indice`, parte do que o agente já leu (conta sem valor legível).
  z.object({
    tipo: z.literal('adicionar_conta'),
    indice: z.number().int().min(0).max(9).optional(),
    // Sem nome, vale o CNPJ: o nome vem da Receita (BrasilAPI). Sem os dois, a conta é recusada.
    credorNome: z.string().trim().min(1).max(80).optional(),
    descricao: z.string().trim().max(120).optional(),
    valorReais: z.number().positive().max(10_000_000),
    vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    taxaMesPct: z.number().min(0).max(100).nullable().optional(),
    credorDoc: z.string().trim().max(24).nullable().optional(),
    tipoCredor: TipoCredorSchema.optional(),
    recorrente: z.boolean().optional(),
  }),
  // Só abrem uma tela no aparelho (o cliente intercepta). O servidor recusa se chegarem aqui.
  z.object({ tipo: z.literal('abrir_anexar') }),
  z.object({ tipo: z.literal('abrir_conta_manual'), indice: z.number().int().min(0).max(9).optional() }),
  // A dona marca quais contas entram e pode corrigir qualquer campo. Sem "selecao", entram todas (comportamento antigo).
  z.object({
    tipo: z.literal('confirmar_importacao'),
    selecao: z.array(z.object({
      indice: z.number().int().min(0).max(19),
      credorNome: z.string().trim().min(1).max(80).optional(),
      descricao: z.string().trim().max(120).optional(),
      valorReais: z.number().positive().max(10_000_000).optional(),
      vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      taxaMesPct: z.number().min(0).max(100).nullable().optional(),
      credorDoc: z.string().max(30).nullable().optional(),
    })).max(20).optional(),
  }),
  z.object({ tipo: z.literal('descartar_importacao') }),
  z.object({ tipo: z.literal('fechar_levantamento') }),
  // Fora da Serasa: a dona paga direto. "simular_pagamento_direto" cria a linha de Pix no extrato (de exemplo) e o agente dá baixa sozinho.
  z.object({ tipo: z.literal('simular_pagamento_direto'), dividaId: z.string().min(1).max(80) }),
  // Como pagar quem está fora da Serasa: mostra o boleto (de exemplo) e o Pix. Sem dívida, mostra todas as que a dona paga direto.
  z.object({ tipo: z.literal('como_pagar'), dividaId: z.string().min(1).max(80).optional() }),
  // A Serasa pode convidar a empresa fora da base a entrar, sem citar o nome da dona. Ligado por padrão; a dona liga e desliga por dívida.
  z.object({ tipo: z.literal('convite'), dividaId: z.string().min(1).max(80), ligado: z.boolean() }),
]);
export type Acao = z.infer<typeof AcaoSchema>;

// Recusa por regra de negócio: a mensagem é para o dono, em linguagem simples, e o estado não muda.
// Pode levar botões: o erro aparece no chat com os caminhos para tentar de novo ou seguir de outro jeito.
const maiusc1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export class AcaoRecusada extends Error {
  constructor(
    mensagem: string,
    readonly botoes?: BotaoSugerido[],
  ) {
    super(mensagem);
  }
}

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

// Ofertas do cenário com os ajustes do dono por cima. Os ajustes são "propostas fixas": a dona escolheu aquele jeito de pagar.
// As dívidas seguintes são refeitas pelo código com o que sobra do limite (a mesma conta que a tela fez, em src/core/parcelamento.ts).
// Sem ajuste nenhum, vale o plano como foi montado.
function ofertasComAjustes(estado: EstadoCaso, cen: NonNullable<EstadoCaso['plano']>['cenarios'][number], ajustes: z.infer<typeof AjusteSchema>[] | undefined) {
  const achar = (id: string) => {
    const div = estado.dividas.find((x) => x.id === id);
    if (!div) throw new AcaoRecusada('O plano cita uma dívida que não está no caso. Peça um plano novo.');
    return div;
  };
  if (!ajustes || ajustes.length === 0) {
    return cen.entram.map((o) => ({ div: achar(o.dividaId), oferta: simples(o), ajustada: false, daDona: false }));
  }
  const vistos = new Set<string>();
  // Ajuste de dívida que não existe no caso é ignorado (a tela só oferece as que existem).
  const validos = ajustes.filter((a) => estado.dividas.some((x) => x.id === a.dividaId));
  const fixas = validos.map((a) => {
    const div = achar(a.dividaId);
    if (vistos.has(a.dividaId)) throw new AcaoRecusada(`Há dois ajustes para ${div.credorNome}.`);
    vistos.add(a.dividaId);
    if (a.totalReais === undefined && a.entradaReais * 100 > div.principal) throw new AcaoRecusada(`A entrada de ${div.credorNome} passa do valor da dívida.`);
    const oferta = a.totalReais !== undefined ? ofertaPorTotal({ total: Math.round(a.totalReais * 100), entrada: Math.round(a.entradaReais * 100), parcelas: a.parcelas }) : ofertaAjustada(div, { entrada: Math.round(a.entradaReais * 100), parcelas: a.parcelas });
    return { div, oferta, daDona: a.totalReais !== undefined };
  });
  if (fixas.length === 0) return cen.entram.map((o) => ({ div: achar(o.dividaId), oferta: simples(o), ajustada: false, daDona: false }));
  const plano = estado.plano!;
  const base = new Map(plano.base.map((b) => [b.dividaId, { entradaPct: b.entradaPct, parcelas: b.parcelas }]));
  const r = refazerCenario({ dividas: estado.dividas, cenario: cen.id, base, taxaMercado: plano.taxaMercado, limite: limiteDaOnda(estado) }, fixas.map((f) => paraOferta(f.div.id, f.oferta)));
  const lista = r.entram.map((o) => {
    const f = fixas.find((x) => x.div.id === o.dividaId);
    return { div: achar(o.dividaId), oferta: f ? f.oferta : { entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela }, ajustada: !!f, daDona: !!f?.daDona };
  });
  // Uma proposta da dona que não coube junto das anteriores continua na lista: quem barra (aprovar) ou avisa (conferir) é a conta do limite do mês.
  for (const f of fixas) if (!lista.some((x) => x.div.id === f.div.id)) lista.push({ div: f.div, oferta: f.oferta, ajustada: true, daDona: f.daDona });
  return lista;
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
    respondida: false,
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

// Propostas que ainda estão de pé: a cancelada saiu da negociação.
const propostasAtivas = (estado: EstadoCaso): PropostaVisivel[] => (estado.negociacao?.propostas ?? []).filter((p) => p.estado !== 'cancelada');

// O que ainda dá para cancelar: proposta não cancelada e não recusada (depois de vista), e acordo que espera a entrada. Acordo com pagamento feito não.
function cancelaveis(estado: EstadoCaso): { dividaId: string; credor: string; tipo: 'proposta' | 'acordo' }[] {
  return [
    ...propostasAtivas(estado).filter((p) => !(p.respondida && p.estado === 'recusada')).map((p) => ({ dividaId: p.dividaId, credor: p.credor, tipo: 'proposta' as const })),
    ...estado.acordos.filter((a) => a.situacao === 'aguardando_pagamento').map((a) => ({ dividaId: a.dividaId, credor: a.credor, tipo: 'acordo' as const })),
  ];
}

// Depois de mandar as propostas: no máximo 3 passos, que mudam conforme o momento (respostas ainda não vistas, contraproposta em aberto, tudo decidido).
const temPagamentoDireto = (estado: EstadoCaso): boolean => estado.dividas.some((x) => !ehParceiro(x));
const BOTAO_PAGAR_DIRETO: BotaoSugerido = { rotulo: 'Pagar fora da Serasa', acao: { tipo: 'como_pagar' } };
// Quem a dona paga direto precisa de um caminho no chat: o botão entra antes de "O que está comprometido?", que cede o lugar (continua por texto).
function comPagamentoDireto(estado: EstadoCaso, botoes: BotaoSugerido[]): BotaoSugerido[] {
  if (!temPagamentoDireto(estado)) return botoes;
  const resto = botoes.filter((b) => b.acao.tipo !== 'ver_comprometido');
  return [...resto, BOTAO_PAGAR_DIRETO, ...botoes.filter((b) => b.acao.tipo === 'ver_comprometido')].slice(0, 3);
}

function botoesPosEnvio(estado: EstadoCaso): BotaoSugerido[] {
  const props = propostasAtivas(estado);
  if (props.length === 0) return [];
  const faltaVer = props.some((p) => !p.respondida);
  const contra = props.some((p) => p.respondida && p.estado === 'contraproposta');
  const aceitas = props.some((p) => p.respondida && p.estado === 'aceita');
  const acordos: BotaoSugerido = { rotulo: 'Ver acordos', acao: { tipo: 'ver_acordos' } };
  const comprometido: BotaoSugerido = { rotulo: 'O que está comprometido?', acao: { tipo: 'ver_comprometido' } };
  if (faltaVer) return comPagamentoDireto(estado, [{ rotulo: 'Ver se alguém respondeu', acao: { tipo: 'ver_respostas' } }, acordos, comprometido]);
  if (contra) return comPagamentoDireto(estado, [acordos, comprometido]);
  if (aceitas) return comPagamentoDireto(estado, [{ rotulo: 'Fechar os acordos e pagar', acao: { tipo: 'fechar_acordos' } }, acordos, comprometido]);
  // Ninguém aceitou e ninguém espera: não sobra proposta para cancelar, só voltar ao plano.
  return comPagamentoDireto(estado, [{ rotulo: 'Voltar ao plano', acao: { tipo: 'voltar_ao_plano' } }, comprometido]);
}

const listaE = (l: string[]): string => (l.length <= 1 ? l.join('') : `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}`);

const BOTOES_OBJETIVO: BotaoSugerido[] = (['evitar_corte', 'menos_credores', 'menor_custo', 'decidir_por_mim'] as const).map((o) => ({ rotulo: ROTULO_OBJETIVO[o], acao: { tipo: 'objetivo', objetivo: o } }));

type OrigemLida = Exclude<OrigemImportacao, 'recorrente'>;
const TITULO_ORIGEM: Record<OrigemLida, string> = { email: 'o seu e-mail', caderno: 'a foto do caderno', boleto_pdf: 'o boleto em PDF' };
const ACAO_DA_ORIGEM: Record<OrigemLida, Acao> = { email: { tipo: 'ler_email' }, caderno: { tipo: 'ler_anexo', exemplo: 'caderno' }, boleto_pdf: { tipo: 'ler_anexo', exemplo: 'boleto_pdf' } };

// Como a dona complementa o que o banco mostrou, nesta ordem: na mão, e-mail, anexo, ou seguir.
function botoesDoLevantamento(estado: EstadoCaso): BotaoSugerido[] {
  const lista: BotaoSugerido[] = [{ rotulo: 'Manual', acao: { tipo: 'abrir_conta_manual' } }];
  if (!estado.importacoesFeitas.includes('email')) lista.push({ rotulo: 'Procurar no meu e-mail', acao: { tipo: 'ler_email' } });
  if (!estado.importacoesFeitas.includes('caderno') || !estado.importacoesFeitas.includes('boleto_pdf')) lista.push({ rotulo: 'Anexar cobrança', acao: { tipo: 'abrir_anexar' } });
  lista.push({ rotulo: estado.importacoesFeitas.length > 0 ? 'Está completo, pode continuar' : 'Não preciso, pode continuar', acao: { tipo: 'fechar_levantamento' } });
  return lista;
}

// Contas que o agente achou mas não conseguiu fechar: um botão para completar cada uma, e a saída "agora não".
function botoesDeCompletar(estado: EstadoCaso): BotaoSugerido[] {
  const inc = estado.importacao?.incompletas ?? [];
  return [...inc.slice(0, 3).map((x, k) => ({ rotulo: `Completar ${x.credorNome}`, acao: { tipo: 'abrir_conta_manual', indice: k } as Acao })), { rotulo: 'Agora não', acao: { tipo: 'descartar_importacao' } as Acao }];
}

// Erro de leitura com saída no chat: tentar de novo e os outros caminhos de sempre.
const recusaDaLeitura = (msg: string, estado: EstadoCaso, repetir?: Acao) =>
  new AcaoRecusada(msg, [...(repetir ? [{ rotulo: 'Tentar de novo', acao: repetir }] : []), ...botoesDoLevantamento(estado)]);

const mesmoCredorEValor = (a: Divida, b: Divida) => a.principal === b.principal && mesmoCredor(a.credorNome, b.credorNome);
const nContas = (k: number) => `${k} ${k === 1 ? 'conta' : 'contas'}`;

// Olha o extrato do mês e dá baixa na dívida fora da Serasa cujo pagamento já apareceu (credor e valor batem).
// Valor diferente não baixa nada: o agente só avisa. É sinal, não prova (ver SPEC, seção 13).
function conferirExtrato(estado: EstadoCaso, trilha: Trilha): { baixadas: Divida[]; diferentes: { divida: Divida; linha: LinhaPagamento }[] } {
  const baixadas: Divida[] = [];
  const diferentes: { divida: Divida; linha: LinhaPagamento }[] = [];
  for (const dv of estado.dividas.filter((x) => !ehParceiro(x))) {
    const a = acharPagamento(dv, estado.extratoDoMes);
    if (!a) continue;
    if (a.tipo === 'integral') {
      estado.dividas = estado.dividas.filter((x) => x.id !== dv.id);
      estado.extratoDoMes = estado.extratoDoMes.filter((l) => l.id !== a.linha.id);
      estado.baixasAutomaticas = [...estado.baixasAutomaticas, { credor: dv.credorNome, valor: a.linha.valor, data: a.linha.data, linhaId: a.linha.id }].slice(-60);
      trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'dar_baixa_pelo_extrato', resultado: { credor: dv.credorNome, valor: formatarBRL(a.linha.valor), linha: a.linha.descricao, regra: 'credor e valor batem' }, origem: 'simulada', ms: 0 });
      baixadas.push(dv);
    } else {
      trilha.emitir({ tipo: 'guard', regra: 'baixa', motivo: `vi um pagamento de ${formatarBRL(a.linha.valor)} para "${dv.credorNome}", mas a dívida é de ${formatarBRL(dv.principal)}: não dei baixa`, acao: 'alerta' });
      diferentes.push({ divida: dv, linha: a.linha });
    }
  }
  return { baixadas, diferentes };
}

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
    // Só credor parceiro recebe proposta. O resto é "você paga direto": o caixa fica guardado no limite, mas nada é enviado a ninguém.
    // O servidor decide pelo cadastro da dívida, não pelo que o cliente mandou.
    const todos = ofertasComAjustes(estado, cen, acao.ajustes);
    const diretos = todos.filter((p) => !ehParceiro(p.div));
    const mexeuNoDireto = diretos.find((p) => p.ajustada);
    if (mexeuNoDireto) {
      trilha.emitir({ tipo: 'guard', regra: 'parceiro', motivo: `proposta para "${mexeuNoDireto.div.credorNome}" barrada: o credor não está na base da Serasa`, acao: 'bloqueou' });
      throw new AcaoRecusada(`${mexeuNoDireto.div.credorNome} está fora da Serasa: não mando proposta a ele. Você paga direto, e o valor continua reservado no seu caixa.`);
    }
    if (todos.length === diretos.length) throw new AcaoRecusada('Neste plano nenhuma dívida é de credor parceiro, então não há proposta para mandar. As dívidas fora da Serasa você paga direto.');
    if (diretos.length > 0) trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'separar_por_parceiro', resultado: { negocioPelaSerasa: todos.filter((p) => ehParceiro(p.div)).map((p) => p.div.credorNome), vocePagaDireto: diretos.map((p) => p.div.credorNome) }, origem: 'codigo', ms: 0 });
    const pares = todos.filter((p) => ehParceiro(p.div)).map((p) => {
      const erro = conferirOferta(p.div, p.oferta, { dona: p.daDona });
      if (erro) {
        trilha.emitir({ tipo: 'guard', regra: 'oferta', motivo: `oferta de "${p.div.credorNome}" barrada: ${erro}`, acao: 'bloqueou' });
        throw new AcaoRecusada(p.ajustada ? `O ajuste de ${p.div.credorNome} não é válido: ${erro}.` : 'Uma das ofertas do plano não é válida. Peça um plano novo.');
      }
      if (p.ajustada) trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'ajustar_proposta', resultado: { credor: p.div.credorNome, oferta: descreverOferta(paraOferta(p.div.id, p.oferta)) }, origem: 'codigo', ms: 0 });
      return { div: p.div, oferta: p.oferta };
    });
    // O que a dona paga direto continua gastando do limite: entra na conta como reserva.
    conferirLimite(ctx, [...pares, ...diretos].map((p) => paraOferta(p.div.id, p.oferta)), lim, 'aprovação');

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
        respondida: false, // a resposta existe, mas só chega à tela quando a dona perguntar
      };
    });
    estado.negociacao = { cenario: acao.cenario, propostas, diretos: diretos.map((x) => ({ dividaId: x.div.id, credor: x.div.credorNome, oferta: visivel(x.div, x.oferta, x.div.idiomaCredor) })) };
    const nomesEnviados = propostas.map((p) => p.credor);
    const nomesDiretos = diretos.map((p) => p.div.credorNome);
    resposta = T(i, {
      pt: [
        `**${propostas.length === 1 ? 'Mandei a proposta' : 'Mandei as propostas'} (simulado)**`,
        `• ${listaE(nomesEnviados)} ${nomesEnviados.length === 1 ? 'recebeu' : 'receberam'} a proposta agora.`,
        ...(nomesDiretos.length > 0 ? ['', '!! **Sem proposta (fora da Serasa)**', `!! ${listaE(nomesDiretos)}. ${nomesDiretos.length === 1 ? 'Esse credor não está na Serasa' : 'Esses credores não estão na Serasa'}, então **não mandei nada**.`, '!! Você paga direto, e o valor fica reservado no seu caixa.'] : []),
        '',
        '**E agora?**',
        '• Os credores respondem depois, não na hora.',
        '• Quando quiser, pergunte se alguém respondeu.',
      ].join('\n'),
      en: `Proposals sent (simulated) to ${listaE(nomesEnviados)}. Nothing really left. Creditors reply later: ask me whether anyone answered.`,
      es: `Propuestas enviadas (simulado) a ${listaE(nomesEnviados)}. Nada salió de verdad. Los acreedores responden después: pregunta si alguien respondió.`,
    });
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'contraproposta') {
    const neg = estado.negociacao;
    const p = neg?.propostas.find((x) => x.dividaId === acao.dividaId && x.estado === 'contraproposta');
    if (!neg || !p || !p.resposta.contra) throw new AcaoRecusada('Não há contraproposta aberta para esta dívida.');
    if (!p.respondida) throw new AcaoRecusada('Este credor ainda não respondeu. Pergunte se alguém respondeu e depois decida.');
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
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'credor_responde') {
    // Lado do credor (SIMULADO): o dono da demonstração escolhe como o credor responde. A conta da contraproposta é código.
    const neg = estado.negociacao;
    const p = neg?.propostas.find((x) => x.dividaId === acao.dividaId);
    if (!neg || !p) throw new AcaoRecusada('Ainda não há proposta para este credor. Aprove um cenário para as propostas chegarem.');
    if (p.estado === 'cancelada') throw new AcaoRecusada('A Dona Maria cancelou esta proposta. Não há mais o que responder.');
    p.respondida = true; // quem faz o papel do credor acaba de responder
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
    if (anterior.estado === 'cancelada') throw new AcaoRecusada('Essa proposta foi cancelada. Para mandar outra, volte ao plano.');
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
    resposta = ['**Nova proposta enviada (simulado)**', `• ${div.credorNome}: ${nova.oferta.oferta}`, '', 'A resposta chega depois. Pergunte quando quiser se alguém respondeu.'].join('\n');
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'conferir_ajuste') {
    // Só confere: não envia nada e não muda o estado. Mostra se cabe no limite (G1) e a faixa, sem expor o piso do credor.
    const cen = estado.plano?.cenarios.find((c) => c.id === acao.cenario);
    if (!estado.plano || !cen) throw new AcaoRecusada('Monte o plano primeiro, conversando com o agente.');
    const lim = limiteDaOnda(estado);
    const itens = ofertasComAjustes(estado, cen, acao.ajustes);
    const linhas: string[] = [];
    for (const p of itens.filter((x) => ehParceiro(x.div))) {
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
        pt: `Anotei a dívida com ${nova.credorNome} (${formatarBRL(nova.principal)}). Ela vem de você, então eu não consigo conferir.${nova.prazoDuro ? `\nTem data crítica: ${nova.prazoDuro.motivo}.` : ''}${descartou ? '\nComo as dívidas mudaram, o plano anterior caiu. Me diga de novo o que pesa mais.' : ''}`,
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
    const nDiv = estado.dividas.length;
    resposta = [
      'Conectei os seus bancos pelo Open Finance (simulado).',
      '',
      '**Quanto cabe por mês**',
      `• Caixa livre: ${formatarBRL(cx)}. É o que sobra depois das contas essenciais e das parcelas que você já paga (${formatarBRL(estado.caixa.parcelasEmCurso)}).`,
      `• Eu uso só ${Math.round(FRACAO_COMPROMETIVEL * 100)}%, ${formatarBRL(lim)}, para sobrar uma folga.`,
      '',
      '**O que você deve**',
      `• ${nDiv} ${nDiv === 1 ? 'dívida que eu já conheço' : 'dívidas que eu já conheço'}: ${formatarBRL(total)}.`,
      urgentes.length > 0 ? `• A mais urgente: ${urgentes[0]}.` : '',
      '',
      '**Falta alguma conta?** Nem tudo passa pelos bancos (conta de consumo, boleto, caderninho). Você pode:',
      '• lançar uma conta na mão;',
      '• deixar eu procurar no seu e-mail;',
      '• anexar um boleto em PDF, a foto do caderno ou anotações.',
      '',
      'Se já está tudo aí, é só continuar.',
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
      // Do segundo mês em diante o plano sai só do código (sem gastar cota do modelo), como já era antes de "Avançar o mês" recomeçar o processo.
      pr = await planejar(ctx, estado, { usarModelo: estado.onda === 1 });
    } catch (e) {
      if (!(e instanceof TodosFalharam)) throw e;
      trilha.emitir({ tipo: 'guard', regra: 'modelos', motivo: 'o Estrategista não respondeu: o código montou o plano sozinho, com os prazos padrão', acao: 'alerta' });
      pr = await planejar(ctx, estado, { usarModelo: false });
    }
    estado.plano = pr.visivel;
    trilha.emitir({ tipo: 'plan', plano: pr.visivel });
    const pl = pr.visivel;
    const abertura = acao.objetivo === 'decidir_por_mim' ? 'Minha sugestão: o plano que gasta menos com juros e cumpre os prazos.' : `Combinado: vou pesar mais em "${ROTULO_OBJETIVO[acao.objetivo].toLowerCase()}".`;
    // O porquê da recomendação já está no cartão do plano: repetir aqui só aumentaria a leitura.
    resposta = `${abertura}\nConfira a proposta abaixo. Nada foi enviado ainda.`;
  } else if (acao.tipo === 'ler_email' || acao.tipo === 'ler_anexo') {
    // Leitura simulada de documentos de exemplo. O modelo lê (ou, sem modelo, o código lê o que tem forma fixa); o código confere;
    // nada entra no caso sem a confirmação da dona.
    const origem: OrigemLida = acao.tipo === 'ler_email' ? 'email' : acao.exemplo;
    const repetir: Acao = ACAO_DA_ORIGEM[origem];
    if (!estado.retrato) throw new AcaoRecusada('Primeiro conecte os seus bancos. Depois eu procuro o que falta.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de acrescentar dívidas.');
    if (estado.importacao) throw recusaDaLeitura('Antes, diga se eu adiciono as contas que já achei.', estado);
    if (estado.importacoesFeitas.includes(origem)) throw recusaDaLeitura(`Eu já li ${TITULO_ORIGEM[origem]} neste caso.`, estado);
    let docs: Documento[];
    let r;
    try {
      if (acao.tipo === 'ler_email') {
        docs = ((await usarFerramenta(ctx, 'leitor', 'ler_caixa_de_entrada', {})).dados as { emails: Documento[] }).emails;
      } else {
        docs = [((await usarFerramenta(ctx, 'leitor', 'ler_anexo', { exemplo: acao.exemplo })).dados as { documento: Documento }).documento];
      }
      r = await lerDocumentos(ctx, docs, estado.dividas);
    } catch (e) {
      if (e instanceof AcaoRecusada) throw e;
      // Qualquer outra falha na leitura: nada entra no caso e a dona tem como tentar de novo ou seguir de outro jeito.
      throw recusaDaLeitura('Não consegui ler agora. Nada foi adicionado. Você pode tentar de novo, lançar a conta na mão ou seguir.', estado, repetir);
    }
    estado.importacao = { origem, itens: r.itens, ignorados: r.ignorados, repetidas: r.repetidas, duvidas: r.duvidas, incompletas: r.incompletas, modo: r.modo, leitura: docs.map((x) => ({ titulo: x.titulo, de: x.endereco ? `${x.de} <${x.endereco}>` : x.de, texto: x.texto })) };
    trilha.emitir({ tipo: 'tool_result', agente: 'leitor', ferramenta: 'propor_contas', resultado: { origem, modo: r.modo, achei: r.itens.map((x) => x.credorNome), repetidas: r.repetidas, ignorados: r.ignorados.length, semValor: r.incompletas.map((x) => x.credorNome) }, origem: 'codigo', ms: 0 });
    const soma = r.itens.reduce((t, x) => t + x.principal, 0);
    const o = (k: number, um: string, varios: string) => `${k} ${k === 1 ? um : varios}`;
    const ignoradosSuspeitos = r.ignorados.filter((x) => x.suspeito).length;
    const ignoradosOutros = r.ignorados.length - ignoradosSuspeitos;
    const alerta = r.modo === 'regras' ? 'Os modelos de IA não responderam agora, então li só o que tem forma fixa (valor, data e juros). Confira com atenção.' : '';
    const leu = origem === 'email' ? `Li ${docs.length} e-mails da sua caixa de entrada` : origem === 'caderno' ? 'Li a foto do caderno' : 'Li o boleto em PDF';
    const ladoA = r.itens.length > 0 ? `${leu} e achei ${o(r.itens.length, 'cobrança nova', 'cobranças novas')}, ${formatarBRL(soma)} no total.` : `${leu}, mas não achei nenhuma cobrança com valor claro.`;
    const repetidasTxt = r.repetidas.length > 0 ? `${r.repetidas.join(', ')} já ${r.repetidas.length === 1 ? 'estava' : 'estavam'} na lista, então não repeti.` : '';
    const descartes = [
      ignoradosSuspeitos > 0 ? `barrei ${o(ignoradosSuspeitos, 'mensagem suspeita (parece golpe)', 'mensagens suspeitas (parecem golpe)')}` : '',
      ignoradosOutros > 0 ? `deixei de fora ${o(ignoradosOutros, 'item que não é cobrança', 'itens que não são cobrança')}` : '',
    ].filter(Boolean);
    const ladoB = [repetidasTxt, descartes.length > 0 ? `${maiusc1(descartes.join(' e '))}.` : ''].filter(Boolean).join(' ');
    const fluxo = ladoB ? `${ladoA} ${ladoB}` : ladoA;
    const semValor = r.incompletas.length > 0 ? `${o(r.incompletas.length, 'conta ficou sem valor claro', 'contas ficaram sem valor claro')} (${r.incompletas.map((x) => x.credorNome).join(', ')}): deixo o que li preenchido e você completa o valor.` : '';
    if (r.itens.length === 0 && r.incompletas.length === 0) {
      estado.importacao = null;
      estado.importacoesFeitas = [...estado.importacoesFeitas, origem];
      resposta = [alerta, `${leu}. Não achei cobrança nova.${ladoB ? ` ${ladoB}` : ''}`, 'Quer complementar de outro jeito?'].filter(Boolean).join('\n');
      botoes = botoesDoLevantamento(estado);
    } else {
      resposta = [
        alerta,
        [fluxo, semValor].filter(Boolean).join(' '),
        r.itens.length > 0 ? 'Marque as que você quer adicionar. Nada entra na lista sem a sua confirmação, e você pode corrigir qualquer campo.' : '',
      ].filter(Boolean).join('\n');
      botoes = [...(r.itens.length > 0 ? [{ rotulo: `Adicionar ${nContas(r.itens.length)}`, acao: { tipo: 'confirmar_importacao' } as Acao }] : []), ...botoesDeCompletar(estado)];
    }
  } else if (acao.tipo === 'ver_respostas') {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Ainda não mandei nenhuma proposta. Depois de mandar, é aqui que você vê as respostas.');
    const ativas = neg.propostas.filter((x) => x.estado !== 'cancelada');
    const novas = ativas.filter((x) => !x.respondida).length;
    for (const x of ativas) x.respondida = true;
    trilha.emitir({ tipo: 'tool_result', agente: 'credor', ferramenta: 'buscar_respostas', resultado: { chegaram: novas, simulado: true }, origem: 'simulada', ms: 0 });
    // Uma linha por credor que respondeu agora, para o passo a passo mostrar quem foi.
    for (const x of ativas) trilha.emitir({ tipo: 'tool_result', agente: 'credor', ferramenta: 'buscar_respostas', resultado: { credor: x.credor, decisao: x.resposta.tipo === 'aceita' ? 'aceita' : x.resposta.tipo === 'contrapoe' ? 'contrapoe' : 'recusa', simulado: true }, origem: 'simulada', ms: 0 });
    const aceitas = ativas.filter((x) => x.estado === 'aceita');
    const contras = ativas.filter((x) => x.estado === 'contraproposta');
    const recusadas = ativas.filter((x) => x.estado === 'recusada');
    const bloco = (titulo: string, l: PropostaVisivel[], linha: (x: PropostaVisivel) => string) => (l.length > 0 ? ['', `**${titulo}** (${l.length})`, ...l.map((x) => `• ${x.credor}: ${linha(x)}`)] : []);
    resposta = [
      novas === 0 ? '**Estas são as respostas que já chegaram**' : `**${novas === 1 ? 'Chegou 1 resposta' : `Chegaram ${novas} respostas`}** (simulado)`,
      ...bloco('Aceitaram', aceitas, (x) => x.oferta.oferta),
      ...bloco('Contrapuseram', contras, (x) => `pedem ${x.resposta.contra?.oferta ?? 'outra condição'}`),
      ...bloco('Recusaram', recusadas, () => 'por ora, não aceitam essa condição'),
      '',
      '**Próximo passo**',
      contras.length > 0
        ? `• ${contras.length === 1 ? 'Decida a contraproposta' : 'Decida as contrapropostas'} de ${listaE(contras.map((x) => x.credor))} (aceitar ou recusar, no cartão abaixo).`
        : aceitas.length > 0
          ? '• Se estiver bom, feche os acordos e pague.'
          : '• Ninguém aceitou. Volte ao plano para escolher outro caminho.',
      ...(recusadas.length > 0 && contras.length === 0 && aceitas.length > 0 ? ['• Quem recusou fica para depois, ou você manda outra proposta.'] : []),
    ].join('\n');
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'ver_comprometido') {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Ainda não mandei nenhuma proposta, então ainda não há nada comprometido.');
    const lim = limiteDaOnda(estado);
    const itens: { nome: string; texto: string; estado: string; oferta: ReturnType<typeof paraOferta> }[] = [];
    for (const x of neg.propostas) {
      if (x.estado === 'cancelada') continue; // cancelada já devolveu o limite
      if (x.respondida && x.estado === 'recusada') continue; // recusada não compromete nada
      const contra = x.respondida && x.estado === 'contraproposta' && x.resposta.contra ? x.resposta.contra : null;
      const o = contra ?? x.oferta;
      itens.push({ nome: x.credor, texto: o.oferta, estado: !x.respondida ? 'aguardando resposta' : x.estado === 'aceita' ? 'aceita' : 'contraproposta, você decide', oferta: paraOferta(x.dividaId, simples(o)) });
    }
    for (const d of neg.diretos) itens.push({ nome: d.credor, texto: d.oferta.oferta, estado: 'você paga direto, reservado', oferta: paraOferta(d.dividaId, simples(d.oferta)) });
    const pior = Math.max(0, ...desembolsoPorMes(itens.map((x) => x.oferta)));
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'somar_comprometido', resultado: { propostas: itens.length - neg.diretos.length, diretos: neg.diretos.length, piorMes: pior, limite: lim }, origem: 'codigo', ms: 0 });
    resposta = [
      `**Comprometido (limite de ${formatarBRL(lim)} por mês)**`,
      ...(itens.length > 0 ? itens.map((x) => `• ${x.nome}: ${x.texto} (${x.estado})`) : ['• Nada: todos recusaram.']),
      '',
      pior <= lim ? `**Pior mês: ${formatarBRL(pior)}. Ainda sobram ${formatarBRL(lim - pior)}.**` : `**Pior mês: ${formatarBRL(pior)}, ${formatarBRL(pior - lim)} acima do limite.**`,
      'Só vira acordo quando o credor aceita e você fecha.',
    ].join('\n');
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'ver_acordos') {
    const itens = cancelaveis(estado);
    const fechados = estado.acordos.filter((a) => a.situacao === 'em_dia' || a.situacao === 'quitado').length;
    const prop = propostasAtivas(estado).length;
    if (prop === 0 && estado.acordos.length === 0) throw new AcaoRecusada('Ainda não há propostas nem acordos. Quando você mandar as propostas, é aqui que vê e cancela.');
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'listar_acordos', resultado: { propostas: prop, aguardandoPagamento: estado.acordos.filter((a) => a.situacao === 'aguardando_pagamento').length, emDia: fechados }, origem: 'codigo', ms: 0 });
    resposta = [
      '**Seus acordos e propostas**',
      ...(prop > 0 ? [`• ${prop} ${prop === 1 ? 'proposta' : 'propostas'} com os credores.`] : []),
      ...(estado.acordos.some((a) => a.situacao === 'aguardando_pagamento') ? [`• ${estado.acordos.filter((a) => a.situacao === 'aguardando_pagamento').length} aguardando o primeiro pagamento.`] : []),
      ...(fechados > 0 ? [`• ${fechados} já com pagamento feito (não dá para cancelar por aqui).`] : []),
      '',
      itens.length > 0 ? '**Para cancelar**\n• Marque no cartão abaixo. Eu aviso o credor (simulado) e o valor volta para o seu limite.' : '**Nada a cancelar agora.**',
    ].join('\n');
    botoes = botoesPosEnvio(estado);
  } else if (acao.tipo === 'cancelar') {
    const neg = estado.negociacao;
    const pode = cancelaveis(estado);
    const alvos: { dividaId: string; credor: string; tipo: 'proposta' | 'acordo' }[] = [];
    for (const id of new Set(acao.dividaIds)) {
      const ok = pode.find((x) => x.dividaId === id);
      if (ok) {
        alvos.push(ok);
        continue;
      }
      const a = estado.acordos.find((x) => x.dividaId === id && x.situacao !== 'derrubado');
      if (a) throw new AcaoRecusada(`${a.credor} já tem pagamento feito. Esse acordo não se cancela por aqui.`);
      const p = neg?.propostas.find((x) => x.dividaId === id);
      if (p?.estado === 'cancelada') throw new AcaoRecusada(`A proposta a ${p.credor} já foi cancelada.`);
      if (p) throw new AcaoRecusada(`${p.credor} já recusou: não há o que cancelar.`);
      throw new AcaoRecusada('Não achei essa proposta para cancelar.');
    }
    const nomes = alvos.map((x) => x.credor);
    // O que sai do limite deste mês: a primeira saída de caixa de cada oferta retirada.
    let liberado = 0;
    for (const alvo of alvos) {
      if (alvo.tipo === 'proposta') {
        const p = neg!.propostas.find((x) => x.dividaId === alvo.dividaId)!;
        const o = p.respondida && p.estado === 'contraproposta' && p.resposta.contra ? p.resposta.contra : p.oferta;
        liberado += desembolsoPorMes([paraOferta(p.dividaId, simples(o))])[0] ?? 0;
        p.estado = 'cancelada';
        p.respondida = true;
      } else {
        const a = estado.acordos.find((x) => x.dividaId === alvo.dividaId && x.situacao === 'aguardando_pagamento')!;
        if (!a.divida) throw new AcaoRecusada('Este acordo não guarda a dívida de origem: não dá para devolvê-la ao plano.');
        liberado += a.entrada;
        estado.dividas.push(structuredClone(a.divida));
        estado.acordos = estado.acordos.filter((x) => x !== a);
      }
      trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'cancelar_proposta', resultado: { credor: alvo.credor, tipo: alvo.tipo, simulado: true }, origem: 'simulada', ms: 0 });
    }
    if (liberado > 0) trilha.emitir({ tipo: 'tool_result', agente: 'guardiao', ferramenta: 'liberar_limite', resultado: { liberado }, origem: 'codigo', ms: 0 });
    // Sem proposta de pé, a negociação acaba e o plano é refeito só com código (a dívida de um acordo cancelado volta para ele).
    const acabou = !!neg && propostasAtivas(estado).every((p) => p.respondida && p.estado === 'recusada');
    if (acabou) estado.negociacao = null;
    let refeito = '';
    if ((acabou || alvos.some((x) => x.tipo === 'acordo')) && estado.dividas.length > 0) {
      const pr = await planejar(ctx, estado, { usarModelo: false });
      estado.plano = pr.visivel;
      trilha.emitir({ tipo: 'plan', plano: pr.visivel });
      refeito = `${formatarBRL(pr.limite)}`;
    }
    const nAc = alvos.filter((x) => x.tipo === 'acordo').length;
    const nPr = alvos.length - nAc;
    const titulo = nAc === 0 ? (nPr === 1 ? 'Cancelei a proposta' : `Cancelei ${nPr} propostas`) : nPr === 0 ? (nAc === 1 ? 'Cancelei o acordo' : `Cancelei ${nAc} acordos`) : `Cancelei ${alvos.length} itens`;
    resposta = [
      `**${titulo} (simulado)**`,
      `• Avisei ${listaE(nomes)} do cancelamento.`,
      ...(nAc > 0 ? ['• O boleto simulado do acordo foi anulado e a dívida voltou para o plano.'] : []),
      '',
      '**O que muda**',
      ...(liberado > 0 ? [`• Libera ${formatarBRL(liberado)} do limite deste mês.`] : []),
      ...(acabou ? [`• Não sobrou proposta aberta: voltei ao plano${refeito ? ` (limite de ${refeito})` : ''}.`] : ['• As outras propostas continuam valendo.']),
    ].join('\n');
    botoes = acabou ? undefined : botoesPosEnvio(estado);
  } else if (acao.tipo === 'abrir_anexar' || acao.tipo === 'abrir_conta_manual') {
    throw new AcaoRecusada('Esse botão abre uma tela no seu aparelho. Ele não é uma ação do servidor.');
  } else if (acao.tipo === 'adicionar_conta') {
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de acrescentar dívidas.');
    if (estado.dividas.length >= 30) throw new AcaoRecusada('O caso passaria do máximo de dívidas.');
    const imp = estado.importacao;
    const inc = acao.indice !== undefined ? imp?.incompletas[acao.indice] : undefined;
    if (acao.indice !== undefined && !inc) throw new AcaoRecusada('Essa conta não está mais esperando ser completada.');
    const principal = reais(acao.valorReais);
    const doc = acao.credorDoc?.trim() || null;
    if (doc && !cnpjValido(doc)) throw new AcaoRecusada('Esse CNPJ não parece válido. Confira os 14 números ou deixe em branco.');
    if (!acao.credorNome && !doc) throw new AcaoRecusada('Diga quem você deve ou informe o CNPJ do credor.');
    // CNPJ digitado: consulta a BrasilAPI (dados públicos da Receita, API real). Só entra na dívida o que ela precisa:
    // nome (se você não digitou), situação cadastral, atividade e cidade. Sócios nunca são lidos. Se a API falhar, a conta entra igual, sem conferência.
    let receita: ConsultaCnpj | null = null;
    if (doc) {
      trilha.emitir({ tipo: 'tool_call', agente: 'maestro', ferramenta: 'consultar_cnpj', args: { cnpj: formatarCnpj(doc.replace(/\D/g, '')) } });
      receita = await consultarCnpjBrasilApi(doc, d.deps);
      trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'consultar_cnpj', resultado: receita, origem: receita.ok ? 'real' : 'simulada', ms: 0 });
    }
    const nome = acao.credorNome ?? (receita?.ok && receita.razaoSocial ? nomeDoCredorPelaRazaoSocial(receita.razaoSocial) : undefined);
    if (!nome) throw new AcaoRecusada(receita?.ok ? 'Esse CNPJ é de empresa individual e o nome fica omitido por privacidade. Digite o nome do credor.' : 'Não consegui o nome pelo CNPJ agora. Digite o nome do credor.');
    if (estado.dividas.some((x) => x.principal === principal && mesmoCredor(x.credorNome, nome))) throw new AcaoRecusada(`${nome} com esse valor já está na sua lista.`);
    const tipoPelaReceita = receita?.ok ? tipoCredorPelaAtividade(receita.cnae) : null;
    const conferencia = !receita ? '' : receita.ok ? `Receita (BrasilAPI): ${[receita.situacao, receita.atividade, receita.local].filter(Boolean).join(', ')}.` : 'CNPJ não conferido na Receita.';
    const vencimento = acao.vencimento !== undefined ? acao.vencimento : (inc?.vencimento ?? null);
    const taxa = acao.taxaMesPct !== undefined ? acao.taxaMesPct : (inc?.taxaMesPct ?? null);
    const descricao = acao.descricao ?? inc?.descricao ?? '';
    const base = slug(nome + (descricao ? `-${descricao}` : ''));
    const ids = new Set(estado.dividas.map((x) => x.id));
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    const nova = DividaSchema.safeParse({
      id,
      credorId: id,
      credorNome: nome,
      // Com CNPJ o credor pode entrar na rede; sem CNPJ (fiado, vizinho) o acordo é combinado por fora.
      tipoCredor: acao.tipoCredor ?? inc?.tipoCredor ?? tipoPelaReceita ?? (doc ? 'fornecedor' : 'informal'),
      descricao,
      principal,
      taxaMes: taxa === null ? null : taxa / 100,
      selo: 'dita_pelo_dono',
      prazoDuro: null,
      critica: false,
      vencimento,
      credorDoc: doc ?? inc?.credorDoc ?? null,
      fonte: inc ? inc.fonte : 'declarada',
      origemDetalhe: ((t) => (t.length > 160 ? `${t.slice(0, 159).trimEnd()}…` : t))([inc ? `${inc.origemDetalhe.replace(/\.$/, '')}. O valor foi informado por você.` : 'Lançada por você, na mão.', conferencia].filter(Boolean).join(' ')),
      recorrente: (acao.recorrente ?? inc?.recorrente) === true ? true : undefined,
    });
    if (!nova.success) throw new AcaoRecusada('Não consegui validar essa conta. Confira os campos.');
    estado.dividas = [...estado.dividas, nova.data];
    if (imp && inc) {
      const restantes = imp.incompletas.filter((_, k) => k !== acao.indice);
      estado.importacao = restantes.length === 0 && imp.itens.length === 0 ? null : { ...imp, incompletas: restantes };
      if (!estado.importacao) estado.importacoesFeitas = [...new Set([...estado.importacoesFeitas, imp.origem])];
    }
    const descartou = estado.plano !== null;
    estado.plano = null;
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'adicionar_conta', resultado: { credor: nome, valor: formatarBRL(principal), completou: !!inc, recorrente: nova.data.recorrente === true, comCnpj: !!doc, receita: receita ? (receita.ok ? 'conferido' : receita.motivo) : null }, origem: 'codigo', ms: 0 });
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    resposta = [
      `Adicionei ${nome}: ${formatarBRL(principal)}${vencimento ? `, com vencimento em ${dataBR(vencimento)}` : ''}.`,
      ...linhasDaReceita(receita, nova.data.tipoCredor, nova.data.taxaMes === null, !acao.credorNome),
      nova.data.recorrente ? 'Ela se repete todo mês: no mês seguinte eu trago de volta para você só conferir o valor.' : '',
      `Agora são ${estado.dividas.length} dívidas, ${formatarBRL(total)} no total.`,
      descartou ? 'Como as dívidas mudaram, o plano anterior caiu.' : '',
    ].filter(Boolean).join('\n');
    if (estado.importacao) botoes = [...(estado.importacao.itens.length > 0 ? [{ rotulo: `Adicionar ${nContas(estado.importacao.itens.length)}`, acao: { tipo: 'confirmar_importacao' } as Acao }] : []), ...botoesDeCompletar(estado)];
    else if (descartou) {
      resposta += '\nO que pesa mais para você agora?';
      botoes = BOTOES_OBJETIVO;
    } else if (estado.retrato) botoes = botoesDoLevantamento(estado);
  } else if (acao.tipo === 'confirmar_importacao') {
    const imp = estado.importacao;
    if (!imp || imp.itens.length === 0) throw new AcaoRecusada('Não há contas esperando a sua confirmação.');
    if (estado.negociacao) throw new AcaoRecusada('Há uma negociação aberta. Feche a onda ou volte ao plano antes de acrescentar dívidas.');
    if (estado.dividas.length + imp.itens.length > 30) throw new AcaoRecusada('O caso passaria do máximo de dívidas.');
    // O estado vem do cliente: confere de novo que nenhuma já está na lista e que o id não repete.
    const ids = new Set(estado.dividas.map((x) => x.id));
    // Quais entram e com quais correções. Tudo o que a dona corrige vale como "dita por ela" (o valor é dela, não do documento).
    const escolhidas = acao.selecao ?? imp.itens.map((_, indice) => ({ indice }));
    if (escolhidas.length === 0) throw new AcaoRecusada('Marque pelo menos uma conta para adicionar.');
    const vistas = new Set<number>();
    const aplicadas = escolhidas.map((sel) => {
      const base = imp.itens[sel.indice];
      if (!base || vistas.has(sel.indice)) throw new AcaoRecusada('Essa conta não está mais esperando a sua confirmação.');
      vistas.add(sel.indice);
      const ed = sel as { credorNome?: string; descricao?: string; valorReais?: number; vencimento?: string | null; taxaMesPct?: number | null; credorDoc?: string | null };
      let x: Divida = { ...base };
      let corrigida = false;
      if (ed.credorNome !== undefined && ed.credorNome !== x.credorNome) { x.credorNome = ed.credorNome; corrigida = true; }
      if (ed.descricao !== undefined && ed.descricao !== x.descricao) { x.descricao = ed.descricao; corrigida = true; }
      if (ed.valorReais !== undefined && reais(ed.valorReais) !== x.principal) { x.principal = reais(ed.valorReais); corrigida = true; }
      if (ed.vencimento !== undefined && ed.vencimento !== (x.vencimento ?? null)) { x.vencimento = ed.vencimento; corrigida = true; }
      if (ed.taxaMesPct !== undefined) {
        const nova = ed.taxaMesPct === null ? null : ed.taxaMesPct / 100;
        if (nova === null ? x.taxaMes !== null : x.taxaMes === null || Math.abs(nova - x.taxaMes) > 1e-9) { x.taxaMes = nova; corrigida = true; }
      }
      if (ed.credorDoc !== undefined) {
        const doc = ed.credorDoc?.trim() || null;
        if (doc && !cnpjValido(doc)) throw new AcaoRecusada(`O CNPJ de ${x.credorNome} não parece válido. Confira os 14 números ou deixe em branco.`);
        if (doc !== (x.credorDoc ?? null)) {
          x.credorDoc = doc;
          x.tipoCredor = doc ? (x.tipoCredor === 'informal' ? 'fornecedor' : x.tipoCredor) : (x.tipoCredor === 'fornecedor' ? 'informal' : x.tipoCredor);
          corrigida = true;
        }
      }
      if (corrigida) {
        x = { ...x, selo: 'dita_pelo_dono', origemDetalhe: `${(base.origemDetalhe ?? '').slice(0, 120)}${base.origemDetalhe ? ' ' : ''}Corrigida por você.`.slice(0, 160) };
      }
      return x;
    });
    const novas = aplicadas
      .filter((x) => !estado.dividas.some((e) => mesmoCredorEValor(e, x)))
      .map((x) => {
        let id = x.id;
        for (let n = 2; ids.has(id); n++) id = `${x.id}-${n}`;
        ids.add(id);
        return { ...x, id, credorId: id };
      });
    if (novas.length === 0) throw new AcaoRecusada('Essas contas já estão na lista.');
    const naoMarcadas = imp.itens.length - escolhidas.length;
    estado.dividas = [...estado.dividas, ...novas];
    // Se sobrou conta para completar, a leitura continua aberta; senão, esta origem está feita.
    if (imp.incompletas.length > 0) estado.importacao = { ...imp, itens: [] };
    else {
      estado.importacoesFeitas = [...new Set([...estado.importacoesFeitas, imp.origem])];
      estado.importacao = null;
    }
    const descartou = estado.plano !== null;
    estado.plano = null;
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'confirmar_importacao', resultado: { origem: imp.origem, adicionadas: novas.map((x) => x.credorNome) }, origem: 'codigo', ms: 0 });
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    const urgente = novas.find((x) => x.prazoDuro);
    resposta = [
      `Adicionei ${nContas(novas.length)}. Agora são ${estado.dividas.length} dívidas, ${formatarBRL(total)} no total.`,
      urgente?.prazoDuro ? `${urgente.credorNome} tem data crítica: ${urgente.prazoDuro.motivo} em ${dataBR(urgente.prazoDuro.data)}.` : '',
      naoMarcadas > 0 ? `${naoMarcadas === 1 ? 'Uma conta que você não marcou ficou' : `${naoMarcadas} contas que você não marcou ficaram`} de fora.` : '',
      descartou ? 'Como as dívidas mudaram, o plano anterior caiu.' : '',
      estado.importacao ? 'Falta completar o valor de ' + estado.importacao.incompletas.map((x) => x.credorNome).join(', ') + '.' : 'Quer complementar de outro jeito?',
    ].filter(Boolean).join('\n');
    botoes = estado.importacao ? botoesDeCompletar(estado) : botoesDoLevantamento(estado);
  } else if (acao.tipo === 'descartar_importacao') {
    if (!estado.importacao) throw new AcaoRecusada('Não há contas esperando a sua confirmação.');
    estado.importacao = null;
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'descartar_importacao', resultado: { descartou: true }, origem: 'codigo', ms: 0 });
    resposta = 'Tudo bem, não adicionei nada. A sua lista continua como estava.';
    botoes = botoesDoLevantamento(estado);
  } else if (acao.tipo === 'fechar_levantamento') {
    if (!estado.caixa || estado.dividas.length === 0) throw new AcaoRecusada('Faltam dívidas ou caixa. Conecte as suas contas ou conte a situação na conversa.');
    if (estado.importacao) throw new AcaoRecusada('Antes, diga se eu adiciono as contas que achei.');
    const cx = caixaLivre(caixaDaOnda(estado.caixa, estado.acordos, estado.onda));
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    const pelaSerasa = estado.dividas.filter(ehParceiro);
    const foraDela = estado.dividas.filter((x) => !ehParceiro(x));
    const somar = (l: Divida[]) => formatarBRL(l.reduce((t, x) => t + x.principal, 0));
    const nomes = (l: Divida[]) => l.map((x) => x.credorNome).join(', ');
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'separar_por_parceiro', resultado: { negocioPelaSerasa: pelaSerasa.map((x) => x.credorNome), foraDaSerasa: foraDela.map((x) => x.credorNome) }, origem: 'codigo', ms: 0 });
    resposta = [
      '**Levantamento fechado**',
      `• ${estado.dividas.length} ${estado.dividas.length === 1 ? 'dívida' : 'dívidas'}, ${formatarBRL(total)} no total`,
      `• Uso até ${formatarBRL(limite(cx))} por mês`,
      '',
      pelaSerasa.length > 0 ? `**Negocio pela Serasa** (${pelaSerasa.length}, ${somar(pelaSerasa)})\n${nomes(pelaSerasa)}. A proposta vai para a fila de cada credor parceiro.` : '',
      pelaSerasa.length > 0 && foraDela.length > 0 ? '' : '',
      foraDela.length > 0 ? `!! **Fora da Serasa** (${foraDela.length}, ${somar(foraDela)})\n!! ${nomes(foraDela)}.\n!! **${foraDela.length === 1 ? 'Não mando proposta a esse credor.' : 'Não mando proposta a esses credores.'}** Você paga direto, no seu tempo.` : '',
      '',
      '**Por onde começamos?** O que você escolher pesa mais para decidir quem recebe primeiro:',
      `• ${ROTULO_OBJETIVO.evitar_corte}: ${DETALHE_OBJETIVO.evitar_corte.toLowerCase()}`,
      `• ${ROTULO_OBJETIVO.menos_credores}: ${DETALHE_OBJETIVO.menos_credores.toLowerCase()}`,
      `• ${ROTULO_OBJETIVO.menor_custo}: ${DETALHE_OBJETIVO.menor_custo.toLowerCase()}`,
      `• Na dúvida, toque em "${ROTULO_OBJETIVO.decidir_por_mim}": ${DETALHE_OBJETIVO.decidir_por_mim.toLowerCase()}`,
      '',
      'Data crítica (corte ou limite de adesão) e limite do mês valem em qualquer escolha. Ser parceiro da Serasa não muda o critério: só facilita a negociação e desempata quando duas dívidas ficam quase iguais.',
    ].join('\n');
    botoes = BOTOES_OBJETIVO;
  } else if (acao.tipo === 'como_pagar') {
    // Mostra à dona como pagar quem está fora da Serasa: boleto (quando o credor tem CNPJ) e Pix. Tudo de exemplo, sem modelo.
    if (acao.dividaId) {
      const um = estado.dividas.find((x) => x.id === acao.dividaId);
      if (!um) throw new AcaoRecusada('Não achei essa dívida na sua lista.');
      if (ehParceiro(um)) throw new AcaoRecusada(`${um.credorNome} negocia pela Serasa: o pagamento passa pelo acordo, não por boleto ou Pix direto.`);
    }
    const diretas = estado.dividas.filter((x) => !ehParceiro(x) && (!acao.dividaId || x.id === acao.dividaId));
    if (diretas.length === 0) throw new AcaoRecusada('Não há dívida fora da Serasa para pagar direto agora.');
    const dados = diretas.map(dadosParaPagarDireto);
    const nBoletos = dados.filter((d) => d.boleto).length;
    const semBoleto = dados.length - nBoletos;
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'preparar_pagamento_direto', resultado: { credores: dados.map((d) => d.credor), boletos: nBoletos, pix: dados.length }, origem: 'simulada', ms: 0 });
    const nomes = listaE(dados.map((d) => d.credor));
    resposta = [
      `**Como pagar ${nomes}**`,
      `• ${nBoletos > 0 ? 'Baixe o boleto ou use o Pix, abaixo.' : 'Use o Pix, abaixo.'}${semBoleto === 0 ? '' : nBoletos === 0 ? ' Combinado de palavra não tem boleto.' : ' Quem combinou de palavra não tem boleto, só Pix.'}`,
      '• Nada sai de verdade: o boleto e o Pix são de exemplo.',
      '• Depois de pagar, toque em **Já paguei**. Eu olho o seu extrato e dou baixa.',
    ].join('\n');
  } else if (acao.tipo === 'simular_pagamento_direto') {
    const dv = estado.dividas.find((x) => x.id === acao.dividaId);
    if (!dv) throw new AcaoRecusada('Não achei essa dívida na sua lista.');
    if (ehParceiro(dv)) throw new AcaoRecusada(`${dv.credorNome} é parceiro: o pagamento passa pelo acordo (conta Serasa ou "paguei por fora"), não pelo extrato.`);
    const linha: LinhaPagamento = { id: `ext-${estado.baixasAutomaticas.length + estado.extratoDoMes.length + 1}`, data: DATA_DA_SIMULACAO, descricao: `PIX ENVIADO ${dv.credorNome}`, valor: dv.principal };
    estado.extratoDoMes = [...estado.extratoDoMes, linha].slice(-50);
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'simular_pix_direto', resultado: { credor: dv.credorNome, valor: formatarBRL(dv.principal), simulado: true }, origem: 'simulada', ms: 0 });
    const { baixadas } = conferirExtrato(estado, trilha);
    if (baixadas.length === 0) throw new AcaoRecusada('Não consegui ligar esse pagamento à dívida. Nada foi baixado.');
    let extra = '';
    if (estado.plano && estado.dividas.length > 0) {
      const pr = await planejar(ctx, estado, { usarModelo: false });
      estado.plano = pr.visivel;
      trilha.emitir({ tipo: 'plan', plano: pr.visivel });
      extra = ' Refiz as sugestões sem essa dívida.';
    } else if (estado.dividas.length === 0) estado.plano = null;
    const total = estado.dividas.reduce((t, x) => t + x.principal, 0);
    resposta = [
      `**Conferi o seu extrato e achei o Pix de ${formatarBRL(dv.principal)} para ${dv.credorNome}.**`,
      'Dei baixa: a dívida saiu da lista.',
      'É um protótipo: o Pix foi de exemplo e nenhum dinheiro se moveu.',
      `${estado.dividas.length === 0 ? 'Não sobrou nenhuma dívida.' : `Agora são ${estado.dividas.length} ${estado.dividas.length === 1 ? 'dívida' : 'dívidas'}, ${formatarBRL(total)} no total.`}${extra}`,
    ].join('\n');
  } else if (acao.tipo === 'convite') {
    const dv = estado.dividas.find((x) => x.id === acao.dividaId);
    if (!dv) throw new AcaoRecusada('Não achei essa dívida na sua lista.');
    if (!podeVirarLead(dv)) throw new AcaoRecusada(`O convite só vale para empresa fora da Serasa. ${dv.credorNome} ${ehParceiro(dv) ? 'já é parceiro' : 'não tem CNPJ (é fiado ou combinado de palavra), então não há a quem convidar'}.`);
    const desligado = estado.semConvite.includes(dv.id);
    if (acao.ligado === !desligado) throw new AcaoRecusada(acao.ligado ? 'O convite já está ligado.' : 'O convite já está desligado.');
    estado.semConvite = acao.ligado ? estado.semConvite.filter((x) => x !== dv.id) : [...estado.semConvite, dv.id].slice(-30);
    trilha.emitir({ tipo: 'tool_result', agente: 'dono', ferramenta: 'definir_convite', resultado: { credor: dv.credorNome, ligado: acao.ligado }, origem: 'codigo', ms: 0 });
    resposta = acao.ligado
      ? `Ligado: a Serasa pode convidar ${dv.credorNome} a entrar. O convite não cita o seu nome nem o valor da sua dívida, e não muda o que você paga.`
      : `Desligado: a Serasa não vai procurar ${dv.credorNome} por causa da sua dívida. Você continua pagando direto, do mesmo jeito.`;
  } else if (acao.tipo === 'voltar_ao_plano') {
    if (!estado.negociacao) throw new AcaoRecusada('Não há negociação aberta.');
    estado.negociacao = null;
    resposta = T(i, { pt: 'Negociação cancelada. O plano continua na tela: escolha outro cenário se quiser.', en: 'Negotiation cancelled. The plan is still on screen: pick another scenario if you like.', es: 'Negociación cancelada. El plan sigue en pantalla: elige otro escenario si quieres.' });
  } else if (acao.tipo === 'fechar_acordos') {
    const neg = estado.negociacao;
    if (!neg) throw new AcaoRecusada('Não há negociação para fechar.');
    if (neg.propostas.some((x) => !x.respondida)) throw new AcaoRecusada('Ainda não olhei as respostas dos credores. Pergunte se alguém respondeu antes de fechar.');
    if (neg.propostas.some((x) => x.estado === 'contraproposta')) throw new AcaoRecusada('Ainda há contrapropostas sem resposta. Aceite ou recuse cada uma.');
    const fechadas = neg.propostas.filter((x) => x.estado === 'aceita');
    if (fechadas.length === 0) throw new AcaoRecusada('Nenhum credor aceitou. Volte ao plano e escolha outro cenário.');
    const linhas: string[] = [];
    for (const p of fechadas) {
      const div = estado.dividas.find((x) => x.id === p.dividaId);
      if (!div) throw new AcaoRecusada('A dívida de um acordo não está mais no caso.');
      const rede = div.tipoCredor !== 'informal';
      const cnpj = div.credorDoc && cnpjValido(div.credorDoc) ? soDigitos(div.credorDoc) : cnpjSinteticoDe(div.credorNome);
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
      linhas.push(`• ${div.credorNome}: ${semEntrada ? 'sem entrada, a primeira parcela vem no mês seguinte' : `entrada de ${formatarBRL(p.oferta.entrada)}`}${rede ? '' : ' (combinado de palavra: você confirma com "Paguei")'}`);
    }
    const ids = new Set(fechadas.map((p) => p.dividaId));
    estado.dividas = estado.dividas.filter((x) => !ids.has(x.id));
    estado.negociacao = null;
    estado.plano = null;
    const nAc = fechadas.length;
    const algumaRede = fechadas.some((p) => estado.acordos.some((x) => x.dividaId === p.dividaId && x.caminho === 'rede'));
    resposta = [
      `**Fechei ${nAc} ${nAc === 1 ? 'acordo' : 'acordos'} (simulado)**`,
      ...linhas,
      '',
      '**Próximo passo**',
      '• Pague cada entrada no cartão abaixo. Nenhum dinheiro se move de verdade.',
      ...(algumaRede ? ['• Pela conta digital Serasa o boleto já vai com o favorecido conferido pelo CNPJ.'] : []),
      ...(temPagamentoDireto(estado) ? ['• Quem está fora da Serasa você paga direto: toque em **Pagar fora da Serasa**.'] : []),
    ].join('\n');
    if (temPagamentoDireto(estado)) botoes = [BOTAO_PAGAR_DIRETO];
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
    const extrato = conferirExtrato(estado, trilha);
    const vencem: string[] = [];
    for (const x of estado.acordos) {
      const k = estado.onda - x.onda;
      if (x.situacao === 'em_dia' && k >= 1 && k <= x.parcelas) {
        x.vencidaPendente = true;
        vencem.push(`${x.credor}: parcela ${k} de ${x.parcelas}, ${formatarBRL(x.valorParcela)}`);
      }
    }
    // "Avançar o mês" recomeça o processo sem apagar a conversa: reconecta as contas, refaz o caixa do mês e oferece de novo o levantamento.
    estado.plano = null;
    estado.importacoesFeitas = [];
    if (estado.retrato) estado.retrato.conectadoEm = (d.agora?.() ?? new Date()).toISOString();
    // Conta marcada como "se repete todo mês" e já negociada volta como conta a conferir (só o valor muda). Não entra sozinha.
    if (!estado.importacao) {
      const vistos = new Set<string>();
      const volta: ContaIncompleta[] = [];
      for (const x of [...estado.acordos].reverse()) {
        const dv = x.divida;
        if (!dv?.recorrente || vistos.has(dv.credorId) || estado.dividas.some((y) => mesmoCredor(y.credorNome, dv.credorNome))) continue;
        vistos.add(dv.credorId);
        volta.push({
          credorNome: dv.credorNome,
          tipoCredor: dv.tipoCredor,
          descricao: dv.descricao,
          vencimento: null,
          taxaMesPct: dv.taxaMes === null ? null : Math.round(dv.taxaMes * 10000) / 100,
          credorDoc: dv.credorDoc && cnpjValido(dv.credorDoc) ? dv.credorDoc : null,
          fonte: dv.fonte ?? 'declarada',
          origemDetalhe: `Conta que você marcou como recorrente. No mês passado: ${formatarBRL(dv.principal)}.`.slice(0, 160),
          motivo: 'confira o valor deste mês',
          ultimoValorReais: dv.principal / 100,
          recorrente: true,
        });
      }
      if (volta.length > 0) {
        estado.importacao = { origem: 'recorrente', itens: [], ignorados: [], repetidas: [], duvidas: [], incompletas: volta.slice(0, 10), modo: 'regras', leitura: [] };
      }
    }
    const doExtrato = [
      ...extrato.baixadas.map((x) => `• Vi no seu extrato o pagamento de ${x.credorNome} e dei baixa.`),
      ...extrato.diferentes.map((x) => `• Vi um pagamento de ${formatarBRL(x.linha.valor)} para ${x.divida.credorNome}, mas a dívida é de ${formatarBRL(x.divida.principal)}: não dei baixa. Confira com ele.`),
    ];
    const cxMes = caixaLivre(caixaDaOnda(estado.caixa!, estado.acordos, estado.onda));
    const limMes = limite(cxMes);
    const abertas = estado.dividas.reduce((t, x) => t + x.principal, 0);
    trilha.emitir({ tipo: 'tool_result', agente: 'maestro', ferramenta: 'conectar_open_finance', resultado: { contas: estado.retrato?.contas.length ?? 0, dividas: estado.dividas.length, caixaLivre: cxMes, limite: limMes }, origem: 'simulada', ms: 0 });
    const recorrentes = estado.importacao?.origem === 'recorrente' ? estado.importacao.incompletas : [];
    const nDiv = estado.dividas.length;
    resposta = [
      `**Mês ${estado.onda}: recomecei com os números atualizados (simulado)**`,
      ...(estado.retrato ? ['• Puxei de novo as suas contas pelo Open Finance.'] : []),
      `• Caixa livre do mês: ${formatarBRL(cxMes)}, já com as parcelas dos acordos. Uso até ${formatarBRL(limMes)}.`,
      '',
      '**Vence este mês**',
      ...(vencem.length > 0 ? [...vencem.map((v) => `• ${v}`), 'Marque cada uma como paga ou não paga no cartão abaixo.'] : ['• Nenhuma parcela.']),
      '',
      '**O que você ainda deve**',
      nDiv > 0 ? `• ${nDiv} ${nDiv === 1 ? 'dívida em aberto' : 'dívidas em aberto'}: ${formatarBRL(abertas)}.` : '• Nada em aberto fora dos acordos.',
      ...doExtrato,
      ...(recorrentes.length > 0 ? ['', '**Contas que se repetem**', ...recorrentes.map((v) => `• ${v.credorNome}: no mês passado foi ${formatarBRL((v.ultimoValorReais ?? 0) * 100)}. Confira o valor deste mês.`)] : []),
      '',
      nDiv > 0 || recorrentes.length > 0 ? 'Falta alguma conta? Lance na mão, procure no e-mail ou anexe. Se já está tudo aí, é só continuar.' : 'Apareceu alguma conta nova? Lance na mão, procure no e-mail ou anexe.',
    ].join('\n');
    // Sem dívida em aberto não há o que "continuar": ficam só os caminhos de somar uma conta.
    botoes = recorrentes.length > 0 ? botoesDeCompletar(estado) : nDiv > 0 ? botoesDoLevantamento(estado) : botoesDoLevantamento(estado).filter((b) => b.acao.tipo !== 'fechar_levantamento');
  }

  estado.historico = [...estado.historico, { papel: 'agente' as const, texto: resposta }].slice(-20);
  const resumo = trilha.resumo();
  trilha.emitir({ tipo: 'done', resumo });
  return { estado, resposta, botoes, plano: estado.plano, eventos: trilha.eventos, resumo };
}


// O que a consulta do CNPJ mostra no chat quando uma conta é lançada na mão. Só fatos da Receita e o que mudou por causa deles.
function linhasDaReceita(r: ConsultaCnpj | null, tipo: string, semTaxa: boolean, nomeVeioDaReceita: boolean): string[] {
  if (!r) return [];
  if (!r.ok) {
    if (r.motivo === 'nao_encontrado') return ['A Receita não achou esse CNPJ (BrasilAPI). Mantive a conta, mas confira os números antes de pagar: o pagamento só vale para o CNPJ do credor de origem.'];
    return [`Não consegui conferir o CNPJ na Receita agora (${r.detalhe}). Mantive a conta com o CNPJ que você digitou, sem conferência.`];
  }
  const dados = [r.situacao ? `situação ${r.situacao.toLowerCase()}` : null, r.atividade, r.local].filter(Boolean).join(', ');
  const linhas = [`Conferi o CNPJ ${r.cnpj} na Receita (BrasilAPI)${nomeVeioDaReceita ? ' e peguei o nome de lá' : ''}: ${dados || 'sem outros dados'}.`];
  if (r.situacao && !/^ativa$/i.test(r.situacao)) linhas.push('Atenção: a situação cadastral não é ativa. Confirme com o credor antes de pagar qualquer valor.');
  if (tipo === 'banco' && semTaxa) linhas.push('Pela atividade, tratei como banco. Sem taxa informada, uso a média de mercado do Banco Central só como estimativa.');
  return linhas;
}
