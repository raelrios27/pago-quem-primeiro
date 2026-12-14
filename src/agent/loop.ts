import type { z } from 'zod';
import { Proveniencia } from '../core/guardian';
import type { Ferramenta, Mensagem, Papel, ClienteLLM } from './llm';
import { REGISTRO, paraFerramenta, type Deps, type Saida } from './ferramentas';
import type { Trilha } from './trilha';

// O laço de tool calling, escrito à mão: chama o modelo, executa as ferramentas pedidas, devolve o resultado.
// Lista de ferramentas fechada, número de passos limitado, tudo registrado na trilha.

export interface CtxAgente {
  llm: ClienteLLM;
  deps: Deps;
  trilha: Trilha;
  prov: Proveniencia; // números com origem, usados pelo Guardião (G3)
}

export interface FerramentaDoLoop {
  def: Ferramenta;
  executar(args: Record<string, unknown>): Promise<Saida>;
}

export interface ParamsLoop {
  agente: string;
  papel: Papel;
  sistema: string;
  mensagens: Mensagem[]; // o laço acrescenta as mensagens novas aqui
  catalogo: Record<string, FerramentaDoLoop>;
  maxPassos: number;
  json?: boolean;
}

export interface ResultadoLoop {
  texto: string;
  passos: number;
  terminou: 'texto' | 'terminal' | 'limite';
  terminal?: { nome: string; dados: unknown };
}

// Todo número que uma ferramenta devolve passa a ter origem.
export function registrarNumeros(prov: Proveniencia, valor: unknown): void {
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    prov.addNumero(valor);
    prov.addNumero(Math.round(valor));
  } else if (Array.isArray(valor)) {
    valor.forEach((v) => registrarNumeros(prov, v));
  } else if (valor && typeof valor === 'object') {
    Object.values(valor).forEach((v) => registrarNumeros(prov, v));
  }
}

export function daRegistro(nome: string, deps: Deps): FerramentaDoLoop {
  const d = REGISTRO[nome];
  if (!d) throw new Error(`ferramenta fora do registro: ${nome}`);
  return {
    def: paraFerramenta(d),
    async executar(args) {
      const ok = (d.schema as z.ZodType).safeParse(args);
      if (!ok.success) {
        const detalhe = ok.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
        return { dados: { erro: 'argumentos inválidos', detalhe }, origem: 'codigo' };
      }
      return d.executar(ok.data, deps);
    },
  };
}

// Chamada direta, feita pelo código (não pelo modelo), com o mesmo registro na trilha.
export async function usarFerramenta(ctx: CtxAgente, agente: string, nome: string, args: Record<string, unknown>) {
  const f = daRegistro(nome, ctx.deps);
  ctx.trilha.emitir({ tipo: 'tool_call', agente, ferramenta: nome, args });
  const t0 = Date.now();
  const saida = await f.executar(args);
  registrarNumeros(ctx.prov, saida.dados);
  ctx.trilha.emitir({ tipo: 'tool_result', agente, ferramenta: nome, resultado: saida.dados, origem: saida.origem, ms: Date.now() - t0 });
  return saida;
}

export async function executarLoop(ctx: CtxAgente, p: ParamsLoop): Promise<ResultadoLoop> {
  const defs = Object.values(p.catalogo).map((f) => f.def);
  for (let passo = 1; passo <= p.maxPassos; passo++) {
    const r = await ctx.llm.gerar({
      agente: p.agente,
      papel: p.papel,
      sistema: p.sistema,
      mensagens: p.mensagens,
      ferramentas: defs.length > 0 ? defs : undefined,
      json: p.json,
    });
    ctx.trilha.somarUso(r.uso, p.agente);
    if (r.provedor) {
      ctx.trilha.emitir({
        tipo: 'llm',
        agente: p.agente,
        provedor: r.provedor,
        modelo: r.modelo ?? '',
        trocou: (r.falhas ?? []).map((f) => `${f.provedor}: ${f.motivo}`),
      });
    }
    p.mensagens.push({ papel: 'assistente', conteudo: r.texto, chamadas: r.chamadas });

    if (r.chamadas.length === 0) {
      if (r.texto) ctx.trilha.emitir({ tipo: 'text', agente: p.agente, texto: r.texto });
      return { texto: r.texto, passos: passo, terminou: 'texto' };
    }

    for (const c of r.chamadas) {
      ctx.trilha.emitir({ tipo: 'tool_call', agente: p.agente, ferramenta: c.nome, args: c.args });
      const t0 = Date.now();
      const f = p.catalogo[c.nome];
      let saida: Saida;
      if (!f) {
        saida = { dados: { erro: `ferramenta desconhecida: ${c.nome}` }, origem: 'codigo' };
        ctx.trilha.emitir({ tipo: 'guard', regra: 'ferramentas', motivo: `o modelo chamou "${c.nome}", fora da lista`, acao: 'bloqueou' });
      } else {
        try {
          saida = await f.executar(c.args);
        } catch (e) {
          saida = { dados: { erro: e instanceof Error ? e.message : String(e) }, origem: 'codigo' };
        }
      }
      registrarNumeros(ctx.prov, saida.dados);
      ctx.trilha.emitir({ tipo: 'tool_result', agente: p.agente, ferramenta: c.nome, resultado: saida.dados, origem: saida.origem, ms: Date.now() - t0 });
      p.mensagens.push({ papel: 'ferramenta', chamadaId: c.id, nome: c.nome, conteudo: JSON.stringify(saida.dados) });
      if (saida.terminal) return { texto: '', passos: passo, terminou: 'terminal', terminal: { nome: c.nome, dados: saida.dados } };
    }
  }
  return { texto: '', passos: p.maxPassos, terminou: 'limite' };
}
