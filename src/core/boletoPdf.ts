import type { DadosParaPagarDireto } from './pagarDireto';

// PDF de uma página, escrito à mão (sem biblioteca), para o botão "Baixar boleto (exemplo)". Só texto em Latin-1.
// O documento diz em letras grandes que é de exemplo e que não vale como pagamento.

const esc = (s: string): string => s.replace(/[\\()]/g, (c) => `\\${c}`);
const latin1 = (s: string): string => s.replace(/\u00a0/g, ' ').replace(/[^\x00-\xff]/g, '?');

export function textoDoBoleto(d: DadosParaPagarDireto): string[] {
  return [
    'BOLETO DE EXEMPLO (protótipo)',
    'Sem valor para pagamento. Nenhum dinheiro se move.',
    '',
    `Favorecido: ${d.boleto?.favorecido ?? d.credor}`,
    `CNPJ (de exemplo): ${d.boleto?.cnpj ?? ''}`,
    `Valor: ${d.valor}`,
    `Vencimento: ${d.vencimentoBR}`,
    '',
    'Linha digitável (de exemplo):',
    d.boleto?.linhaDigitavel ?? '',
    '',
    'Pagador: Dona Maria (dados fictícios)',
    'Gerado pelo protótipo "Pago quem primeiro". Não é um produto Serasa.',
  ];
}

export function montarBoletoPdf(d: DadosParaPagarDireto): Uint8Array {
  const linhas = textoDoBoleto(d);
  const conteudo = [
    '1 w 40 40 515 762 re S',
    '0.9 0.9 0.9 rg 40 730 515 72 re f 0 g',
    'BT /F1 20 Tf 56 770 Td',
    ...linhas.map((l, i) => `${i === 0 ? '' : i === 1 ? '/F1 11 Tf 0 -26 Td ' : '0 -22 Td '}(${esc(latin1(l))}) Tj`),
    'ET',
  ].join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const posicoes: number[] = [];
  objetos.forEach((o, i) => {
    posicoes.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${posicoes.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return bytes;
}
