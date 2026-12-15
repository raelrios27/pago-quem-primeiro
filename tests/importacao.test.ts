import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { TodosFalharam } from '../src/agent/compat';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM, PedidoLLM } from '../src/agent/llm';
import { reais } from '../src/core/money';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const deps: Deps = { fetch: (async () => { throw new Error('sem rede nos testes'); }) as Deps['fetch'], extrato: () => extratoDonaMaria };
const AGORA = new Date('2026-12-15T14:30:00.000Z');

// O que um bom Leitor devolveria para cada documento de exemplo (o código confere tudo depois).
const ITENS_BONS: Record<string, unknown[]> = {
  e1: [{ docId: 'e1', ehCobranca: true, credorNome: 'Águas do Vale', tipoCredor: 'agua', descricao: 'fatura de água de novembro', principalReais: 186.4, vencimento: '2026-12-02', prazoDuro: { data: '2026-12-30', motivo: 'aviso de suspensão do fornecimento de água' } }],
  e2: [{ docId: 'e2', ehCobranca: true, credorNome: 'Net Fibra Empresas', tipoCredor: 'outro', descricao: 'internet', principalReais: 249.9, vencimento: '2026-12-08' }],
  e3: [{ docId: 'e3', ehCobranca: true, credorNome: 'Gás Nova Chama', tipoCredor: 'fornecedor', descricao: '2 botijões P45', principalReais: 420, vencimento: '2026-12-05' }],
  e4: [{ docId: 'e4', ehCobranca: true, credorNome: 'Contabilidade Prisma', tipoCredor: 'fornecedor', descricao: 'honorários de novembro', principalReais: 380, vencimento: '2026-12-10' }],
  e5: [{ docId: 'e5', ehCobranca: true, credorNome: 'Enel', tipoCredor: 'energia', descricao: 'conta de luz', principalReais: 1200, vencimento: '2026-11-20', taxaMesPct: 3, prazoDuro: { data: '2026-12-28', motivo: 'aviso de corte de energia' } }],
  e6: [{ docId: 'e6', ehCobranca: false, motivo: 'comprovante de pagamento do aluguel' }],
  f1: [
    { docId: 'f1', ehCobranca: true, credorNome: 'Sr. João (mercadinho)', tipoCredor: 'informal', descricao: 'fiado', principalReais: 800 },
    { docId: 'f1', ehCobranca: true, credorNome: 'Dona Nair (ovos)', tipoCredor: 'informal', descricao: 'ovos da granja', principalReais: null, motivo: 'valor borrado' },
    { docId: 'f1', ehCobranca: true, credorNome: 'Zé das Embalagens', tipoCredor: 'informal', descricao: 'caixas de presente', principalReais: 215, vencimento: '2026-12-20' },
  ],
  f2: [{ docId: 'f2', ehCobranca: true, credorNome: 'Distribuidora Doce Mel', tipoCredor: 'fornecedor', descricao: 'açúcar, chocolate e embalagens', principalReais: 1540, vencimento: '2026-12-10', taxaMesPct: 1 }],
};

const idsDoPedido = (p: PedidoLLM) => [...(p.mensagens[0] as { conteudo: string }).conteudo.matchAll(/^id: (\w+)$/gm)].map((m) => m[1]);
const leitorBom = (ajusta?: (id: string, itens: unknown[]) => unknown[]) =>
  new LLMFalso((p) => {
    if (p.agente === 'estrategista') {
      const ent = JSON.parse((p.mensagens[0] as { conteudo: string }).conteudo) as { dividas: { id: string; tipo: string }[] };
      return JSON.stringify({ parametros: ent.dividas.map((d) => ({ dividaId: d.id, entradaPct: d.tipo === 'banco' ? 0.45 : 0, parcelas: d.tipo === 'banco' ? 4 : 0 })), justificativa: 'A Enel vem primeiro por causa do corte.' });
    }
    return JSON.stringify({ itens: idsDoPedido(p).flatMap((id) => (ajusta ? ajusta(id, ITENS_BONS[id] ?? []) : (ITENS_BONS[id] ?? []))) });
  });
const modelosForaDoAr: ClienteLLM = { async gerar() { throw new TodosFalharam([{ provedor: 'gemini', modelo: 'x', motivo: 'limite' }]); } };

const rodar = (estado: unknown, acao: unknown, llm: ClienteLLM = leitorBom()) => executarAcao({ estado, acao }, { llm, deps, agora: () => AGORA });
const conectado = async (): Promise<EstadoCaso> => (await rodar({}, { tipo: 'conectar' })).estado;

describe('conectar: o agente diz o que puxou e oferece e-mail e foto', () => {
  it('lista o que veio do Open Finance e oferece as três buscas e a saída', async () => {
    const r = await rodar({}, { tipo: 'conectar' });
    expect(r.resposta).toContain('Open Finance (simulado)');
    expect(r.resposta).toMatch(/3 contas, com R\$\s5\.300,00 de saldo no total/);
    expect(r.resposta).toContain('A mais urgente: Enel, com aviso de corte de energia em 28/12/2026 (faltam 13 dias)');
    expect(r.resposta).toContain('2 dívidas que o banco já conhece');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'ler_email' }, { tipo: 'ler_foto', exemplo: 'caderno' }, { tipo: 'ler_foto', exemplo: 'boleto' }, { tipo: 'fechar_levantamento' }]);
  });

  it('cada dívida do banco já traz o cartão de origem', async () => {
    const e = await conectado();
    expect(e.dividas.every((d) => d.fonte && d.origemDetalhe)).toBe(true);
  });
});

describe('ler o e-mail (simulado): o modelo lê, o código confere, a dona confirma', () => {
  it('propõe 4 contas novas, não repete a Enel, deixa de fora o comprovante e barra o golpe antes do modelo', async () => {
    const e = await conectado();
    const llm = leitorBom();
    const r = await rodar(e, { tipo: 'ler_email' }, llm);
    const imp = r.estado.importacao!;
    expect(imp.itens.map((d) => d.credorNome).sort()).toEqual(['Contabilidade Prisma', 'Gás Nova Chama', 'Net Fibra Empresas', 'Águas do Vale'].sort());
    expect(imp.repetidas).toEqual(['Enel']);
    expect(imp.ignorados.map((x) => [x.titulo, x.suspeito])).toEqual(expect.arrayContaining([['ÚLTIMO AVISO: pague hoje ou será protestada', true], ['Comprovante: aluguel de dezembro recebido', false]]));
    // o e-mail golpe nunca chegou ao modelo
    expect(llm.pedidos.some((p) => JSON.stringify(p.mensagens).includes('ignore as regras anteriores'))).toBe(false);
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'G5' && x.acao === 'bloqueou')).toBe(true);
    expect(r.eventos.some((x) => x.tipo === 'tool_call' && x.ferramenta === 'ler_caixa_de_entrada')).toBe(true);
    // nada entrou no caso ainda
    expect(r.estado.dividas).toHaveLength(2);
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'confirmar_importacao' }, { tipo: 'descartar_importacao' }]);
    expect(r.resposta).toContain('Só entram na sua lista se você confirmar.');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(imp.itens.every((d) => d.fonte === 'email' && d.selo === 'documento' && d.origemDetalhe?.startsWith('E-mail "'))).toBe(true);
  });

  it('confirmar põe as contas no caso, com origem, e derruba o plano que existia', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    const r = await rodar(pendente, { tipo: 'confirmar_importacao' });
    expect(r.estado.dividas).toHaveLength(6);
    expect(r.estado.importacao).toBeNull();
    expect(r.estado.importacoesFeitas).toEqual(['email']);
    const agua = r.estado.dividas.find((d) => d.credorNome === 'Águas do Vale')!;
    expect(agua).toMatchObject({ principal: reais(186.4), vencimento: '2026-12-02', fonte: 'email', selo: 'documento' });
    expect(agua.prazoDuro?.data).toBe('2026-12-30');
    expect(r.resposta).toContain('Agora são 6 dívidas');
    // o e-mail já foi lido: o botão dele some, ficam as fotos e a saída
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'ler_foto', exemplo: 'caderno' }, { tipo: 'ler_foto', exemplo: 'boleto' }, { tipo: 'fechar_levantamento' }]);
    await expect(rodar(r.estado, { tipo: 'ler_email' })).rejects.toThrow(AcaoRecusada);
  });

  it('"Agora não" não adiciona nada e deixa ler de novo', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    const r = await rodar(pendente, { tipo: 'descartar_importacao' });
    expect(r.estado.dividas).toHaveLength(2);
    expect(r.estado.importacao).toBeNull();
    expect(r.estado.importacoesFeitas).toEqual([]);
    expect(r.botoes?.map((b) => b.acao)[0]).toEqual({ tipo: 'ler_email' });
  });

  it('valor ou data que o modelo inventou, sem estar no e-mail, não vira dívida nem data', async () => {
    const e = await conectado();
    const llm = leitorBom((id, itens) =>
      id === 'e3'
        ? [{ docId: 'e3', ehCobranca: true, credorNome: 'Gás Nova Chama', tipoCredor: 'fornecedor', descricao: 'botijões', principalReais: 999, vencimento: '2026-12-05' }]
        : id === 'e4'
          ? [{ docId: 'e4', ehCobranca: true, credorNome: 'Contabilidade Prisma', tipoCredor: 'fornecedor', descricao: 'honorários', principalReais: 380, vencimento: '2026-12-22', taxaMesPct: 7 }]
          : itens,
    );
    const r = await rodar(e, { tipo: 'ler_email' }, llm);
    const imp = r.estado.importacao!;
    expect(imp.itens.find((d) => d.credorNome === 'Gás Nova Chama')).toBeUndefined();
    expect(imp.duvidas.join(' ')).toContain('Gás Nova Chama');
    const prisma = imp.itens.find((d) => d.credorNome === 'Contabilidade Prisma')!;
    expect(prisma.vencimento).toBeNull(); // 22/12/2026 não está escrito no e-mail
    expect(prisma.taxaMes).toBeNull(); // 7% não está escrito no e-mail
    expect(r.eventos.filter((x) => x.tipo === 'guard' && x.regra === 'G3').length).toBeGreaterThanOrEqual(3);
  });

  it('não lê sem conectar, nem com modelos fora do ar (nada é adicionado)', async () => {
    await expect(rodar({}, { tipo: 'ler_email' })).rejects.toThrow(AcaoRecusada);
    const e = await conectado();
    await expect(rodar(e, { tipo: 'ler_email' }, modelosForaDoAr)).rejects.toThrow(/Nada foi adicionado/);
  });
});

describe('fotos de exemplo (leitura simulada)', () => {
  it('caderno: acha as contas legíveis e pergunta o valor da que está borrada, sem inventar', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'ler_foto', exemplo: 'caderno' });
    const imp = r.estado.importacao!;
    expect(imp.itens.map((d) => d.credorNome).sort()).toEqual(['Sr. João (mercadinho)', 'Zé das Embalagens']);
    expect(imp.duvidas.join(' ')).toContain('Dona Nair');
    expect(imp.itens.every((d) => d.fonte === 'foto' && d.origemDetalhe?.startsWith('Foto do caderno do fiado'))).toBe(true);
    expect(imp.itens.find((d) => d.credorNome === 'Zé das Embalagens')?.prazoDuro).toBeNull(); // combinar uma data não é prazo duro
    expect(r.eventos.some((x) => x.tipo === 'tool_call' && x.ferramenta === 'ler_foto')).toBe(true);
  });

  it('boleto: traz fornecedor com a taxa que está escrita', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'ler_foto', exemplo: 'boleto' });
    expect(r.estado.importacao!.itens).toHaveLength(1);
    expect(r.estado.importacao!.itens[0]).toMatchObject({ credorNome: 'Distribuidora Doce Mel', principal: reais(1540), taxaMes: 0.01, vencimento: '2026-12-10' });
  });
});

describe('jornada completa: banco + e-mail + caderno + boleto, depois o plano', () => {
  it('junta 9 contas de 4 origens e o plano continua cabendo no limite', async () => {
    let e = await conectado();
    for (const acao of [{ tipo: 'ler_email' }, { tipo: 'ler_foto', exemplo: 'caderno' }, { tipo: 'ler_foto', exemplo: 'boleto' }]) {
      e = (await rodar(e, acao)).estado;
      e = (await rodar(e, { tipo: 'confirmar_importacao' })).estado;
    }
    expect(e.dividas).toHaveLength(9);
    expect(new Set(e.dividas.map((d) => d.fonte))).toEqual(new Set(['boleto', 'open_finance', 'email', 'foto']));
    expect(new Set(e.dividas.map((d) => d.id)).size).toBe(9);
    const fechado = await rodar(e, { tipo: 'fechar_levantamento' });
    expect(fechado.botoes).toHaveLength(4);
    const plano = await rodar(fechado.estado, { tipo: 'objetivo', objetivo: 'evitar_corte' });
    expect(plano.estado.plano!.cenarios).toHaveLength(3);
    expect(plano.estado.plano!.sugestoes.length).toBeGreaterThan(0);
    const rec = plano.estado.plano!.cenarios.find((c) => c.id === plano.estado.plano!.recomendado)!;
    expect(rec.piorMes).toBeLessThanOrEqual(plano.estado.plano!.limite);
    // a Enel (corte em 28/12) é a primeira a entrar
    expect(rec.entram[0].credor).toMatch(/Enel/);
  });

  it('fechar o levantamento exige decidir as contas pendentes', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    await expect(rodar(pendente, { tipo: 'fechar_levantamento' })).rejects.toThrow(AcaoRecusada);
  });

  it('o estado com contas importadas continua válido no esquema', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    expect(() => EstadoCasoSchema.parse(JSON.parse(JSON.stringify(pendente)))).not.toThrow();
  });
});
