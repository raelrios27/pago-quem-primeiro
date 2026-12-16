'use client';

import { useEffect, useRef, useState } from 'react';
import type { EstadoCaso, PlanoVisivel } from '../src/agent/estado';
import { ROTULO_OBJETIVO, type Objetivo } from '../src/core/objetivo';
import { DATA_DA_SIMULACAO, dataBR } from '../src/core/retrato';
import { CATEGORIAS, type CategoriaId, type RespostaCobertura } from '../src/core/cobertura';
import type { Evento } from '../src/agent/trilha';
import { ATRASO_DO_PASSO_MS, MAX_PASSOS_COM_ATRASO, proximoPasso, type Passo } from '../src/agent/passos';
import { Trabalhando } from './trabalhando';
import { ABA_DA_ACAO, ABERTURA, CARTAO_DA_ACAO, CASO_VAZIO, EXEMPLO, Rico, brl, curto, pedeReiniciar, type Caso, type Cartao, type Item, type Lancamento, type Msg } from './util';
import { Demanda, PainelCobertura, PainelCredor, PainelRetrato, PainelTrilha, Roda, type OpcoesPagamento } from './paineis';
import { CartaoAcordos, CartaoPagamentoDireto, CartaoPagamentos, CartaoPropostas, CartaoRetrato, CartoesSugestoes } from './cartoes';
import { CartaoImportacao, FolhaAnexar, FormularioConta, type DadosDaConta, type SelecaoDaLeitura } from './origem';
import { textoDaOferta } from './proposta';
import { ConteudoNumero, Numeros, Sheet, TITULO_NUMERO, type QualNumero } from './ui';

type QualSheet = QualNumero | 'bastidores' | 'ajustar' | 'cobertura' | 'trilha' | 'anexar' | 'conta';

export default function Pagina() {
  const [msgs, setMsgs] = useState<Msg[]>([ABERTURA]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [passos, setPassos] = useState<Passo[]>([]);
  const passosRef = useRef<Passo[]>([]); // espelho de `passos` para decidir, fora da renderização, se entrou etapa nova
  const comAtraso = useRef(0); // quantas etapas deste turno já esperaram o seu tempo
  const [plano, setPlano] = useState<PlanoVisivel | null>(null);
  const [trilha, setTrilha] = useState<Item[]>([]);
  const [sheet, setSheet] = useState<QualSheet | null>(null);
  const [focoPagar, setFocoPagar] = useState<string | null>(null); // dívida que o cartão "Pagar direto" abre já aberta
  const [leitura, setLeitura] = useState<SelecaoDaLeitura>({ selecao: [], invalida: false });
  const [contaIndice, setContaIndice] = useState<number | undefined>(undefined); // conta incompleta que o formulário está completando
  const [menu, setMenu] = useState(false);
  const [lado, setLado] = useState<'credor' | 'serasa' | 'tempo'>('credor');
  const cartaoDaVez = useRef<Cartao | null>(null);
  const [caso, setCaso] = useState<Caso>(CASO_VAZIO);
  const [estadoCaso, setEstadoCaso] = useState<EstadoCaso | null>(null);
  const [cadastrados, setCadastrados] = useState<string[]>([]); // credores que já confirmaram o cadastro (simulado, só nesta tela)
  const estado = useRef<unknown>({});
  const turno = useRef(0);
  const fim = useRef<HTMLDivElement>(null);

  // No começo, desce até o fim (para ver "trabalhando"). No fim, leva o começo da resposta para a vista.
  const rolar = (aoFim = false) =>
    setTimeout(() => {
      if (!aoFim) return fim.current?.scrollIntoView({ behavior: 'smooth' });
      const falas = document.querySelectorAll('.chat > .msg.agente');
      falas[falas.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);

  function novoCaso() {
    estado.current = {};
    turno.current = 0;
    setMsgs([ABERTURA]);
    setCaso(CASO_VAZIO);
    setEstadoCaso(null);
    setCadastrados([]);
    setSheet(null);
    setMenu(false);
    setPlano(null);
    setTrilha([]);
    limparPassos();
    setTexto('');
  }

  const dormir = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  function limparPassos() {
    passosRef.current = [];
    comAtraso.current = 0;
    setPassos([]);
  }
  async function aoEvento(e: Record<string, any>) {
    if (e.tipo === 'resultado') {
      limparPassos(); // o passo a passo sai no mesmo instante em que a resposta entra
      estado.current = e.estado;
      setEstadoCaso(e.estado as EstadoCaso);
      setCaso({
        onda: e.estado.onda ?? 1,
        propostas: e.estado.negociacao?.propostas ?? null,
        acordos: e.estado.acordos ?? [],
        cobertura: e.estado.cobertura ?? {},
        dividas: (e.estado.dividas ?? []).map((d: Record<string, any>) => ({ id: d.id, credor: d.credorNome, principal: d.principal })),
      });
      setPlano(e.plano ?? null);
      const voltouAoPlano = e.acaoExecutada === 'cancelar' && !e.estado.negociacao && !!e.plano;
      const cartao: Cartao | undefined = e.semCartao ? undefined : voltouAoPlano ? 'sugestoes' : cartaoDaVez.current ?? (e.acaoExecutada ? CARTAO_DA_ACAO[String(e.acaoExecutada)] : undefined) ?? (e.plano && !e.estado.negociacao && (e.estado.acordos ?? []).length === 0 ? 'sugestoes' : undefined);
      cartaoDaVez.current = null;
      setMsgs((m) => [...m, { de: 'agente', texto: e.resposta, opcoes: e.pergunta?.opcoes, botoes: e.botoes?.length ? e.botoes : undefined, tom: e.modoSeguro ? 'seguro' : undefined, cartao }]);
      return;
    }
    if (e.tipo === 'erro') {
      limparPassos();
      cartaoDaVez.current = null;
      setMsgs((m) => [...m, { de: 'agente', texto: e.mensagem, tom: 'erro', botoes: e.botoes?.length ? e.botoes : undefined }]);
      if (e.detalhe) setTrilha((t) => [...t, { tipo: 'guard', regra: 'modelos', motivo: (e.detalhe as string[]).join(' | '), acao: 'alerta' }]);
      return;
    }
    if (e.tipo === 'plan') setPlano(e.plano);
    setTrilha((t) => [...t, e as Evento]);
    // Cada etapa nova fica um tempo na tela antes da próxima (ou da resposta). Só as primeiras esperam, para a conta não crescer sem fim.
    const r = proximoPasso(passosRef.current, e as Evento);
    if (!r.novo) return;
    passosRef.current = r.passos;
    setPassos(r.passos);
    if (comAtraso.current < MAX_PASSOS_COM_ATRASO) {
      comAtraso.current += 1;
      await dormir(ATRASO_DO_PASSO_MS);
    }
  }

  async function transmitir(url: string, corpo: unknown) {
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
      if (!res.ok || !res.body) {
        const r = await res.json().catch(() => ({ erro: 'Não consegui falar com o servidor.' }));
        setMsgs((m) => [...m, { de: 'agente', texto: r.erro ?? 'Não consegui falar com o servidor.', tom: 'erro' }]);
        return;
      }
      const leitor = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await leitor.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const bloco = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (bloco.startsWith('data: ')) await aoEvento(JSON.parse(bloco.slice(6)));
        }
      }
    } catch {
      const acaoPerdida = (corpo as { acao?: Record<string, unknown> } | null)?.acao;
      setMsgs((m) => [...m, { de: 'agente', texto: 'A conexão caiu no meio do caminho. Nada foi enviado a ninguém.', tom: 'erro', botoes: acaoPerdida ? [{ rotulo: 'Tentar de novo', acao: acaoPerdida }] : undefined }]);
    }
  }

  async function iniciar(rotuloDono: string, url: string, corpo: unknown, aoTerminar?: () => void) {
    if (!carregando && url === '/api/turn') cartaoDaVez.current = null;
    if (carregando) return;
    turno.current += 1;
    setMsgs((m) => [...m.map((x) => ({ ...x, opcoes: undefined, botoes: undefined })), { de: 'dono', texto: rotuloDono }]);
    setTrilha((x) => [...x, { tipo: 'turno', n: turno.current, texto: curto(rotuloDono, 80) }]);
    limparPassos();
    setCarregando(true);
    rolar();
    await transmitir(url, corpo);
    setCarregando(false);
    limparPassos();
    aoTerminar?.();
    rolar(true);
  }

  const enviar = (conteudo: string) => {
    const t = conteudo.trim();
    if (!t) return;
    // "Limpar o chat" e "reiniciar" zeram tudo, na hora, sem passar pelo modelo (o dono pediu esse comando de forma explícita).
    if (pedeReiniciar(t)) return novoCaso();
    setTexto('');
    return iniciar(t, '/api/turn', { estado: estado.current, mensagem: t });
  };

  const agir = (rotulo: string, acao: Record<string, unknown>, _depois?: string) => {
    // Estes botões só abrem uma tela aqui no aparelho: não vão ao servidor.
    if (acao.tipo === 'abrir_anexar') return setSheet('anexar');
    if (acao.tipo === 'abrir_conta_manual') { setContaIndice(typeof acao.indice === 'number' ? acao.indice : undefined); return setSheet('conta'); }
    if (acao.tipo === 'como_pagar') setFocoPagar(typeof acao.dividaId === 'string' ? acao.dividaId : null);
    if (!carregando) cartaoDaVez.current = CARTAO_DA_ACAO[String(acao.tipo)] ?? null;
    return iniciar(rotulo, '/api/acao', { estado: estado.current, acao });
  };

  const cobrir = (cat: CategoriaId, resposta: RespostaCobertura, l?: Lancamento) => {
    const c = CATEGORIAS.find((x) => x.id === cat)!;
    const dito = resposta === 'tenho' && l ? `tenho (${l.credorNome}, ${brl(Math.round(l.valorReais * 100))})` : resposta === 'tenho' ? 'tenho' : resposta === 'nao_tenho' ? 'não tenho' : 'não sei';
    return iniciar(`Sobre "${c.titulo}": ${dito}`, '/api/acao', { estado: estado.current, acao: { tipo: 'cobertura', categoria: cat, resposta, ...l } });
  };

  const conectar = () => agir('Conecto as minhas contas (simulado)', { tipo: 'conectar' }, 'retrato');
  const pagarDireto = (dividaId: string, nome: string) => agir(`Já paguei ${nome}`, { tipo: 'simular_pagamento_direto', dividaId });
  const pedirObjetivo = (o: Objetivo) => agir(ROTULO_OBJETIVO[o], { tipo: 'objetivo', objetivo: o }, 'plano');
  const editarCaixa = (campo: 'entradas' | 'saidasEssenciais' | 'parcelasEmCurso', valorReais: number, nome: string) => agir(`Mudo "${nome}" para ${brl(Math.round(valorReais * 100))}`, { tipo: 'editar_caixa', campo, valorReais }, 'retrato');
  const credorResponde = (nomeCredor: string, dividaId: string, decisao: 'aceitar' | 'contrapropor' | 'recusar', entradaReais?: number, parcelas?: number) =>
    agir(decisao === 'aceitar' ? `Como ${nomeCredor}: aceito a proposta` : decisao === 'recusar' ? `Como ${nomeCredor}: recuso a proposta` : `Como ${nomeCredor}: contraponho com entrada de ${brl(Math.round((entradaReais ?? 0) * 100))} e ${parcelas} parcelas`, { tipo: 'credor_responde', dividaId, decisao, entradaReais, parcelas }, 'credor');
  const cancelarItens = (dividaIds: string[], nomes: string[], rotulo: string) => agir(`${rotulo}: ${nomes.join(', ')}`, { tipo: 'cancelar', dividaIds });
  const somarReceita = (descricao: string, valorReais: number) => agir(`Acrescento a receita "${descricao}" (${brl(Math.round(valorReais * 100))} por mês)`, { tipo: 'adicionar_receita', descricao, valorReais }, 'retrato');

  const ultimo = (c: Cartao) => msgs.map((m) => m.cartao).lastIndexOf(c);
  const ocupado = carregando;
  const [secaoAjuste, setSecaoAjuste] = useState<'dividas' | 'caixa'>('dividas');
  const abrirAjuste = (s: 'dividas' | 'caixa' = 'dividas') => { setSecaoAjuste(s); setSheet('ajustar'); };
  const aprovarCenario = (id: string, nome: string, ajustes?: { dividaId: string; entradaReais: number; parcelas: number; totalReais?: number }[], unica?: boolean) =>
    agir(ajustes ? `Mando ${unica ? 'a proposta' : 'as propostas'} "${nome}" com os valores que escolhi` : `Mando ${unica ? 'a proposta' : 'as propostas'} "${nome}"`, { tipo: 'aprovar', cenario: id, ...(ajustes ? { ajustes } : {}) });
  const pagar = (a: { dividaId: string; credor: string }, resultado: 'pago' | 'nao_pago', opcoes?: OpcoesPagamento) =>
    agir(
      resultado === 'pago'
        ? opcoes?.adulterado
          ? `Tento pagar ${a.credor} com um boleto adulterado`
          : opcoes?.meio === 'por_fora'
            ? `Paguei ${a.credor} por fora (comprovante: ${opcoes.comprovante})`
            : opcoes?.meio === 'conta_serasa'
              ? `Pago ${a.credor} pela conta digital Serasa (simulado)`
              : `Paguei ${a.credor}`
        : `Simulo que não paguei ${a.credor}`,
      { tipo: 'pagamento', dividaId: a.dividaId, resultado, ...(opcoes?.adulterado ? { adulterado: true } : {}), ...(opcoes?.meio ? { meio: opcoes.meio } : {}), ...(opcoes?.comprovante ? { comprovante: opcoes.comprovante } : {}) },
    );
  const decidirContra = (p: { credor: string; dividaId: string }, decisao: 'aceitar' | 'recusar') =>
    agir(decisao === 'aceitar' ? `Aceito a contraproposta de ${p.credor}` : `Recuso a contraproposta de ${p.credor}`, { tipo: 'contraproposta', dividaId: p.dividaId, decisao });
  const movimentos = estadoCaso?.movimentos ?? [];

  // Enquanto a Meza trabalha, a última etapa fica sempre à vista. Desce até o fim da página (onde o campo de escrever
  // fica abaixo da conversa, e não por cima dela) e repete a cada vez que a conversa cresce: etapa nova, aviso de demora.
  useEffect(() => {
    if (!carregando) return;
    const chat = fim.current?.parentElement;
    if (!chat) return;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const descer = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduzido ? 'auto' : 'smooth' });
    descer();
    const observador = new ResizeObserver(descer);
    observador.observe(chat);
    return () => observador.disconnect();
  }, [carregando]);

  useEffect(() => {
    if (!menu) return;
    const fechar = () => setMenu(false);
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setMenu(false); };
    window.addEventListener('click', fechar);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('click', fechar); window.removeEventListener('keydown', esc); };
  }, [menu]);

  return (
    <>
      <div className="cabeca">
        <div className="proto">Protótipo do case · dados sintéticos · não é um produto Serasa</div>
        <div className="topo">
          <h1>
            Pago quem primeiro
            <span className="data-sim">simulação em {dataBR(DATA_DA_SIMULACAO)}</span>
          </h1>
          <div className="acoes-topo">
            <button type="button" className="btn-suave" onClick={() => setSheet('bastidores')}><span className="longo">Simular outro lado</span><span className="curto">Simular</span></button>
            <button type="button" className="btn-suave so-icone" aria-label="Mais opções" aria-expanded={menu} onClick={(ev) => { ev.stopPropagation(); setMenu((v) => !v); }}>⋯</button>
            {menu && (
              <div className="menu" onClick={(ev) => ev.stopPropagation()}>
                <button type="button" onClick={() => { setMenu(false); abrirAjuste('dividas'); }}>Ajustar dívidas e caixa</button>
                <button type="button" onClick={() => { setMenu(false); setSheet('cobertura'); }}>Conferir o que falta</button>
                <button type="button" onClick={() => { setMenu(false); setSheet('trilha'); }}>Trilha do agente ({trilha.length})</button>
                <hr />
                <button type="button" disabled={carregando} onClick={() => { setMenu(false); setTexto(EXEMPLO); }}>Contar por texto</button>
                <button type="button" disabled={carregando} onClick={() => { setMenu(false); novoCaso(); }}>Novo caso</button>
              </div>
            )}
          </div>
        </div>
        <Numeros e={estadoCaso} abrir={setSheet} />
      </div>

      <main className="chat" aria-label="Conversa">
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.de} ${m.tom ?? ''}`}>
            {m.de === 'dono' ? (
              m.texto
            ) : (
              <div className="fala-agente">
                <div><Rico texto={m.texto} /></div>
                {m.cartao === 'retrato' && ultimo('retrato') === i && estadoCaso && <CartaoRetrato e={estadoCaso} ajustar={() => abrirAjuste('dividas')} />}
                {m.cartao === 'importacao' && ultimo('importacao') === i && <CartaoImportacao key={estadoCaso?.importacao?.origem ?? 'sem'} imp={estadoCaso?.importacao ?? null} completar={(k) => agir('Completar', { tipo: 'abrir_conta_manual', indice: k })} aoMudar={setLeitura} />}
                {m.cartao === 'sugestoes' && ultimo('sugestoes') === i && plano && <CartoesSugestoes plano={plano} caso={caso} e={estadoCaso} ocupado={ocupado} aprovar={aprovarCenario} pedirObjetivo={pedirObjetivo} />}
                {m.cartao === 'pagamento_direto' && ultimo('pagamento_direto') === i && <CartaoPagamentoDireto key={i} e={estadoCaso} foco={focoPagar} ocupado={ocupado} pagarDireto={pagarDireto} />}
                {m.cartao === 'propostas' && ultimo('propostas') === i && (
                  <CartaoPropostas
                    caso={caso}
                    e={estadoCaso}
                    ocupado={ocupado}
                    decidir={decidirContra}
                    fechar={() => agir('Fecho os acordos aceitos', { tipo: 'fechar_acordos' })}
                    voltar={() => agir('Cancelo e volto ao plano', { tipo: 'voltar_ao_plano' })}
                    comBotoes={i === msgs.length - 1 && !!m.botoes?.length}
                  />
                )}
                {m.cartao === 'acordos' && ultimo('acordos') === i && <CartaoAcordos e={estadoCaso} ocupado={ocupado} cancelar={cancelarItens} />}
                {m.cartao === 'recomeco' && ultimo('recomeco') === i && (
                  <>
                    {caso.acordos.length > 0 && <CartaoPagamentos caso={caso} movimentos={movimentos} ocupado={ocupado} pagar={pagar} avancar={() => agir('Avanço o mês', { tipo: 'avancar_mes' })} />}
                    {estadoCaso && estadoCaso.dividas.length > 0 && <CartaoRetrato e={estadoCaso} ajustar={() => abrirAjuste('dividas')} />}
                  </>
                )}
                {m.cartao === 'pagamentos' && ultimo('pagamentos') === i && <CartaoPagamentos caso={caso} movimentos={movimentos} ocupado={ocupado} pagar={pagar} avancar={() => agir('Avanço o mês', { tipo: 'avancar_mes' })} />}
                {i === msgs.length - 1 && m.botoes && m.botoes.filter((b) => !(m.cartao === 'propostas' && b.acao.tipo === 'contraproposta')).length > 0 && (
                  <div className="opcoes">
                    {m.botoes.filter((b) => !(m.cartao === 'propostas' && b.acao.tipo === 'contraproposta')).map((b) => {
                      // "Adicionar N contas": vale o que a dona marcou e corrigiu no cartão, não o que o servidor sugeriu.
                      if (b.acao.tipo === 'confirmar_importacao' && estadoCaso?.importacao && estadoCaso.importacao.itens.length > 0) {
                        const n = leitura.selecao.length;
                        const rot = n === 0 ? 'Marque ao menos uma conta' : `Adicionar ${n} ${n === 1 ? 'conta' : 'contas'}`;
                        return (
                          <button key="confirmar" type="button" className="opcao" disabled={carregando || n === 0 || leitura.invalida} onClick={() => agir(rot, { tipo: 'confirmar_importacao', selecao: leitura.selecao })}>
                            {rot}
                          </button>
                        );
                      }
                      return (
                        <button key={b.rotulo} type="button" className="opcao" disabled={carregando} onClick={() => agir(b.rotulo, b.acao)}>
                          {b.rotulo}
                        </button>
                      );
                    })}
                  </div>
                )}
                {i === msgs.length - 1 && m.opcoes && m.opcoes.length > 0 && (
                  <div className="opcoes">
                    {m.opcoes.map((o) => (
                      <button key={o} type="button" className="opcao" disabled={carregando} onClick={() => enviar(o)}>
                        {o}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {carregando && passos.length > 0 && <Trabalhando passos={passos} />}
        <div ref={fim} />
      </main>

      <div className="compositor">
        <form onSubmit={(ev) => { ev.preventDefault(); enviar(texto); }}>
          <textarea
            value={texto}
            onChange={(ev) => setTexto(ev.target.value)}
            onInput={(ev) => { ev.currentTarget.style.height = 'auto'; ev.currentTarget.style.height = `${Math.min(ev.currentTarget.scrollHeight, 140)}px`; }}
            onKeyDown={(ev) => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); enviar(texto); } }}
            rows={1}
            maxLength={4000}
            placeholder="Escreva aqui…"
            aria-label="Mensagem"
            name="mensagem"
            autoComplete="off"
          />
          <button className="enviar" type="submit" disabled={carregando || !texto.trim()} aria-label="Enviar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </form>
      </div>

      <Sheet aberto={sheet === 'deve' || sheet === 'caixa' || sheet === 'limite'} aoFechar={() => setSheet(null)} titulo={sheet === 'deve' || sheet === 'caixa' || sheet === 'limite' ? TITULO_NUMERO[sheet] : ''}>
        {(sheet === 'deve' || sheet === 'caixa' || sheet === 'limite') && <ConteudoNumero q={sheet} e={estadoCaso} ajustar={abrirAjuste} />}
      </Sheet>

      <Sheet aberto={sheet === 'anexar'} aoFechar={() => setSheet(null)} titulo="Anexar cobrança">
        {sheet === 'anexar' && (
          <FolhaAnexar
            feitas={estadoCaso?.importacoesFeitas ?? []}
            ocupado={carregando}
            escolher={(exemplo) => { setSheet(null); agir(exemplo === 'caderno' ? 'Anexo a foto do caderno (exemplo)' : 'Anexo o boleto em PDF (exemplo)', { tipo: 'ler_anexo', exemplo }); }}
          />
        )}
      </Sheet>

      <Sheet aberto={sheet === 'conta'} aoFechar={() => setSheet(null)} titulo={contaIndice !== undefined ? 'Completar esta conta' : 'Lançar uma conta'}>
        {sheet === 'conta' && (
          <FormularioConta
            key={contaIndice ?? 'nova'}
            pre={contaIndice !== undefined ? (estadoCaso?.importacao?.incompletas[contaIndice] ?? null) : null}
            indice={contaIndice}
            ocupado={carregando}
            enviar={(d: DadosDaConta) => {
              setSheet(null);
              agir(`Lanço ${d.credorNome ?? `a conta do CNPJ ${d.credorDoc ?? ''}`.trim()}: ${brl(Math.round(d.valorReais * 100))}`, {
                tipo: 'adicionar_conta',
                ...(d.indice !== undefined ? { indice: d.indice } : {}),
                ...(d.credorNome ? { credorNome: d.credorNome } : {}),
                descricao: d.descricao,
                valorReais: d.valorReais,
                vencimento: d.vencimento,
                taxaMesPct: d.taxaMesPct,
                credorDoc: d.credorDoc,
                recorrente: d.recorrente,
              });
            }}
          />
        )}
      </Sheet>

      <Sheet aberto={sheet === 'ajustar'} aoFechar={() => setSheet(null)} titulo="Ajustar dívidas e caixa" largo>
        <PainelRetrato e={estadoCaso} ocupado={carregando} conectar={() => { setSheet(null); return conectar(); }} editar={(...a) => { setSheet(null); return editarCaixa(...a); }} somarReceita={(...a) => { setSheet(null); return somarReceita(...a); }} lancar={(...a) => { setSheet(null); return cobrir(...a); }} secaoInicial={secaoAjuste} />
      </Sheet>

      <Sheet aberto={sheet === 'cobertura'} aoFechar={() => setSheet(null)} titulo="Conferir o que falta" largo>
        <PainelCobertura caso={caso} ocupado={carregando} responder={cobrir} />
      </Sheet>

      <Sheet aberto={sheet === 'trilha'} aoFechar={() => setSheet(null)} titulo="Trilha do agente" largo>
        <PainelTrilha itens={trilha} />
      </Sheet>

      <Sheet aberto={sheet === 'bastidores'} aoFechar={() => setSheet(null)} titulo="Simular outro lado" largo>
        <p className="nota">Aqui você faz o papel dos outros. O que acontecer volta para o chat.</p>
        <div className="seletor" role="group" aria-label="Quem você quer ser">
          <button type="button" aria-pressed={lado === 'credor'} onClick={() => setLado('credor')}>Credor</button>
          <button type="button" aria-pressed={lado === 'serasa'} onClick={() => setLado('serasa')}>Serasa</button>
          <button type="button" aria-pressed={lado === 'tempo'} onClick={() => setLado('tempo')}>Tempo</button>
        </div>
        {lado === 'credor' && (
          <PainelCredor
            caso={caso}
            e={estadoCaso}
            ocupado={carregando}
            cadastrados={cadastrados}
            cadastrar={(id) => setCadastrados((c) => (c.includes(id) ? c : [...c, id]))}
            responder={(...a) => { setSheet(null); return credorResponde(...a); }}
            consultar={(cnpj, rotulo) => agir(rotulo, { tipo: 'consultar_cnpj', cnpj })}
            confirmar={(mv, recebeu) => { setSheet(null); return agir(recebeu ? `Como ${mv.credor}: confirmo que recebi ${brl(mv.valor)} (${mv.item})` : `Como ${mv.credor}: não recebi o pagamento de ${brl(mv.valor)} (${mv.item})`, { tipo: 'credor_confirma', movimentoId: mv.id, recebeu }); }}
          />
        )}
        {lado === 'serasa' && (
          <>
            {movimentos.length === 0 ? <p className="lead">Quando a Dona Maria pagar um acordo, a roda aparece aqui: quem recebeu o quê e a taxa da Serasa.</p> : <Roda movimentos={movimentos} />}
            <Demanda e={estadoCaso} />
            {caso.acordos.filter((a) => a.caminho === 'rede' && (a.situacao === 'aguardando_pagamento' || a.vencidaPendente)).map((a) => (
              <button key={`${a.dividaId}-${a.onda}`} type="button" className="opcao" disabled={carregando} onClick={() => { setSheet(null); pagar(a, 'pago', { meio: 'conta_serasa', adulterado: true }); }}>
                Testar boleto adulterado em {a.credor}
              </button>
            ))}
          </>
        )}
        {lado === 'tempo' && (
          caso.acordos.some((a) => a.situacao === 'aguardando_pagamento' || a.vencidaPendente) ? (
            <>
              <p className="lead">O que acontece se a Dona Maria não pagar?</p>
              {caso.acordos.filter((a) => a.situacao === 'aguardando_pagamento' || a.vencidaPendente).map((a) => (
                <button key={`${a.dividaId}-${a.onda}`} type="button" className="opcao" disabled={carregando} onClick={() => { setSheet(null); pagar(a, 'nao_pago'); }}>
                  Simular que não paguei {a.credor}
                </button>
              ))}
            </>
          ) : (
            <p className="lead">Quando houver um pagamento em aberto, você pode simular aqui que ele não foi feito.</p>
          )
        )}
      </Sheet>
    </>
  );
}
