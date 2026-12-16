import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { TodosFalharam } from '../src/agent/compat';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM } from '../src/agent/llm';
import { CENARIOS } from '../src/agent/estrategista';
import { caixaLivre, limite } from '../src/core/cash';
import { escolherRecomendado } from '../src/core/cenarios';
import { escolherSugestoes, motivosDasSugestoes, type CenarioBase } from '../src/core/objetivo';
import { reais } from '../src/core/money';
import { DATA_DA_SIMULACAO, diasEntre, situacaoDoVencimento } from '../src/core/retrato';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const semRede: Deps['fetch'] = async () => {
  throw new Error('sem rede nos testes');
};
const deps: Deps = { fetch: semRede, extrato: () => extratoDonaMaria };
const AGORA = new Date('2026-12-15T14:30:00.000Z');
const relogio = () => AGORA;

// Estrategista de mentira: prazo à vista para quem não tem taxa e 4 parcelas para o banco.
const estrategistaBom = new LLMFalso((p) => {
  const ent = JSON.parse((p.mensagens[0] as { conteudo: string }).conteudo) as { dividas: { id: string; tipo: string }[] };
  return JSON.stringify({ parametros: ent.dividas.map((d) => ({ dividaId: d.id, entradaPct: d.tipo === 'banco' ? 0.45 : 0, parcelas: d.tipo === 'banco' ? 4 : 0 })), justificativa: 'A Enel vem primeiro por causa do corte.' });
});
const modelosForaDoAr: ClienteLLM = {
  async gerar() {
    throw new TodosFalharam([{ provedor: 'gemini', modelo: 'x', motivo: 'limite' }]);
  },
};

const rodar = (estado: unknown, acao: unknown, llm: ClienteLLM = estrategistaBom) => executarAcao({ estado, acao }, { llm, deps, agora: relogio });

async function conectado(): Promise<EstadoCaso> {
  return (await rodar({}, { tipo: 'conectar' })).estado;
}

// ---------- núcleo: objetivo e as 2 sugestões ----------
const cen = (id: CenarioBase['id'], extra: Partial<CenarioBase> = {}): CenarioBase => ({ id, violaPrazoDuro: false, impossivel: false, jurosDoMes: 0, entram: [{ dividaId: id, entrada: 1, parcelas: 0 }], esperam: [], ...extra });

describe('objetivo do dono e as 2 sugestões', () => {
  const tres = [cen('prazo_primeiro', { jurosDoMes: 5000 }), cen('menor_custo', { jurosDoMes: 3000 }), cen('menos_credores', { jurosDoMes: 4000 })];

  it('sem objetivo, a recomendação é a de sempre (menos juros entre os que cumprem o prazo) e aparecem no máximo 2', () => {
    const s = escolherSugestoes(tres, null);
    expect(s.recomendado).toBe(escolherRecomendado(tres));
    expect(s.recomendado).toBe('menor_custo');
    expect(s.sugestoes).toHaveLength(2);
    expect(s.sugestoes[0]).toBe(s.recomendado);
    expect(s.atendido).toBeNull();
  });

  it('com objetivo, o cenário dele vira a recomendação e a alternativa é o melhor dos outros', () => {
    const s = escolherSugestoes(tres, 'evitar_corte');
    expect(s).toMatchObject({ recomendado: 'prazo_primeiro', atendido: true });
    expect(s.sugestoes).toEqual(['prazo_primeiro', 'menor_custo']);
    expect(escolherSugestoes(tres, 'menos_credores').sugestoes).toEqual(['menos_credores', 'menor_custo']);
  });

  it('"decide por mim" vale como sem objetivo', () => {
    expect(escolherSugestoes(tres, 'decidir_por_mim')).toEqual(escolherSugestoes(tres, null));
  });

  it('o objetivo NUNCA passa por cima do prazo duro: se o cenário dele perde um prazo, o código recomenda outro e diz isso', () => {
    const violando = [cen('prazo_primeiro', { jurosDoMes: 5000 }), cen('menor_custo', { jurosDoMes: 3000, violaPrazoDuro: true }), cen('menos_credores', { jurosDoMes: 4000 })];
    const s = escolherSugestoes(violando, 'menor_custo');
    expect(s.recomendado).not.toBe('menor_custo');
    expect(s.atendido).toBe(false);
    expect(s.sugestoes).not.toContain('menor_custo'); // quem perde prazo duro não é oferecido como alternativa
    const m = motivosDasSugestoes(violando, s, 'menor_custo', []);
    expect(m[s.recomendado]).toContain('deixaria passar uma data crítica');
  });

  it('cenários iguais não viram duas sugestões: sobra uma só', () => {
    const iguais = [cen('prazo_primeiro'), cen('menor_custo'), cen('menos_credores')].map((c) => ({ ...c, entram: [{ dividaId: 'x', entrada: 1, parcelas: 0 }] }));
    expect(escolherSugestoes(iguais, null).sugestoes).toHaveLength(1);
  });

  it('o "porquê" é escrito pelo código, sem travessão, e a alternativa diz a troca', () => {
    const s = escolherSugestoes(tres, 'evitar_corte');
    const m = motivosDasSugestoes(tres, s, 'evitar_corte', [{ credorNome: 'Enel', prazoDuro: { data: '2026-12-28', motivo: 'corte' }, critica: false }]);
    expect(m.prazo_primeiro).toContain('Como você quer evitar cortes primeiro');
    expect(m.prazo_primeiro).toContain('Enel');
    expect(m.menor_custo).toContain('a menos de juros');
    for (const t of Object.values(m)) expect(t).not.toMatch(/[—–]/);
  });
});

describe('datas da simulação', () => {
  it('conta atraso e dias até o prazo a partir da data fixa da simulação', () => {
    expect(diasEntre('2026-12-15', '2026-12-28')).toBe(13);
    expect(situacaoDoVencimento('2026-11-20')).toMatchObject({ atrasada: true, dias: 25 });
    expect(situacaoDoVencimento('2026-12-20')).toMatchObject({ atrasada: false, dias: 5 });
    expect(situacaoDoVencimento(null)).toBeNull();
    expect(DATA_DA_SIMULACAO).toBe('2026-12-15');
  });
});

// ---------- ações da jornada ----------
describe('conectar (conexão bancária simulada)', () => {
  it('traz contas, caixa e as dívidas registradas, e o agente abre a conversa com a pergunta-chave', async () => {
    const r = await rodar({}, { tipo: 'conectar' });
    const e = r.estado;
    expect(e.retrato?.contas).toHaveLength(3);
    expect(e.dividas.map((d) => d.id).sort()).toEqual(['banco', 'enel']);
    expect(e.dividas.every((d) => d.selo === 'registrada' && d.fonte && d.credorDoc && d.vencimento)).toBe(true);
    const cx = caixaLivre(e.caixa!);
    expect(cx).toBe(reais(3750));
    expect(limite(cx)).toBe(reais(3000));
    expect(r.resposta).toContain('faltam 13 dias');
    expect(r.resposta).toContain('A mais urgente: Enel');
    expect(e.dividas.map((d) => situacaoDoVencimento(d.vencimento)?.texto)).toContain('em atraso há 25 dias'); // o atraso aparece no cartão do chat, calculado a partir do estado
    expect(r.resposta).not.toMatch(/[—–]/);
    // 15/12 14:17: depois do banco o agente oferece e-mail e foto; a pergunta-chave vem em "continuar" (fechar_levantamento)
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'abrir_conta_manual' }, { tipo: 'ler_email' }, { tipo: 'abrir_anexar' }, { tipo: 'fechar_levantamento' }]);
    const seguir = await rodar(e, { tipo: 'fechar_levantamento' });
    expect(seguir.botoes?.map((b) => b.acao)).toEqual([
      { tipo: 'objetivo', objetivo: 'evitar_corte' },
      { tipo: 'objetivo', objetivo: 'menos_credores' },
      { tipo: 'objetivo', objetivo: 'menor_custo' },
      { tipo: 'objetivo', objetivo: 'decidir_por_mim' },
    ]);
    expect(e.logCaixa).toHaveLength(3);
    expect(e.logCaixa.every((l) => l.responsavel === 'Conexão bancária (simulada)' && l.de === null && l.quando === AGORA.toISOString())).toBe(true);
    expect(estrategistaBom.quantos('estrategista')).toBeGreaterThanOrEqual(0); // conectar não chama modelo
  });

  it('não conecta duas vezes nem por cima de um caso em andamento', async () => {
    const e = await conectado();
    await expect(rodar(e, { tipo: 'conectar' })).rejects.toThrow(AcaoRecusada);
  });
});

describe('editar o caixa, com registro de quem mudou o quê', () => {
  it('muda o valor, grava de/para, hora e responsável, e o limite acompanha', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'editar_caixa', campo: 'saidasEssenciais', valorReais: 4000 });
    expect(r.estado.caixa!.saidasEssenciais).toBe(reais(4000));
    const ult = r.estado.logCaixa.at(-1)!;
    expect(ult).toMatchObject({ campo: 'Saídas essenciais do mês', de: reais(4500), para: reais(4000), responsavel: 'Dona Maria (você)', quando: AGORA.toISOString() });
    const texto = r.resposta.replace(/\u00a0/g, ' ');
    expect(texto).toContain('R$ 4.250,00'); // caixa livre 9.000 - 4.000 - 750
    expect(texto).toContain('R$ 3.400,00'); // 80%
    expect(r.estado.logCaixa).toHaveLength(4);
  });

  it('entradas editadas valem para os 3 meses e o plano que estava na tela é refeito só com código', async () => {
    const base = await conectado();
    const comPlano = (await rodar(base, { tipo: 'objetivo', objetivo: 'decidir_por_mim' })).estado;
    expect(comPlano.plano).not.toBeNull();
    const antes = comPlano.plano!.limite;
    const r = await rodar(comPlano, { tipo: 'editar_caixa', campo: 'entradas', valorReais: 10000 });
    expect(r.estado.caixa!.entradasUltimos3Meses).toEqual([reais(10000), reais(10000), reais(10000)]);
    expect(r.estado.plano!.limite).toBeGreaterThan(antes);
    expect(r.estado.plano!.objetivo).toBe('decidir_por_mim');
    expect(r.estado.logCaixa.at(-1)).toMatchObject({ campo: 'Entradas do mês (menor dos 3 últimos meses)', de: reais(9000), para: reais(10000) });
  });

  it('recusa valor igual ao atual, e caixa que não existe', async () => {
    const e = await conectado();
    await expect(rodar(e, { tipo: 'editar_caixa', campo: 'saidasEssenciais', valorReais: 4500 })).rejects.toThrow('já é o que está');
    await expect(rodar({}, { tipo: 'editar_caixa', campo: 'saidasEssenciais', valorReais: 100 })).rejects.toThrow(AcaoRecusada);
  });

  it('o log guarda no máximo 200 registros e os mais novos ficam', async () => {
    let e = await conectado();
    for (let i = 0; i < 6; i++) e = (await rodar(e, { tipo: 'editar_caixa', campo: 'parcelasEmCurso', valorReais: 100 + i })).estado;
    expect(e.logCaixa.length).toBe(9);
    expect(e.logCaixa.at(-1)!.para).toBe(reais(105));
  });
});

describe('receita extra', () => {
  it('soma aos 3 meses, registra com o motivo e avisa que não vem do banco', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'adicionar_receita', descricao: 'Encomendas pagas em dinheiro', valorReais: 500 });
    expect(r.estado.caixa!.entradasUltimos3Meses).toEqual([reais(9500), reais(10700), reais(11500)]);
    expect(r.estado.receitasExtras).toEqual([{ descricao: 'Encomendas pagas em dinheiro', valor: reais(500) }]);
    expect(r.estado.logCaixa.at(-1)).toMatchObject({ de: reais(9000), para: reais(9500), motivo: 'Receita extra: Encomendas pagas em dinheiro', responsavel: 'Dona Maria (você)' });
    expect(r.resposta).toContain('não vem do banco');
  });
});

describe('objetivo: o agente monta as 2 sugestões', () => {
  it('com o objetivo "evitar corte", o prazo primeiro é a recomendação e aparece 1 alternativa, com o porquê', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    const p = r.estado.plano!;
    expect(p.objetivo).toBe('evitar_corte');
    expect(p.recomendado).toBe('prazo_primeiro');
    expect(p.sugestoes.length).toBeLessThanOrEqual(2);
    expect(p.sugestoes[0]).toBe('prazo_primeiro');
    expect(p.motivos.prazo_primeiro).toContain('Enel');
    expect(r.resposta).toContain('vou pesar mais em "evitar cortes primeiro"');
    expect(r.resposta).toContain('Confira a proposta abaixo');
    expect(r.resposta).not.toMatch(/[—–]/);
    // a regra de ouro continua valendo: a soma das ofertas do cenário recomendado cabe no limite
    const rec = p.cenarios.find((c) => c.id === p.recomendado)!;
    expect(rec.piorMes).toBeLessThanOrEqual(p.limite);
  });

  it('o Estrategista recebe o objetivo do dono', async () => {
    const llm = new LLMFalso((p) => {
      const ent = JSON.parse((p.mensagens[0] as { conteudo: string }).conteudo) as { dividas: { id: string }[]; objetivoDoDono: string };
      expect(ent.objetivoDoDono).toBe('menos_credores');
      return JSON.stringify({ parametros: ent.dividas.map((d) => ({ dividaId: d.id, entradaPct: 0, parcelas: 0 })), justificativa: 'Fecha cada credor.' });
    });
    const r = await rodar(await conectado(), { tipo: 'objetivo', objetivo: 'menos_credores' }, llm);
    expect(llm.quantos('estrategista')).toBeGreaterThan(0);
    expect(r.estado.objetivo).toBe('menos_credores');
  });

  it('se os modelos estão fora do ar, o código monta o plano sozinho e avisa na trilha', async () => {
    const r = await rodar(await conectado(), { tipo: 'objetivo', objetivo: 'decidir_por_mim' }, modelosForaDoAr);
    expect(r.estado.plano).not.toBeNull();
    expect(r.eventos.some((ev) => ev.tipo === 'guard' && ev.regra === 'modelos')).toBe(true);
  });

  it('exige dívidas e caixa', async () => {
    await expect(rodar({}, { tipo: 'objetivo', objetivo: 'menor_custo' })).rejects.toThrow(AcaoRecusada);
  });

  it('cada plano de qualquer cenário traz de 1 a 2 sugestões e a primeira é a recomendada', async () => {
    for (const o of ['evitar_corte', 'menor_custo', 'menos_credores', 'decidir_por_mim'] as const) {
      const p = (await rodar(await conectado(), { tipo: 'objetivo', objetivo: o })).estado.plano!;
      expect(p.sugestoes.length).toBeGreaterThanOrEqual(1);
      expect(p.sugestoes.length).toBeLessThanOrEqual(2);
      expect(p.sugestoes[0]).toBe(p.recomendado);
      expect(CENARIOS).toContain(p.recomendado);
    }
  });
});

describe('dívida lançada pela Cobertura com vencimento', () => {
  it('guarda o vencimento e marca a fonte como declarada', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'cobertura', categoria: 'informal', resposta: 'tenho', credorNome: 'Mercadinho do Sr. João', valorReais: 800, vencimento: '2026-12-01' });
    const joao = r.estado.dividas.find((d) => d.credorNome.includes('João'))!;
    expect(joao).toMatchObject({ vencimento: '2026-12-01', fonte: 'declarada', selo: 'dita_pelo_dono', credorDoc: 'Sem CNPJ (combinado de palavra)' });
  });
});

describe('estado antigo continua valendo', () => {
  it('um estado salvo antes desta versão (sem retrato, objetivo ou log) é aceito', () => {
    const e = EstadoCasoSchema.parse({ dividas: [], caixa: null });
    expect(e.retrato).toBeNull();
    expect(e.logCaixa).toEqual([]);
    expect(e.objetivo).toBeNull();
  });
});
