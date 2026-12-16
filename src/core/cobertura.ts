import { z } from 'zod';
import { reais } from './money';
import { EDITAL_UNIAO, prazoDuroUniao } from './editais';
import type { Divida, TipoCredorSchema } from './types';

// Cobertura mínima (estágio 1): pergunta de completude por categoria, para reduzir o esquecimento de dívida.
// As categorias são dados. A decisão (o que vira dívida, o que vira lacuna, qual prazo duro) é código.

export const RespostaCoberturaSchema = z.enum(['tenho', 'nao_tenho', 'nao_sei']);
export type RespostaCobertura = z.infer<typeof RespostaCoberturaSchema>;

type TipoCredor = z.infer<typeof TipoCredorSchema>;

export interface CategoriaCobertura {
  id: string;
  titulo: string;
  pergunta: string;
  tipoCredor: TipoCredor;
  ondeConferir: string;
}

export const CATEGORIAS = [
  {
    id: 'banco_digital',
    titulo: 'Banco digital, banco só PJ ou carteira',
    pergunta: 'Você tem dívida em banco digital pequeno, banco só PJ ou carteira digital?',
    tipoCredor: 'banco',
    ondeConferir: 'o aplicativo de cada banco ou carteira',
  },
  {
    id: 'exterior',
    titulo: 'Conta ou dívida no exterior',
    pergunta: 'Você tem conta ou dívida no exterior (cartão, fornecedor, plataforma)?',
    tipoCredor: 'outro',
    ondeConferir: 'a fatura ou o extrato da conta no exterior',
  },
  {
    id: 'cpf_socio',
    titulo: 'Dívida no CPF do sócio usada na empresa',
    pergunta: 'Alguma dívida no CPF do sócio foi usada para a empresa (cartão, empréstimo pessoal)?',
    tipoCredor: 'outro',
    ondeConferir: 'a fatura do cartão e o extrato pessoal do sócio',
  },
  {
    id: 'recebiveis',
    titulo: 'Antecipação de recebíveis e maquininha',
    pergunta: 'Você antecipou recebíveis ou tem saldo devedor com a maquininha?',
    tipoCredor: 'banco',
    ondeConferir: 'o painel da maquininha ou da adquirente',
  },
  {
    id: 'fornecedores',
    titulo: 'Fornecedores e parceiros',
    pergunta: 'Você deve a fornecedores ou parceiros (atacadista, distribuidor, prestador)?',
    tipoCredor: 'fornecedor',
    ondeConferir: 'o contas a pagar e as notas em aberto',
  },
  {
    id: 'impostos',
    titulo: 'Impostos, folha e aluguel',
    pergunta: 'Você tem imposto, folha ou aluguel em atraso? Dívida com a União (Receita ou PGFN) tem prazo próprio.',
    tipoCredor: 'uniao',
    ondeConferir: EDITAL_UNIAO.ondeConferir,
  },
  {
    id: 'informal',
    titulo: 'Fiado e combinado informal',
    pergunta: 'Você deve fiado ou algo combinado só de palavra (mercadinho, vizinho, parente)?',
    tipoCredor: 'informal',
    ondeConferir: 'o seu caderno ou a sua memória: pergunte ao credor quanto ele anotou',
  },
] as const satisfies readonly CategoriaCobertura[];

export type CategoriaId = (typeof CATEGORIAS)[number]['id'];
export const CategoriaIdSchema = z.enum(CATEGORIAS.map((c) => c.id) as [CategoriaId, ...CategoriaId[]]);

export const CoberturaSchema = z.partialRecord(CategoriaIdSchema, RespostaCoberturaSchema);
export type Cobertura = z.infer<typeof CoberturaSchema>;

export const categoria = (id: CategoriaId): CategoriaCobertura => CATEGORIAS.find((c) => c.id === id)!;

// Dívida lançada por esta categoria: o id guarda a origem.
export const idDaCobertura = (cat: CategoriaId, n: number) => `cob-${cat}-${n}`;
export const dividasDaCategoria = (dividas: Divida[], cat: CategoriaId): Divida[] => dividas.filter((d) => d.id.startsWith(`cob-${cat}-`));

export interface Lancamento {
  credorNome: string;
  valorReais: number;
  taxaMesPct?: number | null;
  // Só para "impostos": a dívida é com a União (Receita ou PGFN)? Padrão: sim. Imposto estadual ou municipal não tem o prazo do edital.
  uniao?: boolean;
  // Data em que a conta venceu (AAAA-MM-DD), se o dono souber. Só para mostrar atraso na tela.
  vencimento?: string | null;
}

// Cria a dívida de um "tenho". Dívida com a União ganha o prazo duro do edital, vindo de regras_editais.
export function dividaDaCobertura(cat: CategoriaId, n: number, l: Lancamento): Divida {
  const c = categoria(cat);
  const ehUniao = cat === 'impostos' && l.uniao !== false;
  const id = idDaCobertura(cat, n);
  return {
    id,
    credorId: id,
    credorNome: l.credorNome.trim(),
    tipoCredor: cat === 'impostos' ? (ehUniao ? 'uniao' : 'outro') : c.tipoCredor,
    idiomaCredor: 'pt',
    descricao: c.titulo,
    principal: reais(l.valorReais),
    taxaMes: l.taxaMesPct == null ? null : l.taxaMesPct / 100,
    selo: 'dita_pelo_dono',
    prazoDuro: ehUniao ? prazoDuroUniao() : null,
    critica: false,
    vencimento: l.vencimento ?? null,
    credorDoc: cat === 'informal' ? 'Sem CNPJ (combinado de palavra)' : null,
    fonte: 'declarada',
  };
}

export interface Lacuna {
  categoria: CategoriaId;
  titulo: string;
  aviso: string;
  ondeConferir: string;
}

// Cada "não sei" vira lacuna marcada. Imposto sem verificação diz que a dívida com o governo não foi verificada.
export function lacunas(cobertura: Cobertura): Lacuna[] {
  return CATEGORIAS.filter((c) => cobertura[c.id] === 'nao_sei').map((c) => ({
    categoria: c.id,
    titulo: c.titulo,
    aviso: c.id === 'impostos' ? 'dívida com o governo: não verificada' : 'não verificado',
    ondeConferir: c.ondeConferir,
  }));
}

export const naoPerguntadas = (cobertura: Cobertura): CategoriaId[] => CATEGORIAS.filter((c) => cobertura[c.id] === undefined).map((c) => c.id);

export interface AvisoCobertura {
  incompleto: boolean;
  texto: string;
  lacunas: Lacuna[];
  naoPerguntadas: number;
}

// Aviso de "plano sobre dados incompletos": aparece se há lacuna ou se ainda há categoria sem resposta.
export function avisoCobertura(cobertura: Cobertura): AvisoCobertura {
  const l = lacunas(cobertura);
  const faltam = naoPerguntadas(cobertura).length;
  const incompleto = l.length > 0 || faltam > 0;
  const partes: string[] = [];
  if (l.length > 0) partes.push(`${l.length} categoria(s) marcada(s) como "não sei": ${l.map((x) => `${x.titulo} (${x.aviso})`).join('; ')}`);
  if (faltam > 0) partes.push(`${faltam} categoria(s) ainda sem resposta`);
  return {
    incompleto,
    texto: incompleto ? `Plano sobre dados incompletos: ${partes.join('. ')}. O plano considera só as dívidas que você informou.` : '',
    lacunas: l,
    naoPerguntadas: faltam,
  };
}
