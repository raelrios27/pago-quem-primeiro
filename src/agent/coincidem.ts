import type { CenarioVisivel } from './estado';

// Dois cenários "coincidem" quando pagam as mesmas dívidas com as mesmas ofertas e deixam as mesmas esperando.
// Usado pela tela (mostra um cartão só) e pelo que o Maestro enxerga (descreve uma vez só).
const assinatura = (c: CenarioVisivel): string => JSON.stringify([c.entram.map((o) => [o.dividaId, o.entrada, o.parcelas]), c.esperam]);

export const cenariosCoincidem = (cenarios: CenarioVisivel[]): boolean => cenarios.length > 0 && new Set(cenarios.map(assinatura)).size === 1;
