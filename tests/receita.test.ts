import { describe, expect, it } from 'vitest';
import { executarAcao } from '../src/agent/acoes';
import type { Deps } from '../src/agent/ferramentas';
import { consultarCnpjBrasilApi } from '../src/agent/receita';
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
    expect(r).toEqual({ ok: true, cnpj: '00.000.000/0001-91', razaoSocial: 'EMPRESA DE EXEMPLO S.A.', nomeOmitido: false, situacao: 'ATIVA', atividade: 'Atividades de exemplo', local: 'BRASILIA/DF', fonte: 'BrasilAPI (dados públicos da Receita Federal)' });
    expect(JSON.stringify(r)).not.toContain('NOME DE PESSOA');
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
