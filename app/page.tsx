'use client';

import { useRef, useState } from 'react';
import type { Acordo, CenarioVisivel, EstadoCaso, Movimento, PlanoVisivel, PropostaVisivel } from '../src/agent/estado';
import { ROTULO_TAXA } from '../src/core/taxa';
import { caixaLivre, limite } from '../src/core/cash';
import { caixaDaOnda } from '../src/core/negociacao';
import { ROTULO_OBJETIVO, type Objetivo } from '../src/core/objetivo';
import { DATA_DA_SIMULACAO, dataBR, situacaoDoVencimento, totalDasContas } from '../src/core/retrato';
import { cenariosCoincidem } from '../src/agent/coincidem';
import { CATEGORIAS, avisoCobertura, type CategoriaId, type Cobertura, type RespostaCobertura } from '../src/core/cobertura';
import type { Evento } from '../src/agent/trilha';

type BotaoAgente = { rotulo: string; acao: Record<string, unknown> };
type Msg = { de: 'dono' | 'agente'; texto: string; opcoes?: string[]; botoes?: BotaoAgente[]; tom?: 'erro' | 'seguro' };
type Aba = 'retrato' | 'plano' | 'cobertura' | 'propostas' | 'credor' | 'pagamentos' | 'trilha';
const ABA_DA_ACAO: Record<string, Aba> = { conectar: 'retrato', editar_caixa: 'retrato', adicionar_receita: 'retrato', objetivo: 'plano', contraproposta: 'propostas', nova_proposta: 'propostas', credor_responde: 'propostas', credor_confirma: 'credor', consultar_cnpj: 'credor', pagamento: 'pagamentos' };
type Item = Evento | { tipo: 'turno'; n: number; texto: string };
type CenarioId = 'prazo_primeiro' | 'menor_custo' | 'menos_credores';
type DividaResumo = { id: string; credor: string; principal: number };
type Caso = { onda: number; propostas: PropostaVisivel[] | null; acordos: Acordo[]; cobertura: Cobertura; dividas: DividaResumo[] };
const CASO_VAZIO: Caso = { onda: 1, propostas: null, acordos: [], cobertura: {}, dividas: [] };
type Lancamento = { credorNome: string; valorReais: number; taxaMesPct: number | null; uniao: boolean; vencimento?: string };
const numeroBR = (t: string) => Number(t.trim().replace(/\./g, '').replace(',', '.'));

const EXEMPLO =
  'Oi, sou a Maria e tenho uma confeitaria. Estou com contas atrasadas: a luz da Enel, R$ 1.200, com juros de 3% ao mês, e eles avisaram que cortam a energia dia 28/12/2026. O cheque especial do banco, R$ 4.000, a 14% ao mês. E o fiado com o Sr. João do mercadinho, R$ 800. Não sei por onde começar.';

// O agente abre a conversa: o primeiro passo é dele, sem chamar modelo (é texto fixo).
const ABERTURA: Msg = {
  de: 'agente',
  texto: 'Oi, Dona Maria! Eu sou o agente do Pago Quem Primeiro. Vou ajudar a organizar as dívidas da sua confeitaria e a escolher o que pagar primeiro, sem passar do que cabe no seu caixa.\nPara começar, posso conectar as suas contas (simulado, com dados de exemplo) e ver o seu mês?',
  botoes: [{ rotulo: 'Conectar minhas contas (simulado)', acao: { tipo: 'conectar' } }],
};

const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;
const OBJETIVOS: Objetivo[] = ['evitar_corte', 'menor_custo', 'menos_credores', 'decidir_por_mim'];
const NOME_FONTE = { open_finance: 'Conexão bancária', base_serasa: 'Base Serasa', boleto: 'Boleto a pagar', declarada: 'Dita por você' } as const;
const quandoBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const NOME_ORIGEM = { real: 'API real', salva: 'taxa salva', simulada: 'simulado', codigo: 'código', modelo: 'modelo' } as const;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
// Markdown mínimo que os modelos costumam escrever: **negrito**, títulos com # e listas com * ou -. Nada vira HTML.
function Linha({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/\*\*(.+?)\*\*/g).map((parte, i) => (i % 2 === 1 ? <strong key={i}>{parte}</strong> : parte))}
    </>
  );
}
function Rico({ texto }: { texto: string }) {
  return (
    <>
      {texto.split('\n').map((l, i) => {
        const t = l.match(/^#{1,6}\s+(.*)$/);
        const li = l.match(/^\s*[*-]\s+(.*)$/);
        return (
          <div key={i}>
            {t ? <strong><Linha texto={t[1]} /></strong> : li ? <>• <Linha texto={li[1]} /></> : <Linha texto={l} />}
          </div>
        );
      })}
    </>
  );
}
const curto = (v: unknown, n = 220) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

export default function Pagina() {
  const [msgs, setMsgs] = useState<Msg[]>([ABERTURA]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [status, setStatus] = useState('');
  const [plano, setPlano] = useState<PlanoVisivel | null>(null);
  const [trilha, setTrilha] = useState<Item[]>([]);
  const [aba, setAba] = useState<Aba>('retrato');
  const [caso, setCaso] = useState<Caso>(CASO_VAZIO);
  const [estadoCaso, setEstadoCaso] = useState<EstadoCaso | null>(null);
  const [cadastrados, setCadastrados] = useState<string[]>([]); // credores que já confirmaram o cadastro (simulado, só nesta tela)
  const estado = useRef<unknown>({});
  const turno = useRef(0);
  const fim = useRef<HTMLDivElement>(null);

  const rolar = () => setTimeout(() => fim.current?.scrollIntoView({ behavior: 'smooth' }), 50);

  function novoCaso() {
    estado.current = {};
    turno.current = 0;
    setMsgs([ABERTURA]);
    setCaso(CASO_VAZIO);
    setEstadoCaso(null);
    setCadastrados([]);
    setAba('retrato');
    setPlano(null);
    setTrilha([]);
    setStatus('');
    setTexto('');
  }

  function aoEvento(e: Record<string, any>) {
    if (e.tipo === 'resultado') {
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
      setMsgs((m) => [...m, { de: 'agente', texto: e.resposta, opcoes: e.pergunta?.opcoes, botoes: e.botoes?.length ? e.botoes : undefined, tom: e.modoSeguro ? 'seguro' : undefined }]);
      return;
    }
    if (e.tipo === 'erro') {
      setMsgs((m) => [...m, { de: 'agente', texto: e.mensagem, tom: 'erro' }]);
      if (e.detalhe) setTrilha((t) => [...t, { tipo: 'guard', regra: 'modelos', motivo: (e.detalhe as string[]).join(' | '), acao: 'alerta' }]);
      return;
    }
    if (e.tipo === 'plan') setPlano(e.plano);
    if (e.tipo === 'agent_start') setStatus(`${e.agente} começou a trabalhar…`);
    if (e.tipo === 'tool_call') setStatus(`${e.agente} chamando ${e.ferramenta}…`);
    setTrilha((t) => [...t, e as Evento]);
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
          if (bloco.startsWith('data: ')) aoEvento(JSON.parse(bloco.slice(6)));
        }
      }
    } catch {
      setMsgs((m) => [...m, { de: 'agente', texto: 'A conexão caiu no meio do caminho. Nada foi enviado a ninguém. Tente de novo.', tom: 'erro' }]);
    }
  }

  async function iniciar(rotuloDono: string, url: string, corpo: unknown, aoTerminar?: () => void) {
    if (carregando) return;
    turno.current += 1;
    setMsgs((m) => [...m.map((x) => ({ ...x, opcoes: undefined, botoes: undefined })), { de: 'dono', texto: rotuloDono }]);
    setTrilha((x) => [...x, { tipo: 'turno', n: turno.current, texto: curto(rotuloDono, 80) }]);
    setCarregando(true);
    setStatus('Trabalhando…');
    rolar();
    await transmitir(url, corpo);
    setCarregando(false);
    setStatus('');
    aoTerminar?.();
    rolar();
  }

  const enviar = (conteudo: string) => {
    const t = conteudo.trim();
    if (!t) return;
    setTexto('');
    return iniciar(t, '/api/turn', { estado: estado.current, mensagem: t });
  };

  const agir = (rotulo: string, acao: Record<string, unknown>, abaDepois: Aba) =>
    iniciar(rotulo, '/api/acao', { estado: estado.current, acao }, () => setAba(abaDepois));

  const cobrir = (cat: CategoriaId, resposta: RespostaCobertura, l?: Lancamento) => {
    const c = CATEGORIAS.find((x) => x.id === cat)!;
    const dito = resposta === 'tenho' && l ? `tenho (${l.credorNome}, ${brl(Math.round(l.valorReais * 100))})` : resposta === 'tenho' ? 'tenho' : resposta === 'nao_tenho' ? 'não tenho' : 'não sei';
    return iniciar(`Sobre "${c.titulo}": ${dito}`, '/api/acao', { estado: estado.current, acao: { tipo: 'cobertura', categoria: cat, resposta, ...l } }, () => setAba('cobertura'));
  };

  const conectar = () => agir('Conecto as minhas contas (simulado)', { tipo: 'conectar' }, 'retrato');
  const pedirObjetivo = (o: Objetivo) => agir(ROTULO_OBJETIVO[o], { tipo: 'objetivo', objetivo: o }, 'plano');
  const editarCaixa = (campo: 'entradas' | 'saidasEssenciais' | 'parcelasEmCurso', valorReais: number, nome: string) => agir(`Mudo "${nome}" para ${brl(Math.round(valorReais * 100))}`, { tipo: 'editar_caixa', campo, valorReais }, 'retrato');
  const credorResponde = (nomeCredor: string, dividaId: string, decisao: 'aceitar' | 'contrapropor' | 'recusar', entradaReais?: number, parcelas?: number) =>
    agir(decisao === 'aceitar' ? `Como ${nomeCredor}: aceito a proposta` : decisao === 'recusar' ? `Como ${nomeCredor}: recuso a proposta` : `Como ${nomeCredor}: contraponho com entrada de ${brl(Math.round((entradaReais ?? 0) * 100))} e ${parcelas} parcelas`, { tipo: 'credor_responde', dividaId, decisao, entradaReais, parcelas }, 'credor');
  const novaProposta = (nomeCredor: string, dividaId: string, entradaReais: number, parcelas: number) =>
    agir(`Mando uma nova proposta a ${nomeCredor}: entrada de ${brl(Math.round(entradaReais * 100))} e ${parcelas} parcelas`, { tipo: 'nova_proposta', dividaId, entradaReais, parcelas }, 'propostas');
  const somarReceita = (descricao: string, valorReais: number) => agir(`Acrescento a receita "${descricao}" (${brl(Math.round(valorReais * 100))} por mês)`, { tipo: 'adicionar_receita', descricao, valorReais }, 'retrato');

  return (
    <>
      <div className="topo">
        <h1>Pago Quem Primeiro</h1>
        <p>Ajuda a dona ou o dono de uma ME ou EPP a escolher qual dívida pagar primeiro, dentro do caixa.</p>
        <span className="selo">Dados sintéticos · nada é enviado a ninguém</span>
        <span className="selo proto">Protótipo do case, não é um produto Serasa</span>
      </div>
      <Faixa e={estadoCaso} />
      <div className="grade">
        <section className="cartao" aria-label="Conversa">
          <header>
            <strong>Conversa</strong>
            <span>
              <button className="link" onClick={() => setTexto(EXEMPLO)} disabled={carregando} title="Preenche a caixa de texto com o caso da Dona Maria, para contar por texto em vez de conectar as contas">
                Contar por texto
              </button>
              {' · '}
              <button className="link" onClick={novoCaso} disabled={carregando}>
                Novo caso
              </button>
            </span>
          </header>
          <div className="rolagem">
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.de} ${m.tom ?? ''}`}>
                <Rico texto={m.texto} />
                {m.botoes && i === msgs.length - 1 && (
                  <div className="opcoes">
                    {m.botoes.map((b) => (
                      <button key={b.rotulo} className="opcao" disabled={carregando} onClick={() => agir(b.rotulo, b.acao, ABA_DA_ACAO[String(b.acao.tipo)] ?? 'plano')}>
                        {b.rotulo}
                      </button>
                    ))}
                  </div>
                )}
                {m.opcoes && m.opcoes.length > 0 && i === msgs.length - 1 && (
                  <div className="opcoes">
                    {m.opcoes.map((o) => (
                      <button key={o} className="opcao" disabled={carregando} onClick={() => enviar(o)}>
                        {o}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div ref={fim} />
          </div>
          <div className="status" aria-live="polite">{status}</div>
          <form
            className="entrada"
            onSubmit={(ev) => {
              ev.preventDefault();
              enviar(texto);
            }}
          >
            <textarea
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  enviar(texto);
                }
              }}
              rows={2}
              maxLength={4000}
              placeholder="Escreva aqui. Enter envia, Shift+Enter quebra a linha."
              aria-label="Mensagem"
            />
            <button className="primario" type="submit" disabled={carregando || !texto.trim()}>
              Enviar
            </button>
          </form>
        </section>

        <section className="cartao" aria-label="Plano e trilha">
          <header>
            <div className="abas" role="tablist">
              <button className="aba" role="tab" aria-selected={aba === 'retrato'} onClick={() => setAba('retrato')}>
                Retrato
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'plano'} onClick={() => setAba('plano')}>
                Plano
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'cobertura'} onClick={() => setAba('cobertura')}>
                Cobertura{Object.keys(caso.cobertura).length > 0 ? ` (${Object.keys(caso.cobertura).length}/${CATEGORIAS.length})` : ''}
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'propostas'} onClick={() => setAba('propostas')}>
                Propostas{caso.propostas ? ` (${caso.propostas.length})` : ''}
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'credor'} onClick={() => setAba('credor')}>
                Visão do credor
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'pagamentos'} onClick={() => setAba('pagamentos')}>
                Pagamentos{caso.acordos.length > 0 ? ` (${caso.acordos.length})` : ''}
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'trilha'} onClick={() => setAba('trilha')}>
                Trilha ({trilha.length})
              </button>
            </div>
          </header>
          <div className="rolagem">
            {aba === 'retrato' && <PainelRetrato e={estadoCaso} ocupado={carregando} conectar={conectar} editar={editarCaixa} somarReceita={somarReceita} lancar={cobrir} />}
            {aba === 'plano' && (
              <PainelPlano
                plano={plano}
                caso={caso}
                ocupado={carregando}
                podeSugerir={!!estadoCaso?.caixa && (estadoCaso?.dividas.length ?? 0) > 0}
                pedirObjetivo={pedirObjetivo}
                aprovar={(id, nome, ajustes) => agir(ajustes ? `Aprovo o cenário "${nome}" com os meus ajustes` : `Aprovo o cenário "${nome}"`, { tipo: 'aprovar', cenario: id, ...(ajustes ? { ajustes } : {}) }, 'propostas')}
                conferir={(id, nome, ajustes) => agir(`Quero conferir o cenário "${nome}" com os meus ajustes`, { tipo: 'conferir_ajuste', cenario: id, ajustes }, 'plano')}
              />
            )}
            {aba === 'cobertura' && <PainelCobertura caso={caso} ocupado={carregando} responder={cobrir} />}
            {aba === 'propostas' && (
              <PainelPropostas
                caso={caso}
                ocupado={carregando}
                decidir={(p, decisao) => agir(decisao === 'aceitar' ? `Aceito a contraproposta de ${p.credor}` : `Recuso a contraproposta de ${p.credor}`, { tipo: 'contraproposta', dividaId: p.dividaId, decisao }, 'propostas')}
                fechar={() => agir('Fecho os acordos aceitos', { tipo: 'fechar_acordos' }, 'pagamentos')}
                voltar={() => agir('Cancelo e volto ao plano', { tipo: 'voltar_ao_plano' }, 'plano')}
                novaProposta={(p, entradaReais, parcelas) => novaProposta(p.credor, p.dividaId, entradaReais, parcelas)}
              />
            )}
            {aba === 'credor' && <PainelCredor caso={caso} e={estadoCaso} ocupado={carregando} cadastrados={cadastrados} cadastrar={(id) => setCadastrados((c) => (c.includes(id) ? c : [...c, id]))} responder={credorResponde} consultar={(cnpj, rotulo) => agir(rotulo, { tipo: 'consultar_cnpj', cnpj }, 'credor')} confirmar={(m, recebeu) => agir(recebeu ? `Como ${m.credor}: confirmo que recebi ${brl(m.valor)} (${m.item})` : `Como ${m.credor}: não recebi o pagamento de ${brl(m.valor)} (${m.item})`, { tipo: 'credor_confirma', movimentoId: m.id, recebeu }, 'credor')} />}
            {aba === 'pagamentos' && (
              <PainelPagamentos
                caso={caso}
                ocupado={carregando}
                movimentos={estadoCaso?.movimentos ?? []}
                pagar={(a, resultado, opcoes) =>
                  agir(
                    resultado === 'pago'
                      ? opcoes?.adulterado
                        ? `Tento pagar ${a.credor} com um boleto adulterado`
                        : opcoes?.meio === 'por_fora'
                          ? `Paguei ${a.credor} por fora (comprovante: ${opcoes.comprovante})`
                          : `Pago ${a.credor} pela conta digital Serasa (simulado)`
                      : `Simulo que não paguei ${a.credor}`,
                    { tipo: 'pagamento', dividaId: a.dividaId, resultado, ...(opcoes?.adulterado ? { adulterado: true } : {}), ...(opcoes?.meio ? { meio: opcoes.meio } : {}), ...(opcoes?.comprovante ? { comprovante: opcoes.comprovante } : {}) },
                    'pagamentos',
                  )
                }
                avancar={() => agir('Avanço o mês', { tipo: 'avancar_mes' }, 'pagamentos')}
              />
            )}
            {aba === 'trilha' && <PainelTrilha itens={trilha} />}
          </div>
        </section>
      </div>
    </>
  );
}

type AjusteEnvio = { dividaId: string; entradaReais: number; parcelas: number };

function Faixa({ e }: { e: EstadoCaso | null }) {
  const caixa = e?.caixa ? caixaLivre(caixaDaOnda(e.caixa, e.acordos, e.onda)) : null;
  const itens = [
    { rotulo: 'Saldo nas contas', valor: e?.retrato ? brl(totalDasContas(e.retrato.contas)) : 'a conectar', dica: 'Só informação: saldo não é caixa livre' },
    { rotulo: 'Dívidas (valor original)', valor: e && e.dividas.length > 0 ? brl(e.dividas.reduce((t, d) => t + d.principal, 0)) : 'nenhuma', dica: `${e?.dividas.length ?? 0} ${(e?.dividas.length ?? 0) === 1 ? 'dívida' : 'dívidas'}` },
    { rotulo: 'Caixa livre no mês', valor: caixa === null ? 'a calcular' : brl(caixa), dica: 'O que sobra depois das contas essenciais' },
    { rotulo: 'Limite para dívidas', valor: caixa === null ? 'a calcular' : brl(limite(caixa)), dica: '80% do caixa livre, o resto fica de folga' },
  ];
  return (
    <div className="faixa" role="region" aria-label="Resumo do seu mês">
      {itens.map((i) => (
        <div key={i.rotulo} className="numero">
          <small>{i.rotulo}</small>
          <strong>{i.valor}</strong>
          <span>{i.dica}</span>
        </div>
      ))}
      <div className="numero data">
        <small>Hoje na simulação</small>
        <strong>{dataBR(DATA_DA_SIMULACAO)}</strong>
        <span>Data fixa da demonstração</span>
      </div>
    </div>
  );
}

const POR_PAGINA = 5;

function PainelRetrato({
  e,
  ocupado,
  conectar,
  editar,
  somarReceita,
  lancar,
}: {
  e: EstadoCaso | null;
  ocupado: boolean;
  conectar: () => void;
  editar: (campo: 'entradas' | 'saidasEssenciais' | 'parcelasEmCurso', valorReais: number, nome: string) => void;
  somarReceita: (descricao: string, valorReais: number) => void;
  lancar: (cat: CategoriaId, r: RespostaCobertura, l?: Lancamento) => Promise<void>;
}) {
  const [pagina, setPagina] = useState(0);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [recDesc, setRecDesc] = useState('');
  const [recValor, setRecValor] = useState('');
  const [cat, setCat] = useState<CategoriaId>('fornecedores');
  const [credor, setCredor] = useState('');
  const [valor, setValor] = useState('');
  const [taxa, setTaxa] = useState('');
  const [venc, setVenc] = useState('');

  if (!e || (!e.retrato && !e.caixa && e.dividas.length === 0)) {
    return (
      <div className="vazio">
        <p>Aqui fica o retrato do seu mês: o que você tem nas contas, o que você deve e quanto sobra para pagar dívida.</p>
        <button className="primario" disabled={ocupado} onClick={conectar}>
          Conectar minhas contas (simulado)
        </button>
        <p className="nota">Simulação de Open Finance com dados de exemplo: nenhum dado real, nenhuma senha.</p>
      </div>
    );
  }

  const bloqueado = e.negociacao !== null;
  const c = e.caixa;
  const atual = (campo: 'entradas' | 'saidasEssenciais' | 'parcelasEmCurso') => (!c ? 0 : campo === 'entradas' ? Math.min(...c.entradasUltimos3Meses) : campo === 'saidasEssenciais' ? c.saidasEssenciais : c.parcelasEmCurso);
  const CAMPOS = [
    { campo: 'entradas', nome: 'Entradas do mês', ajuda: 'o menor dos 3 últimos meses, para não contar com um mês bom' },
    { campo: 'saidasEssenciais', nome: 'Saídas essenciais', ajuda: 'aluguel, funcionários, insumos, o que não dá para parar' },
    { campo: 'parcelasEmCurso', nome: 'Parcelas que você já paga', ajuda: 'compromissos que já existem' },
  ] as const;

  const log = [...e.logCaixa].reverse();
  const paginas = Math.max(1, Math.ceil(log.length / POR_PAGINA));
  const pg = Math.min(pagina, paginas - 1);
  const v = numeroBR(valor);
  const t = taxa.trim() === '' ? null : numeroBR(taxa);
  const dividaValida = credor.trim().length > 0 && Number.isFinite(v) && v > 0 && (t === null || (Number.isFinite(t) && t >= 0 && t <= 100));
  const rv = numeroBR(recValor);
  const receitaValida = recDesc.trim().length > 0 && Number.isFinite(rv) && rv > 0;

  return (
    <>
      {e.retrato && (
        <div className="cenario">
          <h3>
            Suas contas<span className="chip simulada">Conexão simulada</span>
          </h3>
          <ul className="contas">
            {e.retrato.contas.map((k) => (
              <li key={k.id}>
                <span>
                  {k.instituicao} <small className="nota">({k.tipo})</small>
                </span>
                <strong>{brl(k.saldo)}</strong>
              </li>
            ))}
          </ul>
          <p className="nota">Conectado em {quandoBR(e.retrato.conectadoEm)}. O saldo é só informação: quem decide quanto cabe para dívida é o caixa livre abaixo.</p>
        </div>
      )}

      <div className="cenario">
        <h3>O que você deve</h3>
        {e.dividas.length === 0 && <p className="nota">Nenhuma dívida registrada ainda.</p>}
        {e.dividas.map((d) => {
          const sit = situacaoDoVencimento(d.vencimento);
          return (
            <div key={d.id} className="divida">
              <div className="divida-topo">
                <strong>{maiuscula(d.credorNome)}</strong>
                <strong>{brl(d.principal)}</strong>
              </div>
              <div className="divida-meta">
                {d.vencimento && <span>vencimento {dataBR(d.vencimento)}</span>}
                {sit && <span className={`etiqueta ${sit.atrasada ? 'alerta' : 'aviso'}`}>{sit.texto}</span>}
                {d.prazoDuro && <span className="etiqueta alerta">prazo duro {dataBR(d.prazoDuro.data)}</span>}
                {d.fonte && <span className="chip">{NOME_FONTE[d.fonte]}</span>}
                <span className="chip">{d.selo === 'registrada' ? 'registrada' : 'dita por você'}</span>
              </div>
              {d.credorDoc && <small className="nota">{d.credorDoc.startsWith('Sem CNPJ') ? d.credorDoc : `CNPJ do credor (exemplo sintético): ${d.credorDoc}`}</small>}
            </div>
          );
        })}
        {!bloqueado && (
          <details className="ajuste">
            <summary>Acrescentar uma dívida que não apareceu</summary>
            <div className="ajuste-linha">
              <label>
                Tipo de credor
                <select value={cat} onChange={(ev) => setCat(ev.target.value as CategoriaId)} disabled={ocupado}>
                  {CATEGORIAS.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.titulo}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Com quem é
                <input value={credor} onChange={(ev) => setCredor(ev.target.value)} disabled={ocupado} maxLength={80} />
              </label>
              <label>
                Quanto (R$)
                <input value={valor} inputMode="decimal" onChange={(ev) => setValor(ev.target.value)} disabled={ocupado} />
              </label>
              <label>
                Juros ao mês (%, se souber)
                <input value={taxa} inputMode="decimal" onChange={(ev) => setTaxa(ev.target.value)} disabled={ocupado} />
              </label>
              <label>
                Venceu (ou vence) em
                <input type="date" value={venc} onChange={(ev) => setVenc(ev.target.value)} disabled={ocupado} />
              </label>
            </div>
            <div className="ajuste-botoes">
              <button
                className="primario"
                disabled={ocupado || !dividaValida}
                onClick={async () => {
                  await lancar(cat, 'tenho', { credorNome: credor.trim(), valorReais: v, taxaMesPct: t, uniao: true, vencimento: venc || undefined });
                  setCredor('');
                  setValor('');
                  setTaxa('');
                  setVenc('');
                }}
              >
                Acrescentar dívida
              </button>
            </div>
            <p className="nota">Fica marcada como "dita por você": o agente não consegue confirmar com o credor.</p>
          </details>
        )}
      </div>

      {c && (
        <div className="cenario">
          <h3>Seu caixa do mês</h3>
          {bloqueado && <p className="nota">Há uma negociação aberta: para mudar o caixa, volte ao plano ou feche a onda.</p>}
          {CAMPOS.map((f) => {
            const txt = campos[f.campo] ?? '';
            const n = numeroBR(txt);
            const ok = txt.trim() !== '' && Number.isFinite(n) && n >= 0 && Math.round(n * 100) !== atual(f.campo);
            return (
              <div key={f.campo} className="campo-caixa">
                <label>
                  <span>
                    {f.nome}: <strong>{brl(atual(f.campo))}</strong>
                  </span>
                  <small className="nota">{f.ajuda}</small>
                  <span className="campo-linha">
                    <input placeholder="Novo valor (R$)" inputMode="decimal" value={txt} disabled={ocupado || bloqueado} onChange={(ev) => setCampos((x) => ({ ...x, [f.campo]: ev.target.value }))} />
                    <button
                      className="opcao"
                      disabled={ocupado || bloqueado || !ok}
                      onClick={() => {
                        editar(f.campo, n, f.nome);
                        setCampos((x) => ({ ...x, [f.campo]: '' }));
                      }}
                    >
                      Salvar
                    </button>
                  </span>
                </label>
              </div>
            );
          })}
          <details className="ajuste">
            <summary>Tenho uma receita que não está no banco</summary>
            <div className="ajuste-linha">
              <label>
                De onde vem
                <input value={recDesc} onChange={(ev) => setRecDesc(ev.target.value)} disabled={ocupado || bloqueado} maxLength={60} />
              </label>
              <label>
                Quanto por mês (R$)
                <input value={recValor} inputMode="decimal" onChange={(ev) => setRecValor(ev.target.value)} disabled={ocupado || bloqueado} />
              </label>
            </div>
            <div className="ajuste-botoes">
              <button
                className="primario"
                disabled={ocupado || bloqueado || !receitaValida}
                onClick={() => {
                  somarReceita(recDesc.trim(), rv);
                  setRecDesc('');
                  setRecValor('');
                }}
              >
                Somar ao caixa
              </button>
            </div>
            <p className="nota">Valem os 3 meses. É dita por você: o banco não confirma.</p>
          </details>
          {e.receitasExtras.length > 0 && (
            <p className="nota">
              Receitas extras: {e.receitasExtras.map((r) => `${r.descricao} (${brl(r.valor)}/mês)`).join(', ')}.
            </p>
          )}
        </div>
      )}

      {e.logCaixa.length > 0 && (
        <div className="cenario">
          <h3>Histórico de mudanças no caixa</h3>
          <ul className="log">
            {log.slice(pg * POR_PAGINA, pg * POR_PAGINA + POR_PAGINA).map((l, k) => (
              <li key={`${l.quando}-${k}`}>
                <strong>{l.campo}</strong>: {l.de === null ? 'definido como' : `${brl(l.de)} →`} <strong>{brl(l.para)}</strong>
                <br />
                <small className="nota">
                  {quandoBR(l.quando)} · {l.responsavel}
                  {l.motivo ? ` · ${l.motivo}` : ''}
                </small>
              </li>
            ))}
          </ul>
          {paginas > 1 && (
            <div className="paginacao">
              <button className="opcao" disabled={pg === 0} onClick={() => setPagina(pg - 1)}>
                Mais novas
              </button>
              <span className="nota">
                Página {pg + 1} de {paginas}
              </span>
              <button className="opcao" disabled={pg >= paginas - 1} onClick={() => setPagina(pg + 1)}>
                Mais antigas
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function PainelPlano({
  plano,
  caso,
  ocupado,
  podeSugerir,
  pedirObjetivo,
  aprovar,
  conferir,
}: {
  plano: PlanoVisivel | null;
  caso: Caso;
  ocupado: boolean;
  podeSugerir: boolean;
  pedirObjetivo: (o: Objetivo) => void;
  aprovar: (id: CenarioId, nome: string, ajustes?: AjusteEnvio[]) => void;
  conferir: (id: CenarioId, nome: string, ajustes: AjusteEnvio[]) => void;
}) {
  const escolhaObjetivo = (
    <div className="objetivo">
      <p className="nota">{plano ? 'Mudou algo? Diga o que pesa mais e eu refaço as sugestões:' : 'Para sugerir, eu preciso saber o que pesa mais para você agora:'}</p>
      <div className="opcoes">
        {OBJETIVOS.map((o) => (
          <button key={o} className="opcao" disabled={ocupado || caso.propostas !== null} onClick={() => pedirObjetivo(o)}>
            {ROTULO_OBJETIVO[o]}
          </button>
        ))}
      </div>
    </div>
  );
  if (!plano) return podeSugerir ? <>{escolhaObjetivo}</> : <div className="vazio">O plano aparece aqui depois que o agente ler as dívidas e o caixa.</div>;
  const iguais = cenariosCoincidem(plano.cenarios);
  const mostrados = plano.sugestoes.length > 0 ? plano.sugestoes.map((id) => plano.cenarios.find((c) => c.id === id)).filter((c): c is CenarioVisivel => !!c) : iguais ? plano.cenarios.filter((c) => c.id === plano.recomendado) : plano.cenarios;
  return (
    <>
      {plano.objetivo && plano.objetivo !== 'decidir_por_mim' && <p className="nota">O que você pediu: {ROTULO_OBJETIVO[plano.objetivo].toLowerCase()}.{plano.objetivoAtendido === false ? ' Esse caminho perderia um prazo duro, então recomendo outro.' : ''}</p>}
      {caso.onda > 1 && <p className="nota">Onda {caso.onda}: mês seguinte, já descontando as parcelas dos acordos fechados.</p>}
      <div className="resumo-caixa">
        <div>
          <small>Caixa livre do mês</small>
          <strong>{brl(plano.caixaLivre)}</strong>
        </div>
        <div>
          <small>Limite para esta onda (80%)</small>
          <strong>{brl(plano.limite)}</strong>
        </div>
      </div>
      {avisoCobertura(caso.cobertura).incompleto && <p className="nota">{avisoCobertura(caso.cobertura).texto} Veja a aba Cobertura.</p>}
      {iguais && <p className="nota">Os três cenários dão o mesmo resultado nesta onda: só há uma forma de pagar.</p>}
      {mostrados.map((c, k) => (
        <div key={c.id} className={`cenario ${c.id === plano.recomendado ? 'rec' : ''}`}>
          <h3>
            {plano.sugestoes.length > 0 ? `${k === 0 ? 'Sugestão 1' : 'Sugestão 2'}: ` : ''}{NOME_CENARIO[c.id]}
            {c.id === plano.recomendado && <span className="etiqueta">Recomendado</span>}
            {c.impossivel && <span className="etiqueta alerta">Não cabe no limite</span>}
            {c.violaPrazoDuro && <span className="etiqueta alerta">Perde um prazo duro</span>}
          </h3>
          {plano.motivos[c.id] && <p className="porque">{plano.motivos[c.id]}</p>}
          <ul>
            {c.entram.map((o) => (
              <li key={o.dividaId}>
                <strong>{maiuscula(o.credor)}</strong>: {o.oferta}
              </li>
            ))}
          </ul>
          {c.esperam.length > 0 && <p className="nota">Ficam para a próxima onda: {c.esperam.map(maiuscula).join(', ')}. Custo de esperar: {brl(c.custoEsperarMes)} por mês.</p>}
          {c.faltam > 0 && <p className="nota">Faltam {brl(c.faltam)} para caber.</p>}
          <p className="nota">Juros do mês seguinte sobre o que continua em aberto: {brl(c.jurosDoMes)}.</p>
          {c.entram.length > 0 && (
            <button className="opcao" disabled={ocupado || caso.propostas !== null} onClick={() => aprovar(c.id, NOME_CENARIO[c.id])}>
              Aprovar este cenário e enviar propostas (simulado)
            </button>
          )}
          {c.entram.length > 0 && caso.propostas === null && (
            <AjusteDoCenario cenario={c} ocupado={ocupado} aprovar={(aj) => aprovar(c.id, NOME_CENARIO[c.id], aj)} conferir={(aj) => conferir(c.id, NOME_CENARIO[c.id], aj)} />
          )}
        </div>
      ))}
      <p className="just">{plano.justificativa}</p>
      <p className="nota">O que acontece depois: ao aprovar, a proposta de cada credor é enviada (simulado). A resposta de cada um aparece na aba Propostas, onde você aceita ou recusa as contrapropostas. Só então os acordos fecham e a aba Pagamentos mostra o que pagar e quando.</p>
      {caso.propostas === null && escolhaObjetivo}
      {plano.preferencias && (
        <details className="nota">
          <summary>Texto do Estrategista (modelo), escrito antes da conta do código: pode diferir do plano acima</summary>
          <p>{plano.preferencias}</p>
        </details>
      )}
      <p className="nota">Ofertas de exemplo, calculadas pelo código. O credor pode aceitar, recusar ou contrapor. Nada foi enviado.</p>
    </>
  );
}

// O dono muda entrada e parcelas de cada proposta. A parcela é calculada pelo código (com os juros da dívida);
// a tela não mostra o piso do credor, só se o código vê "aceite provável" ou "será analisada" depois de Conferir.
function AjusteDoCenario({ cenario, ocupado, aprovar, conferir }: { cenario: CenarioVisivel; ocupado: boolean; aprovar: (a: AjusteEnvio[]) => void; conferir: (a: AjusteEnvio[]) => void }) {
  const [vals, setVals] = useState<Record<string, { entrada: string; parcelas: string }>>({});
  const atual = (o: CenarioVisivel['entram'][number]) => vals[o.dividaId] ?? { entrada: String(o.entrada / 100).replace('.', ','), parcelas: String(o.parcelas) };
  const mudar = (id: string, o: CenarioVisivel['entram'][number], campo: 'entrada' | 'parcelas', v: string) => setVals({ ...vals, [id]: { ...atual(o), [campo]: v } });
  const ajustes: AjusteEnvio[] = cenario.entram.map((o) => {
    const a = atual(o);
    const n = Number(a.parcelas);
    return { dividaId: o.dividaId, entradaReais: numeroBR(a.entrada), parcelas: Number.isInteger(n) ? n : NaN };
  });
  const valido = ajustes.every((a) => Number.isFinite(a.entradaReais) && a.entradaReais >= 0 && Number.isInteger(a.parcelas) && a.parcelas >= 0 && a.parcelas <= 24);
  return (
    <details className="ajuste">
      <summary>Ajustar cada proposta (entrada, parcelas)</summary>
      {cenario.entram.map((o) => {
        const a = atual(o);
        return (
          <div key={o.dividaId} className="ajuste-linha">
            <strong>{maiuscula(o.credor)}</strong>
            <label>
              Entrada (R$)
              <input inputMode="decimal" value={a.entrada} disabled={a.parcelas === '0'} onChange={(e) => mudar(o.dividaId, o, 'entrada', e.target.value)} />
            </label>
            <label>
              Parcelas (0 = à vista)
              <input inputMode="numeric" value={a.parcelas} onChange={(e) => mudar(o.dividaId, o, 'parcelas', e.target.value)} />
            </label>
          </div>
        );
      })}
      <p className="nota">A parcela é calculada pelo código, com os juros da dívida. Primeiro mês de pagamento: o mês seguinte ao aceite. Conferir não envia nada.</p>
      <div className="ajuste-botoes">
        <button className="opcao" disabled={ocupado || !valido} onClick={() => conferir(ajustes)}>
          Conferir (limite e faixa)
        </button>
        <button className="opcao" disabled={ocupado || !valido} onClick={() => aprovar(ajustes)}>
          Aprovar com estes ajustes (simulado)
        </button>
      </div>
    </details>
  );
}

function PainelCobertura({ caso, ocupado, responder }: { caso: Caso; ocupado: boolean; responder: (cat: CategoriaId, r: RespostaCobertura, l?: Lancamento) => Promise<void> }) {
  const [aberta, setAberta] = useState<CategoriaId | null>(null);
  const [credor, setCredor] = useState('');
  const [valor, setValor] = useState('');
  const [taxa, setTaxa] = useState('');
  const [uniao, setUniao] = useState(true);
  const aviso = avisoCobertura(caso.cobertura);
  const v = numeroBR(valor);
  const t = taxa.trim() === '' ? null : numeroBR(taxa);
  const valido = credor.trim().length > 0 && Number.isFinite(v) && v > 0 && (t === null || (Number.isFinite(t) && t >= 0 && t <= 100));

  async function lancar(cat: CategoriaId) {
    if (!valido) return;
    await responder(cat, 'tenho', { credorNome: credor.trim(), valorReais: v, taxaMesPct: t, uniao: cat === 'impostos' ? uniao : true });
    setAberta(null);
    setCredor('');
    setValor('');
    setTaxa('');
    setUniao(true);
  }

  return (
    <>
      <p className="nota">
        Para não esquecer nenhuma dívida, responda por categoria. "Tenho" abre o lançamento, "não sei" vira lacuna marcada no plano. Isso reduz o esquecimento, mas não garante que nada fique de fora: o detalhe da dívida com a PGFN só aparece para o próprio contribuinte, logado no Regularize.
      </p>
      {aviso.incompleto && <p className="nota">{aviso.texto}</p>}
      {CATEGORIAS.map((c) => {
        const r = caso.cobertura[c.id];
        const lancadas = caso.dividas.filter((d) => d.id.startsWith(`cob-${c.id}-`));
        return (
          <div key={c.id} className={`cenario ${r === 'nao_sei' ? '' : r ? 'rec' : ''}`}>
            <h3>
              {c.titulo}
              {r === 'tenho' && <span className="etiqueta">Tenho</span>}
              {r === 'nao_tenho' && <span className="etiqueta">Não tenho</span>}
              {r === 'nao_sei' && <span className="etiqueta alerta">{c.id === 'impostos' ? 'Dívida com o governo: não verificada' : 'Não verificado'}</span>}
            </h3>
            <p className="nota">{c.pergunta}</p>
            {lancadas.length > 0 && (
              <ul>
                {lancadas.map((d) => (
                  <li key={d.id}>
                    <strong>{maiuscula(d.credor)}</strong>: {brl(d.principal)}
                  </li>
                ))}
              </ul>
            )}
            <div className="opcoes">
              <button className="opcao" disabled={ocupado} onClick={() => setAberta(aberta === c.id ? null : c.id)}>
                Tenho
              </button>
              <button className="opcao" disabled={ocupado} onClick={() => responder(c.id, 'nao_tenho')}>
                Não tenho
              </button>
              <button className="opcao" disabled={ocupado} onClick={() => responder(c.id, 'nao_sei')}>
                Não sei
              </button>
            </div>
            {r === 'nao_sei' && <p className="nota">Onde conferir: {c.ondeConferir}.</p>}
            {aberta === c.id && (
              <form
                className="entrada coluna"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  void lancar(c.id);
                }}
              >
                <input value={credor} onChange={(e) => setCredor(e.target.value)} placeholder="Com quem é a dívida" aria-label="Credor" maxLength={80} />
                <input value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Valor em reais (ex.: 2.500,00)" aria-label="Valor em reais" inputMode="decimal" />
                <input value={taxa} onChange={(e) => setTaxa(e.target.value)} placeholder="Juros ao mês, em % (se souber)" aria-label="Juros ao mês" inputMode="decimal" />
                {c.id === 'impostos' && (
                  <label className="nota">
                    <input type="checkbox" checked={uniao} onChange={(e) => setUniao(e.target.checked)} /> É dívida com a União (Receita Federal ou PGFN): tem prazo duro até 29/01/2027
                  </label>
                )}
                <button className="primario" type="submit" disabled={ocupado || !valido}>
                  Lançar dívida
                </button>
              </form>
            )}
          </div>
        );
      })}
    </>
  );
}

const ROTULO_ESTADO = { aceita: 'Aceita', contraproposta: 'Contraproposta', recusada: 'Recusada' } as const;

function PainelPropostas({ caso, ocupado, decidir, fechar, voltar, novaProposta }: { caso: Caso; ocupado: boolean; decidir: (p: PropostaVisivel, d: 'aceitar' | 'recusar') => void; fechar: () => void; voltar: () => void; novaProposta: (p: PropostaVisivel, entradaReais: number, parcelas: number) => void }) {
  const props = caso.propostas;
  return (
    <>
      {caso.acordos.length > 0 && (
        <div className="cenario">
          <h3>Acordos fechados</h3>
          <ul>
            {caso.acordos.map((a, i) => (
              <li key={i}>
                <strong>{maiuscula(a.credor)}</strong> (onda {a.onda}): {a.parcelas === 0 ? `${brl(a.entrada)} à vista` : `${a.entrada > 0 ? `entrada de ${brl(a.entrada)} e ` : ''}${a.parcelas} parcelas de ${brl(a.valorParcela)}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!props && <div className="vazio">Depois que você aprovar um cenário no Plano, as propostas e as respostas dos credores aparecem aqui. Tudo é simulado.</div>}
      {props?.map((p) => (
        <div key={p.dividaId} className={`cenario ${p.estado === 'aceita' ? 'rec' : ''}`}>
          <h3>
            {maiuscula(p.credor)}
            <span className={`etiqueta ${p.estado === 'recusada' ? 'alerta' : p.estado === 'contraproposta' ? 'aviso' : ''}`}>{ROTULO_ESTADO[p.estado]}</span>
          </h3>
          <p className="nota">Oferta: {p.oferta.oferta}</p>
          <details>
            <summary>Mensagem enviada ao credor ({p.idioma})</summary>
            <p className="carta">{p.mensagem}</p>
          </details>
          <details open={p.estado === 'contraproposta'}>
            <summary>Resposta do credor (simulada)</summary>
            <p className="carta">{p.resposta.texto}</p>
          </details>
          {p.estado === 'contraproposta' && p.resposta.contra && (
            <>
              <p className="nota">Contraproposta: {p.resposta.contra.oferta}. Só entra se couber no limite do mês.</p>
              <div className="opcoes">
                <button className="opcao" disabled={ocupado} onClick={() => decidir(p, 'aceitar')}>Aceitar contraproposta</button>
                <button className="opcao" disabled={ocupado} onClick={() => decidir(p, 'recusar')}>Recusar</button>
              </div>
            </>
          )}
          {p.estado !== 'aceita' && <NovaProposta p={p} ocupado={ocupado} enviar={novaProposta} />}
        </div>
      ))}
      {props && (
        <div className="opcoes">
          <button className="primario" disabled={ocupado || props.some((p) => p.estado === 'contraproposta') || !props.some((p) => p.estado === 'aceita')} onClick={fechar}>
            Fechar os acordos aceitos e ir para o pagamento
          </button>
          <button className="opcao" disabled={ocupado} onClick={voltar}>Cancelar e voltar ao plano</button>
        </div>
      )}
    </>
  );
}

function NovaProposta({ p, ocupado, enviar }: { p: PropostaVisivel; ocupado: boolean; enviar: (p: PropostaVisivel, entradaReais: number, parcelas: number) => void }) {
  const [entrada, setEntrada] = useState('');
  const [parcelas, setParcelas] = useState('');
  const e = numeroBR(entrada);
  const n = Number(parcelas);
  const ok = entrada.trim() !== '' && Number.isFinite(e) && e >= 0 && Number.isInteger(n) && n >= 0 && n <= 24;
  return (
    <details className="ajuste">
      <summary>Mandar uma nova proposta a este credor</summary>
      <div className="ajuste-linha">
        <label>
          Entrada (R$)
          <input value={entrada} inputMode="decimal" onChange={(ev) => setEntrada(ev.target.value)} disabled={ocupado} />
        </label>
        <label>
          Parcelas (0 = à vista)
          <input value={parcelas} inputMode="numeric" onChange={(ev) => setParcelas(ev.target.value)} disabled={ocupado} />
        </label>
      </div>
      <div className="ajuste-botoes">
        <button className="primario" disabled={ocupado || !ok} onClick={() => enviar(p, e, n)}>
          Enviar nova proposta (simulado)
        </button>
      </div>
      <p className="nota">O valor da parcela é conta do código e a oferta nunca paga menos que a dívida. Recomeça a conversa com este credor.</p>
    </details>
  );
}

function PainelCredor({ caso, e, ocupado, cadastrados, cadastrar, responder, confirmar, consultar }: { caso: Caso; consultar: (cnpj: string, rotulo: string) => void; e: EstadoCaso | null; ocupado: boolean; cadastrados: string[]; cadastrar: (id: string) => void; confirmar: (m: Movimento, recebeu: boolean) => void; responder: (nomeCredor: string, dividaId: string, decisao: 'aceitar' | 'contrapropor' | 'recusar', entradaReais?: number, parcelas?: number) => void }) {
  const props = caso.propostas;
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const [entrada, setEntrada] = useState('');
  const [parcelas, setParcelas] = useState('');
  const [cnpjLivre, setCnpjLivre] = useState('');
  const recebimentos = (e?.movimentos ?? []).filter((m) => m.meio === 'por_fora');
  const blocoRecebimentos = recebimentos.length > 0 && (
    <div className="cenario">
      <h3>Recebimentos por fora a confirmar</h3>
      <p className="nota">A Dona Maria diz que pagou direto ao credor, fora da conta Serasa. Só vale quando o credor confirma. A taxa é cobrada do credor: {ROTULO_TAXA}.</p>
      {recebimentos.map((m) => (
        <div key={m.id} className="divida">
          <div className="divida-topo">
            <strong>{maiuscula(m.credor)}: {m.item}</strong>
            <strong>{brl(m.valor)}</strong>
          </div>
          <div className="divida-meta">
            <span>comprovante: {m.comprovante ?? 'sem referência'}</span>
            <span className={`etiqueta ${m.status === 'contestado' ? 'alerta' : m.status === 'aguardando_credor' ? 'aviso' : ''}`}>{m.status === 'concluido' ? 'Confirmado pelos dois lados' : m.status === 'contestado' ? 'Divergência: credor diz que não recebeu' : 'Aguardando o credor'}</span>
          </div>
          {m.status === 'aguardando_credor' && (
            <div className="opcoes">
              <button className="primario" disabled={ocupado} onClick={() => confirmar(m, true)}>Confirmo que recebi</button>
              <button className="opcao" disabled={ocupado} onClick={() => confirmar(m, false)}>Não recebi</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
  if (!props) {
    return (
      <>
        <div className="vazio">Aqui você vê o outro lado: o credor. Quando a Dona Maria aprovar um cenário no Plano, as propostas chegam aqui e você escolhe como o credor responde. Tudo simulado.</div>
        {blocoRecebimentos}
      </>
    );
  }
  const p = props.find((x) => x.dividaId === escolhido) ?? props[0]!;
  const div = e?.dividas.find((d) => d.id === p.dividaId);
  const cadastrado = cadastrados.includes(p.dividaId);
  const total = p.oferta.entrada + p.oferta.parcelas * p.oferta.valorParcela;
  const sit = situacaoDoVencimento(div?.vencimento);
  const travado = p.resposta.tipo === 'contrapoe' && p.estado !== 'contraproposta'; // a Dona Maria já respondeu à contraproposta
  const en = numeroBR(entrada);
  const np = Number(parcelas);
  const contraOk = entrada.trim() !== '' && Number.isFinite(en) && en >= 0 && Number.isInteger(np) && np >= 0 && np <= 24;
  return (
    <>
      <p className="nota">Você está vendo o lado do credor. A resposta que você escolher aqui é simulada: nenhum credor real é contatado. A parcela da contraproposta é conta do código e nunca paga menos que a dívida.</p>
      <div className="opcoes">
        {props.map((x) => (
          <button key={x.dividaId} className="opcao" aria-pressed={x.dividaId === p.dividaId} style={x.dividaId === p.dividaId ? { background: 'var(--acento-claro)' } : undefined} onClick={() => { setEscolhido(x.dividaId); setEntrada(''); setParcelas(''); }}>
            {maiuscula(x.credor)}
          </button>
        ))}
      </div>

      <div className="cenario">
        <h3>
          Cadastro do credor<span className="chip simulada">Simulado</span>
          {cadastrado && <span className="etiqueta">Cadastro confirmado</span>}
        </h3>
        <p className="nota">
          {maiuscula(p.credor)} · CNPJ de exemplo: {div?.credorDoc ?? 'não informado'} · e-mail fictício: cobranca@{p.credor.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'credor'}.exemplo
        </p>
        {!cadastrado ? (
          <>
            <button className="primario" disabled={ocupado} onClick={() => cadastrar(p.dividaId)}>
              Confirmar cadastro (simulado)
            </button>
            <p className="nota">Na vida real o credor se cadastra na plataforma e confirma o CNPJ. Aqui é um clique, sem senha e sem dado real.</p>
          </>
        ) : (
          <p className="nota">Cadastro confirmado nesta demonstração. Agora o credor pode responder.</p>
        )}
        <details className="ajuste">
          <summary>Conferir CNPJ na Receita (consulta ao vivo na BrasilAPI)</summary>
          <div className="ajuste-botoes">
            {div?.credorDoc && (
              <button className="opcao" disabled={ocupado} onClick={() => consultar(div.credorDoc!, `Consulto o CNPJ de exemplo de ${p.credor} na BrasilAPI`)}>
                Conferir o CNPJ de exemplo deste credor
              </button>
            )}
          </div>
          <div className="ajuste-linha">
            <label>
              Ou digite o CNPJ de uma empresa
              <input value={cnpjLivre} inputMode="numeric" placeholder="00.000.000/0000-00" onChange={(ev) => setCnpjLivre(ev.target.value)} disabled={ocupado} maxLength={24} />
            </label>
          </div>
          <div className="ajuste-botoes">
            <button className="primario" disabled={ocupado || cnpjLivre.replace(/\D/g, '').length !== 14} onClick={() => { consultar(cnpjLivre, `Consulto o CNPJ ${cnpjLivre} na BrasilAPI`); setCnpjLivre(''); }}>
              Consultar na BrasilAPI
            </button>
          </div>
          <p className="nota">Digite só CNPJ de empresa. Eu leio razão social, situação, atividade e cidade, e não guardo nada. O CNPJ de exemplo do credor é sintético e não existe na Receita.</p>
        </details>
      </div>

      <div className={`cenario ${p.estado === 'aceita' ? 'rec' : ''}`}>
        <h3>
          Proposta recebida
          <span className={`etiqueta ${p.estado === 'recusada' ? 'alerta' : p.estado === 'contraproposta' ? 'aviso' : ''}`}>{ROTULO_ESTADO[p.estado]}</span>
        </h3>
        <p>
          A Dona Maria propõe: <strong>{p.oferta.oferta}</strong>.
        </p>
        <p className="nota">
          O que o credor recebe: {brl(total)} no total{p.oferta.entrada > 0 && p.oferta.parcelas > 0 ? `, sendo ${brl(p.oferta.entrada)} já na entrada` : ''}. Sem acordo, o recebimento é incerto{sit?.atrasada ? ` (a dívida está ${sit.texto})` : ''}.
        </p>
        <details>
          <summary>Mensagem que chegou ao credor</summary>
          <p className="carta">{p.mensagem}</p>
        </details>
        <details open>
          <summary>Resposta registrada</summary>
          <p className="carta">{p.resposta.texto}</p>
        </details>
        {travado && <p className="nota">A Dona Maria já respondeu à contraproposta. Para recomeçar, ela manda uma nova proposta (aba Propostas).</p>}
        <div className="opcoes">
          <button className="primario" disabled={ocupado || !cadastrado || travado || p.estado === 'aceita'} onClick={() => responder(p.credor, p.dividaId, 'aceitar')}>
            Aceitar a proposta
          </button>
          <button className="opcao" disabled={ocupado || !cadastrado || travado || p.estado === 'recusada'} onClick={() => responder(p.credor, p.dividaId, 'recusar')}>
            Recusar
          </button>
        </div>
        <details className="ajuste" open={cadastrado && !travado}>
          <summary>Contrapropor outra condição</summary>
          <div className="ajuste-linha">
            <label>
              Entrada (R$)
              <input value={entrada} inputMode="decimal" onChange={(ev) => setEntrada(ev.target.value)} disabled={ocupado || !cadastrado || travado} />
            </label>
            <label>
              Parcelas (0 = à vista)
              <input value={parcelas} inputMode="numeric" onChange={(ev) => setParcelas(ev.target.value)} disabled={ocupado || !cadastrado || travado} />
            </label>
          </div>
          <div className="ajuste-botoes">
            <button className="primario" disabled={ocupado || !cadastrado || travado || !contraOk} onClick={() => { responder(p.credor, p.dividaId, 'contrapropor', en, np); setEntrada(''); setParcelas(''); }}>
              Enviar contraproposta
            </button>
          </div>
        </details>
      </div>
      {blocoRecebimentos}
    </>
  );
}

const ROTULO_SITUACAO = { aguardando_pagamento: 'Aguardando pagamento', em_dia: 'Em dia', quitado: 'Quitado', derrubado: 'Caiu' } as const;

type OpcoesPagamento = { adulterado?: boolean; meio?: 'conta_serasa' | 'por_fora'; comprovante?: string };

function PainelPagamentos({ caso, ocupado, pagar, avancar, movimentos }: { caso: Caso; ocupado: boolean; pagar: (a: Acordo, r: 'pago' | 'nao_pago', o?: OpcoesPagamento) => void; avancar: () => void; movimentos: Movimento[] }) {
  const [comprovante, setComprovante] = useState('Pix de exemplo direto ao credor');
  if (caso.acordos.length === 0) return <div className="vazio">Quando você fechar os acordos aceitos, eles aparecem aqui, aguardando pagamento. Tudo é simulado: nenhum dinheiro se move.</div>;
  const pendente = caso.acordos.some((a) => a.situacao === 'aguardando_pagamento' || a.vencidaPendente);
  return (
    <>
      <p className="nota">Mês {caso.onda}. Simule o pagamento de cada item, ou o não pagamento: se um item não for pago, o acordo cai, a reserva é liberada, a dívida volta e o plano é refeito.</p>
      {caso.acordos.map((a) => {
        const abertoEntrada = a.situacao === 'aguardando_pagamento';
        const aberto = abertoEntrada || a.vencidaPendente;
        const item = abertoEntrada ? `entrada de ${brl(a.entrada)}` : `parcela ${a.pagas + 1} de ${a.parcelas} (${brl(a.valorParcela)})`;
        return (
          <div key={`${a.dividaId}-${a.onda}`} className={`cenario ${a.situacao === 'em_dia' || a.situacao === 'quitado' ? 'rec' : ''}`}>
            <h3>
              {maiuscula(a.credor)}
              <span className={`etiqueta ${a.situacao === 'derrubado' ? 'alerta' : a.situacao === 'aguardando_pagamento' ? 'aviso' : ''}`}>{ROTULO_SITUACAO[a.situacao]}</span>
            </h3>
            <p className="nota">
              {a.parcelas === 0 ? `${brl(a.entrada)} à vista` : `${a.entrada > 0 ? `Entrada de ${brl(a.entrada)} e ` : ''}${a.parcelas} parcelas de ${brl(a.valorParcela)}`}. Pagas: {a.pagas} de {a.parcelas}.
              {a.caminho === 'informal' ? ' Combinado fora da rede: quem confirma o pagamento é você.' : a.instrumento ? ` Boleto simulado com favorecido conferido contra o CNPJ do credor (CNPJ de exemplo).` : ''}
            </p>
            {movimentos.filter((m) => m.dividaId === a.dividaId).map((m) => (
              <p key={m.id} className="nota">
                {m.item}: {brl(m.valor)} · {m.meio === 'conta_serasa' ? 'pela conta Serasa' : 'por fora'} ·{' '}
                <span className={`etiqueta ${m.status === 'contestado' ? 'alerta' : m.status === 'aguardando_credor' ? 'aviso' : ''}`}>{m.status === 'concluido' ? (m.meio === 'conta_serasa' ? 'dividido e baixado' : 'confirmado pelos dois lados') : m.status === 'contestado' ? 'divergência: o credor diz que não recebeu' : 'aguardando o credor confirmar'}</span>
              </p>
            ))}
            {aberto && (
              <>
                <p className="nota">Agora: {item}.</p>
                {a.caminho === 'informal' ? (
                  <div className="opcoes">
                    <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'pago')}>Paguei</button>
                    <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'nao_pago')}>Simular que não paguei</button>
                  </div>
                ) : (
                  <>
                    <p className="nota">Você escolhe como pagar. Nos dois jeitos a dívida baixa e a roda gira: o credor recebe e a plataforma tem a taxa ({ROTULO_TAXA}).</p>
                    <div className="duas-vias">
                      <div className="via">
                        <strong>Pela conta digital Serasa</strong>
                        <small className="nota">A plataforma divide na hora: líquido ao credor e taxa à plataforma. O Guardião confere o favorecido contra o CNPJ do credor (G12).</small>
                        <button className="primario" disabled={ocupado} onClick={() => pagar(a, 'pago', { meio: 'conta_serasa' })}>Pagar pela conta Serasa (simulado)</button>
                        <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'pago', { meio: 'conta_serasa', adulterado: true })}>Testar boleto adulterado (G12)</button>
                      </div>
                      <div className="via">
                        <strong>Por fora, direto ao credor</strong>
                        <small className="nota">O credor recebe o valor inteiro e repassa a taxa. O pagamento só vale quando você e o credor confirmam.</small>
                        <label className="nota">
                          Comprovante (simulado)
                          <input value={comprovante} onChange={(ev) => setComprovante(ev.target.value)} maxLength={80} disabled={ocupado} />
                        </label>
                        <button className="opcao" disabled={ocupado || comprovante.trim().length < 3} onClick={() => pagar(a, 'pago', { meio: 'por_fora', comprovante: comprovante.trim() })}>Já paguei por fora</button>
                      </div>
                    </div>
                    <div className="opcoes">
                      <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'nao_pago')}>Simular que não paguei</button>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        );
      })}
      <Roda movimentos={movimentos} />
      <div className="opcoes">
        <button className="primario" disabled={ocupado || pendente || caso.propostas !== null} onClick={avancar}>
          Avançar o mês
        </button>
      </div>
      {pendente && <p className="nota">Para avançar, marque cada item aberto como pago ou não pago.</p>}
    </>
  );
}

function Roda({ movimentos }: { movimentos: Movimento[] }) {
  if (movimentos.length === 0) return null;
  const soma = (f: (m: Movimento) => boolean, v: (m: Movimento) => number) => movimentos.filter(f).reduce((t, m) => t + v(m), 0);
  const pago = soma((m) => m.status !== 'contestado', (m) => m.valor);
  const credorRecebeu = soma((m) => m.status === 'concluido', (m) => (m.meio === 'conta_serasa' ? m.liquidoCredor : m.valor));
  const taxaPaga = soma((m) => m.status === 'concluido' && m.meio === 'conta_serasa', (m) => m.taxa);
  const taxaAReceber = soma((m) => m.status === 'concluido' && m.meio === 'por_fora', (m) => m.taxa);
  const taxaPendente = soma((m) => m.status === 'aguardando_credor', (m) => m.taxa);
  const divergencias = movimentos.filter((m) => m.status === 'contestado').length;
  return (
    <div className="cenario">
      <h3>A roda: quem recebe o quê</h3>
      <ul>
        <li><strong>Dona Maria</strong> pagou {brl(pago)} e foi baixando as dívidas.</li>
        <li><strong>Credores</strong> receberam {brl(credorRecebeu)} (pela conta Serasa já descontada a taxa; por fora, o valor inteiro).</li>
        <li><strong>Serasa</strong>: taxa recebida na hora {brl(taxaPaga)}; a repassar pelo credor (pagamentos por fora confirmados) {brl(taxaAReceber)}; a apurar (aguardando o credor) {brl(taxaPendente)}.</li>
      </ul>
      {divergencias > 0 && <p className="nota">Atenção: {divergencias} divergência(s). A Dona Maria diz que pagou por fora e o credor diz que não recebeu.</p>}
      <p className="nota">Taxa: {ROTULO_TAXA}, igual nos dois jeitos de pagar. Limite honesto: nenhuma trava técnica impede um acordo feito totalmente fora do app; o que protege a plataforma é o contrato com o credor e a confirmação dos dois lados.</p>
    </div>
  );
}

function PainelTrilha({ itens }: { itens: Item[] }) {
  if (itens.length === 0) return <div className="vazio">A trilha mostra quem trabalhou, que ferramenta foi chamada, de onde veio cada dado e o que o Guardião barrou.</div>;
  return (
    <>
      {itens.map((e, i) => {
        switch (e.tipo) {
          case 'turno':
            return <div key={i} className="ev turno">Turno {e.n}: {e.texto}</div>;
          case 'agent_start':
            return <div key={i} className="ev">▶ {e.agente} começou</div>;
          case 'llm':
            return (
              <div key={i} className="ev llm">
                {e.agente} usou o modelo {e.provedor}/{e.modelo}
                {e.trocou.length > 0 && <> (trocou depois de: {e.trocou.join('; ')})</>}
              </div>
            );
          case 'tool_call':
            return <div key={i} className="ev tool">{e.agente} chamou <strong>{e.ferramenta}</strong><details><summary>argumentos</summary><pre>{curto(e.args, 600)}</pre></details></div>;
          case 'tool_result':
            return (
              <div key={i} className="ev tool">
                {e.ferramenta} respondeu em {e.ms} ms<span className={`chip ${e.origem}`}>{NOME_ORIGEM[e.origem]}</span>
                <details><summary>resultado</summary><pre>{curto(e.resultado, 900)}</pre></details>
              </div>
            );
          case 'text':
            return <div key={i} className="ev">{e.agente} escreveu uma resposta</div>;
          case 'plan':
            return <div key={i} className="ev">Plano montado pelo código</div>;
          case 'guard':
            return <div key={i} className="ev guard">Guardião {e.regra}: {e.motivo} ({e.acao})</div>;
          case 'done':
            return <div key={i} className="ev">Turno concluído: {e.resumo.chamadasLLM} chamadas ao modelo, {e.resumo.tokens.entrada + e.resumo.tokens.saida} tokens, {(e.resumo.ms / 1000).toFixed(1)} s</div>;
        }
      })}
    </>
  );
}
