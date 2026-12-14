import type { UsoLLM } from './llm';
import type { PlanoVisivel } from './estado';

// A trilha é o que a banca vê: quem trabalhou, que ferramenta chamou, o que voltou, o que o Guardião barrou.

export type Origem = 'real' | 'salva' | 'simulada' | 'codigo' | 'modelo';

export type Evento =
  | { tipo: 'agent_start'; agente: string }
  | { tipo: 'llm'; agente: string; provedor: string; modelo: string; trocou: string[] }
  | { tipo: 'tool_call'; agente: string; ferramenta: string; args: unknown }
  | { tipo: 'tool_result'; agente: string; ferramenta: string; resultado: unknown; origem: Origem; ms: number }
  | { tipo: 'text'; agente: string; texto: string }
  | { tipo: 'plan'; plano: PlanoVisivel }
  | { tipo: 'guard'; regra: string; motivo: string; acao: 'bloqueou' | 'reformulou' | 'alerta' | 'modo_seguro' }
  | { tipo: 'done'; resumo: ResumoTurno };

export interface ResumoTurno {
  chamadasLLM: number;
  tokens: UsoLLM;
  porAgente: Record<string, { chamadas: number; entrada: number; saida: number }>;
  ms: number;
}

export class Trilha {
  readonly eventos: Evento[] = [];
  private uso: UsoLLM = { entrada: 0, saida: 0 };
  private chamadas = 0;
  private porAgente: ResumoTurno['porAgente'] = {};
  private readonly t0 = Date.now();

  constructor(private readonly onEvento?: (e: Evento) => void) {}

  emitir(e: Evento): void {
    this.eventos.push(e);
    this.onEvento?.(e);
  }

  somarUso(u: UsoLLM, agente: string): void {
    this.uso.entrada += u.entrada;
    this.uso.saida += u.saida;
    this.chamadas += 1;
    const a = (this.porAgente[agente] ??= { chamadas: 0, entrada: 0, saida: 0 });
    a.chamadas += 1;
    a.entrada += u.entrada;
    a.saida += u.saida;
  }

  resumo(): ResumoTurno {
    return {
      chamadasLLM: this.chamadas,
      tokens: { ...this.uso },
      porAgente: structuredClone(this.porAgente),
      ms: Date.now() - this.t0,
    };
  }
}
