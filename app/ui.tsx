'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import type { Acordo, EstadoCaso } from '../src/agent/estado';
import { caixaLivre, limite } from '../src/core/cash';
import { caixaDaOnda } from '../src/core/negociacao';
import { ROTULO_VIA, ehParceiro } from '../src/core/parceiros';
import { DATA_DA_SIMULACAO, dataBR, situacaoDoVencimento, totalDasContas } from '../src/core/retrato';
import { CartaoDeOrigem } from './origem';
import { brl, brlCurto, maiuscula } from './util';

// Gaveta nativa (<dialog>): no celular sobe de baixo (bottom sheet), no desktop entra pela direita.
// O navegador cuida do foco, do Esc e do fundo escurecido.
export function Sheet({ aberto, aoFechar, titulo, largo, children }: { aberto: boolean; aoFechar: () => void; titulo: string; largo?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const abertoAgora = useRef(aberto);
  abertoAgora.current = aberto;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto]);
  return (
    <dialog ref={ref} className={`sheet${largo ? ' largo' : ''}`} aria-label={titulo} onClose={() => { if (abertoAgora.current) aoFechar(); }} onClick={(ev) => { if (ev.target === ref.current) aoFechar(); }}>
      {aberto && (
        <div className="sheet-corpo">
          <div className="sheet-alca" aria-hidden="true" />
          <header>
            <h2>{titulo}</h2>
            <button type="button" className="fechar" aria-label="Fechar" onClick={aoFechar}>×</button>
          </header>
          <div className="sheet-conteudo">{children}</div>
        </div>
      )}
    </dialog>
  );
}

// O que ainda falta pagar de um acordo fechado (entrada e parcelas que restam).
export const faltaPagar = (a: Acordo): number => (a.situacao === 'quitado' || a.situacao === 'derrubado' ? 0 : (a.entradaPaga ? 0 : a.entrada) + Math.max(0, a.parcelas - a.pagas) * a.valorParcela);

export type QualNumero = 'deve' | 'caixa' | 'limite';

export function valoresDosNumeros(e: EstadoCaso | null) {
  const caixa = e?.caixa ? caixaLivre(caixaDaOnda(e.caixa, e.acordos, e.onda)) : null;
  const emAberto = e ? e.dividas.reduce((t, d) => t + d.principal, 0) : 0;
  const aPagar = e ? e.acordos.reduce((t, a) => t + faltaPagar(a), 0) : 0;
  const deve = e && (e.dividas.length > 0 || e.acordos.length > 0) ? emAberto + aPagar : null;
  return { caixa, deve, limite: caixa === null ? null : limite(caixa) };
}

// Os três números que ficam sempre à vista. Tocar abre uma explicação curta.
export function Numeros({ e, abrir }: { e: EstadoCaso | null; abrir: (q: QualNumero) => void }) {
  const v = valoresDosNumeros(e);
  const itens: { q: QualNumero; rotulo: string; valor: number | null; vazio: string }[] = [
    { q: 'deve', rotulo: 'Você deve', valor: v.deve, vazio: 'a conectar' },
    { q: 'caixa', rotulo: 'Caixa livre', valor: v.caixa, vazio: 'a calcular' },
    { q: 'limite', rotulo: 'Pode usar', valor: v.limite, vazio: 'a calcular' },
  ];
  return (
    <div className="numeros" role="group" aria-label="Resumo do seu mês">
      {itens.map((i) => (
        <button key={i.q} type="button" className="num" onClick={() => abrir(i.q)} aria-label={`${i.rotulo}: ${i.valor === null ? i.vazio : brl(i.valor)}. Toque para entender.`}>
          <span className="topo-num">
            <small>{i.rotulo}</small>
            <svg className="seta" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M4 2.5 7.5 6 4 9.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </span>
          <strong className={i.valor === null ? 'vazio-num' : ''}>{i.valor === null ? i.vazio : brlCurto(i.valor)}</strong>
        </button>
      ))}
    </div>
  );
}

export const TITULO_NUMERO: Record<QualNumero, string> = { deve: 'Quanto você deve', caixa: 'Caixa livre', limite: 'Quanto posso usar' };

// Explicação curta de cada número, para quem não é do ramo.
export function ConteudoNumero({ q, e, ajustar }: { q: QualNumero; e: EstadoCaso | null; ajustar: (s: 'dividas' | 'caixa') => void }) {
  const v = valoresDosNumeros(e);
  if (q === 'deve') {
    if (!e || (e.dividas.length === 0 && e.acordos.length === 0)) return <p className="lead">Ainda não li nenhuma dívida. Conecte as suas contas no chat e eu somo tudo aqui.</p>;
    return (
      <>
        <p className="lead">É tudo o que você ainda deve: as dívidas em aberto e o que falta pagar dos acordos.</p>
        <div className="num-grande">{brl(v.deve ?? 0)}</div>
        <ul className="linhas">
          {e.dividas.map((d) => {
            const s = situacaoDoVencimento(d.vencimento);
            return (
              <li key={d.id}>
                <span>
                  {maiuscula(d.credorNome)}
                  {s && <span className={`chip ${s.atrasada ? 'alerta' : ''}`} style={{ marginLeft: 8 }}>{s.atrasada ? `atrasada ${s.dias} d` : s.texto}</span>}
                  {!ehParceiro(d) && <span className="chip" style={{ marginLeft: 8 }}>{ROTULO_VIA.fora}</span>}
                </span>
                <strong>{brl(d.principal)}</strong>
                <CartaoDeOrigem d={d} />
              </li>
            );
          })}
          {e.acordos.filter((a) => faltaPagar(a) > 0).map((a) => (
            <li key={`${a.dividaId}-${a.onda}`}>
              <span>
                {maiuscula(a.credor)}
                <span className="chip ok" style={{ marginLeft: 8 }}>acordo fechado</span>
              </span>
              <strong>{brl(faltaPagar(a))}</strong>
            </li>
          ))}
        </ul>
        <p className="nota">Os atrasos contam até {dataBR(DATA_DA_SIMULACAO)}, a data fixa desta simulação.</p>
        <button type="button" className="link" onClick={() => ajustar('dividas')}>Falta alguma dívida? Ajustar</button>
      </>
    );
  }
  if (!e?.caixa || v.caixa === null) return <p className="lead">Ainda não sei o seu caixa. Conecte as suas contas no chat e eu calculo.</p>;
  if (q === 'caixa') {
    const entradas = e.caixa.entradasUltimos3Meses;
    const entra = Math.min(...entradas);
    const [ano, mes] = DATA_DA_SIMULACAO.split('-').map(Number);
    // Com o banco conectado, os meses têm nome; sem ele, ficam relativos ao hoje.
    const nomes = e.retrato ? [3, 2, 1].map((k) => maiuscula(new Date(ano, mes - 1 - k, 1).toLocaleDateString('pt-BR', { month: 'long' }))) : ['Há 3 meses', 'Há 2 meses', 'Mês passado'];
    const todosIguais = entradas.every((x) => x === entradas[0]);
    return (
      <>
        <p className="lead">É o dinheiro que sobra no mês depois de pagar o que não dá para atrasar. É com ele que eu pago as dívidas.</p>
        <div className="num-grande">{brl(v.caixa)}</div>
        <ol className="conta-passos">
          <li>
            <h4>1. Quanto você vendeu</h4>
            <ul className="linhas">
              {entradas.map((x, k) => <li key={k}><span>{nomes[k]}</span><strong>{brl(x)}</strong></li>)}
            </ul>
            <p className="nota">{todosIguais ? `Conto com ${brl(entra)} por mês.` : `Eu conto com o mês mais fraco, ${brl(entra)}. É de propósito: assim o plano não depende de um mês bom que talvez não se repita.`}</p>
          </li>
          <li>
            <h4>2. O que sai todo mês</h4>
            <ul className="linhas">
              <li><span>Contas essenciais do negócio</span><strong>− {brl(e.caixa.saidasEssenciais)}</strong></li>
              <li><span>Parcelas que você já paga</span><strong>− {brl(e.caixa.parcelasEmCurso)}</strong></li>
            </ul>
          </li>
          <li>
            <h4>3. O que sobra</h4>
            <ul className="linhas">
              <li className="total"><span>{brl(entra)} − {brl(e.caixa.saidasEssenciais)} − {brl(e.caixa.parcelasEmCurso)}</span><strong>{brl(v.caixa)}</strong></li>
            </ul>
          </li>
        </ol>
        <p className="nota">Venda que acontece uma vez só (por exemplo, a de um equipamento usado) não entra: ela não se repete todo mês.{e.retrato ? ` O saldo nas contas (${brl(totalDasContas(e.retrato.contas))}) também não entra: saldo não é caixa livre.` : ''}</p>
        <button type="button" className="link" onClick={() => ajustar('caixa')}>Mudar algum valor</button>
      </>
    );
  }
  const lim = v.limite ?? 0;
  return (
    <>
      <p className="lead">É o máximo que eu uso por mês para pagar dívidas.</p>
      <div className="num-grande">{brl(lim)}</div>
      <ul className="linhas">
        <li><span>Caixa livre</span><strong>{brl(v.caixa)}</strong></li>
        <li><span>Uso até 80%</span><strong>{brl(lim)}</strong></li>
        <li><span>Fica de reserva (20%)</span><strong>{brl(v.caixa - lim)}</strong></li>
      </ul>
      <div className="barra" role="img" aria-label="80% para dívidas, 20% de reserva"><span style={{ width: '80%' }} /></div>
      <p className="nota">A reserva existe para um imprevisto não derrubar o seu mês. O 80% é uma escolha deste protótipo, e dá para mudar.</p>
    </>
  );
}
