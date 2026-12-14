// Plano B da ferramenta taxa_mercado: última leitura salva do Banco Central (BCB, SGS).
// Lida em 14/12/2026, referência de outubro de 2026. A tela avisa quando este valor é usado.
// 25444: capital de giro PJ, em % ao mês. 20727: cheque especial PJ, em % ao ano (365,78% a.a. = 13,68% a.m.).
export const TAXAS_SALVAS = {
  capital_de_giro: { taxaMesPct: 1.84, referencia: '10/2026' },
  cheque_especial: { taxaMesPct: 13.68, referencia: '10/2026' },
} as const;
