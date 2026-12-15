import { describe, expect, it } from 'vitest';
import { AcaoRecusada, executarAcao } from '../src/agent/acoes';
import { TodosFalharam } from '../src/agent/compat';
import { EstadoCasoSchema, type EstadoCaso } from '../src/agent/estado';
import { LLMFalso } from '../src/agent/fake';
import type { Deps } from '../src/agent/ferramentas';
import type { ClienteLLM, PedidoLLM } from '../src/agent/llm';
import { cnpjSinteticoDe, formatarCnpj } from '../src/core/cnpj';
import { reais } from '../src/core/money';
import { extratoDonaMaria } from '../src/fixtures/extrato';

const deps: Deps = { fetch: (async () => { throw new Error('sem rede nos testes'); }) as Deps['fetch'], extrato: () => extratoDonaMaria };
const AGORA = new Date('2026-12-15T14:30:00.000Z');

const CNPJ_DOCE_MEL = formatarCnpj(cnpjSinteticoDe('Distribuidora Doce Mel'));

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
  f2: [{ docId: 'f2', ehCobranca: true, credorNome: 'Distribuidora Doce Mel', credorDoc: CNPJ_DOCE_MEL, tipoCredor: 'fornecedor', descricao: 'açúcar, chocolate e embalagens', principalReais: 1540, vencimento: '2026-12-10', taxaMesPct: 1 }],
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

describe('conectar: o agente diz o que puxou e oferece manual, e-mail e anexo', () => {
  it('lista o que veio do Open Finance e oferece as quatro opções, nesta ordem', async () => {
    const r = await rodar({}, { tipo: 'conectar' });
    expect(r.resposta).toContain('Conectei os seus bancos pelo Open Finance');
    expect(r.resposta).toMatch(/3 contas, R\$\s6\.310,00 de saldo no total/);
    expect(r.resposta).toContain('A mais urgente: Enel, com aviso de corte de energia em 28/12/2026 (faltam 13 dias)');
    expect(r.resposta).toContain('2 dívidas que eu já conheço');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Manual', 'Procurar no meu e-mail', 'Anexar cobrança', 'Não preciso, pode continuar']);
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'abrir_conta_manual' }, { tipo: 'ler_email' }, { tipo: 'abrir_anexar' }, { tipo: 'fechar_levantamento' }]);
    // a explicação do que dá para anexar vai no texto do chat, não no botão
    expect(r.resposta).toContain('boleto em PDF');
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
    expect(r.resposta).toContain('Nada entra na lista sem a sua confirmação');
    expect(r.resposta).not.toMatch(/[—–]/);
    expect(imp.itens.every((d) => d.fonte === 'email' && d.selo === 'documento' && d.origemDetalhe?.startsWith('E-mail "'))).toBe(true);
  });

  it('a dona marca só algumas contas e corrige campos: entra só o que ela marcou, e o corrigido vale como dito por ela', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    const itens = pendente.importacao!.itens;
    const iAgua = itens.findIndex((d) => d.credorNome === 'Águas do Vale');
    const iNet = itens.findIndex((d) => d.credorNome === 'Net Fibra Empresas');
    const r = await rodar(pendente, { tipo: 'confirmar_importacao', selecao: [{ indice: iAgua, valorReais: 150.5, descricao: 'água do mês' }, { indice: iNet }] });
    expect(r.estado.dividas).toHaveLength(4);
    const agua = r.estado.dividas.find((d) => d.credorNome === 'Águas do Vale')!;
    expect(agua).toMatchObject({ principal: reais(150.5), descricao: 'água do mês', selo: 'dita_pelo_dono', fonte: 'email' });
    expect(agua.origemDetalhe).toContain('Corrigida por você');
    const net = r.estado.dividas.find((d) => d.credorNome === 'Net Fibra Empresas')!;
    expect(net.selo).toBe('documento');
    expect(r.estado.dividas.some((d) => d.credorNome === 'Gás Nova Chama')).toBe(false);
    expect(r.resposta).toContain('2 contas que você não marcou ficaram de fora');
    expect(r.estado.importacao).toBeNull();
  });

  it('seleção vazia, índice repetido, índice que não existe e CNPJ inválido são recusados', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    await expect(rodar(pendente, { tipo: 'confirmar_importacao', selecao: [] })).rejects.toThrow(/Marque pelo menos uma/);
    await expect(rodar(pendente, { tipo: 'confirmar_importacao', selecao: [{ indice: 0 }, { indice: 0 }] })).rejects.toThrow(/não está mais esperando/);
    await expect(rodar(pendente, { tipo: 'confirmar_importacao', selecao: [{ indice: 9 }] })).rejects.toThrow(/não está mais esperando/);
    await expect(rodar(pendente, { tipo: 'confirmar_importacao', selecao: [{ indice: 0, credorDoc: '11.111.111/1111-11' }] })).rejects.toThrow(/CNPJ/);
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
    expect(r.botoes?.map((b) => b.acao)).toEqual([{ tipo: 'abrir_conta_manual' }, { tipo: 'abrir_anexar' }, { tipo: 'fechar_levantamento' }]);
    expect(r.botoes?.at(-1)?.rotulo).toBe('Está completo, pode continuar');
    // ler de novo o que já foi lido é recusado, mas o chat continua com saídas
    const recusa = await rodar(r.estado, { tipo: 'ler_email' }).catch((x) => x);
    expect(recusa).toBeInstanceOf(AcaoRecusada);
    expect((recusa as AcaoRecusada).botoes?.map((b) => b.rotulo)).toContain('Manual');
  });

  it('"Agora não" não adiciona nada e deixa ler de novo', async () => {
    const e = await conectado();
    const pendente = (await rodar(e, { tipo: 'ler_email' })).estado;
    const r = await rodar(pendente, { tipo: 'descartar_importacao' });
    expect(r.estado.dividas).toHaveLength(2);
    expect(r.estado.importacao).toBeNull();
    expect(r.estado.importacoesFeitas).toEqual([]);
    expect(r.botoes?.map((b) => b.acao)[1]).toEqual({ tipo: 'ler_email' });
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

  it('não lê sem conectar', async () => {
    await expect(rodar({}, { tipo: 'ler_email' })).rejects.toThrow(AcaoRecusada);
  });

  it('com os modelos fora do ar, o código lê só o que tem forma fixa e avisa disso', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'ler_email' }, modelosForaDoAr);
    const imp = r.estado.importacao!;
    expect(imp.modo).toBe('regras');
    expect(imp.itens.map((d) => [d.credorNome, d.principal]).sort()).toEqual(
      [['Águas do Vale', reais(186.4)], ['Contabilidade Prisma', reais(380)], ['Gás Nova Chama', reais(420)], ['Net Fibra Empresas', reais(249.9)]].sort(),
    );
    expect(imp.repetidas).toEqual(['Enel']);
    const agua = imp.itens.find((d) => d.credorNome === 'Águas do Vale')!;
    expect(agua.vencimento).toBe('2026-12-02');
    expect(agua.prazoDuro).toEqual({ data: '2026-12-30', motivo: 'suspensão do fornecimento de água' });
    expect(imp.itens.find((d) => d.credorNome === 'Net Fibra Empresas')?.vencimento).toBe('2026-12-08');
    expect(imp.itens.find((d) => d.credorNome === 'Gás Nova Chama')?.prazoDuro).toBeNull(); // "sem o acerto não entregamos" não é data
    expect(imp.ignorados.map((x) => [x.titulo, x.suspeito])).toEqual(expect.arrayContaining([['ÚLTIMO AVISO: pague hoje ou será protestada', true], ['Comprovante: aluguel de dezembro recebido', false]]));
    expect(r.resposta).toContain('Os modelos de IA não responderam');
    expect(r.eventos.some((x) => x.tipo === 'guard' && x.regra === 'modelos')).toBe(true);
    expect(r.estado.dividas).toHaveLength(2); // nada entrou sem confirmar
  });

  it('com resposta fora do formato, também lê por regras (sem erro para a dona)', async () => {
    const e = await conectado();
    const llm = new LLMFalso(() => 'desculpe, não consegui montar o JSON');
    const r = await rodar(e, { tipo: 'ler_email' }, llm);
    expect(r.estado.importacao?.modo).toBe('regras');
    expect(r.estado.importacao?.itens).toHaveLength(4);
  });

  it('aceita a saída do modelo "torta": números em texto, data em dd/mm/aaaa, tipo em maiúscula, 0 no lugar de null', async () => {
    const e = await conectado();
    const llm = leitorBom((id, itens) =>
      id === 'e1'
        ? [{ docId: 'e1', ehCobranca: 'true', credorNome: 'Águas do Vale', tipoCredor: 'AGUA', descricao: 'fatura de novembro', principalReais: '186,40', vencimento: '02/12/2026', taxaMesPct: 0, prazoDuro: { data: '30/12/2026', motivo: 'suspensão' }, credorDoc: '' }]
        : id === 'e2'
          ? [{ docId: 'e2', ehCobranca: true, credorNome: 'Net Fibra Empresas', tipoCredor: 'internet-inventado', descricao: null, principalReais: 249.9, vencimento: '', taxaMesPct: '' }]
          : itens,
    );
    const r = await rodar(e, { tipo: 'ler_email' }, llm);
    const imp = r.estado.importacao!;
    const agua = imp.itens.find((d) => d.credorNome === 'Águas do Vale')!;
    expect(agua).toMatchObject({ principal: reais(186.4), vencimento: '2026-12-02', tipoCredor: 'agua' });
    expect(agua.prazoDuro?.data).toBe('2026-12-30');
    expect(imp.itens.find((d) => d.credorNome === 'Net Fibra Empresas')).toMatchObject({ principal: reais(249.9), tipoCredor: 'outro', vencimento: null });
    expect(imp.modo).toBe('modelo');
  });

  it('um item torto não derruba os outros', async () => {
    const e = await conectado();
    const llm = leitorBom((id, itens) => (id === 'e3' ? [42, null, 'lixo', ...itens] : itens));
    const r = await rodar(e, { tipo: 'ler_email' }, llm);
    expect(r.estado.importacao?.itens).toHaveLength(4);
    expect(r.estado.importacao?.modo).toBe('modelo');
  });

  it('erro inesperado na leitura: nada entra e o chat oferece tentar de novo e as outras saídas', async () => {
    const e = await conectado();
    const quebrado: ClienteLLM = { async gerar() { throw new Error('boom'); } };
    const recusa = await rodar(e, { tipo: 'ler_email' }, quebrado).catch((x) => x);
    expect(recusa).toBeInstanceOf(AcaoRecusada);
    expect((recusa as AcaoRecusada).message).toMatch(/Nada foi adicionado/);
    const botoes = (recusa as AcaoRecusada).botoes!;
    expect(botoes[0]).toEqual({ rotulo: 'Tentar de novo', acao: { tipo: 'ler_email' } });
    expect(botoes.map((b) => b.rotulo)).toEqual(expect.arrayContaining(['Manual', 'Anexar cobrança']));
  });

  it('os botões que só abrem tela no aparelho não são ações do servidor', async () => {
    const e = await conectado();
    await expect(rodar(e, { tipo: 'abrir_anexar' })).rejects.toThrow(AcaoRecusada);
    await expect(rodar(e, { tipo: 'abrir_conta_manual' })).rejects.toThrow(AcaoRecusada);
  });
});

describe('anexos de exemplo (leitura simulada): caderno e boleto em PDF', () => {
  it('caderno: acha as contas legíveis e guarda a borrada como conta a completar, sem inventar o valor', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'ler_anexo', exemplo: 'caderno' });
    const imp = r.estado.importacao!;
    expect(imp.itens.map((d) => d.credorNome).sort()).toEqual(['Sr. João (mercadinho)', 'Zé das Embalagens']);
    expect(imp.incompletas).toHaveLength(1);
    expect(imp.incompletas[0]).toMatchObject({ credorNome: 'Dona Nair (ovos)', descricao: 'ovos da granja', fonte: 'foto' });
    expect(imp.duvidas.join(' ')).toContain('Dona Nair');
    expect(imp.itens.every((d) => d.fonte === 'foto' && d.origemDetalhe?.startsWith('Foto do caderno do fiado'))).toBe(true);
    expect(imp.itens.find((d) => d.credorNome === 'Zé das Embalagens')?.prazoDuro).toBeNull(); // combinar uma data não é prazo duro
    expect(r.eventos.some((x) => x.tipo === 'tool_call' && x.ferramenta === 'ler_anexo')).toBe(true);
    // a dona pode completar a Dona Nair direto do chat
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Adicionar 2 contas', 'Completar Dona Nair (ovos)', 'Agora não']);
    expect(r.botoes?.[1].acao).toEqual({ tipo: 'abrir_conta_manual', indice: 0 });
    expect(r.resposta).not.toMatch(/exemplo|simulad/);
  });

  it('boleto em PDF: traz fornecedor com CNPJ e a taxa que estão escritos', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'ler_anexo', exemplo: 'boleto_pdf' });
    expect(r.estado.importacao!.itens).toHaveLength(1);
    const d = r.estado.importacao!.itens[0];
    expect(d).toMatchObject({ credorNome: 'Distribuidora Doce Mel', principal: reais(1540), taxaMes: 0.01, vencimento: '2026-12-10', fonte: 'pdf' });
    expect(d.credorDoc).toBe(CNPJ_DOCE_MEL);
    expect(d.origemDetalhe).toContain('Boleto em PDF');
  });

  it('CNPJ que o modelo inventou, sem estar no documento, é descartado', async () => {
    const e = await conectado();
    const llm = leitorBom((id, itens) => (id === 'f2' ? [{ ...(itens[0] as object), credorDoc: formatarCnpj(cnpjSinteticoDe('Outra Empresa')) }] : itens));
    const r = await rodar(e, { tipo: 'ler_anexo', exemplo: 'boleto_pdf' }, llm);
    expect(r.estado.importacao!.itens[0].credorDoc).toBeNull();
  });

  it('sem modelo, o código lê o caderno e o PDF do mesmo jeito', async () => {
    const e = await conectado();
    const c = await rodar(e, { tipo: 'ler_anexo', exemplo: 'caderno' }, modelosForaDoAr);
    expect(c.estado.importacao?.modo).toBe('regras');
    expect(c.estado.importacao?.itens.map((d) => [d.credorNome, d.principal]).sort()).toEqual([['Sr. João', reais(800)], ['Zé das Embalagens', reais(215)]].sort());
    expect(c.estado.importacao?.itens.find((d) => d.credorNome === 'Zé das Embalagens')).toMatchObject({ vencimento: '2026-12-20', prazoDuro: null });
    expect(c.estado.importacao?.incompletas.map((x) => x.credorNome)).toEqual(['Dona Nair']);
    const b = await rodar(e, { tipo: 'ler_anexo', exemplo: 'boleto_pdf' }, modelosForaDoAr);
    expect(b.estado.importacao?.itens[0]).toMatchObject({ credorNome: 'Distribuidora Doce Mel', principal: reais(1540), taxaMes: 0.01, vencimento: '2026-12-10', credorDoc: CNPJ_DOCE_MEL, tipoCredor: 'fornecedor' });
  });
});

describe('conta na mão e conta a completar', () => {
  it('manual: adiciona com origem "dita por você", sem CNPJ vira informal e o chat volta às opções', async () => {
    const e = await conectado();
    const r = await rodar(e, { tipo: 'adicionar_conta', credorNome: 'Dona Nair', descricao: 'ovos da granja', valorReais: 320 });
    expect(r.estado.dividas).toHaveLength(3);
    const d = r.estado.dividas.find((x) => x.credorNome === 'Dona Nair')!;
    expect(d).toMatchObject({ principal: reais(320), selo: 'dita_pelo_dono', fonte: 'declarada', tipoCredor: 'informal', vencimento: null, taxaMes: null });
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Manual', 'Procurar no meu e-mail', 'Anexar cobrança', 'Não preciso, pode continuar']);
    expect(r.resposta).not.toMatch(/[—–]/);
  });

  it('com CNPJ válido vira credor de rede; CNPJ inválido ou conta repetida é barrado', async () => {
    const e = await conectado();
    const cnpj = formatarCnpj(cnpjSinteticoDe('Papelaria Boa Letra'));
    const r = await rodar(e, { tipo: 'adicionar_conta', credorNome: 'Papelaria Boa Letra', valorReais: 90, credorDoc: cnpj, taxaMesPct: 2, vencimento: '2026-12-20' });
    expect(r.estado.dividas.find((x) => x.credorNome === 'Papelaria Boa Letra')).toMatchObject({ tipoCredor: 'fornecedor', credorDoc: cnpj, taxaMes: 0.02, vencimento: '2026-12-20' });
    await expect(rodar(e, { tipo: 'adicionar_conta', credorNome: 'X', valorReais: 10, credorDoc: '11.111.111/1111-11' })).rejects.toThrow(/CNPJ/);
    await expect(rodar(r.estado, { tipo: 'adicionar_conta', credorNome: 'Papelaria Boa Letra', valorReais: 90 })).rejects.toThrow(/já está/);
  });

  it('completar a Dona Nair do caderno: já vem preenchido o que o agente leu, e o valor é dela', async () => {
    const e = await conectado();
    const lido = (await rodar(e, { tipo: 'ler_anexo', exemplo: 'caderno' })).estado;
    const r = await rodar(lido, { tipo: 'adicionar_conta', indice: 0, credorNome: 'Dona Nair (ovos)', valorReais: 320, recorrente: true });
    const d = r.estado.dividas.find((x) => x.credorNome === 'Dona Nair (ovos)')!;
    expect(d).toMatchObject({ principal: reais(320), selo: 'dita_pelo_dono', fonte: 'foto', descricao: 'ovos da granja', recorrente: true });
    expect(d.origemDetalhe).toContain('O valor foi informado por você');
    // as outras duas contas continuam esperando a confirmação; a lista de incompletas esvaziou
    expect(r.estado.importacao?.incompletas).toHaveLength(0);
    expect(r.estado.importacao?.itens).toHaveLength(2);
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Adicionar 2 contas', 'Agora não']);
    const fim = await rodar(r.estado, { tipo: 'confirmar_importacao' });
    expect(fim.estado.importacao).toBeNull();
    expect(fim.estado.importacoesFeitas).toEqual(['caderno']);
    expect(fim.estado.dividas).toHaveLength(5);
  });

  it('confirmar com conta ainda por completar mantém a leitura aberta e não gasta a origem', async () => {
    const e = await conectado();
    const lido = (await rodar(e, { tipo: 'ler_anexo', exemplo: 'caderno' })).estado;
    const r = await rodar(lido, { tipo: 'confirmar_importacao' });
    expect(r.estado.dividas).toHaveLength(4);
    expect(r.estado.importacao?.itens).toHaveLength(0);
    expect(r.estado.importacao?.incompletas).toHaveLength(1);
    expect(r.estado.importacoesFeitas).toEqual([]);
    expect(r.botoes?.map((b) => b.rotulo)).toEqual(['Completar Dona Nair (ovos)', 'Agora não']);
    const fim = await rodar(r.estado, { tipo: 'adicionar_conta', indice: 0, credorNome: 'Dona Nair (ovos)', valorReais: 320 });
    expect(fim.estado.importacao).toBeNull();
    expect(fim.estado.importacoesFeitas).toEqual(['caderno']);
    expect(fim.botoes?.map((b) => b.rotulo)).toContain('Está completo, pode continuar');
  });

  it('conta marcada como recorrente volta no mês seguinte para a dona só conferir o valor', async () => {
    let e = await conectado();
    e = { ...e, dividas: e.dividas.map((d) => (d.credorNome === 'Enel' ? { ...d, recorrente: true } : d)) };
    e = (await rodar(e, { tipo: 'objetivo', objetivo: 'evitar_corte' })).estado;
    e = (await rodar(e, { tipo: 'aprovar', cenario: 'prazo_primeiro' })).estado;
    e = (await rodar(e, { tipo: 'ver_respostas' })).estado;
    e = (await rodar(e, { tipo: 'fechar_acordos' })).estado;
    for (const a of [...e.acordos]) e = (await rodar(e, { tipo: 'pagamento', dividaId: a.dividaId, resultado: 'pago' })).estado;
    const r = await rodar(e, { tipo: 'avancar_mes' });
    const imp = r.estado.importacao!;
    expect(imp.origem).toBe('recorrente');
    expect(imp.incompletas).toHaveLength(1);
    expect(imp.incompletas[0]).toMatchObject({ credorNome: 'Enel', ultimoValorReais: 1200, recorrente: true });
    expect(r.resposta).toContain('Contas que se repetem');
    // a dona confere o valor deste mês e a conta volta ao caso, ainda recorrente
    const novo = await rodar(r.estado, { tipo: 'adicionar_conta', indice: 0, credorNome: 'Enel', valorReais: 1350, recorrente: true });
    expect(novo.estado.dividas.find((d) => d.credorNome === 'Enel')).toMatchObject({ principal: reais(1350), recorrente: true });
    expect(novo.estado.importacao).toBeNull();
  });
});

describe('jornada completa: banco + e-mail + caderno + boleto, depois o plano', () => {
  it('junta 10 contas de 5 origens e o plano continua cabendo no limite', async () => {
    let e = await conectado();
    for (const acao of [{ tipo: 'ler_email' }, { tipo: 'ler_anexo', exemplo: 'caderno' }, { tipo: 'ler_anexo', exemplo: 'boleto_pdf' }]) {
      e = (await rodar(e, acao)).estado;
      e = (await rodar(e, { tipo: 'confirmar_importacao' })).estado;
      // a Dona Nair do caderno ficou para completar: a dona lança o valor antes de seguir
      if (e.importacao) e = (await rodar(e, { tipo: 'adicionar_conta', indice: 0, credorNome: 'Dona Nair (ovos)', valorReais: 320 })).estado;
    }
    expect(e.importacao).toBeNull();
    expect(e.dividas).toHaveLength(10);
    expect(new Set(e.dividas.map((d) => d.fonte))).toEqual(new Set(['boleto', 'open_finance', 'email', 'foto', 'pdf']));
    expect(new Set(e.dividas.map((d) => d.id)).size).toBe(10);
    const fechado = await rodar(e, { tipo: 'fechar_levantamento' });
    // as três linhas, na ordem pedida, e a escolha de deixar o agente decidir
    expect(fechado.botoes?.map((b) => b.rotulo)).toEqual(['Não parar o negócio', 'Menos credores', 'Parar o acúmulo de juros', 'O que sugere?']);
    expect(fechado.resposta).toContain('O que você escolher pesa mais');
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
