// regras_editais (versão mínima): texto público e estático, com fonte, sobre a dívida com a União.
// Quem decide o prazo duro é o código. O modelo não escreve nem interpreta o edital.
//
// FATO, reconfirmado em 16/12/2026 na página oficial da PGFN (link em EDITAL_UNIAO.url):
// a transação por adesão da PGFN (Edital PGDAU 6/2026) foi prorrogada pelo Edital PGDAU 10/2026
// até as 19h de 29/01/2027 (horário de Brasília).

export const EDITAL_UNIAO = {
  nome: 'Transação por adesão da PGFN',
  editais: 'Edital PGDAU 6/2026, prorrogado pelo Edital PGDAU 10/2026',
  prazoData: '2027-01-29',
  prazoHora: '19h',
  fonte: 'Página oficial da PGFN (Regularize). Conferir antes de usar.',
  url: 'https://www.gov.br/pgfn/pt-br/servicos/orientacoes-contribuintes/acordo-de-transacao/edital-no-6-2026',
  ondeConferir: 'Regularize (PGFN) e e-CAC (Receita Federal)',
} as const;

export interface PrazoDuro {
  data: string; // AAAA-MM-DD
  motivo: string;
}

// Prazo duro de quem tem dívida com a União: sem adesão até o limite, as condições do edital se perdem.
export function prazoDuroUniao(): PrazoDuro {
  return {
    data: EDITAL_UNIAO.prazoData,
    motivo: `${EDITAL_UNIAO.nome} (${EDITAL_UNIAO.editais}) vai até as ${EDITAL_UNIAO.prazoHora} de 29/01/2027`,
  };
}

// Rótulo do prazo, só para exibição: o plano é decidido pela data, nunca pelo rótulo.
export type TipoPrazo = 'corte' | 'adesao' | 'exclusao' | 'outro';

export function tipoDoPrazo(p: { motivo: string }): TipoPrazo {
  const m = p.motivo.toLowerCase();
  if (/ades[ãa]o/.test(m)) return 'adesao';
  if (/corte|suspens/.test(m)) return 'corte';
  if (/exclus/.test(m) && /simples/.test(m)) return 'exclusao';
  return 'outro';
}

const ROTULOS_PRAZO: Record<TipoPrazo, { rotulo: string; curto: string }> = {
  corte: { rotulo: 'Sensível a corte', curto: 'Corte' },
  adesao: { rotulo: 'Limite de adesão', curto: 'Limite de adesão' },
  exclusao: { rotulo: 'Exclusão do Simples', curto: 'Exclusão do Simples' },
  outro: { rotulo: 'Data crítica', curto: 'Data crítica' },
};

export const rotuloDoPrazo = (p: { motivo: string }) => ROTULOS_PRAZO[tipoDoPrazo(p)].rotulo;
export const rotuloCurtoDoPrazo = (p: { motivo: string }) => ROTULOS_PRAZO[tipoDoPrazo(p)].curto;
// Só o limite de adesão da União tem página oficial para conferir. O endereço é fixo no código, nunca vem do modelo.
export const linkDoPrazo = (p: { motivo: string }) => (tipoDoPrazo(p) === 'adesao' ? EDITAL_UNIAO.url : null);

// Resultado que a ferramenta devolve ao agente: texto curto, a data e a fonte.
export function regrasEditais(tema: 'divida_uniao') {
  return {
    tema,
    edital: EDITAL_UNIAO.editais,
    prazo: prazoDuroUniao(),
    resumo: `Quem tem dívida com a União pode pedir transação por adesão até as ${EDITAL_UNIAO.prazoHora} de 29/01/2027. O detalhe da dívida só aparece para o próprio contribuinte, no ${EDITAL_UNIAO.ondeConferir}.`,
    fonte: EDITAL_UNIAO.fonte,
  };
}
