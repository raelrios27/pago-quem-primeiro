import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { planejar } from '../src/agent/estrategista';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { CtxAgente } from '../src/agent/loop';
import type { PedidoLLM } from '../src/agent/llm';
import { Trilha } from '../src/agent/trilha';
import { Proveniencia } from '../src/core/guardian';
import { parcelaPrice } from '../src/core/interest';
import { reais } from '../src/core/money';
import { caixaDaOnda, conferirOferta, decidirCredor } from '../src/core/negociacao';
import { DividaSchema } from '../src/core/types';
import { donaMaria } from '../src/fixtures/personas';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const semRede: Deps['fetch'] = async () => {
  throw new Error('sem rede nos testes');
};
const deps: Deps = { fetch: semRede, extrato: () => extratoDonaMaria };
const texto = (p: PedidoLLM) => (p.mensagens[0] as { conteudo: string }).conteudo;

// Redator de mentira: escreve uma carta por dívida com os números que recebeu.
function redatorBom(p: PedidoLLM): string {
  const ent = JSON.parse(texto(p)) as { dividaId: string; credor: string; decisao: string; oferta: { entradaReais: number; parcelas: number }; contra?: { entradaReais: number; parcelas: number } }[];
  return JSON.stringify({
    cartas: ent.map((e) => ({
      dividaId: e.dividaId,
      proposta: `Olá, ${e.credor}. Proponho entrada de R$ ${e.oferta.entradaReais} e ${e.oferta.parcelas} parcelas.`,
      respostaDoCredor: e.decisao === 'contrapoe' ? `Fazemos entrada de R$ ${e.contra!.entradaReais} e ${e.contra!.parcelas} parcelas.` : e.decisao === 'aceita' ? 'Aceito.' : 'Não conseguimos.',
    })),
  });
}

// Caso da Dona Maria, com o plano montado só por código (sem modelo).
async function casoComPlano(ajuste?: (e: EstadoCaso) => void): Promise<EstadoCaso> {
  const estado = EstadoCasoSchema.parse({
    dividas: donaMaria.dividas.map((d) => DividaSchema.parse({ ...d, credorId: d.id })),
    caixa: donaMaria.caixa,
  });
  const ctx: CtxAgente = { llm: new LLMFalso(() => ''), deps, trilha: new Trilha(), prov: new Proveniencia() };
  estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
  ajuste?.(estado);
  return estado;
}

const rodar = (estado: EstadoCaso, acao: unknown, llm = new LLMFalso(redatorBom)) => executarAcao({ estado, acao }, { llm, deps });

describe('credor simulado e conferência de oferta', () => {
  const banco = donaMaria.dividas.find((d) => d.id === 'banco')!;
  it('banco aceita 4 parcelas com 45% de entrada e contrapõe 6 parcelas com juros (nunca mais barato que a oferta do dono)', () => {
    const ok = { entrada: reais(1800), parcelas: 4, valorParcela: parcelaPrice(reais(2200), 0.14, 4) };
    expect(decidirCredor(banco, ok, 0.14)).toEqual({ tipo: 'aceita' });
    const seis = { entrada: reais(1800), parcelas: 6, valorParcela: parcelaPrice(reais(2200), 0.14, 6) };
    const d = decidirCredor(banco, seis, 0.14);
    expect(d.tipo).toBe('contrapoe');
    if (d.tipo === 'contrapoe') {
      expect(d.contra).toMatchObject({ entrada: reais(1800), parcelas: 4 });
      expect(d.contra.valorParcela).toBe(75505);
    }
  });
  it('oferta com desconto presumido, entrada acima da dívida ou à vista incompleto é barrada', () => {
    expect(conferirOferta(banco, { entrada: reais(1000), parcelas: 2, valorParcela: reais(500) })).toMatch(/desconto/);
    expect(conferirOferta(banco, { entrada: reais(5000), parcelas: 0, valorParcela: 0 })).toMatch(/entrada/);
    expect(conferirOferta(banco, { entrada: reais(3000), parcelas: 0, valorParcela: 0 })).toMatch(/à vista/);
    expect(conferirOferta(banco, { entrada: reais(1800), parcelas: 4, valorParcela: 75505 })).toBeNull();
  });
  it('credor recusa oferta muito abaixo do mínimo, em código', () => {
    const joao = donaMaria.dividas.find((d) => d.id === 'joao')!;
    expect(decidirCredor(joao, { entrada: reais(100), parcelas: 0, valorParcela: 0 }, 0).tipo).toBe('recusa');
  });
  it('parcelas de acordos antigos entram como parcelas em curso, e só enquanto durarem', () => {
    const ac = [{ onda: 1, parcelas: 4, valorParcela: 75505 }];
    expect(caixaDaOnda(donaMaria.caixa, ac, 1).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso);
    expect(caixaDaOnda(donaMaria.caixa, ac, 2).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso + 75505);
    expect(caixaDaOnda(donaMaria.caixa, ac, 5).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso + 75505);
    expect(caixaDaOnda(donaMaria.caixa, ac, 6).parcelasEmCurso).toBe(donaMaria.caixa.parcelasEmCurso);
  });
});

describe('fluxo de ações (aprovar, contraproposta, próxima onda)', () => {
  it('aprovar o recomendado: Enel e banco aceitam, o Sr. João não recebe proposta (espera), textos do Redator passam', async () => {
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const neg = r.estado.negociacao!;
    expect(neg.propostas.map((p) => [p.credor, p.estado])).toEqual([['Enel', 'aceita'], ['Banco', 'aceita']]);
    expect(neg.propostas[0].mensagem).toContain('Olá, Enel');
    expect(r.eventos.some((x) => x.tipo === 'agent_start' && x.agente === 'redator')).toBe(true);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'conferir_limite')).toBe(true);
    expect(r.eventos.filter((x) => x.tipo === 'tool_result' && x.ferramenta === 'enviar_proposta' && x.origem === 'simulada')).toHaveLength(2);
    expect(r.resposta).toContain('nada saiu de verdade');
  });

  it('contraproposta do banco: o dono aceita, cabe no limite, fecha a onda e o plano do mês seguinte já desconta a parcela', async () => {
    const e = await casoComPlano((x) => {
      const banco = x.plano!.cenarios[0].entram.find((o) => o.credor === 'Banco')!;
      banco.parcelas = 6;
      banco.valorParcela = parcelaPrice(reais(2200), 0.14, 6);
    });
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const banco = r1.estado.negociacao!.propostas.find((p) => p.credor === 'Banco')!;
    expect(banco.estado).toBe('contraproposta');
    expect(banco.resposta.contra).toMatchObject({ entrada: reais(1800), parcelas: 4, valorParcela: 75505 });
    expect(banco.resposta.texto).toContain('R$ 1800');

    // fechar com contraproposta pendente não pode
    await expect(rodar(r1.estado, { tipo: 'proxima_onda' })).rejects.toBeInstanceOf(AcaoRecusada);

    const r2 = await rodar(r1.estado, { tipo: 'contraproposta', dividaId: banco.dividaId, decisao: 'aceitar' });
    expect(r2.estado.negociacao!.propostas.find((p) => p.credor === 'Banco')).toMatchObject({ estado: 'aceita', oferta: { parcelas: 4, valorParcela: 75505 } });

    const r3 = await rodar(r2.estado, { tipo: 'proxima_onda' });
    expect(r3.estado.onda).toBe(2);
    expect(r3.estado.acordos.map((a) => a.credor)).toEqual(['Enel', 'Banco']);
    expect(r3.estado.dividas.map((d) => d.id)).toEqual(['joao']);
    expect(r3.estado.negociacao).toBeNull();
    // mês 2: caixa livre = 9.000 - 4.500 - (750 + 755,05) = 2.994,95; limite = 80% = 2.395,96
    expect(r3.plano!.caixaLivre).toBe(reais(9000) - reais(4500) - reais(750) - 75505);
    expect(r3.plano!.limite).toBe(239596);
    expect(r3.plano!.cenarios.find((c) => c.id === r3.plano!.recomendado)!.entram.map((o) => o.credor)).toEqual(['Mercadinho do Sr. João']);
    expect(r3.eventos.some((x) => x.tipo === 'agent_start' && x.agente === 'estrategista')).toBe(false); // ondas seguintes não chamam o modelo
  });

  it('recusar a contraproposta deixa a dívida em aberto para a próxima onda', async () => {
    const e = await casoComPlano((x) => {
      const banco = x.plano!.cenarios[0].entram.find((o) => o.credor === 'Banco')!;
      banco.parcelas = 6;
      banco.valorParcela = parcelaPrice(reais(2200), 0.14, 6);
    });
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const r2 = await rodar(r1.estado, { tipo: 'contraproposta', dividaId: 'banco', decisao: 'recusar' });
    const r3 = await rodar(r2.estado, { tipo: 'proxima_onda' });
    expect(r3.estado.dividas.map((d) => d.id).sort()).toEqual(['banco', 'joao']);
    expect(r3.estado.acordos.map((a) => a.credor)).toEqual(['Enel']);
  });

  it('G1: plano adulterado que estoura o limite é barrado e nada é enviado', async () => {
    const e = await casoComPlano((x) => {
      x.plano!.cenarios[0].entram[1].entrada += reais(500); // banco com 500 a mais de entrada: 3.500 no mês 0
    });
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).rejects.toThrow(/passa do limite/);
  });

  it('oferta adulterada com desconto é barrada', async () => {
    const e = await casoComPlano((x) => {
      x.plano!.cenarios[0].entram[1].valorParcela = 100; // total abaixo da dívida
    });
    const llm = new LLMFalso(redatorBom);
    await expect(rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm)).rejects.toBeInstanceOf(AcaoRecusada);
    expect(llm.pedidos).toHaveLength(0); // nem chegou ao modelo
  });

  it('regras de estado: sem plano não aprova; com negociação aberta não aprova de novo; ação desconhecida é rejeitada', async () => {
    const semPlano = await casoComPlano((x) => {
      x.plano = null;
    });
    await expect(rodar(semPlano, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).rejects.toBeInstanceOf(AcaoRecusada);
    const e = await casoComPlano();
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    await expect(rodar(r.estado, { tipo: 'aprovar', cenario: 'menor_custo' })).rejects.toBeInstanceOf(AcaoRecusada);
    await expect(rodar(e, { tipo: 'apagar_tudo' })).rejects.toThrow();
  });

  it('voltar ao plano cancela a negociação sem mexer em dívidas nem acordos', async () => {
    const e = await casoComPlano();
    const r1 = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' });
    const r2 = await rodar(r1.estado, { tipo: 'voltar_ao_plano' });
    expect(r2.estado.negociacao).toBeNull();
    expect(r2.estado.dividas).toHaveLength(3);
    expect(r2.estado.acordos).toHaveLength(0);
    expect(r2.estado.plano).not.toBeNull();
  });

  it('Guardião no Redator: número inventado é barrado e entra o texto fixo com os números do código', async () => {
    const e = await casoComPlano();
    const llm = new LLMFalso((p) => {
      const ent = JSON.parse(texto(p)) as { dividaId: string }[];
      return JSON.stringify({ cartas: ent.map((x) => ({ dividaId: x.dividaId, proposta: 'Pago R$ 9.999,00 hoje.', respostaDoCredor: 'Aceito.' })) });
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    const p = r.estado.negociacao!.propostas[0];
    expect(p.mensagem).not.toContain('9.999');
    expect(p.mensagem).toMatch(/R\$\s1\.200,00/);
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'G3/G4' && x.acao === 'bloqueou')).toBe(true);
  });

  it('modelo fora do ar: o Redator cai no texto fixo e o fluxo continua', async () => {
    const e = await casoComPlano();
    const llm = new LLMFalso(() => {
      throw new Error('429');
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    expect(r.estado.negociacao!.propostas).toHaveLength(2);
    expect(r.estado.negociacao!.propostas[0].mensagem).toContain('Gostaria de regularizar');
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'redator')).toBe(true);
  });

  it('o credor escreve no idioma da dívida (texto fixo em inglês)', async () => {
    const e = await casoComPlano((x) => {
      x.dividas.find((d) => d.id === 'enel')!.idiomaCredor = 'en';
    });
    const llm = new LLMFalso(() => {
      throw new Error('429');
    });
    const r = await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' }, llm);
    expect(r.estado.negociacao!.propostas[0].mensagem).toContain('I would like to settle');
    expect(r.estado.negociacao!.propostas[0].oferta.oferta).toContain('paid in full');
  });
});
