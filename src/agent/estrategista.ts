import { z } from 'zod';
import { caixaLivre, limite } from '../core/cash';
import { validarSaida } from '../core/guardian';
import { custoDeEsperar, parcelaPrice } from '../core/interest';
import { paraReais, type Cents } from '../core/money';
import type { Cenario } from '../core/order';
import { descreverOferta } from '../core/resumo';
import type { Divida, Oferta } from '../core/types';
import { montarPlano, type Plano } from '../core/wave';
import { PlanoVisivelSchema, type EstadoCaso, type PlanoVisivel } from './estado';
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

const SISTEMA_ESTRATEGISTA = `Você é o Estrategista. Recebe as dívidas e o limite do mês e escolhe, para cada dívida, uma oferta de exemplo:
quanto pagar de entrada (fração do principal, de 0 a 0,9) e em quantas parcelas (0 = à vista, no máximo 24).
O código calcula valores, ordem e onda. Você escolhe os parâmetros e justifica.
Responda SOMENTE com JSON: {"parametros":[{"dividaId":"","entradaPct":0,"parcelas":0}],"justificativa":""}
Regras:
- Dívida com prazo duro ou crítica precisa caber no limite antes de qualquer outra.
- Prefira à vista quando o principal for pequeno diante do limite. Dívida de taxa alta pede entrada maior.
- A justificativa tem no máximo 3 frases, em português, SEM números: cite as dívidas pelo nome.
- Nunca prometa desconto nem aceite do credor: são ofertas de exemplo, que o credor pode aceitar, recusar ou contrapor.
- Use taxa_mercado para comparar a taxa de uma dívida com o mercado e calculo para conferir parcelas.`;

export const ESTRATEGISTA: DefSubagente<typeof SaidaEstrategista> = {
  nome: 'estrategista',
  papel: 'principal',
  sistema: SISTEMA_ESTRATEGISTA,
  ferramentas: ['taxa_mercado', 'calculo'],
  saida: SaidaEstrategista,
  maxPassos: 5,
};

export function construirOferta(d: Divida, p: Pick<ParametroOferta, 'entradaPct' | 'parcelas'>, taxaMes: number): Oferta {
  if (p.parcelas === 0) return { dividaId: d.id, entrada: d.principal, parcelas: 0, valorParcela: 0, mesInicio: 1 };
  const entrada = Math.round(d.principal * p.entradaPct);
  const resto = d.principal - entrada; // sem desconto presumido: o custo do parcelamento aparece inteiro
  return { dividaId: d.id, entrada, parcelas: p.parcelas, valorParcela: parcelaPrice(resto, taxaMes, p.parcelas), mesInicio: 1 };
}

export const CENARIOS: Cenario[] = ['prazo_primeiro', 'menor_custo', 'menos_credores'];

export interface ResultadoPlano {
  visivel: PlanoVisivel;
  centrais: Record<Cenario, Plano>;
  limite: Cents;
}

export async function planejar(ctx: CtxAgente, estado: EstadoCaso): Promise<ResultadoPlano> {
  if (!estado.caixa) throw new Error('planejar exige o caixa');
  const cx = caixaLivre(estado.caixa);
  const lim = limite(cx);

  // Dívida sem taxa informada usa a taxa de mercado de capital de giro como estimativa (HIPÓTESE, sinalizada).
  let taxaMercado = 0;
  if (estado.dividas.some((d) => d.taxaMes === null)) {
    const t = await usarFerramenta(ctx, 'estrategista', 'taxa_mercado', { serie: 'capital_de_giro' });
    taxaMercado = Number((t.dados as { taxaMesPct: number }).taxaMesPct) / 100;
  }
  const taxaDe = (d: Divida) => d.taxaMes ?? taxaMercado;

  const entrada = JSON.stringify({
    limiteReais: paraReais(lim),
    caixaLivreReais: paraReais(cx),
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
  const saida = await rodarSubagente(ctx, ESTRATEGISTA, entrada);

  // Parâmetros -> ofertas. Dívida que o modelo esqueceu recebe um padrão do código, sinalizado.
  const porId = new Map<string, ParametroOferta>();
  for (const p of saida.parametros) if (!porId.has(p.dividaId)) porId.set(p.dividaId, p);
  const ofertas = new Map<string, Oferta>();
  for (const d of estado.dividas) {
    let p = porId.get(d.id);
    if (!p) {
      p = d.principal <= lim / 2 ? { dividaId: d.id, entradaPct: 0, parcelas: 0 } : { dividaId: d.id, entradaPct: 0.3, parcelas: 4 };
      ctx.trilha.emitir({ tipo: 'guard', regra: 'G8', motivo: `o Estrategista não definiu a oferta de "${d.credorNome}"; o código usou um padrão`, acao: 'alerta' });
    }
    ofertas.set(d.id, construirOferta(d, p, taxaDe(d)));
  }

  const centrais = {} as Record<Cenario, Plano>;
  for (const c of CENARIOS) centrais[c] = montarPlano(estado.dividas, ofertas, lim, c);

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
      impossivel: p.impossivel,
      violaPrazoDuro: p.violaPrazoDuro,
      faltam: p.faltam,
      custoEsperarMes,
      piorMes: Math.max(0, ...p.onda.usoPorMes),
    };
  });

  // Recomendado pelo código: entre os que respeitam todo prazo duro, o que deixa o menor custo de esperar.
  const respeitam = cenarios.filter((c) => !c.violaPrazoDuro && !c.impossivel);
  const candidatos = respeitam.length > 0 ? respeitam : cenarios.filter((c) => c.id === 'prazo_primeiro');
  const recomendado = candidatos.reduce((a, b) => (b.custoEsperarMes < a.custoEsperarMes ? b : a)).id;

  // O Guardião confere a justificativa antes de ela seguir adiante.
  let justificativa = saida.justificativa;
  const v = validarSaida(justificativa, ctx.prov);
  if (!v.ok) {
    ctx.trilha.emitir({ tipo: 'guard', regra: 'G3/G4', motivo: `justificativa do Estrategista barrada: ${v.motivos.join('; ')}`, acao: 'bloqueou' });
    justificativa = '';
  }

  const visivel = PlanoVisivelSchema.parse({ limite: lim, caixaLivre: cx, recomendado, cenarios, justificativa });
  return { visivel, centrais, limite: lim };
}

// O que o Maestro enxerga: valores em reais, todos vindos do código.
export function planoEmReais(p: PlanoVisivel) {
  return {
    limiteReais: paraReais(p.limite),
    caixaLivreReais: paraReais(p.caixaLivre),
    recomendado: p.recomendado,
    justificativa: p.justificativa,
    cenarios: p.cenarios.map((c) => ({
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
      piorMesReais: paraReais(c.piorMes),
    })),
  };
}
