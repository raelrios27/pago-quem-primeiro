import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import { REGISTRO, type Deps } from '../src/agent/ferramentas';
import { planejar } from '../src/agent/estrategista';
import type { CtxAgente } from '../src/agent/loop';
import { Trilha } from '../src/agent/trilha';
import { CATEGORIAS, CategoriaIdSchema, avisoCobertura, categoria, dividaDaCobertura, dividasDaCategoria, lacunas, naoPerguntadas } from '../src/core/cobertura';
import { EDITAL_UNIAO, linkDoPrazo, prazoDuroUniao, regrasEditais, rotuloCurtoDoPrazo, rotuloDoPrazo, tipoDoPrazo } from '../src/core/editais';
import { Proveniencia } from '../src/core/guardian';
import { reais } from '../src/core/money';
import { ordenar } from '../src/core/order';
import { DividaSchema } from '../src/core/types';
import { extratoDonaMaria } from '../src/fixtures/extrato';
import { donaMaria } from '../src/fixtures/personas';

const deps: Deps = {
  fetch: async () => {
    throw new Error('sem rede nos testes');
  },
  extrato: () => extratoDonaMaria,
};
const llm = () => new LLMFalso(() => '');
const caso = (): EstadoCaso =>
  EstadoCasoSchema.parse({ dividas: donaMaria.dividas.map((d) => DividaSchema.parse(d)), caixa: donaMaria.caixa });
const rodar = (estado: EstadoCaso, acao: unknown) => executarAcao({ estado, acao }, { llm: llm(), deps });

describe('regras_editais (texto público, com fonte)', () => {
  it('traz o prazo do Edital PGDAU 6/2026 prorrogado pelo 10/2026, até 19h de 29/01/2027', () => {
    const p = prazoDuroUniao();
    expect(p.data).toBe('2027-01-29');
    expect(p.motivo).toContain('PGDAU 6/2026');
    expect(p.motivo).toContain('10/2026');
    expect(p.motivo).toContain('19h');
    expect(EDITAL_UNIAO.fonte).toMatch(/PGFN/);
  });

  it('a ferramenta devolve o prazo e a fonte, e vem do código', async () => {
    const r = await REGISTRO.regras_editais.executar({ tema: 'divida_uniao' }, deps);
    expect(r.origem).toBe('codigo');
    expect(r.dados).toMatchObject({ tema: 'divida_uniao', prazo: { data: '2027-01-29' } });
    expect(regrasEditais('divida_uniao').resumo).toContain('e-CAC');
  });
});

describe('Cobertura: as 7 categorias são dados', () => {
  it('são 7, com id único, pergunta e onde conferir', () => {
    expect(CATEGORIAS).toHaveLength(7);
    expect(new Set(CATEGORIAS.map((c) => c.id)).size).toBe(7);
    for (const c of CATEGORIAS) {
      expect(c.pergunta.length).toBeGreaterThan(10);
      expect(c.ondeConferir.length).toBeGreaterThan(3);
      expect(CategoriaIdSchema.safeParse(c.id).success).toBe(true);
    }
    expect(CATEGORIAS.map((c) => c.id)).toContain('impostos');
  });

  it('"tenho" cria uma dívida válida, dita pelo dono, com o tipo da categoria', () => {
    const d = dividaDaCobertura('fornecedores', 1, { credorNome: 'Atacadista Silva', valorReais: 1500, taxaMesPct: 2 });
    expect(DividaSchema.safeParse(d).success).toBe(true);
    expect(d).toMatchObject({ id: 'cob-fornecedores-1', tipoCredor: 'fornecedor', selo: 'dita_pelo_dono', principal: reais(1500), taxaMes: 0.02, prazoDuro: null });
    const informal = dividaDaCobertura('informal', 2, { credorNome: 'Dona Celia', valorReais: 300 });
    expect(informal.taxaMes).toBeNull();
    expect(informal.tipoCredor).toBe('informal');
  });

  it('imposto com a União ganha o prazo duro do edital; imposto estadual ou municipal não ganha', () => {
    const uniao = dividaDaCobertura('impostos', 1, { credorNome: 'PGFN', valorReais: 5000 });
    expect(uniao.tipoCredor).toBe('uniao');
    expect(uniao.prazoDuro).toEqual(prazoDuroUniao());
    const municipal = dividaDaCobertura('impostos', 2, { credorNome: 'Prefeitura (ISS)', valorReais: 900, uniao: false });
    expect(municipal.tipoCredor).toBe('outro');
    expect(municipal.prazoDuro).toBeNull();
  });
});

describe('Cobertura: lacunas e aviso de plano sobre dados incompletos', () => {
  it('só o "não sei" vira lacuna; imposto sem verificação diz que a dívida com o governo não foi verificada', () => {
    const l = lacunas({ impostos: 'nao_sei', informal: 'nao_sei', exterior: 'nao_tenho', fornecedores: 'tenho' });
    expect(l.map((x) => x.categoria).sort()).toEqual(['impostos', 'informal']);
    expect(l.find((x) => x.categoria === 'impostos')!.aviso).toBe('dívida com o governo: não verificada');
    expect(l.find((x) => x.categoria === 'impostos')!.ondeConferir).toContain('Regularize');
  });

  it('sem nenhuma resposta, o plano é marcado como incompleto', () => {
    const a = avisoCobertura({});
    expect(a.incompleto).toBe(true);
    expect(a.naoPerguntadas).toBe(7);
    expect(a.texto).toContain('dados incompletos');
  });

  it('com as 7 respondidas e nenhum "não sei", não há aviso', () => {
    const tudo = Object.fromEntries(CATEGORIAS.map((c) => [c.id, c.id === 'informal' ? 'tenho' : 'nao_tenho'])) as Record<string, 'tenho' | 'nao_tenho'>;
    const a = avisoCobertura(tudo);
    expect(a.incompleto).toBe(false);
    expect(a.texto).toBe('');
    expect(naoPerguntadas(tudo)).toHaveLength(0);
  });

  it('com um "não sei", o aviso nomeia a categoria', () => {
    const a = avisoCobertura({ ...Object.fromEntries(CATEGORIAS.map((c) => [c.id, 'nao_tenho'])), impostos: 'nao_sei' });
    expect(a.incompleto).toBe(true);
    expect(a.texto).toContain('dívida com o governo: não verificada');
  });
});

describe('Cobertura: ação do servidor', () => {
  it('"tenho" em impostos lança a dívida com a União, com prazo duro, e descarta o plano antigo', async () => {
    const estado = caso();
    const ctx: CtxAgente = { llm: llm(), deps, trilha: new Trilha(), prov: new Proveniencia() };
    estado.plano = (await planejar(ctx, estado, { usarModelo: false })).visivel;
    const r = await rodar(estado, { tipo: 'cobertura', categoria: 'impostos', resposta: 'tenho', credorNome: 'PGFN', valorReais: 2500 });
    const nova = r.estado.dividas.find((d) => d.id === 'cob-impostos-1')!;
    expect(nova).toMatchObject({ tipoCredor: 'uniao', selo: 'dita_pelo_dono', principal: reais(2500) });
    expect(nova.prazoDuro?.data).toBe('2027-01-29');
    expect(r.estado.cobertura.impostos).toBe('tenho');
    expect(r.estado.plano).toBeNull();
    expect(r.resposta).toContain('plano anterior caiu');
    expect(r.resposta).toContain('PGDAU');
  });

  it('a dívida com a União entra na camada do prazo duro, depois da Enel (data mais próxima) e antes das outras', async () => {
    const r = await rodar(caso(), { tipo: 'cobertura', categoria: 'impostos', resposta: 'tenho', credorNome: 'PGFN', valorReais: 2500 });
    const ordem = ordenar(r.estado.dividas, 'prazo_primeiro').map((d) => d.id);
    expect(ordem.slice(0, 2)).toEqual(['enel', 'cob-impostos-1']);
  });

  it('o plano de código considera a dívida nova e não passa do limite', async () => {
    const r = await rodar(caso(), { tipo: 'cobertura', categoria: 'impostos', resposta: 'tenho', credorNome: 'PGFN', valorReais: 2500 });
    const ctx: CtxAgente = { llm: llm(), deps, trilha: new Trilha(), prov: new Proveniencia() };
    const pr = await planejar(ctx, r.estado, { usarModelo: false });
    const cen = pr.visivel.cenarios.find((c) => c.id === 'prazo_primeiro')!;
    const nomes = [...cen.entram.map((o) => o.credor), ...cen.esperam];
    expect(nomes).toContain('PGFN');
    expect(pr.visivel.cenarios.every((c) => c.entram.every((o) => o.entrada + o.parcelas * o.valorParcela > 0))).toBe(true);
  });

  it('"não sei" marca a lacuna sem criar dívida, e o texto aponta onde conferir', async () => {
    const r = await rodar(caso(), { tipo: 'cobertura', categoria: 'impostos', resposta: 'nao_sei' });
    expect(r.estado.cobertura.impostos).toBe('nao_sei');
    expect(r.estado.dividas).toHaveLength(3);
    expect(r.resposta).toContain('Dívida com o governo: vale conferir');
    expect(r.resposta).toContain('Regularize');
  });

  it('"tenho" sem credor ou sem valor é recusado, e o estado não muda', async () => {
    const estado = caso();
    await expect(rodar(estado, { tipo: 'cobertura', categoria: 'informal', resposta: 'tenho' })).rejects.toBeInstanceOf(AcaoRecusada);
    expect(estado.dividas).toHaveLength(3);
    expect(estado.cobertura).toEqual({});
  });

  it('não deixa trocar para "não tenho" quando já há dívida lançada na categoria', async () => {
    const a = await rodar(caso(), { tipo: 'cobertura', categoria: 'fornecedores', resposta: 'tenho', credorNome: 'Atacadista', valorReais: 700 });
    expect(dividasDaCategoria(a.estado.dividas, 'fornecedores')).toHaveLength(1);
    await expect(rodar(a.estado, { tipo: 'cobertura', categoria: 'fornecedores', resposta: 'nao_tenho' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('dois "tenho" na mesma categoria geram ids diferentes', async () => {
    const a = await rodar(caso(), { tipo: 'cobertura', categoria: 'fornecedores', resposta: 'tenho', credorNome: 'Atacadista', valorReais: 700 });
    const b = await rodar(a.estado, { tipo: 'cobertura', categoria: 'fornecedores', resposta: 'tenho', credorNome: 'Gráfica', valorReais: 400 });
    expect(b.estado.dividas.map((d) => d.id)).toContain('cob-fornecedores-1');
    expect(b.estado.dividas.map((d) => d.id)).toContain('cob-fornecedores-2');
  });

  it('com negociação aberta, não muda as dívidas', async () => {
    const estado = caso();
    estado.negociacao = { cenario: 'prazo_primeiro', propostas: [], diretos: [] };
    await expect(rodar(estado, { tipo: 'cobertura', categoria: 'informal', resposta: 'nao_sei' })).rejects.toBeInstanceOf(AcaoRecusada);
  });

  it('valor negativo ou categoria inventada é barrado pelo esquema', async () => {
    await expect(rodar(caso(), { tipo: 'cobertura', categoria: 'impostos', resposta: 'tenho', credorNome: 'X', valorReais: -5 })).rejects.toThrow();
    await expect(rodar(caso(), { tipo: 'cobertura', categoria: 'outra', resposta: 'tenho' })).rejects.toThrow();
    expect(categoria('impostos').tipoCredor).toBe('uniao');
  });
});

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
