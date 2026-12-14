'use client';

import { useRef, useState } from 'react';
import type { PlanoVisivel } from '../src/agent/estado';
import type { Evento } from '../src/agent/trilha';

type Msg = { de: 'dono' | 'agente'; texto: string; opcoes?: string[]; tom?: 'erro' | 'seguro' };
type Item = Evento | { tipo: 'turno'; n: number; texto: string };

const EXEMPLO =
  'Oi, sou a Maria e tenho uma confeitaria. Estou com contas atrasadas: a luz da Enel, R$ 1.200, com juros de 3% ao mês, e eles avisaram que cortam a energia dia 28/12/2026. O cheque especial do banco, R$ 4.000, a 14% ao mês. E o fiado com o Sr. João do mercadinho, R$ 800. Não sei por onde começar.';

const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;
const NOME_ORIGEM = { real: 'API real', salva: 'taxa salva', simulada: 'simulado', codigo: 'código', modelo: 'modelo' } as const;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
// Negrito simples (**texto**) que os modelos costumam escrever. Nada além disso é interpretado, e nada vira HTML.
function Rico({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/\*\*(.+?)\*\*/g).map((parte, i) => (i % 2 === 1 ? <strong key={i}>{parte}</strong> : parte))}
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
  const [aba, setAba] = useState<'plano' | 'trilha'>('plano');
  const estado = useRef<unknown>({});
  const turno = useRef(0);
  const fim = useRef<HTMLDivElement>(null);

  const rolar = () => setTimeout(() => fim.current?.scrollIntoView({ behavior: 'smooth' }), 50);

  function novoCaso() {
    estado.current = {};
    turno.current = 0;
    setMsgs([]);
    setPlano(null);
    setTrilha([]);
    setStatus('');
    setTexto('');
  }

  function aoEvento(e: Record<string, any>) {
    if (e.tipo === 'resultado') {
      estado.current = e.estado;
      if (e.plano) setPlano(e.plano);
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

  async function enviar(conteudo: string) {
    const t = conteudo.trim();
    if (!t || carregando) return;
    turno.current += 1;
    setMsgs((m) => [...m.map((x) => ({ ...x, opcoes: undefined })), { de: 'dono', texto: t }]);
    setTrilha((x) => [...x, { tipo: 'turno', n: turno.current, texto: curto(t, 80) }]);
    setTexto('');
    setCarregando(true);
    setStatus('Enviando…');
    rolar();
    try {
      const res = await fetch('/api/turn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ estado: estado.current, mensagem: t }) });
      if (!res.ok || !res.body) {
        const corpo = await res.json().catch(() => ({ erro: 'Não consegui falar com o servidor.' }));
        setMsgs((m) => [...m, { de: 'agente', texto: corpo.erro ?? 'Não consegui falar com o servidor.', tom: 'erro' }]);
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
      setMsgs((m) => [...m, { de: 'agente', texto: 'A conexão caiu no meio do turno. Nada foi enviado a ninguém. Tente de novo.', tom: 'erro' }]);
    } finally {
      setCarregando(false);
      setStatus('');
      rolar();
    }
  }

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
              <button className="aba" role="tab" aria-selected={aba === 'trilha'} onClick={() => setAba('trilha')}>
                Trilha ({trilha.length})
              </button>
            </div>
          </header>
          <div className="rolagem">{aba === 'plano' ? <PainelPlano plano={plano} /> : <PainelTrilha itens={trilha} />}</div>
        </section>
      </div>
    </>
  );
}

function PainelPlano({ plano }: { plano: PlanoVisivel | null }) {
  if (!plano) return <div className="vazio">O plano aparece aqui depois que o agente ler as dívidas e o caixa.</div>;
  return (
    <>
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
      {plano.cenarios.map((c) => (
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
        </div>
      ))}
      <p className="just">{plano.justificativa}</p>
      {plano.preferencias && (
        <details className="nota">
          <summary>O que o Estrategista (modelo) priorizou, antes da conta do código</summary>
          <p>{plano.preferencias}</p>
        </details>
      )}
      <p className="nota">Ofertas de exemplo, calculadas pelo código. O credor pode aceitar, recusar ou contrapor. Nada foi enviado.</p>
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
