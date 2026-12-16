import { z } from 'zod';

// Retrato: o que a conexão bancária (Open Finance, SIMULADO) mostra antes de qualquer sugestão.
// O saldo das contas é informação. Quem decide quanto cabe para pagar dívida é o caixa livre (src/core/cash.ts),
// porque saldo não é caixa livre.

// Data de referência da simulação. Fixa de propósito: a demo conta atraso e dias até o prazo a partir dela,
// e não da data em que alguém abrir a página (o caso da Dona Maria tem corte de energia em 28/12/2026).
export const DATA_DA_SIMULACAO = '2026-12-15';

export const ContaSchema = z.object({
  id: z.string().min(1).max(40),
  instituicao: z.string().min(1).max(60),
  tipo: z.string().min(1).max(40),
  saldo: z.number().int(), // centavos; pode ser negativo (cheque especial usado)
});
export type Conta = z.infer<typeof ContaSchema>;

export const RetratoSchema = z.object({
  contas: z.array(ContaSchema).max(10),
  conectadoEm: z.string().max(40), // ISO, hora real da conexão simulada
  fonte: z.literal('open_finance_simulado'),
});
export type Retrato = z.infer<typeof RetratoSchema>;

export const totalDasContas = (contas: Conta[]): number => contas.reduce((s, c) => s + c.saldo, 0);

const MS_DIA = 86_400_000;
const dia = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);

// Dias entre duas datas AAAA-MM-DD (positivo se "ate" é depois de "de").
export const diasEntre = (de: string, ate: string): number => Math.round((dia(ate) - dia(de)) / MS_DIA);

export function situacaoDoVencimento(vencimento: string | null | undefined, hoje: string = DATA_DA_SIMULACAO): { atrasada: boolean; dias: number; texto: string } | null {
  if (!vencimento) return null;
  const d = diasEntre(vencimento, hoje);
  if (d > 0) return { atrasada: true, dias: d, texto: `em atraso há ${d} ${d === 1 ? 'dia' : 'dias'}` };
  if (d === 0) return { atrasada: false, dias: 0, texto: 'vence hoje' };
  return { atrasada: false, dias: -d, texto: `vence em ${-d} ${-d === 1 ? 'dia' : 'dias'}` };
}

export const dataBR = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Quem fez a mudança, para o registro de alterações.
export const RESPONSAVEL = { dono: 'Dona Maria (você)', conexao: 'Conexão bancária (simulada)', agente: 'Agente' } as const;

export const LogCaixaSchema = z.object({
  quando: z.string().max(40), // ISO (hora real)
  campo: z.string().max(80),
  de: z.number().int().nullable(),
  para: z.number().int(),
  responsavel: z.string().max(60),
  motivo: z.string().max(120).optional(),
});
export type LogCaixa = z.infer<typeof LogCaixaSchema>;

export const ReceitaExtraSchema = z.object({ descricao: z.string().min(1).max(60), valor: z.number().int().positive() });
export type ReceitaExtra = z.infer<typeof ReceitaExtraSchema>;
