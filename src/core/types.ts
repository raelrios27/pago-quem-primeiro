import { z } from 'zod';
import type { Cents } from './money';

export const IdiomaSchema = z.enum(['pt', 'en', 'es']);
export type Idioma = z.infer<typeof IdiomaSchema>;

export const TipoCredorSchema = z.enum([
  'banco',
  'energia',
  'agua',
  'fornecedor',
  'loja_limpa_nome',
  'uniao',
  'informal',
  'outro',
]);

// De onde a dívida veio. Só a tela usa: o código de plano não muda por causa disso.
export const FonteDividaSchema = z.enum(['open_finance', 'base_serasa', 'boleto', 'declarada', 'email', 'foto', 'pdf']);
export type FonteDivida = z.infer<typeof FonteDividaSchema>;

// Contrato de saída do Leitor e entrada do código de plano. Valida na fronteira com o modelo.
export const DividaSchema = z.object({
  id: z.string().min(1),
  credorId: z.string().min(1),
  credorNome: z.string().min(1),
  tipoCredor: TipoCredorSchema,
  idiomaCredor: IdiomaSchema.default('pt'),
  descricao: z.string(),
  principal: z.number().int().positive(), // centavos
  taxaMes: z.number().min(0).max(1).nullable(), // 0.03 = 3% ao mês; null = desconhecida
  // registrada: fonte registrada (banco, base). documento: lida de um e-mail ou foto que a dona confirmou. dita_pelo_dono: ela contou.
  selo: z.enum(['registrada', 'documento', 'dita_pelo_dono']),
  prazoDuro: z.object({ data: z.string(), motivo: z.string() }).nullable().default(null),
  critica: z.boolean().default(false), // o dono marcou: corta insumo ou serviço essencial
  // Campos de exibição do retrato (opcionais: o caso por conversa não os preenche).
  vencimento: z.string().nullable().optional(), // AAAA-MM-DD: data em que a conta venceu
  credorDoc: z.string().nullable().optional(), // identificação do dono da dívida (CNPJ de exemplo ou "pessoa física")
  fonte: FonteDividaSchema.nullable().optional(),
  origemDetalhe: z.string().max(160).nullable().optional(), // uma linha para o cartão de origem: de onde veio e quando
  recorrente: z.boolean().optional(), // a dona marcou: a conta se repete todo mês (só o valor muda)
});
export type Divida = z.infer<typeof DividaSchema>;

export type EstadoProposta =
  | 'enviada'
  | 'aceita'
  | 'aguardando_pagamento'
  | 'paga'
  | 'recusada'
  | 'expirada'
  | 'retirada';

// Estados que seguram reserva de caixa. Os demais liberam.
export const ESTADOS_QUE_RESERVAM: readonly EstadoProposta[] = ['enviada', 'aceita', 'aguardando_pagamento'];

// A entrada sai no mês 0. As parcelas saem a partir de mesInicio, uma por mês.
export interface Oferta {
  dividaId: string;
  entrada: Cents;
  parcelas: number;
  valorParcela: Cents;
  mesInicio: number;
}

export interface Proposta extends Oferta {
  id: string;
  estado: EstadoProposta;
}

export interface EntradaDeCaixa {
  entradasUltimos3Meses: Cents[];
  saidasEssenciais: Cents;
  parcelasEmCurso: Cents;
}
