// CNPJ da demonstração. Todos os CNPJs daqui são SINTÉTICOS: gerados pelo código a partir do nome do credor,
// com dígitos verificadores válidos, para a demo não depender de rede nem expor empresa real.
// A consulta à BrasilAPI NÃO está ligada (ver docs/INFERENCIAS.md): a consulta aqui é simulada e diz isso.

export const soDigitos = (s: string): string => s.replace(/\D/g, '');

function digitoVerificador(base: number[]): number {
  const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const soma = base.reduce((s, n, i) => s + n * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function cnpjValido(c: string): boolean {
  const d = soDigitos(c);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const n = d.split('').map(Number);
  const d1 = digitoVerificador(n.slice(0, 12));
  const d2 = digitoVerificador([...n.slice(0, 12), d1]);
  return n[12] === d1 && n[13] === d2;
}

// Hash simples e estável (FNV-1a de 32 bits). Não é criptografia: só dá um CNPJ de exemplo repetível.
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function cnpjSinteticoDe(nome: string): string {
  const base = (String(hash(nome.trim().toLowerCase())).padStart(8, '0').slice(-8) + '0001').split('').map(Number);
  const d1 = digitoVerificador(base);
  const d2 = digitoVerificador([...base, d1]);
  return [...base, d1, d2].join('');
}

export function formatarCnpj(c: string): string {
  const d = soDigitos(c);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : c;
}

// Cadastro simulado: devolve o que uma consulta de CNPJ devolveria, marcado como simulado.
export function consultarCnpjSimulado(cnpj: string, razaoSocial: string): { cnpj: string; razaoSocial: string; situacao: 'ATIVA'; fonte: string } {
  return { cnpj: formatarCnpj(cnpj), razaoSocial, situacao: 'ATIVA', fonte: 'cadastro simulado (CNPJ de exemplo; BrasilAPI não ligada)' };
}

// G12: o favorecido do pagamento tem de ser o CNPJ do credor de origem da dívida.
export function conferirFavorecido(cnpjDoInstrumento: string, cnpjOriginal: string): { ok: true } | { ok: false; motivo: string } {
  if (!cnpjValido(cnpjDoInstrumento)) return { ok: false, motivo: 'o CNPJ do favorecido não é válido' };
  if (soDigitos(cnpjDoInstrumento) !== soDigitos(cnpjOriginal)) {
    return { ok: false, motivo: `o favorecido (${formatarCnpj(cnpjDoInstrumento)}) não é o credor de origem (${formatarCnpj(cnpjOriginal)})` };
  }
  return { ok: true };
}
