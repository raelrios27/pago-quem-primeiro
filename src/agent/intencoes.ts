import { z } from 'zod';
import { formatarBRL, reais } from '../core/money';
import { ObjetivoSchema, ROTULO_OBJETIVO } from '../core/objetivo';
import { ehParceiro } from '../core/parceiros';
import type { Divida } from '../core/types';
import type { Acao } from './acoes';
import type { EstadoCaso } from './estado';
import { mesmoCredor } from './leitor';

// Ações pelo chat. O modelo só interpreta o que a dona escreveu e preenche um pedido; quem valida, confere os
// nomes contra o caso e executa é o código, pelas mesmas ações dos botões. O que envia proposta, responde credor
// ou marca pagamento não roda sozinho: vira um botão de confirmar no chat (o modelo erra, e erro aqui sai caro).

export const INTENCOES = [
  'definir_objetivo', 'editar_caixa', 'adicionar_receita', 'adicionar_conta', 'conectar', 'ler_email', 'ler_anexo',
  'confirmar_importacao', 'descartar_importacao', 'continuar_levantamento', 'convite', 'voltar_ao_plano', 'conferir_ajuste',
  'mandar_propostas', 'nova_proposta', 'responder_contraproposta', 'fechar_acordos', 'marcar_pagamento', 'avancar_mes',
  'ver_respostas', 'ver_comprometido', 'ver_acordos', 'cancelar_propostas', 'como_pagar',
] as const;
export type Intencao = (typeof INTENCOES)[number];

const Cenario = z.enum(['prazo_primeiro', 'menor_custo', 'menos_credores']);
const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;
const Reais = z.number().min(0).max(10_000_000);

export const PedidoDeAcaoSchema = z.object({
  intencao: z.enum(INTENCOES),
  objetivo: ObjetivoSchema.optional(),
  campo: z.enum(['entradas', 'saidas_essenciais', 'parcelas_em_curso']).optional(),
  descricao: z.string().trim().max(120).optional(),
  credor: z.string().trim().max(80).optional(),
  credores: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  todas: z.boolean().optional(),
  valorReais: z.number().positive().max(10_000_000).optional(),
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  taxaMesPct: z.number().min(0).max(100).optional(),
  cenario: Cenario.optional(),
  entradaReais: Reais.optional(),
  parcelas: z.number().int().min(0).max(24).optional(),
  totalReais: z.number().positive().max(10_000_000).optional(),
  ajustes: z.array(z.object({ credor: z.string().trim().min(1).max(80), entradaReais: Reais, parcelas: z.number().int().min(0).max(24), totalReais: z.number().positive().max(10_000_000).optional() })).max(10).optional(),
  decisao: z.enum(['aceitar', 'recusar']).optional(),
  resultado: z.enum(['pago', 'nao_pago']).optional(),
  ligado: z.boolean().optional(),
  exemplo: z.enum(['caderno', 'boleto_pdf']).optional(),
});
export type PedidoDeAcao = z.infer<typeof PedidoDeAcaoSchema>;

export type Resolvido =
  | { ok: true; acao: Acao; confirmar: boolean; descricao: string; rotulo: string }
  | { ok: false; erro: string };

const falta = (o: string): Resolvido => ({ ok: false, erro: `faltou ${o}: pergunte à dona com perguntar_dono` });
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// A dona diz "o banco", "enel", "a Enel": acha a dívida no caso. Nome ambíguo ou desconhecido não vira palpite.
export function acharDivida(estado: EstadoCaso, nome: string | undefined): { ok: true; divida: Divida } | { ok: false; erro: string } {
  if (!nome || !nome.trim()) return { ok: false, erro: 'faltou o nome do credor: pergunte à dona com perguntar_dono' };
  const n = norm(nome);
  const todas = estado.dividas;
  const exata = todas.filter((d) => d.id === nome || norm(d.credorNome) === n);
  const achadas = exata.length > 0 ? exata : todas.filter((d) => mesmoCredor(d.credorNome, nome) || norm(d.credorNome).includes(n) || n.includes(norm(d.credorNome)));
  if (achadas.length === 1) return { ok: true, divida: achadas[0]! };
  if (achadas.length > 1) return { ok: false, erro: `há mais de um credor parecido com "${nome}" (${achadas.map((d) => d.credorNome).join(', ')}): pergunte qual com perguntar_dono` };
  return { ok: false, erro: `não há credor "${nome}" no caso. Credores: ${todas.map((d) => d.credorNome).join(', ') || 'nenhum ainda'}` };
}

const reaisTxt = (v: number) => formatarBRL(reais(v));
const ofertaTxt = (entrada: number, parcelas: number, total?: number) =>
  parcelas > 0 ? `entrada de ${reaisTxt(entrada)} e ${parcelas} parcela${parcelas > 1 ? 's' : ''}${total ? `, ${reaisTxt(total)} no total` : ''}` : `${reaisTxt(total ?? entrada)} à vista`;

// Traduz o pedido do modelo em uma Acao do app. `confirmar` diz se precisa do clique da dona antes de rodar.
export function resolverPedido(estado: EstadoCaso, p: PedidoDeAcao): Resolvido {
  switch (p.intencao) {
    case 'definir_objetivo':
      return p.objetivo ? { ok: true, acao: { tipo: 'objetivo', objetivo: p.objetivo }, confirmar: false, descricao: `Escolher o objetivo "${ROTULO_OBJETIVO[p.objetivo]}"`, rotulo: ROTULO_OBJETIVO[p.objetivo] } : falta('o objetivo');
    case 'editar_caixa': {
      if (!p.campo || p.valorReais === undefined) return falta('qual item do caixa e o valor');
      const campo = p.campo === 'saidas_essenciais' ? 'saidasEssenciais' : p.campo === 'parcelas_em_curso' ? 'parcelasEmCurso' : 'entradas';
      return { ok: true, acao: { tipo: 'editar_caixa', campo, valorReais: p.valorReais }, confirmar: false, descricao: `Mudar o caixa para ${reaisTxt(p.valorReais)}`, rotulo: 'Mudar o caixa' };
    }
    case 'adicionar_receita':
      if (!p.descricao || p.valorReais === undefined) return falta('a descrição e o valor mensal da receita');
      return { ok: true, acao: { tipo: 'adicionar_receita', descricao: p.descricao, valorReais: p.valorReais }, confirmar: false, descricao: `Somar a receita "${p.descricao}" de ${reaisTxt(p.valorReais)} por mês`, rotulo: 'Somar a receita' };
    case 'adicionar_conta':
      if (!p.credor || p.valorReais === undefined) return falta('quem a dona deve e quanto falta pagar');
      return {
        ok: true,
        acao: { tipo: 'adicionar_conta', credorNome: p.credor, valorReais: p.valorReais, ...(p.descricao ? { descricao: p.descricao } : {}), ...(p.vencimento ? { vencimento: p.vencimento } : {}), ...(p.taxaMesPct !== undefined ? { taxaMesPct: p.taxaMesPct } : {}) },
        confirmar: false,
        descricao: `Cadastrar a conta de ${p.credor}, ${reaisTxt(p.valorReais)}`,
        rotulo: 'Cadastrar a conta',
      };
    case 'conectar':
      return { ok: true, acao: { tipo: 'conectar' }, confirmar: false, descricao: 'Conectar as contas (simulado)', rotulo: 'Conectar as contas' };
    case 'ler_email':
      return { ok: true, acao: { tipo: 'ler_email' }, confirmar: false, descricao: 'Procurar cobranças no e-mail (simulado)', rotulo: 'Procurar no e-mail' };
    case 'ler_anexo':
      return p.exemplo ? { ok: true, acao: { tipo: 'ler_anexo', exemplo: p.exemplo }, confirmar: false, descricao: p.exemplo === 'caderno' ? 'Ler a foto do caderno (exemplo)' : 'Ler o boleto em PDF (exemplo)', rotulo: 'Anexar cobrança' } : falta('se é a foto do caderno ou o boleto em PDF');
    case 'confirmar_importacao':
      return { ok: true, acao: { tipo: 'confirmar_importacao' }, confirmar: false, descricao: 'Adicionar as contas que eu li', rotulo: 'Adicionar as contas' };
    case 'descartar_importacao':
      return { ok: true, acao: { tipo: 'descartar_importacao' }, confirmar: false, descricao: 'Descartar as contas que eu li', rotulo: 'Descartar' };
    case 'continuar_levantamento':
      return { ok: true, acao: { tipo: 'fechar_levantamento' }, confirmar: false, descricao: 'Seguir para o objetivo', rotulo: 'Pode continuar' };
    case 'voltar_ao_plano':
      return { ok: true, acao: { tipo: 'voltar_ao_plano' }, confirmar: false, descricao: 'Voltar ao plano', rotulo: 'Voltar ao plano' };
    case 'convite': {
      const d = acharDivida(estado, p.credor);
      if (!d.ok) return d;
      if (p.ligado === undefined) return falta('se é para ligar ou desligar o convite');
      return { ok: true, acao: { tipo: 'convite', dividaId: d.divida.id, ligado: p.ligado }, confirmar: false, descricao: `${p.ligado ? 'Ligar' : 'Desligar'} o convite a ${d.divida.credorNome}`, rotulo: 'Convite' };
    }
    case 'conferir_ajuste':
    case 'mandar_propostas': {
      const cenario = p.cenario ?? estado.plano?.recomendado;
      if (!estado.plano || !cenario) return { ok: false, erro: 'ainda não há plano: a dona precisa escolher o objetivo primeiro' };
      const ajustes: { dividaId: string; entradaReais: number; parcelas: number; totalReais?: number }[] = [];
      const lista = [...(p.ajustes ?? []), ...(p.credor && p.entradaReais !== undefined && p.parcelas !== undefined ? [{ credor: p.credor, entradaReais: p.entradaReais, parcelas: p.parcelas, totalReais: p.totalReais }] : [])];
      const quais: string[] = [];
      for (const a of lista) {
        const d = acharDivida(estado, a.credor);
        if (!d.ok) return d;
        ajustes.push({ dividaId: d.divida.id, entradaReais: a.entradaReais, parcelas: a.parcelas, ...(a.totalReais ? { totalReais: a.totalReais } : {}) });
        quais.push(`${d.divida.credorNome}: ${ofertaTxt(a.entradaReais, a.parcelas, a.totalReais)}`);
      }
      if (p.intencao === 'conferir_ajuste') {
        if (ajustes.length === 0) return falta('qual credor, a entrada e as parcelas a conferir');
        return { ok: true, acao: { tipo: 'conferir_ajuste', cenario, ajustes }, confirmar: false, descricao: 'Conferir o ajuste (nada é enviado)', rotulo: 'Conferir' };
      }
      // Uma proposta só (um credor da Serasa entra no cenário): tudo no singular.
      const cen = estado.plano.cenarios.find((c) => c.id === cenario);
      const nParceiros = cen ? cen.entram.filter((o) => { const dv = estado.dividas.find((x) => x.id === o.dividaId); return !dv || ehParceiro(dv); }).length : 0;
      const uma = nParceiros === 1 ? 'a proposta' : 'as propostas';
      return {
        ok: true,
        acao: { tipo: 'aprovar', cenario, ...(ajustes.length > 0 ? { ajustes } : {}) },
        confirmar: true,
        descricao: `Mandar ${uma} do cenário "${NOME_CENARIO[cenario]}"${quais.length > 0 ? ` com o seu ajuste (${quais.join('; ')})` : ''}`,
        rotulo: ajustes.length > 0 ? `Mandar ${uma} "${NOME_CENARIO[cenario]}" com o meu ajuste` : `Mandar ${uma} "${NOME_CENARIO[cenario]}"`,
      };
    }
    case 'nova_proposta': {
      const d = acharDivida(estado, p.credor);
      if (!d.ok) return d;
      if (p.entradaReais === undefined && p.totalReais === undefined) return falta('o valor da proposta');
      const parcelas = p.parcelas ?? 0;
      const entrada = p.entradaReais ?? p.totalReais ?? 0;
      return {
        ok: true,
        acao: { tipo: 'nova_proposta', dividaId: d.divida.id, entradaReais: entrada, parcelas, ...(p.totalReais ? { totalReais: p.totalReais } : {}) },
        confirmar: true,
        descricao: `Mandar uma nova proposta a ${d.divida.credorNome}: ${ofertaTxt(entrada, parcelas, p.totalReais)}`,
        rotulo: `Mandar a nova proposta a ${d.divida.credorNome}`,
      };
    }
    case 'responder_contraproposta': {
      const d = acharDivida(estado, p.credor);
      if (!d.ok) return d;
      if (!p.decisao) return falta('se é para aceitar ou recusar a contraproposta');
      return {
        ok: true,
        acao: { tipo: 'contraproposta', dividaId: d.divida.id, decisao: p.decisao },
        confirmar: true,
        descricao: `${p.decisao === 'aceitar' ? 'Aceitar' : 'Recusar'} a contraproposta de ${d.divida.credorNome}`,
        rotulo: `${p.decisao === 'aceitar' ? 'Aceitar' : 'Recusar'} a contraproposta de ${d.divida.credorNome}`,
      };
    }
    case 'ver_respostas':
      return { ok: true, acao: { tipo: 'ver_respostas' }, confirmar: false, descricao: 'Ver se algum credor respondeu', rotulo: 'Ver se alguém respondeu' };
    case 'ver_comprometido':
      return { ok: true, acao: { tipo: 'ver_comprometido' }, confirmar: false, descricao: 'Ver o que está comprometido no mês', rotulo: 'O que está comprometido?' };
    case 'como_pagar': {
      // Sem nome: mostra todos os que a dona paga direto. Com nome, só aquele (e só se ele é de fora da Serasa).
      if (!p.credor) return { ok: true, acao: { tipo: 'como_pagar' }, confirmar: false, descricao: 'Mostrar como pagar quem está fora da Serasa', rotulo: 'Pagar fora da Serasa' };
      const d = acharDivida(estado, p.credor);
      if (!d.ok) return d;
      if (ehParceiro(d.divida)) return { ok: false, erro: `${d.divida.credorNome} negocia pela Serasa: o pagamento passa pelo acordo, não por boleto ou Pix direto` };
      return { ok: true, acao: { tipo: 'como_pagar', dividaId: d.divida.id }, confirmar: false, descricao: `Mostrar como pagar ${d.divida.credorNome}`, rotulo: `Como pagar ${d.divida.credorNome}` };
    }
    case 'ver_acordos':
      return { ok: true, acao: { tipo: 'ver_acordos' }, confirmar: false, descricao: 'Ver as propostas e os acordos', rotulo: 'Ver acordos' };
    case 'cancelar_propostas': {
      // Só o que ainda dá para cancelar: proposta de pé e acordo que espera o primeiro pagamento.
      const neg = estado.negociacao?.propostas ?? [];
      const pode = [
        ...neg.filter((x) => x.estado !== 'cancelada' && !(x.respondida && x.estado === 'recusada')).map((x) => ({ dividaId: x.dividaId, credor: x.credor, tipo: 'proposta' as const })),
        ...estado.acordos.filter((x) => x.situacao === 'aguardando_pagamento').map((x) => ({ dividaId: x.dividaId, credor: x.credor, tipo: 'acordo' as const })),
      ];
      if (pode.length === 0) return { ok: false, erro: 'não há proposta nem acordo que dê para cancelar agora' };
      const nomes = [...(p.credores ?? []), ...(p.credor ? [p.credor] : [])];
      let alvos = pode;
      if (nomes.length > 0) {
        alvos = [];
        for (const nome of nomes) {
          const n = norm(nome);
          const achados = pode.filter((x) => mesmoCredor(x.credor, nome) || norm(x.credor).includes(n) || n.includes(norm(x.credor)));
          if (achados.length === 0) return { ok: false, erro: `não há proposta ou acordo cancelável com "${nome}". Dá para cancelar: ${pode.map((x) => x.credor).join(', ')}` };
          if (achados.length > 1) return { ok: false, erro: `há mais de um com "${nome}" (${achados.map((x) => x.credor).join(', ')}): pergunte qual com perguntar_dono` };
          if (!alvos.some((x) => x.dividaId === achados[0]!.dividaId)) alvos.push(achados[0]!);
        }
      } else if (!p.todas && pode.length > 1) {
        return falta('qual proposta cancelar (ou se são todas)');
      }
      const nProp = alvos.filter((x) => x.tipo === 'proposta').length;
      const nAc = alvos.length - nProp;
      const quais = alvos.map((x) => x.credor).join(', ');
      const rotulo = nAc === 0 ? (alvos.length === 1 ? 'Cancelar a proposta' : 'Cancelar as propostas') : nProp === 0 ? (alvos.length === 1 ? 'Cancelar o acordo' : 'Cancelar os acordos') : 'Cancelar o que marquei';
      return { ok: true, acao: { tipo: 'cancelar', dividaIds: alvos.map((x) => x.dividaId) }, confirmar: true, descricao: `${rotulo} (${quais}) e avisar o credor`, rotulo: `${rotulo}: ${quais}` };
    }
    case 'fechar_acordos':
      return { ok: true, acao: { tipo: 'fechar_acordos' }, confirmar: true, descricao: 'Fechar os acordos aceitos e ir para os pagamentos', rotulo: 'Fechar os acordos e pagar' };
    case 'marcar_pagamento': {
      const d = acharDivida(estado, p.credor);
      if (!d.ok) return d;
      if (!p.resultado) return falta('se a dona pagou ou não pagou');
      // Credor fora da base da Serasa: a dona paga direto e o agente dá baixa pelo extrato. Dentro da base, é o pagamento do acordo.
      if (!ehParceiro(d.divida)) {
        if (p.resultado === 'nao_pago') return { ok: false, erro: `${d.divida.credorNome} não está na base da Serasa: não há pagamento do acordo a desmarcar` };
        return { ok: true, acao: { tipo: 'simular_pagamento_direto', dividaId: d.divida.id }, confirmar: true, descricao: `Simular que a dona pagou ${d.divida.credorNome} direto`, rotulo: `Simular: já paguei ${d.divida.credorNome}` };
      }
      return {
        ok: true,
        acao: { tipo: 'pagamento', dividaId: d.divida.id, resultado: p.resultado },
        confirmar: true,
        descricao: p.resultado === 'pago' ? `Marcar ${d.divida.credorNome} como pago` : `Marcar ${d.divida.credorNome} como não pago`,
        rotulo: p.resultado === 'pago' ? `Paguei ${d.divida.credorNome}` : `Não paguei ${d.divida.credorNome}`,
      };
    }
    case 'avancar_mes':
      return { ok: true, acao: { tipo: 'avancar_mes' }, confirmar: true, descricao: 'Avançar para o mês seguinte', rotulo: 'Avançar o mês' };
  }
}

// O que o Maestro sabe do caso para interpretar o pedido: só nomes e situação, nunca números.
export function contextoDoCaso(estado: EstadoCaso): string {
  const dividas = estado.dividas.length > 0 ? estado.dividas.map((d) => d.credorNome).join(', ') : 'nenhuma ainda';
  const plano = estado.plano ? `montado (recomendado: ${NOME_CENARIO[estado.plano.recomendado]})` : 'ainda não montado';
  const neg = estado.negociacao ? `aberta (${estado.negociacao.propostas.map((p) => `${p.credor}: ${p.estado}`).join('; ')})` : 'nenhuma';
  return `Situação agora (use só para interpretar o pedido): dívidas: ${dividas}. Caixa lido: ${estado.caixa ? 'sim' : 'não'}. Objetivo: ${estado.objetivo ? ROTULO_OBJETIVO[estado.objetivo] : 'não escolhido'}. Plano: ${plano}. Negociação: ${neg}. Acordos fechados: ${estado.acordos.length}.`;
}
