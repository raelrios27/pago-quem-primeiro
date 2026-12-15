'use client';

import { useRef, useState } from 'react';
import type { Acordo, CenarioVisivel, PlanoVisivel, PropostaVisivel } from '../src/agent/estado';
import { cenariosCoincidem } from '../src/agent/coincidem';
import { CATEGORIAS, avisoCobertura, type CategoriaId, type Cobertura, type RespostaCobertura } from '../src/core/cobertura';
import type { Evento } from '../src/agent/trilha';

type Msg = { de: 'dono' | 'agente'; texto: string; opcoes?: string[]; tom?: 'erro' | 'seguro' };
type Item = Evento | { tipo: 'turno'; n: number; texto: string };
type CenarioId = 'prazo_primeiro' | 'menor_custo' | 'menos_credores';
type DividaResumo = { id: string; credor: string; principal: number };
type Caso = { onda: number; propostas: PropostaVisivel[] | null; acordos: Acordo[]; cobertura: Cobertura; dividas: DividaResumo[] };
const CASO_VAZIO: Caso = { onda: 1, propostas: null, acordos: [], cobertura: {}, dividas: [] };
type Lancamento = { credorNome: string; valorReais: number; taxaMesPct: number | null; uniao: boolean };
const numeroBR = (t: string) => Number(t.trim().replace(/\./g, '').replace(',', '.'));

const EXEMPLO =
  'Oi, sou a Maria e tenho uma confeitaria. Estou com contas atrasadas: a luz da Enel, R$ 1.200, com juros de 3% ao mês, e eles avisaram que cortam a energia dia 28/12/2026. O cheque especial do banco, R$ 4.000, a 14% ao mês. E o fiado com o Sr. João do mercadinho, R$ 800. Não sei por onde começar.';

const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;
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
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [texto, setTexto] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [status, setStatus] = useState('');
  const [plano, setPlano] = useState<PlanoVisivel | null>(null);
  const [trilha, setTrilha] = useState<Item[]>([]);
  const [aba, setAba] = useState<'plano' | 'cobertura' | 'propostas' | 'pagamentos' | 'trilha'>('plano');
  const [caso, setCaso] = useState<Caso>(CASO_VAZIO);
  const estado = useRef<unknown>({});
  const turno = useRef(0);
  const fim = useRef<HTMLDivElement>(null);

  const rolar = () => setTimeout(() => fim.current?.scrollIntoView({ behavior: 'smooth' }), 50);

  function novoCaso() {
    estado.current = {};
    turno.current = 0;
    setMsgs([]);
    setCaso(CASO_VAZIO);
    setAba('plano');
    setPlano(null);
    setTrilha([]);
    setStatus('');
    setTexto('');
  }

  function aoEvento(e: Record<string, any>) {
    if (e.tipo === 'resultado') {
      estado.current = e.estado;
      setCaso({
        onda: e.estado.onda ?? 1,
        propostas: e.estado.negociacao?.propostas ?? null,
        acordos: e.estado.acordos ?? [],
        cobertura: e.estado.cobertura ?? {},
        dividas: (e.estado.dividas ?? []).map((d: Record<string, any>) => ({ id: d.id, credor: d.credorNome, principal: d.principal })),
      });
      setPlano(e.plano ?? null);
      setMsgs((m) => [...m, { de: 'agente', texto: e.resposta, opcoes: e.pergunta?.opcoes, tom: e.modoSeguro ? 'seguro' : undefined }]);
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
    setMsgs((m) => [...m.map((x) => ({ ...x, opcoes: undefined })), { de: 'dono', texto: rotuloDono }]);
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

  const agir = (rotulo: string, acao: Record<string, unknown>, abaDepois: 'plano' | 'propostas' | 'pagamentos') =>
    iniciar(rotulo, '/api/acao', { estado: estado.current, acao }, () => setAba(abaDepois));

  const cobrir = (cat: CategoriaId, resposta: RespostaCobertura, l?: Lancamento) => {
    const c = CATEGORIAS.find((x) => x.id === cat)!;
    const dito = resposta === 'tenho' && l ? `tenho (${l.credorNome}, ${brl(Math.round(l.valorReais * 100))})` : resposta === 'tenho' ? 'tenho' : resposta === 'nao_tenho' ? 'não tenho' : 'não sei';
    return iniciar(`Sobre "${c.titulo}": ${dito}`, '/api/acao', { estado: estado.current, acao: { tipo: 'cobertura', categoria: cat, resposta, ...l } }, () => setAba('cobertura'));
  };

  return (
    <>
      <div className="topo">
        <h1>Pago Quem Primeiro</h1>
        <p>Ajuda a dona ou o dono de uma ME ou EPP a escolher qual dívida pagar primeiro, dentro do caixa.</p>
        <span className="selo">Dados sintéticos · nada é enviado a ninguém</span>
      </div>
      <div className="grade">
        <section className="cartao" aria-label="Conversa">
          <header>
            <strong>Conversa</strong>
            <button className="link" onClick={novoCaso} disabled={carregando}>
              Novo caso
            </button>
          </header>
          <div className="rolagem">
            {msgs.length === 0 && (
              <div className="vazio">
                <p>Conte as contas atrasadas do seu negócio, em português, inglês ou espanhol.</p>
                <button className="opcao" onClick={() => setTexto(EXEMPLO)}>
                  Usar o caso da Dona Maria (confeitaria)
                </button>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={`msg ${m.de} ${m.tom ?? ''}`}>
                <Rico texto={m.texto} />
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
              <button className="aba" role="tab" aria-selected={aba === 'plano'} onClick={() => setAba('plano')}>
                Plano
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'cobertura'} onClick={() => setAba('cobertura')}>
                Cobertura{Object.keys(caso.cobertura).length > 0 ? ` (${Object.keys(caso.cobertura).length}/${CATEGORIAS.length})` : ''}
              </button>
              <button className="aba" role="tab" aria-selected={aba === 'propostas'} onClick={() => setAba('propostas')}>
                Propostas{caso.propostas ? ` (${caso.propostas.length})` : ''}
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
            {aba === 'plano' && (
              <PainelPlano
                plano={plano}
                caso={caso}
                ocupado={carregando}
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
              />
            )}
            {aba === 'pagamentos' && (
              <PainelPagamentos
                caso={caso}
                ocupado={carregando}
                pagar={(a, resultado, adulterado) =>
                  agir(
                    resultado === 'pago' ? (adulterado ? `Tento pagar ${a.credor} com um boleto adulterado` : `Simulo o pagamento de ${a.credor}`) : `Simulo que não paguei ${a.credor}`,
                    { tipo: 'pagamento', dividaId: a.dividaId, resultado, ...(adulterado ? { adulterado: true } : {}) },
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

function PainelPlano({
  plano,
  caso,
  ocupado,
  aprovar,
  conferir,
}: {
  plano: PlanoVisivel | null;
  caso: Caso;
  ocupado: boolean;
  aprovar: (id: CenarioId, nome: string, ajustes?: AjusteEnvio[]) => void;
  conferir: (id: CenarioId, nome: string, ajustes: AjusteEnvio[]) => void;
}) {
  if (!plano) return <div className="vazio">O plano aparece aqui depois que o agente ler as dívidas e o caixa.</div>;
  const iguais = cenariosCoincidem(plano.cenarios);
  return (
    <>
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
      {(iguais ? plano.cenarios.filter((c) => c.id === plano.recomendado) : plano.cenarios).map((c) => (
        <div key={c.id} className={`cenario ${c.id === plano.recomendado ? 'rec' : ''}`}>
          <h3>
            {NOME_CENARIO[c.id]}
            {c.id === plano.recomendado && <span className="etiqueta">Recomendado</span>}
            {c.impossivel && <span className="etiqueta alerta">Não cabe no limite</span>}
            {c.violaPrazoDuro && <span className="etiqueta alerta">Perde um prazo duro</span>}
          </h3>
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

function PainelPropostas({ caso, ocupado, decidir, fechar, voltar }: { caso: Caso; ocupado: boolean; decidir: (p: PropostaVisivel, d: 'aceitar' | 'recusar') => void; fechar: () => void; voltar: () => void }) {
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

const ROTULO_SITUACAO = { aguardando_pagamento: 'Aguardando pagamento', em_dia: 'Em dia', quitado: 'Quitado', derrubado: 'Caiu' } as const;

function PainelPagamentos({ caso, ocupado, pagar, avancar }: { caso: Caso; ocupado: boolean; pagar: (a: Acordo, r: 'pago' | 'nao_pago', adulterado?: boolean) => void; avancar: () => void }) {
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
            {aberto && (
              <>
                <p className="nota">Agora: {item}.</p>
                <div className="opcoes">
                  <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'pago')}>{a.caminho === 'informal' ? 'Paguei' : 'Simular pagamento'}</button>
                  <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'nao_pago')}>Simular que não paguei</button>
                  {a.caminho === 'rede' && (
                    <button className="opcao" disabled={ocupado} onClick={() => pagar(a, 'pago', true)}>Testar boleto adulterado (G12)</button>
                  )}
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="opcoes">
        <button className="primario" disabled={ocupado || pendente || caso.propostas !== null} onClick={avancar}>
          Avançar o mês
        </button>
      </div>
      {pendente && <p className="nota">Para avançar, marque cada item aberto como pago ou não pago.</p>}
    </>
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
