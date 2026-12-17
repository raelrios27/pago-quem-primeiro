import { describe, expect, it } from 'vitest';
import { executarAcao } from '../src/agent/acoes';
import type { Deps } from '../src/agent/ferramentas';
import { consultarCnpjBrasilApi, nomeDoCredorPelaRazaoSocial, tipoCredorPelaAtividade } from '../src/agent/receita';
import { SEM_MODELO } from '../src/agent/runtime';
import { cnpjSinteticoDe } from '../src/core/cnpj';
import { extratoDonaMaria } from '../src/fixtures/extrato';

// CNPJ com dígitos verificadores válidos (o do exemplo de documentação da própria especificação, 00.000.000/0001-91 é válido).
const CNPJ = '00000000000191';
const resposta = (corpo: unknown, status = 200) => async () => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const dep = (f: typeof fetch): Pick<Deps, 'fetch'> => ({ fetch: f });

const EMPRESA = {
  cnpj: CNPJ,
  razao_social: 'EMPRESA DE EXEMPLO S.A.',
  nome_fantasia: 'EXEMPLO',
  descricao_situacao_cadastral: 'ATIVA',
  cnae_fiscal: 4711302,
  cnae_fiscal_descricao: 'Atividades de exemplo',
  municipio: 'BRASILIA',
  uf: 'DF',
  natureza_juridica: 'Sociedade Anônima Aberta',
  codigo_natureza_juridica: 2046,
  opcao_pelo_mei: false,
  qsa: [{ nome_socio: 'NOME DE PESSOA', cnpj_cpf_do_socio: '***123456**' }],
};

describe('consulta de CNPJ na BrasilAPI', () => {
  it('lê só razão social, situação, atividade e cidade; o quadro de sócios nunca sai', async () => {
    let url = '';
    const r = await consultarCnpjBrasilApi('00.000.000/0001-91', dep((async (u: unknown) => ((url = String(u)), resposta(EMPRESA)())) as unknown as typeof fetch));
    expect(url).toBe(`https://brasilapi.com.br/api/cnpj/v1/${CNPJ}`);
    expect(r).toEqual({ ok: true, cnpj: '00.000.000/0001-91', razaoSocial: 'EMPRESA DE EXEMPLO S.A.', nomeOmitido: false, situacao: 'ATIVA', atividade: 'Atividades de exemplo', cnae: '4711302', local: 'BRASILIA/DF', fonte: 'BrasilAPI (dados públicos da Receita Federal)' });
    expect(JSON.stringify(r)).not.toContain('NOME DE PESSOA');
  });

  it('a chamada leva um User-Agent próprio, porque sem ele a BrasilAPI respondeu 403 ao servidor do app', async () => {
    let cabecalhos: Record<string, string> = {};
    await consultarCnpjBrasilApi(CNPJ, dep((async (_u: unknown, init?: { headers?: Record<string, string> }) => ((cabecalhos = init?.headers ?? {}), resposta(EMPRESA)())) as unknown as typeof fetch));
    expect(cabecalhos['user-agent']).toMatch(/^pago-quem-primeiro\//);
    expect(cabecalhos.accept).toBe('application/json');
  });

  it('empresa individual (MEI ou empresário individual) tem o nome omitido', async () => {
    for (const extra of [{ opcao_pelo_mei: true }, { codigo_natureza_juridica: 2135 }, { natureza_juridica: 'Empresário (Individual)' }]) {
      const r = await consultarCnpjBrasilApi(CNPJ, dep(resposta({ ...EMPRESA, razao_social: 'FULANO DE TAL 12345678900', ...extra }) as unknown as typeof fetch));
      expect(r).toMatchObject({ ok: true, razaoSocial: null, nomeOmitido: true });
      expect(JSON.stringify(r)).not.toContain('FULANO');
    }
  });

  it('CNPJ com dígito errado nem chega a chamar a rede', async () => {
    let chamou = false;
    const r = await consultarCnpjBrasilApi('11.222.333/0001-80', dep((async () => ((chamou = true), resposta({})())) as unknown as typeof fetch));
    expect(chamou).toBe(false);
    expect(r).toMatchObject({ ok: false, motivo: 'cnpj_invalido' });
  });

  it('404, 400, 429, rede caída, tempo esgotado e resposta estranha viram falha controlada, nunca exceção', async () => {
    expect(await consultarCnpjBrasilApi(CNPJ, dep(resposta({ message: 'não achei' }, 404) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'nao_encontrado' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep(resposta({}, 400) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'cnpj_invalido' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep(resposta({}, 429) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'indisponivel' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep((async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'indisponivel', detalhe: 'sem resposta da BrasilAPI' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep((async () => { throw new DOMException('x', 'TimeoutError'); }) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'indisponivel', detalhe: 'a consulta demorou demais' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep((async () => new Response('<html>', { status: 200 })) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'indisponivel' });
    expect(await consultarCnpjBrasilApi(CNPJ, dep(resposta({ qualquer: 1 }) as unknown as typeof fetch))).toMatchObject({ ok: false, motivo: 'indisponivel' });
  });
});

describe('ação consultar_cnpj', () => {
  const rodar = (acao: unknown, f: typeof fetch, estado: unknown = {}) => executarAcao({ estado, acao }, { llm: SEM_MODELO, deps: { fetch: f, extrato: () => extratoDonaMaria } });

  it('sucesso: conta na trilha como API real e não guarda nada no estado', async () => {
    const r = await rodar({ tipo: 'consultar_cnpj', cnpj: CNPJ }, resposta(EMPRESA) as unknown as typeof fetch);
    expect(r.resposta).toContain('EMPRESA DE EXEMPLO S.A.');
    expect(r.resposta).toContain('Só leio esses campos');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'consultar_cnpj' && x.origem === 'real')).toBe(true);
    expect(r.estado.dividas).toHaveLength(0);
  });

  it('o CNPJ de exemplo do credor (sintético) não existe na Receita e a resposta explica isso, sem chamar de erro', async () => {
    const conectado = (await rodar({ tipo: 'conectar' }, resposta({}) as unknown as typeof fetch)).estado;
    const doc = conectado.dividas.find((d) => d.id === 'enel')!.credorDoc!;
    expect(doc.replace(/\D/g, '')).toBe(cnpjSinteticoDe('Enel'));
    const r = await rodar({ tipo: 'consultar_cnpj', cnpj: doc }, resposta({ message: 'não encontrado' }, 404) as unknown as typeof fetch, conectado);
    expect(r.resposta).toContain('CNPJ de exemplo');
    expect(r.resposta).toContain('digite o CNPJ de uma empresa');
  });

  it('BrasilAPI fora do ar: avisa e segue com o cadastro simulado', async () => {
    const r = await rodar({ tipo: 'consultar_cnpj', cnpj: CNPJ }, (async () => { throw new TypeError('x'); }) as unknown as typeof fetch);
    expect(r.resposta).toContain('cadastro simulado continua valendo');
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'consultar_cnpj' && x.origem === 'simulada')).toBe(true);
  });
});


describe('conta lançada na mão com CNPJ: a BrasilAPI preenche a dívida', () => {
  const rodar = (acao: unknown, f: typeof fetch, estado: unknown = {}) => executarAcao({ estado, acao }, { llm: SEM_MODELO, deps: { fetch: f, extrato: () => extratoDonaMaria } });
  const BANCO = { ...EMPRESA, razao_social: 'BANCO EXEMPLO DE CREDITO S.A.', cnae_fiscal: 6422100, cnae_fiscal_descricao: 'Bancos múltiplos, com carteira comercial' };
  const nuncaChama = (async () => { throw new Error('não devia chamar a BrasilAPI'); }) as unknown as typeof fetch;

  it('sem nome: o nome vem da razão social, o tipo vem da atividade e a Trilha marca a API como real', async () => {
    const r = await rodar({ tipo: 'adicionar_conta', valorReais: 800, credorDoc: '00.000.000/0001-91' }, resposta(EMPRESA) as unknown as typeof fetch);
    const d = r.estado.dividas[0]!;
    expect(d.credorNome).toBe('Empresa de Exemplo S.A.');
    expect(d.credorDoc).toBe('00.000.000/0001-91');
    expect(d.tipoCredor).toBe('fornecedor');
    expect(d.origemDetalhe).toContain('Receita (BrasilAPI): ATIVA');
    expect(r.resposta).toContain('Conferi o CNPJ 00.000.000/0001-91 na Receita (BrasilAPI) e peguei o nome de lá');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'consultar_cnpj' && x.origem === 'real')).toBe(true);
    expect(JSON.stringify(r)).not.toContain('NOME DE PESSOA');
  });

  it('atividade financeira vira banco, e sem taxa o texto explica que a média do BCB é só estimativa', async () => {
    const r = await rodar({ tipo: 'adicionar_conta', credorNome: 'Meu banco', valorReais: 4000, credorDoc: CNPJ }, resposta(BANCO) as unknown as typeof fetch);
    expect(r.estado.dividas[0]!.tipoCredor).toBe('banco');
    expect(r.estado.dividas[0]!.credorNome).toBe('Meu banco');
    expect(r.resposta).toContain('tratei como banco');
    const comTaxa = await rodar({ tipo: 'adicionar_conta', credorNome: 'Meu banco', valorReais: 4000, credorDoc: CNPJ, taxaMesPct: 14 }, resposta(BANCO) as unknown as typeof fetch);
    expect(comTaxa.resposta).not.toContain('média de mercado');
  });

  it('situação que não é ativa gera aviso antes de pagar', async () => {
    const r = await rodar({ tipo: 'adicionar_conta', credorNome: 'Fornecedor X', valorReais: 500, credorDoc: CNPJ }, resposta({ ...EMPRESA, descricao_situacao_cadastral: 'BAIXADA' }) as unknown as typeof fetch);
    expect(r.resposta).toContain('situação cadastral não é ativa');
    expect(r.estado.dividas).toHaveLength(1);
  });

  it('CNPJ que a Receita não conhece: a conta entra, com aviso e marcada como não conferida', async () => {
    const r = await rodar({ tipo: 'adicionar_conta', credorNome: 'Credor de exemplo', valorReais: 300, credorDoc: CNPJ }, resposta({ message: 'x' }, 404) as unknown as typeof fetch);
    expect(r.estado.dividas).toHaveLength(1);
    expect(r.estado.dividas[0]!.origemDetalhe).toContain('CNPJ não conferido na Receita');
    expect(r.resposta).toContain('A Receita não achou esse CNPJ');
    expect(r.eventos.some((x) => x.tipo === 'tool_result' && x.ferramenta === 'consultar_cnpj' && x.origem === 'simulada')).toBe(true);
  });

  it('BrasilAPI fora do ar: com nome digitado a conta entra sem conferência; sem nome é recusada', async () => {
    const fora = (async () => { throw new TypeError('x'); }) as unknown as typeof fetch;
    const ok = await rodar({ tipo: 'adicionar_conta', credorNome: 'Credor', valorReais: 300, credorDoc: CNPJ }, fora);
    expect(ok.estado.dividas).toHaveLength(1);
    expect(ok.resposta).toContain('sem conferência');
    await expect(rodar({ tipo: 'adicionar_conta', valorReais: 300, credorDoc: CNPJ }, fora)).rejects.toThrow(/Digite o nome/);
  });

  it('empresa individual: o nome da Receita é omitido por privacidade e a conta pede o nome', async () => {
    await expect(rodar({ tipo: 'adicionar_conta', valorReais: 300, credorDoc: CNPJ }, resposta({ ...EMPRESA, opcao_pelo_mei: true, razao_social: 'FULANO 123' }) as unknown as typeof fetch)).rejects.toThrow(/empresa individual/);
  });

  it('sem CNPJ (fiado) não chama a BrasilAPI; sem nome e sem CNPJ é recusada', async () => {
    const r = await rodar({ tipo: 'adicionar_conta', credorNome: 'Sr. João', valorReais: 800 }, nuncaChama);
    expect(r.estado.dividas[0]!.tipoCredor).toBe('informal');
    await expect(rodar({ tipo: 'adicionar_conta', valorReais: 800 }, nuncaChama)).rejects.toThrow(/CNPJ/);
  });

  it('auxiliares: tipo pela atividade e nome em caixa normal', () => {
    expect(tipoCredorPelaAtividade('6422100')).toBe('banco');
    expect(tipoCredorPelaAtividade('3514000')).toBe('energia');
    expect(tipoCredorPelaAtividade('3600601')).toBe('agua');
    expect(tipoCredorPelaAtividade('4711302')).toBeNull();
    expect(tipoCredorPelaAtividade(null)).toBeNull();
    expect(nomeDoCredorPelaRazaoSocial('PADARIA DO ZE E FILHOS LTDA')).toBe('Padaria do Ze e Filhos Ltda');
    expect(nomeDoCredorPelaRazaoSocial('BANCO DO BRASIL SA')).toBe('Banco do Brasil SA');
    expect(nomeDoCredorPelaRazaoSocial('SA CARNEIRO COMERCIO LTDA')).toBe('Sa Carneiro Comercio Ltda');
  });
});
