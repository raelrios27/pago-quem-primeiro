import { z } from 'zod';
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
});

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
  historico: z
    .array(z.object({ papel: z.enum(['dono', 'agente']), texto: z.string().max(4000) }))
    .max(40)
    .default([]),
});

export type EstadoCaso = z.infer<typeof EstadoCasoSchema>;
export type PlanoVisivel = z.infer<typeof PlanoVisivelSchema>;
export type CenarioVisivel = z.infer<typeof CenarioVisivelSchema>;
