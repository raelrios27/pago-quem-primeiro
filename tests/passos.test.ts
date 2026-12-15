import { describe, expect, it } from 'vitest';
import { somarPasso, textoDoPasso, type Passo } from '../src/agent/passos';
import type { Evento } from '../src/agent/trilha';

const chamada = (ferramenta: string, args: unknown = {}, agente = 'maestro'): Evento => ({ tipo: 'tool_call', agente, ferramenta, args });
const resultado = (ferramenta: string, agente = 'maestro'): Evento => ({ tipo: 'tool_result', agente, ferramenta, resultado: {}, origem: 'codigo', ms: 1 });

describe('etapas do Lume trabalhando: português simples, vindas de eventos reais', () => {
  it('traduz agentes e ferramentas, sem mostrar nome técnico', () => {
    expect(textoDoPasso({ tipo: 'agent_start', agente: 'estrategista' })?.texto).toBe('Escolhendo prazos e entradas');
    expect(textoDoPasso(chamada('ler_caixa'))?.texto).toBe('Calculando o seu caixa livre');
    expect(textoDoPasso(resultado('conferir_limite', 'guardiao'))?.texto).toBe('Conferindo o limite do mês');
    expect(textoDoPasso(chamada('enviar_proposta', { credor: 'Enel' }))?.texto).toBe('Enviando a proposta a Enel (simulado)');
    for (const f of ['chamar_leitor', 'ler_caixa', 'chamar_estrategista', 'conferir_limite', 'dar_baixa_pelo_extrato']) {
      expect(textoDoPasso(chamada(f))?.texto).not.toMatch(/_/);
    }
  });

  it('ignora o que não diz nada à dona: clique do botão, texto do modelo, chamada ao provedor, fim do turno', () => {
    expect(textoDoPasso(chamada('botao_aprovar', {}, 'dono'))).toBeNull();
    expect(textoDoPasso({ tipo: 'text', agente: 'maestro', texto: 'oi' })).toBeNull();
    expect(textoDoPasso({ tipo: 'llm', agente: 'maestro', provedor: 'groq', modelo: 'x', trocou: [] })).toBeNull();
    expect(textoDoPasso(resultado('enviar_proposta'))).toBeNull();
    expect(textoDoPasso(chamada('ferramenta_que_nao_existe'))).toBeNull();
  });

  it('o Guardião que barra aparece como alerta; as demais regras como conferência', () => {
    expect(textoDoPasso({ tipo: 'guard', regra: 'G1', motivo: 'x', acao: 'bloqueou' })).toEqual({ texto: 'Barrei algo que não passa nas regras', tom: 'alerta' });
    expect(textoDoPasso({ tipo: 'guard', regra: 'x', motivo: 'x', acao: 'alerta' })?.tom).toBeUndefined();
  });

  it('somarPasso não repete etapa em seguida e guarda só as últimas', () => {
    let p: Passo[] = [];
    p = somarPasso(p, { tipo: 'agent_start', agente: 'maestro' });
    p = somarPasso(p, { tipo: 'agent_start', agente: 'maestro' });
    expect(p).toHaveLength(1);
    for (const f of ['chamar_leitor', 'ler_caixa', 'chamar_estrategista', 'conferir_limite', 'definir_objetivo']) p = somarPasso(p, chamada(f));
    expect(p).toHaveLength(4);
    expect(p[p.length - 1]!.texto).toBe('Guardando o seu objetivo');
    expect(new Set(p.map((x) => x.id)).size).toBe(4);
    expect(somarPasso(p, { tipo: 'text', agente: 'maestro', texto: 'x' })).toBe(p);
  });

  it('nenhum texto usa travessão', () => {
    const todos = ['agent_start:maestro', 'agent_start:leitor', 'agent_start:estrategista', 'agent_start:redator'].map((x) => textoDoPasso({ tipo: 'agent_start', agente: x.split(':')[1]! })!.texto);
    for (const t of todos) expect(t).not.toMatch(/[—–]/);
  });
});
