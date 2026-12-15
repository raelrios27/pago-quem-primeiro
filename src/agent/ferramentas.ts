import { z } from 'zod';
import { reais } from '../core/money';
import { acumulado, custoDeEsperar, parcelaPrice, taxaAnualParaMensal } from '../core/interest';
import { limite } from '../core/cash';
import { regrasEditais } from '../core/editais';
import { TAXAS_SALVAS } from '../dados/taxas';
import { CAIXA_DE_ENTRADA_EXEMPLO, ANEXOS_EXEMPLO } from '../fixtures/importacoes';
import type { Ferramenta } from './llm';
import type { Origem } from './trilha';

// Ferramentas com lista fechada: o agente só chama o que está aqui, com argumentos validados por zod.
// Dinheiro para o modelo vai em reais (número), e o código guarda em centavos inteiros.

export interface LinhaExtrato {
  id: string;
  mes: string; // AAAA-MM
  data: string; // AAAA-MM-DD
  descricao: string; // texto de terceiro: o Leitor o recebe delimitado
  valorReais: number; // entrada positiva, saída negativa
}

export interface Deps {
  fetch: typeof fetch;
  extrato: () => LinhaExtrato[];
}

export interface Saida {
  dados: unknown;
  origem: Origem;
  terminal?: boolean;
}

export interface DefFerramenta {
  nome: string;
  descricao: string;
  schema: z.ZodType;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  executar: (args: any, deps: Deps) => Promise<Saida>;
}

export function paraFerramenta(d: Pick<DefFerramenta, 'nome' | 'descricao' | 'schema'>): Ferramenta {
  const js = z.toJSONSchema(d.schema) as Record<string, unknown>;
  delete js.$schema;
  return { nome: d.nome, descricao: d.descricao, parametros: js };
}

// ---------- calculo (código) ----------

// Esquema plano (um objeto só): provedores de modelo exigem "type: object" na raiz da ferramenta.
const Calculo = z
  .object({
    operacao: z.enum(['custo_de_esperar', 'parcela_price', 'acumulado', 'limite']),
    principalReais: z.number().positive().optional(),
    taxaMesPct: z.number().min(0).max(100).optional(),
    parcelas: z.number().int().min(1).max(60).optional(),
    meses: z.number().int().min(1).max(60).optional(),
    caixaLivreReais: z.number().optional(),
  })
  .superRefine((a, ctx) => {
    const exige: Record<string, (keyof typeof a)[]> = {
      custo_de_esperar: ['principalReais', 'taxaMesPct'],
      parcela_price: ['principalReais', 'taxaMesPct', 'parcelas'],
      acumulado: ['principalReais', 'taxaMesPct', 'meses'],
      limite: ['caixaLivreReais'],
    };
    for (const campo of exige[a.operacao]) {
      if (a[campo] === undefined) ctx.addIssue({ code: 'custom', path: [campo], message: `obrigatório para ${a.operacao}` });
    }
  });

const calculo: DefFerramenta = {
  nome: 'calculo',
  descricao:
    'Cálculos financeiros exatos feitos em código. operacao: custo_de_esperar (juros de um mês; usa principalReais e taxaMesPct), parcela_price (parcela fixa; principalReais, taxaMesPct, parcelas), acumulado (valor com juros sobre juros; principalReais, taxaMesPct, meses) e limite (80% do caixa livre, hipótese; caixaLivreReais). Valores em reais, taxa em % ao mês.',
  schema: Calculo,
  async executar(a: z.infer<typeof Calculo>) {
    let resultado: number;
    switch (a.operacao) {
      case 'custo_de_esperar':
        resultado = custoDeEsperar(reais(a.principalReais!), a.taxaMesPct! / 100);
        break;
      case 'parcela_price':
        resultado = parcelaPrice(reais(a.principalReais!), a.taxaMesPct! / 100, a.parcelas!);
        break;
      case 'acumulado':
        resultado = acumulado(reais(a.principalReais!), a.taxaMesPct! / 100, a.meses!);
        break;
      case 'limite':
        resultado = limite(reais(a.caixaLivreReais!));
        break;
    }
    return { dados: { operacao: a.operacao, resultadoReais: resultado / 100 }, origem: 'codigo' };
  },
};

// ---------- taxa_mercado (API real do Banco Central, com plano B salvo) ----------

const SERIES = {
  capital_de_giro: { codigo: 25444, unidade: 'a.m.', rotulo: 'Capital de giro, pessoa jurídica' },
  cheque_especial: { codigo: 20727, unidade: 'a.a.', rotulo: 'Cheque especial, pessoa jurídica' },
} as const;

const TaxaMercado = z.object({ serie: z.enum(['capital_de_giro', 'cheque_especial']) });
const arred2 = (n: number) => Math.round(n * 100) / 100;

export async function lerTaxaBCB(serie: keyof typeof SERIES, deps: Pick<Deps, 'fetch'>) {
  const s = SERIES[serie];
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${s.codigo}/dados/ultimos/1?formato=json`;
  const resp = await deps.fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) throw new Error(`BCB respondeu ${resp.status}`);
  const lista = (await resp.json()) as { data: string; valor: string }[];
  const ultimo = lista.at(-1);
  if (!ultimo) throw new Error('BCB devolveu lista vazia');
  const valor = Number(String(ultimo.valor).replace(',', '.'));
  if (!Number.isFinite(valor) || valor < 0) throw new Error('valor inválido do BCB');
  const mensal = s.unidade === 'a.a.' ? taxaAnualParaMensal(valor / 100) * 100 : valor;
  const [, mm, aaaa] = ultimo.data.split('/');
  return { taxaMesPct: arred2(mensal), valorOriginal: valor, unidade: s.unidade, referencia: `${mm}/${aaaa}` };
}

const taxaMercado: DefFerramenta = {
  nome: 'taxa_mercado',
  descricao:
    'Taxa média de mercado do Banco Central (SGS), em % ao mês. Séries: capital_de_giro e cheque_especial (pessoa jurídica). Serve para comparar com a taxa de uma dívida.',
  schema: TaxaMercado,
  async executar(a: z.infer<typeof TaxaMercado>, deps) {
    const s = SERIES[a.serie];
    try {
      const r = await lerTaxaBCB(a.serie, deps);
      return {
        dados: { serie: a.serie, rotulo: s.rotulo, taxaMesPct: r.taxaMesPct, referencia: r.referencia, fonte: `BCB SGS ${s.codigo}` },
        origem: 'real',
      };
    } catch {
      const salva = TAXAS_SALVAS[a.serie];
      return {
        dados: {
          serie: a.serie,
          rotulo: s.rotulo,
          taxaMesPct: salva.taxaMesPct,
          referencia: salva.referencia,
          fonte: `BCB SGS ${s.codigo} (última leitura salva)`,
          aviso: 'Não consegui ler o Banco Central agora. Usei a última taxa salva.',
        },
        origem: 'salva',
      };
    }
  },
};

// ---------- ler_extrato (simulado, no formato da Open Finance) ----------

const lerExtrato: DefFerramenta = {
  nome: 'ler_extrato',
  descricao: 'Lê o extrato bancário dos últimos 3 meses (simulado, no formato da Open Finance). Sem argumentos.',
  schema: z.object({}),
  async executar(_a, deps) {
    return { dados: { linhas: deps.extrato() }, origem: 'simulada' };
  },
};

// ---------- ler_caixa_de_entrada e ler_anexo (simulados: documentos sintéticos) ----------
// A caixa de entrada, a foto do caderno e o boleto em PDF são de exemplo. O que elas devolvem é texto de terceiro: o Leitor o recebe delimitado.

const lerCaixaDeEntrada: DefFerramenta = {
  nome: 'ler_caixa_de_entrada',
  descricao: 'Lista os e-mails do mês na caixa de entrada de exemplo (sintética). Sem argumentos.',
  schema: z.object({}),
  async executar() {
    return { dados: { emails: CAIXA_DE_ENTRADA_EXEMPLO }, origem: 'simulada' };
  },
};

const lerAnexo: DefFerramenta = {
  nome: 'ler_anexo',
  descricao: 'Devolve o texto que um leitor de arquivo (OCR de foto ou leitor de PDF) tiraria de um anexo de exemplo: a foto do caderno do fiado ou um boleto em PDF.',
  schema: z.object({ exemplo: z.enum(['caderno', 'boleto_pdf']) }),
  async executar(a: { exemplo: 'caderno' | 'boleto_pdf' }) {
    return { dados: { documento: ANEXOS_EXEMPLO[a.exemplo] }, origem: 'simulada' };
  },
};

// ---------- regras_editais (texto público e estático, com fonte) ----------

const RegrasEditais = z.object({ tema: z.enum(['divida_uniao']) });

const regras_editais: DefFerramenta = {
  nome: 'regras_editais',
  descricao:
    'Regra pública sobre dívida com a União (Receita Federal e PGFN): edital de transação, data limite e onde conferir. Devolve o prazo duro com o motivo. Texto estático, com fonte.',
  schema: RegrasEditais,
  async executar(a: z.infer<typeof RegrasEditais>) {
    return { dados: regrasEditais(a.tema), origem: 'codigo' };
  },
};

export const REGISTRO: Record<string, DefFerramenta> = {
  calculo,
  taxa_mercado: taxaMercado,
  ler_extrato: lerExtrato,
  ler_caixa_de_entrada: lerCaixaDeEntrada,
  ler_anexo: lerAnexo,
  regras_editais,
};
