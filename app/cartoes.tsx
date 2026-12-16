'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Acordo, CenarioVisivel, EstadoCaso, Movimento, PlanoVisivel, PropostaVisivel } from '../src/agent/estado';
import { cenariosCoincidem } from '../src/agent/coincidem';
import { ROTULO_OBJETIVO, type Objetivo } from '../src/core/objetivo';
import { ROTULO_VIA, ehParceiro, podeVirarLead } from '../src/core/parceiros';
import { dadosParaPagarDireto, type DadosParaPagarDireto } from '../src/core/pagarDireto';
import { montarBoletoPdf } from '../src/core/boletoPdf';
import { DATA_DA_SIMULACAO, diasEntre, situacaoDoVencimento } from '../src/core/retrato';
import { totalDaProposta, type OfertaDaDona } from '../src/core/proposta';
import { contextoDaDivida, refazerCenario, type Cadeia } from '../src/core/parcelamento';
import { descreverOferta } from '../src/core/resumo';
import { semTaxaEstimada, usaTaxaDeMercado } from '../src/core/taxaEstimada';
import { linkDoPrazo, rotuloCurtoDoPrazo } from '../src/core/editais';
import type { Oferta } from '../src/core/types';
import { ROTULO_ESTADO, type AjusteEnvio, type OpcoesPagamento } from './paineis';
import { OrigemMini } from './origem';
import { EditorDaProposta, comoOferta, textoDaOferta } from './proposta';
import { valoresDosNumeros } from './ui';
import { AlertaChat, NOME_CENARIO, OBJETIVOS, brl, maiuscula, type Caso, type CenarioId, LinkEdital } from './util';

// Cartões que aparecem dentro do chat, no momento certo. Cada um mostra o essencial; o resto fica recolhido.

export function CartaoRetrato({ e, ajustar }: { e: EstadoCaso; ajustar: () => void }) {
  const linha = (d: EstadoCaso['dividas'][number]) => {
    const s = situacaoDoVencimento(d.vencimento);
    const dias = d.prazoDuro ? diasEntre(DATA_DA_SIMULACAO, d.prazoDuro.data) : null;
    return (
      <div className="linha-item" key={d.id}>
        <div>
          <strong>{maiuscula(d.credorNome)}</strong>
          <div className="chips">
            {s && <span className={`chip ${s.atrasada ? 'alerta' : ''}`}>{s.atrasada ? `Atrasada há ${s.dias} d` : maiuscula(s.texto)}</span>}
            {dias !== null && dias >= 0 && d.prazoDuro && <span className="chip aviso">{rotuloCurtoDoPrazo(d.prazoDuro)} em {dias} d</span>}
            {d.prazoDuro && linkDoPrazo(d.prazoDuro) && <LinkEdital href={linkDoPrazo(d.prazoDuro)!} />}
          </div>
          <OrigemMini d={d} />
        </div>
        <span className="valor">{brl(d.principal)}</span>
      </div>
    );
  };
  const pela = e.dividas.filter(ehParceiro);
  const fora = e.dividas.filter((d) => !ehParceiro(d));
  return (
    <section className="cartao-chat" aria-label="O que encontrei">
      <h3>O que encontrei</h3>
      {fora.length === 0 ? (
        e.dividas.map(linha)
      ) : (
        <>
          {pela.length > 0 && (
            <>
              <h4 className="grupo">{ROTULO_VIA.serasa}</h4>
              <p className="nota">Credores parceiros: a proposta vai para a fila deles.</p>
              {pela.map(linha)}
            </>
          )}
          <AlertaChat>
            <h4 className="grupo">{ROTULO_VIA.fora}</h4>
            <p className="nota"><strong>{fora.length === 1 ? 'Não mando proposta a esse credor.' : 'Não mando proposta a esses credores.'}</strong> Você paga direto.</p>
            {fora.map(linha)}
          </AlertaChat>
        </>
      )}
      <button type="button" className="link" onClick={ajustar}>Falta alguma dívida ou receita?</button>
    </section>
  );
}

// Notas sobre taxa, em frases. O Banco Central só entra como referência de crédito bancário; o resto sem taxa fica fora da conta.
const pct = (n: number) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
function notasDeTaxa(plano: PlanoVisivel, dividas: EstadoCaso['dividas']): string[] {
  const notas: string[] = [];
  for (const r of plano.referenciasMercado) {
    const acima = r.taxaDividaPct > r.taxaMercadoPct * 1.1;
    notas.push(
      `${maiuscula(r.credor)}: você paga ${pct(r.taxaDividaPct)} ao mês. A média de mercado do Banco Central (${r.rotulo.toLowerCase()}, ${r.referencia}) é ${pct(r.taxaMercadoPct)}. ${acima ? 'Está acima da média: vale pedir redução ou portabilidade.' : 'Está dentro da média.'}${r.origem === 'salva' ? ' (Valor salvo: o Banco Central não respondeu agora.)' : ''}`,
    );
  }
  const estimadas = dividas.filter(usaTaxaDeMercado).map((d) => maiuscula(d.credorNome));
  if (estimadas.length > 0) notas.push(`${estimadas.join(', ')}: sem taxa informada. Contei a média de mercado do Banco Central (${pct(plano.taxaMercado * 100)} ao mês) como estimativa.`);
  const fora = dividas.filter(semTaxaEstimada).map((d) => maiuscula(d.credorNome));
  if (fora.length > 0) notas.push(`${fora.join(', ')}: sem taxa informada. Não estimei juros para ${fora.length === 1 ? 'essa dívida' : 'essas dívidas'}, então eles não entram na conta acima.`);
  return notas;
}

export function CartoesSugestoes({
  plano, caso, e, ocupado, aprovar, pedirObjetivo, comoPagar, convite,
}: {
  plano: PlanoVisivel;
  caso: Caso;
  e: EstadoCaso | null;
  ocupado: boolean;
  aprovar: (id: CenarioId, nome: string, ajustes?: AjusteEnvio[], unica?: boolean) => void;
  pedirObjetivo: (o: Objetivo) => void;
  comoPagar: (dividaId: string, nome: string) => void;
  convite: (dividaId: string, nome: string, ligado: boolean) => void;
}) {
  // O que a dona escolheu por dívida (chave "cenário:dívida"). O que ela não mexe segue como o agente sugeriu.
  const [minhas, setMinhas] = useState<Record<string, OfertaDaDona>>({});
  const [editando, setEditando] = useState<string | null>(null);
  const limite = valoresDosNumeros(e).limite;
  const assinatura = plano.cenarios.map((c) => c.id + c.entram.map((o) => `${o.dividaId}${o.entrada}${o.parcelas}${o.valorParcela}`).join()).join('|');
  useEffect(() => { setMinhas({}); setEditando(null); }, [assinatura]);
  const base = useMemo(() => new Map(plano.base.map((b) => [b.dividaId, { entradaPct: b.entradaPct, parcelas: b.parcelas }])), [plano]);
  const cadeiaDe = (c: CenarioVisivel): Cadeia | null => (e && limite !== null ? { dividas: e.dividas, cenario: c.id, base, taxaMercado: plano.taxaMercado, limite } : null);
  // As propostas que a dona fixou neste cenário, como ofertas do código.
  const fixasDe = (c: CenarioVisivel): Oferta[] => Object.entries(minhas).filter(([k]) => k.startsWith(`${c.id}:`)).map(([k, m]) => comoOferta(k.slice(c.id.length + 1), m));
  // O cenário como a dona está vendo: sem proposta dela, o plano do agente; com proposta, as dívidas seguintes refeitas com o que sobra.
  const refeitoDe = (c: CenarioVisivel) => {
    const cad = cadeiaDe(c);
    const fixas = fixasDe(c);
    return cad && fixas.length > 0 ? refazerCenario(cad, fixas) : null;
  };
  const nomeDe = (id: string) => e?.dividas.find((x) => x.id === id)?.credorNome ?? id;
  const entramDe = (c: CenarioVisivel): CenarioVisivel['entram'] => {
    const r = refeitoDe(c);
    return r ? r.entram.map((o) => ({ dividaId: o.dividaId, credor: nomeDe(o.dividaId), oferta: descreverOferta(o), entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela })) : c.entram;
  };
  const esperamDe = (c: CenarioVisivel): string[] => { const r = refeitoDe(c); return r ? r.esperam.map(nomeDe) : c.esperam; };
  const mudouPorCausaDela = (c: CenarioVisivel, o: CenarioVisivel['entram'][number]) => {
    if (minhas[`${c.id}:${o.dividaId}`]) return false;
    const orig = c.entram.find((x) => x.dividaId === o.dividaId);
    return !orig || orig.entrada !== o.entrada || orig.parcelas !== o.parcelas || orig.valorParcela !== o.valorParcela;
  };
  // O que vai ao servidor são só as propostas que a dona fixou. O servidor refaz as seguintes com a mesma conta.
  const ajustesDe = (c: CenarioVisivel): AjusteEnvio[] | undefined => {
    const lista = Object.entries(minhas).filter(([k]) => k.startsWith(`${c.id}:`)).map(([k, m]) => ({ dividaId: k.slice(c.id.length + 1), entradaReais: m.entrada / 100, parcelas: m.parcelas, totalReais: totalDaProposta(m) / 100 }));
    return lista.length > 0 ? lista : undefined;
  };
  const iguais = cenariosCoincidem(plano.cenarios);
  // Uma proposta só, a da linha que a dona escolheu. Para ver outra, ela escolhe outra linha (o motor calcula as três).
  const todos = plano.sugestoes.length > 0 ? plano.sugestoes.map((id) => plano.cenarios.find((c) => c.id === id)).filter((c): c is CenarioVisivel => !!c) : iguais ? plano.cenarios.filter((c) => c.id === plano.recomendado) : plano.cenarios;
  const mostrados = todos.slice(0, 1);
  const enviadas = caso.propostas !== null;
  const viaDe = (id: string) => { const d = e?.dividas.find((x) => x.id === id); return d ? ehParceiro(d) : true; };
  return (
    <>
      {plano.objetivoAtendido === false && <p className="aviso-linha">Esse objetivo deixaria passar uma data crítica, como um corte ou um limite de adesão. Por isso recomendo outro caminho.</p>}
      {mostrados.map((c) => {
        const rec = c.id === plano.recomendado;
        return (
          <article key={c.id} className={`cartao-chat${rec ? ' rec' : ''}`}>
            <div className="sug-topo">
              <h3>{NOME_CENARIO[c.id]}</h3>
              {rec && <span className="etiqueta">Recomendado</span>}
              {c.impossivel && <span className="etiqueta alerta">Não cabe no limite</span>}
              {c.violaPrazoDuro && <span className="etiqueta alerta">Deixa passar uma data crítica</span>}
            </div>
            {plano.motivos[c.id] && <p className="porque">{plano.motivos[c.id]}</p>}
            <ul className="paga">
              {entramDe(c).map((o) => {
                if (!viaDe(o.dividaId)) return null;
                const chave = `${c.id}:${o.dividaId}`;
                const minha = minhas[chave];
                const atual: OfertaDaDona = minha ?? { entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela };
                const div = e?.dividas.find((x) => x.id === o.dividaId);
                const cad = cadeiaDe(c);
                const fixasOutras = fixasDe(c).filter((x) => x.dividaId !== o.dividaId);
                const podeMudar = !enviadas && !!div && limite !== null && !!cad;
                return (
                  <li key={o.dividaId}>
                    <div className="sug-l1">
                      <strong>
                        {maiuscula(o.credor)}
                        {minha && <span className="chip">sua proposta</span>}
                        {mudouPorCausaDela(c, o) && <span className="chip aviso">refeita pela sua mudança</span>}
                      </strong>
                      {podeMudar && editando !== chave && <button type="button" className="link" disabled={ocupado} onClick={() => setEditando(chave)}>Mudar</button>}
                    </div>
                    <div className="sug-valor">{minha ? textoDaOferta(atual) : o.oferta}</div>
                    {podeMudar && editando === chave && (
                      <EditorDaProposta
                        nome={o.credor}
                        dividaId={o.dividaId}
                        principal={div!.principal}
                        inicial={atual}
                        contexto={(total) => contextoDaDivida(cad!, div!, total, fixasOutras)}
                        impacto={(of) => {
                          const antes = refazerCenario(cad!, [...fixasOutras, ...(minha ? [comoOferta(o.dividaId, minha)] : [])]);
                          const depois = refazerCenario(cad!, [...fixasOutras, comoOferta(o.dividaId, of)]);
                          const chave1 = (x: Oferta) => `${x.dividaId}|${x.entrada}|${x.parcelas}|${x.valorParcela}`;
                          const antesSet = new Set(antes.entram.map(chave1));
                          const mudam = depois.entram.filter((x) => x.dividaId !== o.dividaId && viaDe(x.dividaId) && !antesSet.has(chave1(x))).map((x) => nomeDe(x.dividaId));
                          const sairam = antes.entram.filter((x) => x.dividaId !== o.dividaId && viaDe(x.dividaId) && !depois.entram.some((y) => y.dividaId === x.dividaId)).map((x) => nomeDe(x.dividaId));
                          return { perdemPrazoDuro: depois.perdemPrazoDuro.filter((n) => !antes.perdemPrazoDuro.includes(n)), mudam: [...new Set([...mudam, ...sairam])] };
                        }}
                        ocupado={ocupado}
                        rotuloUsar="Usar esta proposta"
                        rotuloDoInicial={minha ? 'Sua proposta' : 'No plano'}
                        usar={(of) => { setMinhas({ ...minhas, [chave]: of }); setEditando(null); }}
                        cancelar={() => setEditando(null)}
                        voltarAoSugerido={minha ? () => { const { [chave]: _tira, ...resto } = minhas; setMinhas(resto); setEditando(null); } : undefined}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
            {entramDe(c).some((o) => !viaDe(o.dividaId)) && (
              <>
                <h4 className="grupo">Você paga direto</h4>
                <AlertaChat><p><strong>Fora da Serasa: não mando proposta.</strong></p><p>O valor fica reservado no seu caixa. Depois de pagar, você me avisa e eu confiro no seu extrato.</p></AlertaChat>
                <ul className="paga">
                  {entramDe(c).filter((o) => !viaDe(o.dividaId)).map((o) => {
                    const div = e?.dividas.find((x) => x.id === o.dividaId);
                    const prazo = div?.prazoDuro;
                    return (
                      <li key={o.dividaId}>
                        <div className="sug-l1">
                          <strong>{maiuscula(o.credor)}</strong>
                          <button type="button" className="link" disabled={ocupado} onClick={() => comoPagar(o.dividaId, o.credor)}>Como pagar</button>
                        </div>
                        <div className="sug-valor">{brl(o.entrada)}, quando quiser.{prazo ? ` Atenção ao prazo: ${prazo.motivo}.` : ''}</div>
                        {div && podeVirarLead(div) && (
                          <label className="marca">
                            <input type="checkbox" checked={!(e?.semConvite ?? []).includes(div.id)} disabled={ocupado} onChange={(ev) => convite(div.id, div.credorNome, ev.target.checked)} />
                            <span>A Serasa pode convidar esta empresa a entrar, sem citar o seu nome.</span>
                          </label>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {esperamDe(c).length > 0 && <p className="nota">Fica para o mês seguinte: {esperamDe(c).map(maiuscula).join(', ')}.</p>}
            {entramDe(c).some((o) => viaDe(o.dividaId)) && !(editando ?? '').startsWith(`${c.id}:`) && (() => {
              const nParceiros = entramDe(c).filter((o) => viaDe(o.dividaId)).length;
              return (
              <div className="acoes">
                <button type="button" className={rec ? 'primario' : 'opcao'} disabled={ocupado || enviadas} onClick={() => aprovar(c.id, NOME_CENARIO[c.id], ajustesDe(c), nParceiros === 1)}>
                  {enviadas ? (nParceiros === 1 ? 'Proposta enviada' : 'Propostas enviadas') : nParceiros === 1 ? 'Mandar a proposta' : 'Mandar as propostas'}
                </button>
              </div>
              );
            })()}
            <details className="mais">
              <summary>Ver os números</summary>
              <p>Juros do mês seguinte sobre o que fica em aberto: {brl(c.jurosDoMes)}.</p>
              {c.esperam.length > 0 && <p>Esperar custa {brl(c.custoEsperarMes)} por mês.</p>}
              {c.faltam > 0 && <p>Faltam {brl(c.faltam)} para caber no limite.</p>}
              <p>{plano.justificativa}</p>
              {rec && e && notasDeTaxa(plano, e.dividas).map((n) => <p key={n}>{n}</p>)}
            </details>
          </article>
        );
      })}
      {!enviadas && (
        <details className="mais">
          <summary>Seguir outra linha</summary>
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
  caso, e, ocupado, decidir, fechar, voltar, comBotoes,
}: {
  e: EstadoCaso | null;
  caso: Caso;
  ocupado: boolean;
  decidir: (p: PropostaVisivel, d: 'aceitar' | 'recusar') => void;
  fechar: () => void;
  voltar: () => void;
  comBotoes: boolean; // a última fala já traz os próximos passos: o cartão não repete
}) {
  const props = caso.propostas;
  if (!props) return null;
  const diretos = e?.negociacao?.diretos ?? [];
  const ativas = props.filter((p) => p.estado !== 'cancelada');
  const faltaVer = ativas.some((p) => !p.respondida);
  return (
    <section className="cartao-chat" aria-label="Propostas enviadas">
      <h3>Propostas enviadas (simulado)</h3>
      {props.map((p) => {
        return (
        <div key={p.dividaId} className={`linha-proposta${p.estado === 'cancelada' ? ' cancelada' : ''}`}>
          <div className="topo-linha">
            <strong>{maiuscula(p.credor)}</strong>
            {p.respondida ? (
              <span className={`chip ${p.estado === 'recusada' ? 'alerta' : p.estado === 'contraproposta' ? 'aviso' : p.estado === 'cancelada' ? '' : 'ok'}`}>{ROTULO_ESTADO[p.estado]}</span>
            ) : (
              <span className="chip espera">Aguardando resposta</span>
            )}
          </div>
          <div className="nota">Você ofereceu: {p.oferta.oferta}</div>
          {p.estado === 'cancelada' && <div className="nota">Cancelada por você. O credor foi avisado (simulado).</div>}
          {p.respondida && p.estado === 'contraproposta' && p.resposta.contra && (
            <>
              <div className="contra">Eles pedem: {p.resposta.contra.oferta}</div>
              <div className="acoes">
                <button type="button" className="primario" disabled={ocupado} onClick={() => decidir(p, 'aceitar')}>Aceitar</button>
                <button type="button" className="opcao" disabled={ocupado} onClick={() => decidir(p, 'recusar')}>Recusar</button>
              </div>
            </>
          )}
          <details className="mais">
            <summary>{p.respondida && p.estado !== 'cancelada' ? 'Ver a conversa com o credor' : 'Ver o que enviei'}</summary>
            <p className="carta">{p.mensagem}</p>
            {p.respondida && p.estado !== 'cancelada' && <p className="carta">{p.resposta.texto}</p>}
          </details>
        </div>
        );
      })}
      {diretos.length > 0 && (
        <div className="diretos">
          <div className="topo-linha">
            <strong>Sem proposta: você paga direto</strong>
            <span className="chip">Fora da Serasa</span>
          </div>
          <ul>
            {diretos.map((d) => (
              <li key={d.dividaId}>
                <span>{maiuscula(d.credor)}</span>
                <span className="nota">{d.oferta.oferta} (valor reservado)</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!comBotoes && (
        <div className="acoes">
          <button type="button" className="primario" disabled={ocupado || faltaVer || ativas.some((p) => p.estado === 'contraproposta') || !ativas.some((p) => p.estado === 'aceita')} onClick={fechar}>
            Fechar os acordos e pagar
          </button>
          <button type="button" className="opcao suave" disabled={ocupado} onClick={voltar}>Voltar ao plano</button>
          {faltaVer && <span className="nota">Primeiro veja se os credores responderam.</span>}
        </div>
      )}
      {comBotoes && (
        <div className="acoes">
          <button type="button" className="link" disabled={ocupado} onClick={voltar}>Voltar ao plano</button>
        </div>
      )}
    </section>
  );
}

// "Ver acordos": propostas e acordos que esperam o primeiro pagamento, com seleção para cancelar. Quem já pagou aparece, mas sem caixa de marcar.
type LinhaDeAcordo = { id: string; credor: string; oferta: string; chip: string; tom: '' | 'ok' | 'aviso' | 'alerta' | 'espera'; tipo: 'proposta' | 'acordo' | null; nota?: string };

export function linhasDeAcordos(e: EstadoCaso | null): LinhaDeAcordo[] {
  const propostas: LinhaDeAcordo[] = (e?.negociacao?.propostas ?? []).map((p) => {
    const vista = p.respondida;
    const cancelavel = p.estado !== 'cancelada' && !(vista && p.estado === 'recusada');
    return {
      id: p.dividaId,
      credor: p.credor,
      oferta: p.oferta.oferta,
      chip: !vista && p.estado !== 'cancelada' ? 'Aguardando resposta' : ROTULO_ESTADO[p.estado],
      tom: !vista && p.estado !== 'cancelada' ? 'espera' : p.estado === 'aceita' ? 'ok' : p.estado === 'contraproposta' ? 'aviso' : p.estado === 'recusada' ? 'alerta' : '',
      tipo: cancelavel ? 'proposta' : null,
      ...(p.estado === 'cancelada' ? { nota: 'Cancelada por você. O credor foi avisado.' } : {}),
    };
  });
  const acordos: LinhaDeAcordo[] = (e?.acordos ?? []).filter((a) => a.situacao !== 'derrubado').map((a) => ({
    id: a.dividaId,
    credor: a.credor,
    oferta: a.entrada > 0 ? `entrada de ${brl(a.entrada)}${a.parcelas > 0 ? ` e ${a.parcelas}x de ${brl(a.valorParcela)}` : ' à vista'}` : `${a.parcelas}x de ${brl(a.valorParcela)}, sem entrada`,
    chip: a.situacao === 'aguardando_pagamento' ? 'Falta pagar a entrada' : a.situacao === 'quitado' ? 'Quitado' : 'Em dia',
    tom: a.situacao === 'aguardando_pagamento' ? 'aviso' : 'ok',
    tipo: a.situacao === 'aguardando_pagamento' ? 'acordo' : null,
    ...(a.situacao === 'aguardando_pagamento' ? {} : { nota: 'Já tem pagamento feito: não se cancela por aqui.' }),
  }));
  return [...propostas, ...acordos];
}

export const rotuloDeCancelar = (nProp: number, nAcordo: number): string => {
  const n = nProp + nAcordo;
  if (n === 0) return 'Marque o que quer cancelar';
  if (nAcordo === 0) return n === 1 ? 'Cancelar proposta' : `Cancelar ${n} propostas`;
  if (nProp === 0) return n === 1 ? 'Cancelar acordo' : `Cancelar ${n} acordos`;
  return `Cancelar ${n} itens`;
};

export function CartaoAcordos({ e, ocupado, cancelar }: { e: EstadoCaso | null; ocupado: boolean; cancelar: (ids: string[], nomes: string[], rotulo: string) => void }) {
  const linhas = linhasDeAcordos(e);
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const [confirmando, setConfirmando] = useState(false);
  if (linhas.length === 0) return null;
  const marcadasL = linhas.filter((l) => l.tipo && marcadas.includes(l.id));
  const nProp = marcadasL.filter((l) => l.tipo === 'proposta').length;
  const nAc = marcadasL.filter((l) => l.tipo === 'acordo').length;
  const nomes = marcadasL.map((l) => maiuscula(l.credor));
  const alguma = linhas.some((l) => l.tipo);
  const alternar = (id: string) => {
    setConfirmando(false);
    setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  };
  return (
    <section className="cartao-chat" aria-label="Acordos e propostas">
      <h3>Acordos e propostas (simulado)</h3>
      {linhas.map((l) => (
        <div key={`${l.tipo ?? 'x'}-${l.id}`} className={`linha-proposta${l.tom === '' && !l.tipo ? ' cancelada' : ''}`}>
          {l.tipo ? (
            <label className="marca">
              <input type="checkbox" checked={marcadas.includes(l.id)} disabled={ocupado} onChange={() => alternar(l.id)} />
              <span>
                <strong>{maiuscula(l.credor)}</strong>
                <span className="nota">{l.oferta}</span>
              </span>
              <span className={`chip ${l.tom}`}>{l.chip}</span>
            </label>
          ) : (
            <>
              <div className="topo-linha">
                <strong>{maiuscula(l.credor)}</strong>
                <span className={`chip ${l.tom}`}>{l.chip}</span>
              </div>
              <div className="nota">{l.oferta}</div>
              {l.nota && <div className="nota">{l.nota}</div>}
            </>
          )}
        </div>
      ))}
      {alguma && !confirmando && (
        <div className="acoes">
          <button type="button" className="opcao" disabled={ocupado || marcadasL.length === 0} onClick={() => setConfirmando(true)}>
            {rotuloDeCancelar(nProp, nAc)}
          </button>
        </div>
      )}
      {confirmando && marcadasL.length > 0 && (
        <div className="confirma" role="group" aria-label="Confirmar o cancelamento">
          <p>
            Vou avisar {nomes.join(', ')} do cancelamento (simulado). O valor volta para o seu limite{nAc > 0 ? ' e a dívida volta para o plano' : ''}.
          </p>
          <div className="acoes">
            <button type="button" className="primario" disabled={ocupado} onClick={() => cancelar(marcadasL.map((l) => l.id), nomes, rotuloDeCancelar(nProp, nAc))}>
              Sim, cancelar
            </button>
            <button type="button" className="link" disabled={ocupado} onClick={() => setConfirmando(false)}>Voltar</button>
          </div>
        </div>
      )}
    </section>
  );
}

const SITUACAO = { aguardando_pagamento: 'Falta pagar', em_dia: 'Em dia', quitado: 'Quitado', derrubado: 'Caiu' } as const;

export function CartaoPagamentos({
  caso, movimentos, ocupado, pagar, avancar,
}: {
  caso: Caso;
  movimentos: Movimento[];
  ocupado: boolean;
  pagar: (a: Acordo, r: 'pago' | 'nao_pago', o?: OpcoesPagamento) => void;
  avancar: () => void;
}) {
  const [porFora, setPorFora] = useState<string | null>(null);
  const [irSerasa, setIrSerasa] = useState<string | null>(null); // acordo cujo pagamento está "indo" para a conta digital Serasa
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
                ) : irSerasa === chave ? (
                  <div className="ida-serasa">
                    <strong>Você vai para a sua conta digital Serasa</strong>
                    <ul>
                      <li>Pagar: {abertoEntrada ? brl(a.entrada) : brl(a.valorParcela)} para {maiuscula(a.credor)}</li>
                      <li>O boleto já vai preenchido, com o favorecido conferido</li>
                    </ul>
                    <p className="nota">Protótipo: nada sai de verdade e nenhuma conta real é aberta. No produto, este botão abre a conta digital Serasa com o acordo pronto; depois do pagamento você volta aqui.</p>
                    <div className="acoes">
                      <button type="button" className="primario" disabled={ocupado} onClick={() => { setIrSerasa(null); pagar(a, 'pago', { meio: 'conta_serasa' }); }}>Ir para a conta Serasa (simulado)</button>
                      <button type="button" className="link" onClick={() => setIrSerasa(null)}>Voltar</button>
                    </div>
                  </div>
                ) : (
                  <div className="acoes">
                    <button type="button" className="primario" disabled={ocupado} onClick={() => setIrSerasa(chave)}>Pagar pela conta Serasa</button>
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
        {movimentos.some((m) => m.status === 'aguardando_credor') && <span className="nota">Falta o credor confirmar o pagamento por fora. Para fazer o papel dele, use "Simular outro lado", lá em cima.</span>}
      </div>
    </section>
  );
}

// Como pagar quem está fora da Serasa: boleto de exemplo (baixa um PDF), Pix (chave e copia e cola) e "Já paguei".
// "Já paguei" não baixa nada sozinho: chama o agente, que olha o extrato e dá baixa. Aqui nada vai ao servidor até esse toque.
export function CartaoPagamentoDireto({ e, foco, ocupado, pagarDireto }: { e: EstadoCaso | null; foco: string | null; ocupado: boolean; pagarDireto: (dividaId: string, nome: string) => void }) {
  const itens = useMemo(() => (e?.dividas ?? []).filter((x) => !ehParceiro(x)).map(dadosParaPagarDireto), [e]);
  const [aberto, setAberto] = useState<string | null>(foco ?? (itens.length === 1 ? itens[0]!.dividaId : null));
  const [aviso, setAviso] = useState<string | null>(null); // "baixado:<id>", "copiado:<id>:<qual>" ou "falhou:<id>"
  if (itens.length === 0) return null;

  const baixar = (d: DadosParaPagarDireto) => {
    const url = URL.createObjectURL(new Blob([montarBoletoPdf(d) as BlobPart], { type: 'application/pdf' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `boleto-exemplo-${d.credor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase()}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setAviso(`baixado:${d.dividaId}`);
  };
  const copiar = async (d: DadosParaPagarDireto, qual: 'chave' | 'codigo') => {
    try {
      await navigator.clipboard.writeText(qual === 'chave' ? d.pix.chave : d.pix.copiaECola);
      setAviso(`copiado:${d.dividaId}:${qual}`);
    } catch {
      setAviso(`falhou:${d.dividaId}`);
    }
  };

  return (
    <section className="cartao-chat" aria-label="Como pagar quem está fora da Serasa">
      <h3>Pagar direto ao credor</h3>
      {itens.map((d) => (
        <div key={d.dividaId} className="linha-proposta">
          <div className="topo-linha">
            <strong>{maiuscula(d.credor)}</strong>
            <span className="chip aviso">{d.valor}</span>
          </div>
          {aberto !== d.dividaId ? (
            <div className="acoes">
              <button type="button" className="opcao" aria-expanded="false" onClick={() => setAberto(d.dividaId)}>Como pagar</button>
            </div>
          ) : (
            <div className="pagar-direto">
              {d.boleto && (
                <div className="pg-bloco">
                  <strong>Boleto</strong>
                  <span className="nota">Vence em {d.vencimentoBR}.</span>
                  <div className="acoes">
                    <button type="button" className="opcao" onClick={() => baixar(d)}>Baixar boleto (PDF de exemplo)</button>
                  </div>
                  {aviso === `baixado:${d.dividaId}` && <span className="nota" role="status">Boleto de exemplo baixado.</span>}
                </div>
              )}
              <div className="pg-bloco">
                <strong>Pix</strong>
                <span className="nota">Chave ({d.pix.tipoChave === 'CNPJ' ? 'CNPJ' : 'celular'}): <code className="pg-codigo">{d.pix.chave}</code></span>
                <span className="nota">Copia e cola: <code className="pg-codigo">{d.pix.copiaECola}</code></span>
                <div className="acoes">
                  <button type="button" className="opcao" onClick={() => copiar(d, 'chave')}>Copiar a chave</button>
                  <button type="button" className="opcao" onClick={() => copiar(d, 'codigo')}>Copiar o Pix copia e cola</button>
                </div>
                {aviso?.startsWith(`copiado:${d.dividaId}`) && <span className="nota" role="status">Copiado.</span>}
                {aviso === `falhou:${d.dividaId}` && <span className="nota" role="status">Não consegui copiar. Selecione o texto acima e copie.</span>}
              </div>
              <div className="acoes">
                <button type="button" className="primario" disabled={ocupado} onClick={() => pagarDireto(d.dividaId, d.credor)}>Já paguei</button>
              </div>
              <p className="nota">Protótipo: o boleto e o Pix são de exemplo e nenhum dinheiro se move. Quando você toca em "Já paguei", eu confiro o seu extrato e dou baixa.</p>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

