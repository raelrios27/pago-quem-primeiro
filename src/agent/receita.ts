import { z } from 'zod';
import { cnpjValido, formatarCnpj, soDigitos } from '../core/cnpj';
import type { Deps } from './ferramentas';

// Consulta de CNPJ na BrasilAPI (dados públicos da Receita Federal). API real, sem chave.
// Privacidade: só saem daqui razão social, situação, atividade principal e cidade. O quadro de sócios (QSA) nunca é lido,
// e empresa individual (MEI, empresário individual) tem o nome omitido, porque o nome da empresa é o nome de uma pessoa.
// Falha de rede, limite ou resposta estranha não quebram nada: devolve "indisponível" e o cadastro simulado continua.

const Resposta = z
  .object({
    razao_social: z.string().nullish(),
    descricao_situacao_cadastral: z.string().nullish(),
    cnae_fiscal_descricao: z.string().nullish(),
    municipio: z.string().nullish(),
    uf: z.string().nullish(),
    natureza_juridica: z.string().nullish(),
    codigo_natureza_juridica: z.union([z.number(), z.string()]).nullish(),
    opcao_pelo_mei: z.boolean().nullish(),
  })
  .passthrough();

export type ConsultaCnpj =
  | { ok: true; cnpj: string; razaoSocial: string | null; nomeOmitido: boolean; situacao: string | null; atividade: string | null; local: string | null; fonte: string }
  | { ok: false; motivo: 'cnpj_invalido' | 'nao_encontrado' | 'indisponivel'; detalhe: string };

const FONTE = 'BrasilAPI (dados públicos da Receita Federal)';

export async function consultarCnpjBrasilApi(cnpjBruto: string, deps: Pick<Deps, 'fetch'>, esperaMs = 6000): Promise<ConsultaCnpj> {
  const cnpj = soDigitos(cnpjBruto);
  if (!cnpjValido(cnpj)) return { ok: false, motivo: 'cnpj_invalido', detalhe: 'o CNPJ não tem 14 dígitos válidos' };
  let resp: Response;
  try {
    resp = await deps.fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: AbortSignal.timeout(esperaMs), headers: { accept: 'application/json' } });
  } catch (e) {
    return { ok: false, motivo: 'indisponivel', detalhe: e instanceof Error && e.name === 'TimeoutError' ? 'a consulta demorou demais' : 'sem resposta da BrasilAPI' };
  }
  if (resp.status === 404) return { ok: false, motivo: 'nao_encontrado', detalhe: 'a Receita não tem esse CNPJ' };
  if (resp.status === 400) return { ok: false, motivo: 'cnpj_invalido', detalhe: 'a BrasilAPI recusou o CNPJ' };
  if (!resp.ok) return { ok: false, motivo: 'indisponivel', detalhe: `a BrasilAPI respondeu ${resp.status}` };
  let dados: z.infer<typeof Resposta>;
  try {
    dados = Resposta.parse(await resp.json());
  } catch {
    return { ok: false, motivo: 'indisponivel', detalhe: 'a resposta da BrasilAPI veio em formato inesperado' };
  }
  if (!dados.razao_social && !dados.descricao_situacao_cadastral) return { ok: false, motivo: 'indisponivel', detalhe: 'a resposta da BrasilAPI veio sem dados da empresa' };
  const individual = dados.opcao_pelo_mei === true || String(dados.codigo_natureza_juridica ?? '') === '2135' || /empres[áa]rio \(individual\)/i.test(dados.natureza_juridica ?? '');
  const local = [dados.municipio, dados.uf].filter(Boolean).join('/') || null;
  return {
    ok: true,
    cnpj: formatarCnpj(cnpj),
    razaoSocial: individual ? null : (dados.razao_social ?? null),
    nomeOmitido: individual,
    situacao: dados.descricao_situacao_cadastral ?? null,
    atividade: dados.cnae_fiscal_descricao ?? null,
    local,
    fonte: FONTE,
  };
}
