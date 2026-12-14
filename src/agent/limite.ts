// Limite simples por IP, em memória. Vale por instância do servidor: basta para a POC e já barra uso abusivo.
// Em produção seria um contador compartilhado (Redis ou o próprio gateway).
export class LimitePorIp {
  private readonly acessos = new Map<string, number[]>();

  constructor(
    private readonly max: number,
    private readonly janelaMs: number,
    private readonly agora: () => number = Date.now,
  ) {}

  tentar(ip: string): { ok: boolean; esperaS: number } {
    const t = this.agora();
    const recentes = (this.acessos.get(ip) ?? []).filter((x) => t - x < this.janelaMs);
    if (recentes.length >= this.max) {
      this.acessos.set(ip, recentes);
      return { ok: false, esperaS: Math.ceil((recentes[0] + this.janelaMs - t) / 1000) };
    }
    recentes.push(t);
    this.acessos.set(ip, recentes);
    if (this.acessos.size > 5000) this.acessos.clear(); // evita crescer sem limite
    return { ok: true, esperaS: 0 };
  }
}
