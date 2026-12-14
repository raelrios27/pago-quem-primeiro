import type { ChamadaDeFerramenta, ClienteLLM, PedidoLLM, RespostaLLM } from './llm';

// Modelo falso: roteiro programável, sem rede. Serve aos testes e ao desenvolvimento local.
// Não finge inteligência: devolve o que o roteiro mandar para cada pedido.

type Parcial = Partial<RespostaLLM> | string;
export type Roteiro = (pedido: PedidoLLM, n: number) => Parcial;

let seq = 0;
export const chamar = (nome: string, args: Record<string, unknown> = {}): ChamadaDeFerramenta => ({
  id: `chamada-${++seq}`,
  nome,
  args,
});

export class LLMFalso implements ClienteLLM {
  readonly pedidos: PedidoLLM[] = [];
  constructor(private readonly roteiro: Roteiro) {}

  async gerar(pedido: PedidoLLM): Promise<RespostaLLM> {
    const n = this.pedidos.push(structuredClone(pedido)) - 1;
    const r = this.roteiro(pedido, n);
    const base: Partial<RespostaLLM> = typeof r === 'string' ? { texto: r } : r;
    return { texto: base.texto ?? '', chamadas: base.chamadas ?? [], uso: base.uso ?? { entrada: 100, saida: 50 }, provedor: base.provedor, modelo: base.modelo, falhas: base.falhas };
  }

  quantos(agente: string): number {
    return this.pedidos.filter((p) => p.agente === agente).length;
  }
}
