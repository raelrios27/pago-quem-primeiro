// regras_editais (versão mínima): texto público e estático, com fonte, sobre a dívida com a União.
// Quem decide o prazo duro é o código. O modelo não escreve nem interpreta o edital.
//
// FATO (várias fontes, pesquisa de 14/12/2026; reconfirmar na página oficial da PGFN antes de afirmar no pitch):
// a transação por adesão da PGFN (Edital PGDAU 6/2026) foi prorrogada pelo Edital PGDAU 10/2026
// até as 19h de 29/01/2027 (horário de Brasília).

export const EDITAL_UNIAO = {
  nome: 'Transação por adesão da PGFN',
  editais: 'Edital PGDAU 6/2026, prorrogado pelo Edital PGDAU 10/2026',
  prazoData: '2027-01-29',
  prazoHora: '19h',
  fonte: 'Página oficial da PGFN (Regularize). Conferir antes de usar.',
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
