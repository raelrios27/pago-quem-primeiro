import { describe, expect, it } from 'vitest';
import { EDITAL_UNIAO, linkDoPrazo, prazoDuroUniao, rotuloCurtoDoPrazo, rotuloDoPrazo, tipoDoPrazo } from '../src/core/editais';

// O rótulo só muda o que a dona lê. O plano continua decidido pela data.
describe('rótulo da data crítica', () => {
  const corte = { motivo: 'aviso de corte de energia' };
  const simples = { motivo: 'Termo de Exclusão do Simples' };
  const uniao = prazoDuroUniao();

  it('separa corte, limite de adesão e exclusão do Simples', () => {
    expect(tipoDoPrazo(corte)).toBe('corte');
    expect(tipoDoPrazo(uniao)).toBe('adesao');
    expect(tipoDoPrazo(simples)).toBe('exclusao');
    expect(tipoDoPrazo({ motivo: 'prazo' })).toBe('outro');
    expect(rotuloDoPrazo(corte)).toBe('Sensível a corte');
    expect(rotuloCurtoDoPrazo(corte)).toBe('Corte');
    expect(rotuloDoPrazo(uniao)).toBe('Limite de adesão');
    expect(rotuloDoPrazo({ motivo: 'prazo' })).toBe('Data crítica');
  });

  it('só o limite de adesão da União leva o link do edital, e o endereço é o fixo do código', () => {
    expect(linkDoPrazo(uniao)).toBe(EDITAL_UNIAO.url);
    expect(EDITAL_UNIAO.url.startsWith('https://www.gov.br/pgfn/')).toBe(true);
    expect(linkDoPrazo(corte)).toBeNull();
    expect(linkDoPrazo(simples)).toBeNull();
  });
});
