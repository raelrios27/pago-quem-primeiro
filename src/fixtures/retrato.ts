import { cnpjSinteticoDe, formatarCnpj } from '../core/cnpj';
import { reais } from '../core/money';
import type { Conta } from '../core/retrato';
import { DividaSchema, type Divida } from '../core/types';
import { donaMaria } from './personas';

// O que a conexão bancária SIMULADA devolve para a Dona Maria. Tudo sintético.
// Contas: o saldo não é o que sobra para pagar dívida (isso é o caixa livre).
export const CONTAS_DONA_MARIA: Conta[] = [
  { id: 'cc', instituicao: 'Banco', tipo: 'conta corrente PJ', saldo: reais(3450) },
  { id: 'coop', instituicao: 'Cooperativa', tipo: 'conta PJ', saldo: reais(1200) },
  { id: 'cart', instituicao: 'Carteira digital', tipo: 'carteira', saldo: reais(650) },
];

// Dívidas que fontes REGISTRADAS mostram: o boleto vencido da Enel e o cheque especial do banco.
// O fiado do Sr. João não aparece em nenhuma fonte: a Dona Maria declara ("Falta alguma dívida?" no Retrato).
export function dividasDoRetrato(): Divida[] {
  const enel = donaMaria.dividas.find((d) => d.id === 'enel')!;
  const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
  const doc = (nome: string) => formatarCnpj(cnpjSinteticoDe(nome));
  return [
    DividaSchema.parse({ ...enel, credorId: enel.id, vencimento: '2026-11-20', credorDoc: doc(enel.credorNome), fonte: 'boleto', origemDetalhe: 'Boleto registrado no seu banco (DDA), puxado pelo Open Finance simulado' }),
    DividaSchema.parse({ ...banco, credorId: banco.id, vencimento: '2026-12-05', credorDoc: doc(banco.credorNome), fonte: 'open_finance', origemDetalhe: 'Cheque especial da sua conta, puxado pelo Open Finance simulado' }),
  ];
}

export const CAIXA_DO_RETRATO = donaMaria.caixa;
