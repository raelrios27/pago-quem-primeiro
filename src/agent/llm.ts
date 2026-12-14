// Interface de modelo, independente de provedor. O agente só conhece isto.
// Adaptadores: falso (testes) e o compatível com a API de chat da OpenAI (Gemini, Groq, OpenRouter...).
// Trocar de provedor é trocar uma linha de configuração.

export type Papel = 'principal' | 'rapido';

export interface Ferramenta {
  nome: string;
  descricao: string;
  parametros: Record<string, unknown>; // JSON Schema
}

export interface ChamadaDeFerramenta {
  id: string;
  nome: string;
  args: Record<string, unknown>;
  extra?: unknown; // campo opaco do provedor (ex.: assinatura de raciocínio do Gemini), devolvido como veio
}

export type Mensagem =
  | { papel: 'usuario'; conteudo: string }
  | { papel: 'assistente'; conteudo: string; chamadas?: ChamadaDeFerramenta[] }
  | { papel: 'ferramenta'; chamadaId: string; nome: string; conteudo: string };

export interface PedidoLLM {
  agente: string; // quem está pedindo (maestro, leitor...), para trilha e testes
  papel: Papel; // principal = modelo maior; rapido = modelo menor
  sistema: string;
  mensagens: Mensagem[];
  ferramentas?: Ferramenta[];
  json?: boolean; // o adaptador pede saída em JSON quando o provedor permite junto com ferramentas
}

export interface UsoLLM {
  entrada: number;
  saida: number;
}

export interface FalhaDeProvedor {
  provedor: string;
  modelo: string;
  motivo: string;
}

export interface RespostaLLM {
  texto: string;
  chamadas: ChamadaDeFerramenta[];
  uso: UsoLLM;
  provedor?: string; // quem respondeu (só adaptadores reais preenchem)
  modelo?: string;
  falhas?: FalhaDeProvedor[]; // provedores que falharam antes deste responder
}

export interface ClienteLLM {
  gerar(pedido: PedidoLLM): Promise<RespostaLLM>;
}

// Tolera cerca de código (```json) e texto em volta, que alguns modelos acrescentam.
export function extrairJson(texto: string): unknown {
  const t = texto.trim();
  try {
    return JSON.parse(t);
  } catch {
    /* tenta as outras formas */
  }
  const cerca = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (cerca) {
    try {
      return JSON.parse(cerca[1].trim());
    } catch {
      /* segue */
    }
  }
  const i = t.indexOf('{');
  const j = t.lastIndexOf('}');
  if (i >= 0 && j > i) {
    try {
      return JSON.parse(t.slice(i, j + 1));
    } catch {
      /* segue */
    }
  }
  throw new Error('a resposta não contém JSON válido');
}
