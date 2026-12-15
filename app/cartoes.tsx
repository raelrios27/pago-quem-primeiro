'use client';

import { useState } from 'react';
import type { Acordo, CenarioVisivel, EstadoCaso, Movimento, PlanoVisivel, PropostaVisivel } from '../src/agent/estado';
import { cenariosCoincidem } from '../src/agent/coincidem';
import { ROTULO_OBJETIVO, type Objetivo } from '../src/core/objetivo';
import { DATA_DA_SIMULACAO, diasEntre, situacaoDoVencimento } from '../src/core/retrato';
import { AjusteDoCenario, NovaProposta, ROTULO_ESTADO, type AjusteEnvio, type OpcoesPagamento } from './paineis';
import { NOME_CENARIO, OBJETIVOS, brl, maiuscula, type Caso, type CenarioId } from './util';

// Cartões que aparecem dentro do chat, no momento certo. Cada um mostra o essencial; o resto fica recolhido.

export function CartaoRetrato({ e, ajustar }: { e: EstadoCaso; ajustar: () => void }) {
  return (
    <section className="cartao-chat" aria-label="O que encontrei">
      <h3>O que encontrei</h3>
      {e.dividas.map((d) => {
        const s = situacaoDoVencimento(d.vencimento);
        const dias = d.prazoDuro ? diasEntre(DATA_DA_SIMULACAO, d.prazoDuro.data) : null;
        return (
          <div className="linha-item" key={d.id}>
            <div>
              <strong>{maiuscula(d.credorNome)}</strong>
              <div className="chips">
                {s && <span className={`chip ${s.atrasada ? 'alerta' : ''}`}>{s.atrasada ? `Atrasada há ${s.dias} d` : maiuscula(s.texto)}</span>}
                {dias !== null && dias >= 0 && <span className="chip aviso">Prazo duro em {dias} d</span>}
              </div>
            </div>
            <span className="valor">{brl(d.principal)}</span>
          </div>
        );
      })}
      <button type="button" className="link" onClick={ajustar}>Falta alguma dívida ou receita?</button>
    </section>
  );
}

export function CartoesSugestoes({
  plano, caso, ocupado, aprovar, conferir, pedirObjetivo,
}: {
  plano: PlanoVisivel;
  caso: Caso;
  ocupado: boolean;
  aprovar: (id: CenarioId, nome: string, ajustes?: AjusteEnvio[]) => void;
  conferir: (id: CenarioId, nome: string, ajustes: AjusteEnvio[]) => void;
  pedirObjetivo: (o: Objetivo) => void;
}) {
  const iguais = cenariosCoincidem(plano.cenarios);
  const mostrados = plano.sugestoes.length > 0 ? plano.sugestoes.map((id) => plano.cenarios.find((c) => c.id === id)).filter((c): c is CenarioVisivel => !!c) : iguais ? plano.cenarios.filter((c) => c.id === plano.recomendado) : plano.cenarios;
  const enviadas = caso.propostas !== null;
  return (
    <>
      {plano.objetivoAtendido === false && <p className="aviso-linha">Esse objetivo faria você perder um prazo duro. Por isso recomendo outro caminho.</p>}
      {mostrados.map((c) => {
        const rec = c.id === plano.recomendado;
        return (
          <article key={c.id} className={`cartao-chat${rec ? ' rec' : ''}`}>
            <div className="sug-topo">
              <h3>{NOME_CENARIO[c.id]}</h3>
              {rec && <span className="etiqueta">Recomendado</span>}
              {c.impossivel && <span className="etiqueta alerta">Não cabe no limite</span>}
              {c.violaPrazoDuro && <span className="etiqueta alerta">Perde um prazo duro</span>}
            </div>
            {plano.motivos[c.id] && <p className="porque">{plano.motivos[c.id]}</p>}
            <ul className="paga">
              {c.entram.map((o) => (
                <li key={o.dividaId}>
                  <span>{maiuscula(o.credor)}</span>
                  <span>{o.oferta}</span>
                </li>
              ))}
            </ul>
            {c.esperam.length > 0 && <p className="nota">Fica para o mês seguinte: {c.esperam.map(maiuscula).join(', ')}.</p>}
            {c.entram.length > 0 && (
              <div className="acoes">
                <button type="button" className={rec ? 'primario' : 'opcao'} disabled={ocupado || enviadas} onClick={() => aprovar(c.id, NOME_CENARIO[c.id])}>
                  {enviadas ? 'Propostas enviadas' : 'Mandar as propostas'}
                </button>
              </div>
            )}
            <details className="mais">
              <summary>Ver os números</summary>
              <p>Juros do mês seguinte sobre o que fica em aberto: {brl(c.jurosDoMes)}.</p>
              {c.esperam.length > 0 && <p>Esperar custa {brl(c.custoEsperarMes)} por mês.</p>}
              {c.faltam > 0 && <p>Faltam {brl(c.faltam)} para caber no limite.</p>}
              <p>{plano.justificativa}</p>
            </details>
            {c.entram.length > 0 && !enviadas && (
              <AjusteDoCenario cenario={c} ocupado={ocupado} aprovar={(aj) => aprovar(c.id, NOME_CENARIO[c.id], aj)} conferir={(aj) => conferir(c.id, NOME_CENARIO[c.id], aj)} />
            )}
          </article>
        );
      })}
      {!enviadas && (
        <details className="mais">
          <summary>Mudar o que pesa mais</summary>
          <div className="opcoes">
            {OBJETIVOS.map((o) => (
              <button key={o} type="button" className="opcao suave" disabled={ocupado} onClick={() => pedirObjetivo(o)}>
                {ROTULO_OBJETIVO[o]}
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  );
}

export function CartaoPropostas({
  caso, ocupado, decidir, fechar, voltar, novaProposta, comoCredor,
}: {
  comoCredor: () => void;
  caso: Caso;
  ocupado: boolean;
  decidir: (p: PropostaVisivel, d: 'aceitar' | 'recusar') => void;
  fechar: () => void;
  voltar: () => void;
  novaProposta: (p: PropostaVisivel, entradaReais: number, parcelas: number) => void;
}) {
  const props = caso.propostas;
  if (!props) return null;
  return (
    <section className="cartao-chat" aria-label="Propostas enviadas">
      <h3>Propostas enviadas (simulado)</h3>
      {props.map((p) => (
        <div key={p.dividaId} className="linha-proposta">
          <div className="topo-linha">
            <strong>{maiuscula(p.credor)}</strong>
            <span className={`chip ${p.estado === 'recusada' ? 'alerta' : p.estado === 'contraproposta' ? 'aviso' : 'ok'}`}>{ROTULO_ESTADO[p.estado]}</span>
          </div>
          <div className="nota">Você ofereceu: {p.oferta.oferta}</div>
          {p.estado === 'contraproposta' && p.resposta.contra && (
            <>
              <div className="contra">Eles pedem: {p.resposta.contra.oferta}</div>
              <div className="acoes">
                <button type="button" className="primario" disabled={ocupado} onClick={() => decidir(p, 'aceitar')}>Aceitar</button>
                <button type="button" className="opcao" disabled={ocupado} onClick={() => decidir(p, 'recusar')}>Recusar</button>
              </div>
            </>
          )}
          <details className="mais">
            <summary>Ver a conversa com o credor</summary>
            <p className="carta">{p.mensagem}</p>
            <p className="carta">{p.resposta.texto}</p>
          </details>
          {p.estado !== 'aceita' && <NovaProposta p={p} ocupado={ocupado} enviar={novaProposta} />}
        </div>
      ))}
      <div className="acoes">
        <button type="button" className="primario" disabled={ocupado || props.some((p) => p.estado === 'contraproposta') || !props.some((p) => p.estado === 'aceita')} onClick={fechar}>
          Fechar os acordos e pagar
        </button>
        <button type="button" className="link" disabled={ocupado} onClick={voltar}>Voltar ao plano</button>
        <button type="button" className="link" onClick={comoCredor}>Responder como credor</button>
      </div>
    </section>
  );
}

const SITUACAO = { aguardando_pagamento: 'Falta pagar', em_dia: 'Em dia', quitado: 'Quitado', derrubado: 'Caiu' } as const;

export function CartaoPagamentos({
  caso, movimentos, ocupado, pagar, avancar, comoCredor,
}: {
  comoCredor: () => void;
  caso: Caso;
  movimentos: Movimento[];
  ocupado: boolean;
  pagar: (a: Acordo, r: 'pago' | 'nao_pago', o?: OpcoesPagamento) => void;
  avancar: () => void;
}) {
  const [porFora, setPorFora] = useState<string | null>(null);
  const [comprovante, setComprovante] = useState('Pix de exemplo direto ao credor');
  if (caso.acordos.length === 0) return null;
  const pendente = caso.acordos.some((a) => a.situacao === 'aguardando_pagamento' || a.vencidaPendente);
  return (
    <section className="cartao-chat" aria-label="Pagamentos do mês">
      <h3>Pagamentos do mês {caso.onda}</h3>
      {caso.acordos.map((a) => {
        const abertoEntrada = a.situacao === 'aguardando_pagamento';
        const aberto = abertoEntrada || a.vencidaPendente;
        const item = abertoEntrada ? `entrada de ${brl(a.entrada)}` : `parcela ${a.pagas + 1} de ${a.parcelas} (${brl(a.valorParcela)})`;
        const chave = `${a.dividaId}-${a.onda}`;
        return (
          <div key={chave} className="linha-proposta">
            <div className="topo-linha">
              <strong>{maiuscula(a.credor)}</strong>
              <span className={`chip ${a.situacao === 'derrubado' ? 'alerta' : a.situacao === 'aguardando_pagamento' ? 'aviso' : 'ok'}`}>{SITUACAO[a.situacao]}</span>
            </div>
            {movimentos.filter((m) => m.dividaId === a.dividaId).map((m) => (
              <div key={m.id} className="nota">
                {m.item}: {brl(m.valor)}, {m.meio === 'conta_serasa' ? 'pela conta Serasa' : 'por fora'}.{' '}
                {m.status === 'concluido' ? 'Baixado.' : m.status === 'contestado' ? 'O credor diz que não recebeu.' : 'Falta o credor confirmar.'}
              </div>
            ))}
            {aberto && (
              <>
                <div className="nota">Agora: {item}.</div>
                {a.caminho === 'informal' ? (
                  <div className="acoes">
                    <button type="button" className="primario" disabled={ocupado} onClick={() => pagar(a, 'pago')}>Paguei</button>
                  </div>
                ) : porFora === chave ? (
                  <div className="entrada coluna">
                    <label className="nota">
                      Comprovante (simulado)
                      <input value={comprovante} onChange={(ev) => setComprovante(ev.target.value)} maxLength={80} disabled={ocupado} />
                    </label>
                    <div className="acoes">
                      <button type="button" className="primario" disabled={ocupado || comprovante.trim().length < 3} onClick={() => { setPorFora(null); pagar(a, 'pago', { meio: 'por_fora', comprovante: comprovante.trim() }); }}>Confirmar</button>
                      <button type="button" className="link" onClick={() => setPorFora(null)}>Voltar</button>
                    </div>
                  </div>
                ) : (
                  <div className="acoes">
                    <button type="button" className="primario" disabled={ocupado} onClick={() => pagar(a, 'pago', { meio: 'conta_serasa' })}>Pagar pela conta Serasa</button>
                    <button type="button" className="opcao" disabled={ocupado} onClick={() => setPorFora(chave)}>Paguei por fora</button>
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
      <div className="acoes">
        <button type="button" className="primario" disabled={ocupado || pendente || caso.propostas !== null} onClick={avancar}>Avançar o mês</button>
        {pendente && <span className="nota">Pague cada item para avançar.</span>}
        {movimentos.some((m) => m.status === 'aguardando_credor') && <button type="button" className="opcao" onClick={comoCredor}>Confirmar como credor</button>}
      </div>
    </section>
  );
}
