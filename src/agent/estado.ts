import { z } from 'zod';
import { CoberturaSchema } from '../core/cobertura';
import { ObjetivoSchema } from '../core/objetivo';
import { LogCaixaSchema, ReceitaExtraSchema, RetratoSchema } from '../core/retrato';
import { DividaSchema, FonteDividaSchema, IdiomaSchema, TipoCredorSchema } from '../core/types';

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

// Referência de mercado (Banco Central) para uma dívida de BANCO com taxa informada. Só informa: não muda ordem, valor nem prazo do plano.
export const ReferenciaMercadoSchema = z.object({
  dividaId: z.string(),
  credor: z.string(),
  rotulo: z.string(), // ex.: "Cheque especial, pessoa jurídica"
  taxaDividaPct: z.number().min(0).max(100), // % ao mês, a que o dono informou
  taxaMercadoPct: z.number().min(0).max(100), // % ao mês, média do Banco Central
  referencia: z.string(), // MM/AAAA
  origem: z.enum(['real', 'salva']),
});
export type ReferenciaMercado = z.infer<typeof ReferenciaMercadoSchema>;

export const PlanoVisivelSchema = z.object({
  limite: centavos,
  caixaLivre: z.number().int(),
  recomendado: CenarioIdSchema,
  cenarios: z.array(CenarioVisivelSchema).length(3),
  justificativa: z.string(), // escrita pelo código, a partir dos números dos cenários
  preferencias: z.string().default(''), // o que o Estrategista (modelo) disse priorizar, antes da conta do código
  // As sugestões calculadas pelo motor (a recomendada primeiro). A tela mostra só a primeira, a da linha escolhida. Vazio = o plano veio de um estado antigo: a tela mostra os 3.
  sugestoes: z.array(CenarioIdSchema).max(2).default([]),
  motivos: z.partialRecord(CenarioIdSchema, z.string()).default({}), // "por que" de cada sugestão, escrito pelo código
  objetivo: ObjetivoSchema.nullable().default(null), // o que o dono disse que pesa mais
  objetivoAtendido: z.boolean().nullable().default(null),
  // O que o código precisa para refazer o plano na tela quando a dona muda uma proposta (nada disso é segredo: são as preferências do Estrategista).
  base: z.array(z.object({ dividaId: z.string(), entradaPct: z.number().min(0).max(1), parcelas: z.number().int().min(0).max(24) })).max(40).default([]),
  taxaMercado: z.number().min(0).max(1).default(0), // média do BCB usada só como estimativa de banco sem taxa informada
  referenciasMercado: z.array(ReferenciaMercadoSchema).max(10).default([]),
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
  estado: z.enum(['aceita', 'contraproposta', 'recusada', 'cancelada']), // cancelada: a dona retirou a proposta e o credor foi avisado
  // A resposta do credor chega depois do envio: enquanto a dona não pergunta, ela fica guardada e a tela mostra "aguardando". Estado antigo conta como já respondido.
  respondida: z.boolean().default(true),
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
export const OrigemImportacaoSchema = z.enum(['email', 'caderno', 'boleto_pdf', 'recorrente']); // recorrente: contas que a dona marcou como mensais e voltam no mês seguinte
export type OrigemImportacao = z.infer<typeof OrigemImportacaoSchema>;

// O que o agente achou num documento e ainda NÃO entrou no caso: só entra se a dona confirmar.
// Conta que o agente achou mas não conseguiu fechar (valor borrado, por exemplo). Tem o que ele leu, a dona completa o resto.
export const ContaIncompletaSchema = z.object({
  credorNome: z.string().max(80),
  tipoCredor: TipoCredorSchema,
  descricao: z.string().max(120).default(''),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  taxaMesPct: z.number().min(0).max(100).nullable().default(null),
  credorDoc: z.string().max(24).nullable().default(null),
  fonte: FonteDividaSchema,
  origemDetalhe: z.string().max(160),
  motivo: z.string().max(200).default(''),
  ultimoValorReais: z.number().positive().nullable().default(null), // conta recorrente: o valor do mês passado, para a dona só conferir
  recorrente: z.boolean().default(false),
});
export type ContaIncompleta = z.infer<typeof ContaIncompletaSchema>;

export const ImportacaoPendenteSchema = z.object({
  origem: OrigemImportacaoSchema,
  itens: z.array(DividaSchema).max(20),
  ignorados: z.array(z.object({ titulo: z.string().max(160), motivo: z.string().max(220), suspeito: z.boolean().default(false) })).max(20),
  repetidas: z.array(z.string().max(80)).max(20).default([]),
  duvidas: z.array(z.string().max(240)).max(20).default([]),
  incompletas: z.array(ContaIncompletaSchema).max(10).default([]),
  modo: z.enum(['modelo', 'regras']).default('modelo'), // regras: os modelos não responderam e o código leu os campos conhecidos
  leitura: z.array(z.object({ titulo: z.string().max(160), de: z.string().max(120), texto: z.string().max(1800) })).max(10).default([]), // o texto que o agente leu, para a dona conferir
});
export type ImportacaoPendente = z.infer<typeof ImportacaoPendenteSchema>;

// Pagamento direto (fora da Serasa), como aparece no extrato. Na demonstração a linha é SIMULADA (a dona aperta "Simular: já paguei");
// no produto real viria do Open Finance. O agente só dá baixa quando o credor e o valor batem.
export const LinhaPagamentoSchema = z.object({ id: z.string().max(40), data: z.string().max(10), descricao: z.string().max(120), valor: centavos });
export type LinhaPagamento = z.infer<typeof LinhaPagamentoSchema>;
export const BaixaAutomaticaSchema = z.object({ credor: z.string().max(80), valor: centavos, data: z.string().max(10), linhaId: z.string().max(40) });
export type BaixaAutomatica = z.infer<typeof BaixaAutomaticaSchema>;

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
  negociacao: z
    .object({
      cenario: CenarioIdSchema,
      propostas: z.array(PropostaVisivelSchema).max(30),
      // Quem a dona paga direto (fora da Serasa): nenhuma proposta foi enviada, mas o valor fica reservado no limite do mês.
      diretos: z.array(z.object({ dividaId: z.string(), credor: z.string(), oferta: OfertaVisivelSchema })).max(30).default([]),
    })
    .nullable()
    .default(null),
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
  // Fora da Serasa: pagamentos vistos no extrato (ainda sem baixa), baixas feitas pelo agente e convites que a dona desligou.
  extratoDoMes: z.array(LinhaPagamentoSchema).max(50).default([]),
  baixasAutomaticas: z.array(BaixaAutomaticaSchema).max(60).default([]),
  semConvite: z.array(z.string().max(80)).max(30).default([]), // ids das dívidas fora da Serasa cujo convite à empresa a dona desligou
});

export type EstadoCaso = z.infer<typeof EstadoCasoSchema>;
export type PlanoVisivel = z.infer<typeof PlanoVisivelSchema>;
export type CenarioVisivel = z.infer<typeof CenarioVisivelSchema>;
