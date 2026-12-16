import { z } from 'zod';
import { caixaLivre, limite } from '../core/cash';
import { detectarSemJuros, validarSaida } from '../core/guardian';
import { jurosDoMes, ofertasDoCenario, prazoMaximoPorTaxa, type BaseOferta } from '../core/cenarios';
import { escolherSugestoes, motivosDasSugestoes } from '../core/objetivo';
import { fraseDoDesempate, ordenarComDesempate } from '../core/parceiros';
import { caixaDaOnda } from '../core/negociacao';
import { custoDeEsperar } from '../core/interest';
import { paraReais, type Cents } from '../core/money';
import type { Cenario } from '../core/order';
import { descreverOferta } from '../core/resumo';
import { taxaEstimada, usaTaxaDeMercado } from '../core/taxaEstimada';
import type { Divida } from '../core/types';
import { montarPlano, type Plano } from '../core/wave';
import { cenariosCoincidem } from './coincidem';
import { PlanoVisivelSchema, type EstadoCaso, type PlanoVisivel, type ReferenciaMercado } from './estado';
import { usarFerramenta, type CtxAgente } from './loop';
import { rodarSubagente, type DefSubagente } from './subagente';

// Estrategista: o modelo escolhe os parâmetros de cada oferta (entrada e parcelas) e justifica.
// O código calcula parcelas, ordem, onda e o limite. Nenhum valor em dinheiro nasce no modelo.

const Parametro = z.object({
  dividaId: z.string(),
  entradaPct: z.number().min(0).max(0.9),
  parcelas: z.number().int().min(0).max(24),
});
const SaidaEstrategista = z.object({ parametros: z.array(Parametro).min(1).max(30), justificativa: z.string().max(800) });
export type ParametroOferta = z.infer<typeof Parametro>;

const SISTEMA_ESTRATEGISTA = `Você é o Estrategista. Recebe as dívidas e o limite do mês e define, para cada dívida, como o dono prefere negociar:
"parcelas" é o prazo desejado (0 = prefere pagar à vista, no máximo 24) e "entradaPct" é a entrada MÍNIMA aceitável, de 0 a 0,9 do principal.
O código monta os 3 cenários, gasta o limite inteiro e calcula valores, ordem e onda. Você escolhe prazo e piso e justifica.
Responda SOMENTE com JSON: {"parametros":[{"dividaId":"","entradaPct":0,"parcelas":0}],"justificativa":""}
Regras:
- Dívida com taxa alta (como cheque especial) pede prazo curto e entrada mínima alta: cada mês a mais custa caro.
- Dívida pequena diante do limite, ou sem taxa informada (como fiado), pode ser à vista: parcelas 0 e entradaPct 0.
- Nunca escreva que um credor não cobra juros, a menos que o dono tenha dito isso. Sem taxa informada, a taxa é desconhecida.
- Dívida com prazo duro ou crítica precisa caber no limite antes de qualquer outra.
- A justificativa tem no máximo 3 frases, em português, SEM números: cite as dívidas pelo nome.
- Nunca prometa desconto nem aceite do credor: são ofertas de exemplo, que o credor pode aceitar, recusar ou contrapor.
- Use taxa_mercado só para comparar a taxa de um BANCO com o mercado (a média do Banco Central é de crédito bancário: nunca a aplique a fiado, serviço ou imposto) e calculo para conferir parcelas.
- Dívida com a União (tipo uniao) já traz o prazo duro do edital. Use regras_editais só se precisar citar a regra: não invente data.
- Se "objetivoDoDono" vier preenchido (evitar_corte, menor_custo ou menos_credores), escolha prazo e piso que sirvam a esse objetivo, sem violar prazo duro nem o limite. Se vier nulo ou "decidir_por_mim", escolha o que for melhor.`;

export const ESTRATEGISTA: DefSubagente<typeof SaidaEstrategista> = {
  nome: 'estrategista',
  papel: 'principal',
  sistema: SISTEMA_ESTRATEGISTA,
  ferramentas: ['taxa_mercado', 'calculo', 'regras_editais'],
  saida: SaidaEstrategista,
  maxPassos: 5,
};

const NOME_CENARIO: Record<Cenario, string> = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' };

// Texto do porquê, só com o que o código calculou (sem número novo: os valores aparecem nos cartões do plano).
function explicarRecomendacao(cenarios: PlanoVisivel['cenarios'], recomendado: Cenario, dividas: Divida[]): string {
  const rec = cenarios.find((c) => c.id === recomendado)!;
  const prazos = dividas.filter((d) => d.prazoDuro !== null || d.critica).map((d) => d.credorNome);
  const partes: string[] = [];
  if (cenariosCoincidem(cenarios) && !rec.violaPrazoDuro && !rec.impossivel) {
    partes.push('Neste mês só há uma forma de pagar: os três cenários dão o mesmo resultado.');
  } else if (rec.violaPrazoDuro || rec.impossivel) {
    partes.push(`${NOME_CENARIO[recomendado]} é o que mais se aproxima de cumprir os prazos duros, mas eles não cabem no limite do mês.`);
  } else if (prazos.length > 0) {
    partes.push(`${NOME_CENARIO[recomendado]} cumpre a data crítica de ${prazos.join(', ')} e deixa o menor juros correndo no mês seguinte entre os cenários que cumprem.`);
  } else {
    partes.push(`${NOME_CENARIO[recomendado]} deixa o menor juros correndo no mês seguinte.`);
  }
  const perde = cenarios.filter((c) => c.id !== recomendado && (c.violaPrazoDuro || c.impossivel)).map((c) => NOME_CENARIO[c.id]);
  if (perde.length > 0) partes.push(`${perde.join(' e ')} ${perde.length > 1 ? 'deixam' : 'deixa'} de cumprir uma data crítica.`);
  if (rec.esperam.length > 0) partes.push(`Ficam para a próxima onda: ${rec.esperam.join(', ')}.`);
  // Sem agente de cobertura, a lista de dívidas é a que o dono informou: o plano diz isso toda vez e pede para avisar se faltar.
  partes.push(`Este plano considera só ${dividas.length === 1 ? 'a dívida informada' : `as ${dividas.length} dívidas informadas`} (${dividas.map((d) => d.credorNome).join(', ')}). Se faltar alguma, conte e eu refaço.`);
  return partes.join(' ');
}

export const CENARIOS: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];

export interface ResultadoPlano {
  visivel: PlanoVisivel;
  centrais: Record<Cenario, Plano>;
  limite: Cents;
}

// usarModelo: false monta o plano só com código (ondas seguintes, sem chamar o Estrategista).
export async function planejar(ctx: CtxAgente, estado: EstadoCaso, opcoes: { usarModelo?: boolean } = {}): Promise<ResultadoPlano> {
  if (!estado.caixa) throw new Error('planejar exige o caixa');
  const usarModelo = opcoes.usarModelo ?? true;
  const cx = caixaLivre(caixaDaOnda(estado.caixa, estado.acordos, estado.onda));
  const lim = limite(cx);

  // Banco sem taxa informada usa a média de mercado de capital de giro (Banco Central) como estimativa (HIPÓTESE, sinalizada).
  // Só vale para crédito bancário. Fiado, serviço, imposto e fornecedor sem taxa não ganham juros inventados: ficam fora da conta.
  const leituras = new Map<'capital_de_giro' | 'cheque_especial', { taxaMesPct: number; referencia: string; rotulo: string; origem: 'real' | 'salva' }>();
  const lerSerie = async (serie: 'capital_de_giro' | 'cheque_especial') => {
    const antes = leituras.get(serie);
    if (antes) return antes;
    const t = await usarFerramenta(ctx, 'estrategista', 'taxa_mercado', { serie });
    const x = t.dados as { taxaMesPct: number; referencia: string; rotulo: string };
    const l = { taxaMesPct: Number(x.taxaMesPct), referencia: String(x.referencia), rotulo: String(x.rotulo), origem: t.origem === 'real' ? ('real' as const) : ('salva' as const) };
    leituras.set(serie, l);
    return l;
  };
  let taxaMercado = 0;
  if (estado.dividas.some(usaTaxaDeMercado)) taxaMercado = (await lerSerie('capital_de_giro')).taxaMesPct / 100;
  // Referência: a taxa que o BANCO cobra (a que o dono informou) contra a média do Banco Central. Só informa, não muda o plano.
  const referenciasMercado: ReferenciaMercado[] = [];
  if (usarModelo) {
    for (const d of estado.dividas) {
      if (d.tipoCredor !== 'banco' || d.taxaMes === null || referenciasMercado.length >= 10) continue;
      const l = await lerSerie(/cheque\s+especial/i.test(d.descricao) ? 'cheque_especial' : 'capital_de_giro');
      referenciasMercado.push({ dividaId: d.id, credor: d.credorNome, rotulo: l.rotulo, taxaDividaPct: Math.round(d.taxaMes * 10000) / 100, taxaMercadoPct: l.taxaMesPct, referencia: l.referencia, origem: l.origem });
    }
  }
  const taxaDe = (d: Divida) => taxaEstimada(d, taxaMercado);

  const entrada = JSON.stringify({
    limiteReais: paraReais(lim),
    caixaLivreReais: paraReais(cx),
    objetivoDoDono: estado.objetivo,
    dividas: estado.dividas.map((d) => ({
      id: d.id,
      credor: d.credorNome,
      tipo: d.tipoCredor,
      descricao: d.descricao,
      principalReais: paraReais(d.principal),
      taxaMesPct: d.taxaMes === null ? null : Math.round(d.taxaMes * 10000) / 100,
      prazoDuro: d.prazoDuro,
      critica: d.critica,
    })),
  });
  const saida = usarModelo ? await rodarSubagente(ctx, ESTRATEGISTA, entrada) : { parametros: [], justificativa: '' };

  // Parâmetros do modelo -> base por dívida. Dívida que o modelo esqueceu usa o padrão do código, sinalizado.
  const base = new Map<string, BaseOferta>();
  for (const p of saida.parametros) if (!base.has(p.dividaId)) base.set(p.dividaId, { entradaPct: p.entradaPct, parcelas: p.parcelas });
  for (const d of estado.dividas) {
    const b = base.get(d.id);
    if (b) {
      const max = prazoMaximoPorTaxa(taxaDe(d));
      if (b.parcelas > max) {
        ctx.trilha.emitir({ tipo: 'guard', regra: 'G9', motivo: `prazo de ${b.parcelas} parcelas em "${d.credorNome}" reduzido para ${max}: a taxa é alta e o prazo longo aumenta o custo`, acao: 'reformulou' });
        base.set(d.id, { ...b, parcelas: max });
      }
      continue;
    }
    if (usarModelo) ctx.trilha.emitir({ tipo: 'guard', regra: 'G8', motivo: `o Estrategista não definiu a preferência de "${d.credorNome}"; o código usou o padrão`, acao: 'alerta' });
  }

  // Cada cenário gasta o limite de um jeito (cascata no código). A soma nunca passa do limite em nenhum mês.
  const centrais = {} as Record<Cenario, Plano>;
  for (const c of CENARIOS) centrais[c] = montarPlano(estado.dividas, ofertasDoCenario(estado.dividas, base, taxaDe, lim, c), lim, c);

  const nome = new Map(estado.dividas.map((d) => [d.id, d.credorNome]));
  const principal = new Map(estado.dividas.map((d) => [d.id, d]));
  const cenarios = CENARIOS.map((c) => {
    const p = centrais[c];
    const custoEsperarMes = p.onda.esperam.reduce((s, id) => s + custoDeEsperar(principal.get(id)!.principal, taxaDe(principal.get(id)!)), 0);
    return {
      id: c,
      entram: p.onda.entram.map((o) => ({
        dividaId: o.dividaId,
        credor: nome.get(o.dividaId) ?? o.dividaId,
        oferta: descreverOferta(o),
        entrada: o.entrada,
        parcelas: o.parcelas,
        valorParcela: o.valorParcela,
      })),
      esperam: p.onda.esperam.map((id) => nome.get(id) ?? id),
      jurosDoMes: jurosDoMes(estado.dividas, p.onda.entram, taxaDe),
      impossivel: p.impossivel,
      violaPrazoDuro: p.violaPrazoDuro,
      faltam: p.faltam,
      custoEsperarMes,
      piorMes: Math.max(0, ...p.onda.usoPorMes),
    };
  });

  // O objetivo do dono escolhe qual cenário vira a recomendação e qual vira a alternativa (só 2 aparecem na tela).
  const sel = escolherSugestoes(cenarios, estado.objetivo);
  const recomendado = sel.recomendado;

  // O texto do modelo diz o que ele priorizou ANTES da conta do código e pode destoar do resultado.
  // Por isso o "porquê" do plano é escrito pelo código, e o texto do modelo vai separado, como preferência.
  let preferencias = saida.justificativa;
  const v = validarSaida(preferencias, ctx.prov);
  const barrados = [...v.motivos];
  if (estado.dividas.some((d) => d.taxaMes === null) && detectarSemJuros(preferencias).length > 0) barrados.push('G11: diz que não há juros, mas há dívida sem taxa informada');
  if (barrados.length > 0) {
    ctx.trilha.emitir({ tipo: 'guard', regra: 'G3/G4', motivo: `texto do Estrategista barrado: ${barrados.join('; ')}`, acao: 'bloqueou' });
    preferencias = '';
  }
  const justificativa = explicarRecomendacao(cenarios, recomendado, estado.dividas);

  const motivos = motivosDasSugestoes(cenarios, sel, estado.objetivo, estado.dividas);
  // Desempate pelo parceiro: só código, depois da escolha do cenário. A frase diz quando ele foi usado.
  const quemSubiu = ordenarComDesempate(estado.dividas, recomendado).desempates;
  if (quemSubiu.length > 0) {
    ctx.trilha.emitir({ tipo: 'tool_result', agente: 'estrategista', ferramenta: 'desempate_parceiro', resultado: { subiu: quemSubiu.map((x) => x.subiu), desceu: quemSubiu.map((x) => x.desceu) }, origem: 'codigo', ms: 0 });
    motivos[recomendado] = `${motivos[recomendado] ?? ''} ${fraseDoDesempate(quemSubiu)}`.trim();
  }
  const visivel = PlanoVisivelSchema.parse({ limite: lim, caixaLivre: cx, recomendado, cenarios, justificativa, preferencias, sugestoes: sel.sugestoes, motivos, objetivo: estado.objetivo, objetivoAtendido: sel.atendido, base: [...base].map(([dividaId, b]) => ({ dividaId, entradaPct: b.entradaPct, parcelas: b.parcelas })), taxaMercado, referenciasMercado });
  return { visivel, centrais, limite: lim };
}

// O que o Maestro enxerga: valores em reais, todos vindos do código.
export function planoEmReais(p: PlanoVisivel) {
  // O dono vê só as sugestões (a recomendada e uma alternativa). O Maestro descreve as mesmas, para não citar o que não está na tela.
  const mostrados = p.sugestoes.length > 0 ? p.cenarios.filter((c) => p.sugestoes.includes(c.id)) : p.cenarios;
  return {
    limiteReais: paraReais(p.limite),
    caixaLivreReais: paraReais(p.caixaLivre),
    recomendado: p.recomendado,
    objetivoDoDono: p.objetivo,
    cenariosCoincidem: cenariosCoincidem(p.cenarios),
    porQueDessaRecomendacao: p.justificativa,
    porQueDeCadaSugestao: p.motivos,
    cenarios: mostrados.map((c) => ({
      id: c.id,
      entram: c.entram.map((o) => ({
        credor: o.credor,
        oferta: o.oferta,
        entradaReais: paraReais(o.entrada),
        parcelas: o.parcelas,
        valorParcelaReais: paraReais(o.valorParcela),
      })),
      esperam: c.esperam,
      impossivel: c.impossivel,
      violaPrazoDuro: c.violaPrazoDuro,
      faltamReais: paraReais(c.faltam),
      custoEsperarMesReais: paraReais(c.custoEsperarMes),
      jurosDoMesSeguinteReais: paraReais(c.jurosDoMes),
      piorMesReais: paraReais(c.piorMes),
    })),
  };
}
