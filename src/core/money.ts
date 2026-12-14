// Todo dinheiro do sistema é inteiro em centavos. Nunca float.
export type Cents = number;

export const reais = (valor: number): Cents => Math.round(valor * 100);
export const paraReais = (c: Cents): number => c / 100;

export function formatarBRL(c: Cents): string {
  return (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
