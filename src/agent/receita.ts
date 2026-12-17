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
    cnae_fiscal: z.union([z.number(), z.string()]).nullish(),
    cnae_fiscal_descricao: z.string().nullish(),
    municipio: z.string().nullish(),
    uf: z.string().nullish(),
    natureza_juridica: z.string().nullish(),
    codigo_natureza_juridica: z.union([z.number(), z.string()]).nullish(),
    opcao_pelo_mei: z.boolean().nullish(),
  })
  .passthrough();

export type ConsultaCnpj =
  | { ok: true; cnpj: string; razaoSocial: string | null; nomeOmitido: boolean; situacao: string | null; atividade: string | null; cnae: string | null; local: string | null; fonte: string }
  | { ok: false; motivo: 'cnpj_invalido' | 'nao_encontrado' | 'indisponivel'; detalhe: string };

const FONTE = 'BrasilAPI (dados públicos da Receita Federal)';
// A chamada sai do servidor do app. Sem identificação própria ela leva o User-Agent genérico do Node, e a BrasilAPI respondeu 403 ao vivo (17/12).
const USER_AGENT = 'pago-quem-primeiro/1.0 (prototipo de case; +https://pago-quem-primeiro.vercel.app)';

export async function consultarCnpjBrasilApi(cnpjBruto: string, deps: Pick<Deps, 'fetch'>, esperaMs = 6000): Promise<ConsultaCnpj> {
  const cnpj = soDigitos(cnpjBruto);
  if (!cnpjValido(cnpj)) return { ok: false, motivo: 'cnpj_invalido', detalhe: 'o CNPJ não tem 14 dígitos válidos' };
  let resp: Response;
  try {
    resp = await deps.fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, { signal: AbortSignal.timeout(esperaMs), headers: { accept: 'application/json', 'user-agent': USER_AGENT } });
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
    cnae: dados.cnae_fiscal === null || dados.cnae_fiscal === undefined ? null : String(dados.cnae_fiscal).replace(/\D/g, '').padStart(7, '0').slice(0, 7) || null,
    local,
    fonte: FONTE,
  };
}

// O que a atividade principal (CNAE) diz sobre o tipo do credor. Só reconhece o que muda o tratamento da dívida:
// instituição financeira (divisão 64) conta como banco, e a média de mercado do Banco Central passa a valer como referência;
// energia (351) e água/esgoto (36, 37) ganham o tipo de serviço. O resto fica sem palpite: quem decide é o dono.
export function tipoCredorPelaAtividade(cnae: string | null): 'banco' | 'energia' | 'agua' | null {
  if (!cnae) return null;
  if (cnae.startsWith('64')) return 'banco';
  if (cnae.startsWith('351')) return 'energia';
  if (cnae.startsWith('36') || cnae.startsWith('37')) return 'agua';
  return null;
}

// Razão social vem em CAIXA ALTA e pode ser longa: vira nome de cartão (Title Case, até 60 caracteres).
const PEQUENAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
const SIGLAS: Record<string, string> = { 's.a.': 'S.A.', 's/a': 'S/A', 'ltda': 'Ltda', 'ltda.': 'Ltda', 'me': 'ME', 'epp': 'EPP', 'eireli': 'Eireli' };
export function nomeDoCredorPelaRazaoSocial(razao: string): string {
  const nome = razao
    .trim()
    .split(/\s+/)
    .map((w, i, todas) => {
      const b = w.toLowerCase();
      if (SIGLAS[b]) return SIGLAS[b];
      // "SA" sem pontos é sigla de sociedade anônima só no fim da razão social (BANCO DO BRASIL SA). No começo ou no meio pode ser sobrenome.
      if (b === 'sa' && i === todas.length - 1) return 'SA';
      if (i > 0 && PEQUENAS.has(b)) return b;
      return b.charAt(0).toUpperCase() + b.slice(1);
    })
    .join(' ');
  return nome.length <= 60 ? nome : `${nome.slice(0, 59).trimEnd()}…`;
}
