import { z } from 'zod';
import { CoberturaSchema } from '../core/cobertura';
import { ObjetivoSchema } from '../core/objetivo';
import { LogCaixaSchema, ReceitaExtraSchema, RetratoSchema } from '../core/retrato';
import { DividaSchema, IdiomaSchema } from '../core/types';

// O estado do caso mora no cliente. O servidor é sem estado e revalida tudo a cada turno.
// O plano é só cache de exibição: o servidor o descarta na entrada e recalcula a partir de dívidas e caixa.

const centavos = z.number().int().nonnegative();
const CenarioIdSchema = z.enum(['prazo_primeiro', 'menor_custo', 'menos_credores']);

export const OfertaVisivelSchema = z.object({
  dividaId: z.string(),
  credor: z.string(),
  oferta: z.string(),
  entrada: centavos,
  parcelas: z.number().int().nonnegative(),
  valorParcela: centavos,
});

export const CenarioVisivelSchema = z.object({
  id: CenarioIdSchema,
  entram: z.array(OfertaVisivelSchema),
  esperam: z.array(z.string()), // nomes dos credores que ficam para a próxima onda
  impossivel: z.boolean(),
  violaPrazoDuro: z.boolean(),
  faltam: centavos,
  custoEsperarMes: centavos,
  jurosDoMes: centavos.default(0), // juros do mês seguinte sobre o saldo que continua em aberto
  piorMes: centavos,
});

export const PlanoVisivelSchema = z.object({
  limite: centavos,
  caixaLivre: z.number().int(),
  recomendado: CenarioIdSchema,
  cenarios: z.array(CenarioVisivelSchema).length(3),
  justificativa: z.string(), // escrita pelo código, a partir dos números dos cenários
  preferencias: z.string().default(''), // o que o Estrategista (modelo) disse priorizar, antes da conta do código
  // As 2 sugestões que a tela mostra (a recomendada primeiro). Vazio = o plano veio de um estado antigo: a tela mostra os 3.
  sugestoes: z.array(CenarioIdSchema).max(2).default([]),
  motivos: z.partialRecord(CenarioIdSchema, z.string()).default({}), // "por que" de cada sugestão, escrito pelo código
  objetivo: ObjetivoSchema.nullable().default(null), // o que o dono disse que pesa mais
  objetivoAtendido: z.boolean().nullable().default(null),
});

export const PropostaVisivelSchema = z.object({
  dividaId: z.string(),
  credor: z.string(),
  idioma: IdiomaSchema,
  oferta: OfertaVisivelSchema, // o que o dono propôs; depois de aceitar uma contraproposta, o que foi acordado
  mensagem: z.string().max(1500), // texto que o dono enviaria ao credor (Redator)
  resposta: z.object({
    tipo: z.enum(['aceita', 'contrapoe', 'recusa']),
    texto: z.string().max(1000), // resposta do credor SIMULADO (a decisão vem do código; o modelo só escreve o texto)
    contra: OfertaVisivelSchema.nullable(),
  }),
  estado: z.enum(['aceita', 'contraproposta', 'recusada']),
});
export type PropostaVisivel = z.infer<typeof PropostaVisivelSchema>;

// Acordo fechado em uma onda anterior. Suas parcelas contam como parcelas em curso nas ondas seguintes.
export const AcordoSchema = z.object({
  dividaId: z.string(),
  credor: z.string(),
  entrada: centavos,
  parcelas: z.number().int().min(0).max(24),
  valorParcela: centavos,
  onda: z.number().int().min(1).max(12),
  // Pagamento simulado. Os padrões mantêm o comportamento antigo (acordo em dia, sem acompanhamento).
  caminho: z.enum(['rede', 'informal']).default('rede'),
  situacao: z.enum(['aguardando_pagamento', 'em_dia', 'quitado', 'derrubado']).default('em_dia'),
  entradaPaga: z.boolean().default(true),
  pagas: z.number().int().min(0).max(24).default(0), // parcelas já pagas
  vencidaPendente: z.boolean().default(false), // há parcela vencida esperando "paga" ou "não paga"
  instrumento: z.object({ tipo: z.literal('boleto_simulado'), favorecidoNome: z.string(), favorecidoCnpj: z.string() }).nullable().default(null),
  divida: DividaSchema.nullable().default(null), // a dívida de origem, para voltar se o acordo cair
});
export type Acordo = z.infer<typeof AcordoSchema>;

// Cada pagamento de acordo feito na rede. "conta_serasa": a plataforma divide na hora (líquido ao credor, taxa à plataforma).
// "por_fora": o devedor paga direto ao credor e só vale com a confirmação dos dois lados; a taxa é cobrada do credor.
export const MovimentoSchema = z.object({
  id: z.string().max(40),
  dividaId: z.string().max(80),
  credor: z.string().max(80),
  item: z.string().max(60), // "entrada", "parcela 2 de 4"
  onda: z.number().int().min(1).max(12),
  valor: centavos,
  meio: z.enum(['conta_serasa', 'por_fora']),
  taxa: centavos,
  liquidoCredor: centavos,
  status: z.enum(['concluido', 'aguardando_credor', 'contestado']),
  comprovante: z.string().max(80).nullable().default(null),
  quando: z.string().max(40),
});
export type Movimento = z.infer<typeof MovimentoSchema>;

// Fontes que a dona pode pedir para o agente ler além do banco. Cada uma vale uma vez por caso.
export const OrigemImportacaoSchema = z.enum(['email', 'foto_caderno', 'foto_boleto']);
export type OrigemImportacao = z.infer<typeof OrigemImportacaoSchema>;

// O que o agente achou num documento e ainda NÃO entrou no caso: só entra se a dona confirmar.
export const ImportacaoPendenteSchema = z.object({
  origem: OrigemImportacaoSchema,
  itens: z.array(DividaSchema).max(20),
  ignorados: z.array(z.object({ titulo: z.string().max(160), motivo: z.string().max(220), suspeito: z.boolean().default(false) })).max(20),
  repetidas: z.array(z.string().max(80)).max(20).default([]),
  duvidas: z.array(z.string().max(240)).max(20).default([]),
  leitura: z.array(z.object({ titulo: z.string().max(160), de: z.string().max(120), texto: z.string().max(1800) })).max(10).default([]), // o texto que o agente leu, para a dona conferir
});
export type ImportacaoPendente = z.infer<typeof ImportacaoPendenteSchema>;

export const EstadoCasoSchema = z.object({
  idioma: IdiomaSchema.default('pt'),
  dividas: z.array(DividaSchema).max(30).default([]),
  caixa: z
    .object({
      entradasUltimos3Meses: z.array(centavos).length(3),
      saidasEssenciais: centavos,
      parcelasEmCurso: centavos,
    })
    .nullable()
    .default(null),
  plano: PlanoVisivelSchema.nullable().default(null),
  onda: z.number().int().min(1).max(12).default(1), // cada onda é um mês
  negociacao: z.object({ cenario: CenarioIdSchema, propostas: z.array(PropostaVisivelSchema).max(30) }).nullable().default(null),
  acordos: z.array(AcordoSchema).max(60).default([]),
  cobertura: CoberturaSchema.default({}), // respostas da pergunta de completude, por categoria
  historico: z
    .array(z.object({ papel: z.enum(['dono', 'agente']), texto: z.string().max(4000) }))
    .max(40)
    .default([]),
  retrato: RetratoSchema.nullable().default(null), // conexão bancária simulada (contas)
  objetivo: ObjetivoSchema.nullable().default(null),
  logCaixa: z.array(LogCaixaSchema).max(200).default([]), // registro de quem mudou o quê no caixa
  receitasExtras: z.array(ReceitaExtraSchema).max(10).default([]),
  movimentos: z.array(MovimentoSchema).max(100).default([]), // pagamentos na rede (dividem a taxa da plataforma)
  importacoesFeitas: z.array(OrigemImportacaoSchema).max(3).default([]), // fontes que a dona já confirmou (e-mail, caderno, boleto)
  importacao: ImportacaoPendenteSchema.nullable().default(null),
});

export type EstadoCaso = z.infer<typeof EstadoCasoSchema>;
export type PlanoVisivel = z.infer<typeof PlanoVisivelSchema>;
export type CenarioVisivel = z.infer<typeof CenarioVisivelSchema>;
