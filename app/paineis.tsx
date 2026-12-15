'use client';

import { useState } from 'react';
import type { Acordo, CenarioVisivel, EstadoCaso, Movimento, PlanoVisivel, PropostaVisivel } from '../src/agent/estado';
import { ROTULO_TAXA } from '../src/core/taxa';
import { caixaLivre, limite } from '../src/core/cash';
import { caixaDaOnda } from '../src/core/negociacao';
import { ROTULO_OBJETIVO, type Objetivo } from '../src/core/objetivo';
import { DATA_DA_SIMULACAO, dataBR, situacaoDoVencimento, totalDasContas } from '../src/core/retrato';
import { cenariosCoincidem } from '../src/agent/coincidem';
import { CATEGORIAS, avisoCobertura, type CategoriaId, type Cobertura, type RespostaCobertura } from '../src/core/cobertura';
import type { Evento } from '../src/agent/trilha';

import { ABA_DA_ACAO, ABERTURA, Aba, BotaoAgente, CASO_VAZIO, Caso, CenarioId, DividaResumo, EXEMPLO, Item, Lancamento, Linha, Msg, NOME_CENARIO, NOME_FONTE, NOME_ORIGEM, OBJETIVOS, Rico, brl, curto, maiuscula, numeroBR, quandoBR } from './util';

export type AjusteEnvio = { dividaId: string; entradaReais: number; parcelas: number };

export const POR_PAGINA = 5;

export function PainelRetrato({
  e,
  ocupado,
  conectar,
  editar,
  somarReceita,
  lancar,
  secaoInicial = 'dividas',
}: {
  e: EstadoCaso | null;
  ocupado: boolean;
  conectar: () => void;
  editar: (campo: 'entradas' | 'saidasEssenciais' | 'parcelasEmCurso', valorReais: number, nome: string) => void;
  somarReceita: (descricao: string, valorReais: number) => void;
  lancar: (cat: CategoriaId, r: RespostaCobertura, l?: Lancamento) => Promise<void>;
  secaoInicial?: 'dividas' | 'caixa' | 'historico';
}) {
  const [pagina, setPagina] = useState(0);
  const [secao, setSecao] = useState<'dividas' | 'caixa' | 'historico'>(secaoInicial);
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
      <div className="seletor" role="group" aria-label="O que ajustar">
        <button type="button" aria-pressed={secao === 'dividas'} onClick={() => setSecao('dividas')}>Dívidas</button>
        <button type="button" aria-pressed={secao === 'caixa'} onClick={() => setSecao('caixa')}>Caixa</button>
        {e.logCaixa.length > 0 && <button type="button" aria-pressed={secao === 'historico'} onClick={() => setSecao('historico')}>Histórico</button>}
      </div>
      {e.retrato && secao === 'caixa' && (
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

      {secao === 'dividas' && (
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
      )}

      {c && secao === 'caixa' && (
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

      {e.logCaixa.length > 0 && secao === 'historico' && (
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

export function AjusteDoCenario({ cenario, ocupado, aprovar, conferir }: { cenario: CenarioVisivel; ocupado: boolean; aprovar: (a: AjusteEnvio[]) => void; conferir: (a: AjusteEnvio[]) => void }) {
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

export function PainelCobertura({ caso, ocupado, responder }: { caso: Caso; ocupado: boolean; responder: (cat: CategoriaId, r: RespostaCobertura, l?: Lancamento) => Promise<void> }) {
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

export const ROTULO_ESTADO = { aceita: 'Aceita', contraproposta: 'Contraproposta', recusada: 'Recusada' } as const;

export function NovaProposta({ p, ocupado, enviar }: { p: PropostaVisivel; ocupado: boolean; enviar: (p: PropostaVisivel, entradaReais: number, parcelas: number) => void }) {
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

export function PainelCredor({ caso, e, ocupado, cadastrados, cadastrar, responder, confirmar, consultar }: { caso: Caso; consultar: (cnpj: string, rotulo: string) => void; e: EstadoCaso | null; ocupado: boolean; cadastrados: string[]; cadastrar: (id: string) => void; confirmar: (m: Movimento, recebeu: boolean) => void; responder: (nomeCredor: string, dividaId: string, decisao: 'aceitar' | 'contrapropor' | 'recusar', entradaReais?: number, parcelas?: number) => void }) {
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
        {(e?.movimentos ?? []).some((m) => m.status === 'aguardando_credor') ? null : <div className="vazio">Ainda não há nada para o credor responder. Quando a Dona Maria mandar as propostas no chat, elas chegam aqui. Tudo simulado.</div>}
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
        {travado && <p className="nota">A Dona Maria já respondeu à contraproposta. Para recomeçar, ela manda uma nova proposta pelo chat.</p>}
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

export type OpcoesPagamento = { adulterado?: boolean; meio?: 'conta_serasa' | 'por_fora'; comprovante?: string };

export function Roda({ movimentos }: { movimentos: Movimento[] }) {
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

export function PainelTrilha({ itens }: { itens: Item[] }) {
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

