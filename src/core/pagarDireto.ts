import { cnpjSinteticoDe, cnpjValido, formatarCnpj, soDigitos } from './cnpj';
import { formatarBRL } from './money';
import { DATA_DA_SIMULACAO, dataBR } from './retrato';
import type { Divida } from './types';

// Como a dona paga um credor que está fora da Serasa (direto ao credor). Tudo aqui é de EXEMPLO e sai do código, sem rede:
// o boleto e o Pix existem só para mostrar o caminho no protótipo. Nenhum número daqui vale para pagar de verdade.
// Credor com CNPJ tem boleto e Pix (chave CNPJ). Credor "de palavra" (fiado, combinado) não tem boleto: só Pix, pelo celular.

export interface DadosParaPagarDireto {
  dividaId: string;
  credor: string;
  centavos: number;
  valor: string; // "R$ 800,00"
  vencimento: string; // AAAA-MM-DD
  vencimentoBR: string;
  boleto: { favorecido: string; cnpj: string; linhaDigitavel: string } | null;
  pix: { tipoChave: 'CNPJ' | 'Celular'; chave: string; copiaECola: string };
}

const somarDias = (iso: string, dias: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const comZeros = (n: number, tam: number) => String(n).padStart(tam, '0').slice(-tam);

export function dadosParaPagarDireto(div: Divida): DadosParaPagarDireto {
  const formal = div.tipoCredor !== 'informal';
  const cnpj = div.credorDoc && cnpjValido(div.credorDoc) ? soDigitos(div.credorDoc) : cnpjSinteticoDe(div.credorNome);
  const vencimento = div.prazoDuro?.data ?? somarDias(DATA_DA_SIMULACAO, 7);
  const valor = formatarBRL(div.principal);
  // Linha digitável de EXEMPLO: banco 000 (não existe), dígitos de conferência zerados, e o valor no fim. Não é um boleto válido.
  const miolo = soDigitos(cnpj).slice(0, 8);
  const linhaDigitavel = `00090.${miolo.slice(0, 5)} ${miolo.slice(5)}00.000000 00000.000000 0 0000${comZeros(div.principal, 10)}`;
  const celular = `(11) 90000-${soDigitos(cnpj).slice(0, 4)}`;
  const chave = formal ? formatarCnpj(cnpj) : celular;
  return {
    dividaId: div.id,
    credor: div.credorNome,
    centavos: div.principal,
    valor,
    vencimento,
    vencimentoBR: dataBR(vencimento),
    boleto: formal ? { favorecido: div.credorNome, cnpj: formatarCnpj(cnpj), linhaDigitavel } : null,
    pix: { tipoChave: formal ? 'CNPJ' : 'Celular', chave, copiaECola: `PIX-EXEMPLO-${soDigitos(chave)}-${div.principal}` },
  };
}
