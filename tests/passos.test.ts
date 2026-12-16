import { describe, expect, it } from 'vitest';
import { ATRASO_DO_PASSO_MS, MAX_PASSOS_COM_ATRASO, passosDoEvento, proximoPasso, somarPasso, textoDoPasso, type Passo } from '../src/agent/passos';
import type { Evento } from '../src/agent/trilha';

const chamada = (ferramenta: string, args: unknown = {}, agente = 'maestro'): Evento => ({ tipo: 'tool_call', agente, ferramenta, args });
const sp = (t: string | undefined) => (t ?? '').replace(/\u00a0/g, ' ');
const resultado = (ferramenta: string, agente = 'maestro', r: unknown = {}): Evento => ({ tipo: 'tool_result', agente, ferramenta, resultado: r, origem: 'codigo', ms: 1 });

describe('etapas da Meza trabalhando: português simples, vindas de eventos reais', () => {
  it('traduz agentes e ferramentas, sem mostrar nome técnico', () => {
    expect(textoDoPasso({ tipo: 'agent_start', agente: 'estrategista' })?.texto).toBe('Escolhendo prazos e entradas');
    expect(textoDoPasso(chamada('ler_caixa'))?.texto).toBe('Calculando o seu caixa livre');
    expect(textoDoPasso(resultado('conferir_limite', 'guardiao'))?.texto).toBe('Conferindo o limite do mês');
    expect(textoDoPasso(chamada('enviar_proposta', { credor: 'Enel' }))?.texto).toBe('Enviando a proposta a Enel (simulado)');
    for (const f of ['chamar_leitor', 'ler_caixa', 'chamar_estrategista', 'conferir_limite', 'dar_baixa_pelo_extrato']) {
      expect(textoDoPasso(chamada(f))?.texto).not.toMatch(/_/);
    }
  });

  it('o texto da etapa vem do dado da ação, não de uma frase fixa', () => {
    expect(textoDoPasso(chamada('enviar_proposta', { credor: 'Enel', oferta: 'R$ 1.200,00 à vista' }))?.texto).toBe('Enviando a proposta a Enel (simulado): R$ 1.200,00 à vista');
    expect(sp(textoDoPasso(resultado('conferir_limite', 'guardiao', { limite: 300000, piorMes: 120000, cabe: true }))?.texto)).toBe('Conferindo o limite: pior mês R$ 1.200,00 de R$ 3.000,00');
    expect(passosDoEvento(resultado('conectar_open_finance', 'maestro', { contas: 3, dividas: 2, caixaLivre: 375000, limite: 300000 })).map((x) => sp(x.texto))).toEqual([
      'Encontrando 2 dívidas nas suas contas',
      'Calculando o caixa livre (R$ 3.750,00) e o limite do mês (R$ 3.000,00)',
    ]);
    expect(textoDoPasso(resultado('separar_por_parceiro', 'maestro', { negocioPelaSerasa: ['a', 'b'], vocePagaDireto: ['c'] }))?.texto).toBe('Separando: 2 negociam pela Serasa, 1 você paga direto');
    expect(textoDoPasso(resultado('buscar_respostas', 'maestro', { credor: 'Enel', decisao: 'aceita' }))?.texto).toBe('Enel respondeu: aceitou');
    expect(textoDoPasso(resultado('cancelar_proposta', 'maestro', { credor: 'Banco' }))?.texto).toBe('Avisando Banco do cancelamento (simulado)');
    expect(sp(textoDoPasso(resultado('liberar_limite', 'maestro', { liberado: 120000 }))?.texto)).toBe('Liberando R$ 1.200,00 do limite do mês');
    expect(textoDoPasso(chamada('botao_objetivo', { objetivo: 'menos_credores' }, 'dono'))?.texto).toMatch(/^Montando o plano para "/);
  });

  it('o clique do botão vira uma etapa em português; texto do modelo, chamada ao provedor e fim do turno não', () => {
    expect(textoDoPasso(chamada('botao_aprovar', {}, 'dono'))?.texto).toBe('Preparando o envio das propostas');
    expect(textoDoPasso(chamada('botao_que_nao_existe', {}, 'dono'))).toBeNull();
    expect(textoDoPasso({ tipo: 'text', agente: 'maestro', texto: 'oi' })).toBeNull();
    expect(textoDoPasso({ tipo: 'llm', agente: 'maestro', provedor: 'groq', modelo: 'x', trocou: [] })).toBeNull();
    expect(textoDoPasso(resultado('enviar_proposta'))).toBeNull();
    expect(textoDoPasso(chamada('ferramenta_que_nao_existe'))).toBeNull();
  });

  it('o Guardião que barra aparece como alerta; as demais regras como conferência', () => {
    expect(textoDoPasso({ tipo: 'guard', regra: 'G1', motivo: 'x', acao: 'bloqueou' })).toEqual({ texto: 'Barrei algo que não passa nas regras', tom: 'alerta' });
    expect(textoDoPasso({ tipo: 'guard', regra: 'x', motivo: 'x', acao: 'alerta' })?.tom).toBeUndefined();
  });

  it('somarPasso não repete etapa que já apareceu e guarda só as últimas', () => {
    let p: Passo[] = [];
    p = somarPasso(p, { tipo: 'agent_start', agente: 'maestro' });
    p = somarPasso(p, { tipo: 'agent_start', agente: 'maestro' });
    expect(p).toHaveLength(1);
    for (const f of ['chamar_leitor', 'ler_caixa', 'chamar_estrategista', 'conferir_limite', 'definir_objetivo', 'separar_por_parceiro', 'dar_baixa_pelo_extrato']) p = somarPasso(p, chamada(f));
    expect(p).toHaveLength(6);
    expect(p[p.length - 1]!.texto).toBe('Conferindo o extrato');
    expect(new Set(p.map((x) => x.id)).size).toBe(6);
    // repetida mais adiante (não só em seguida) também não entra de novo
    const q = somarPasso(p, chamada('conferir_limite'));
    expect(q).toBe(p);
    expect(somarPasso(p, { tipo: 'text', agente: 'maestro', texto: 'x' })).toBe(p);
  });

  it('proximoPasso diz se entrou etapa nova, para o ritmo de 2 segundos só esperar quando há o que mostrar', () => {
    const a = proximoPasso([], { tipo: 'agent_start', agente: 'maestro' });
    expect(a.novo).toBe(true);
    expect(proximoPasso(a.passos, { tipo: 'agent_start', agente: 'maestro' }).novo).toBe(false);
    expect(proximoPasso(a.passos, { tipo: 'text', agente: 'maestro', texto: 'x' }).novo).toBe(false);
    expect(ATRASO_DO_PASSO_MS).toBe(2000);
    expect(MAX_PASSOS_COM_ATRASO).toBeGreaterThan(0);
  });

  it('nenhum texto usa travessão', () => {
    const todos = ['agent_start:maestro', 'agent_start:leitor', 'agent_start:estrategista', 'agent_start:redator'].map((x) => textoDoPasso({ tipo: 'agent_start', agente: x.split(':')[1]! })!.texto);
    for (const t of todos) expect(t).not.toMatch(/[—–]/);
  });
});
