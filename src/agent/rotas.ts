import type { Provedor, Rota } from './compat';

// Qual modelo atende qual agente, e quem assume se ele falhar.
// A cota grátis é por modelo, então espalhar os agentes entre modelos multiplica a capacidade.
// Números da conta em 14/12/2026 (FATO, tela de limites do AI Studio e do Groq):
//   Gemini 3.5 e 3.1 Flash Lite: 15 req/min e 500/dia | Gemini 3.8 Flash: 5 req/min e 20/dia
//   Groq gpt-oss-120b e 20b: 10 req/min, 100/dia e 8 mil tokens/min
// Um turno completo faz cerca de 7 chamadas (INFERÊNCIA, medido com modelo falso).

type Tabela = Record<string, Array<{ provedor: string; modelo: string }>>;

export const TABELA_PADRAO: Tabela = {
  // Chama várias vezes por turno: precisa de cota alta, não do modelo maior.
  maestro: [
    { provedor: 'gemini', modelo: 'gemini-3.5-flash-lite' },
    { provedor: 'groq', modelo: 'openai/gpt-oss-120b' },
  ],
  // Uma chamada por plano. Medido no app publicado: o Flash maior levou 25 s e 77 s por plano e tem 20 pedidos por dia.
  // Como o código monta os valores e o modelo só escolhe prazo e piso de entrada, o Lite rápido vai primeiro e o maior fica de reserva.
  estrategista: [
    { provedor: 'gemini', modelo: 'gemini-3.5-flash-lite' },
    { provedor: 'gemini', modelo: 'gemini-3.8-flash' },
    { provedor: 'groq', modelo: 'openai/gpt-oss-120b' },
  ],
  // Tarefas curtas de leitura e texto, em outro modelo Lite para não dividir a cota do Maestro.
  leitor: [
    { provedor: 'gemini', modelo: 'gemini-3.1-flash-lite' },
    { provedor: 'groq', modelo: 'openai/gpt-oss-20b' },
  ],
  redator: [
    { provedor: 'gemini', modelo: 'gemini-3.1-flash-lite' },
    { provedor: 'groq', modelo: 'openai/gpt-oss-20b' },
  ],
};

// Troca os nomes da tabela pelos provedores configurados. Provedor sem chave sai da cadeia;
// agente que ficar sem nenhuma etapa usa a cadeia padrão do adaptador.
export function construirRotas(provedores: Provedor[], tabela: Tabela = TABELA_PADRAO): Record<string, Rota[]> {
  const porNome = new Map(provedores.map((p) => [p.nome, p]));
  const saida: Record<string, Rota[]> = {};
  for (const [agente, etapas] of Object.entries(tabela)) {
    const rotas = etapas.flatMap((e) => {
      const p = porNome.get(e.provedor);
      return p ? [{ provedor: p, modelo: e.modelo }] : [];
    });
    if (rotas.length > 0) saida[agente] = rotas;
  }
  return saida;
}
