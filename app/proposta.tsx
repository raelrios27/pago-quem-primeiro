'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PropostaVisivel } from '../src/agent/estado';
import { conferirOfertaDaDona, totalDaProposta, type OfertaDaDona } from '../src/core/proposta';
import { MAX_PARCELAS, PARCELAS_NA_TELA, entradaSugerida, opcaoDeParcelas, recomendarParcelas, type ContextoDaDivida } from '../src/core/parcelamento';
import { cabeNoLimite, desembolsoPorMes } from '../src/core/wave';
import type { Oferta } from '../src/core/types';
import { brl, brlCurto, maiuscula, numeroBR } from './util';

// A dona escolhe quanto paga no total e se é à vista ou parcelado. O código sugere o "como" e confere o limite ao vivo.

export const textoDaOferta = (o: OfertaDaDona): string =>
  o.parcelas === 0 ? `${brl(o.entrada)} à vista` : o.entrada === 0 ? `${o.parcelas} parcelas de ${brl(o.valorParcela)}` : `entrada de ${brl(o.entrada)} e ${o.parcelas} parcelas de ${brl(o.valorParcela)}`;

// Versão curta para as opções de parcelamento (cabe em uma linha no celular).
export const textoCurto = (o: OfertaDaDona): string =>
  o.parcelas === 0 ? `${brlCurto(o.entrada)} à vista` : o.entrada === 0 ? `${o.parcelas} × ${brlCurto(o.valorParcela)}` : `${brlCurto(o.entrada)} de entrada + ${o.parcelas} × ${brlCurto(o.valorParcela)}`;

export const comoOferta = (dividaId: string, o: OfertaDaDona): Oferta => ({ dividaId, entrada: o.entrada, parcelas: o.parcelas, valorParcela: o.valorParcela, mesInicio: 1 });

// Campo de valor com duas casas automáticas: a dona digita só os números e eles entram da direita para a esquerda (1, 12, 120 vira 1,20).
export const mascaraMoeda = (digitos: string) => {
  const n = digitos.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 9);
  return ((n === '' ? 0 : Number(n)) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export interface ImpactoNasOutras {
  perdemPrazoDuro: string[]; // quem tem prazo duro e deixaria de caber com esta proposta
  mudam: string[]; // credores cuja sugestão é refeita por causa desta proposta
}

export function EditorDaProposta({
  nome, dividaId, principal, inicial, contexto, impacto, ocupado, rotuloUsar, rotuloDoInicial = 'No plano', usar, cancelar, voltarAoSugerido,
}: {
  nome: string;
  dividaId: string;
  principal: number;
  inicial: OfertaDaDona;
  contexto: (total: number) => ContextoDaDivida;
  impacto?: (o: OfertaDaDona) => ImpactoNasOutras;
  ocupado: boolean;
  rotuloUsar: string;
  rotuloDoInicial?: string;
  usar: (o: OfertaDaDona) => void;
  cancelar: () => void;
  voltarAoSugerido?: () => void;
}) {
  const id = useId();
  const raiz = useRef<HTMLDivElement>(null);
  // Ao abrir, o editor rola até ficar à vista (no celular ele nasce abaixo da dobra).
  useEffect(() => {
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    raiz.current?.scrollIntoView({ block: 'center', behavior: calmo ? 'auto' : 'smooth' });
  }, []);
  const [valor, setValor] = useState(mascaraMoeda(String(totalDaProposta(inicial))));
  const [modo, setModo] = useState<'avista' | 'parcelado'>(inicial.parcelas > 0 ? 'parcelado' : 'avista');
  // Entrada: enquanto a dona não mexe, vale a sugerida pelo código (que acompanha o total). Ao abrir já parcelado, vale a da proposta.
  const [entradaTxt, setEntradaTxt] = useState<string | null>(inicial.parcelas > 0 ? mascaraMoeda(String(inicial.entrada)) : null);
  const [entradaMexida, setEntradaMexida] = useState(false);
  // Parcelas: null = a recomendada. Acima de 6 a dona digita a quantidade.
  const [escolha, setEscolha] = useState<number | null>(inicial.parcelas > 0 ? inicial.parcelas : null);
  const [outro, setOutro] = useState(inicial.parcelas > PARCELAS_NA_TELA[PARCELAS_NA_TELA.length - 1]! ? String(inicial.parcelas) : '');
  const [modoOutro, setModoOutro] = useState(inicial.parcelas > PARCELAS_NA_TELA[PARCELAS_NA_TELA.length - 1]!);

  const digitado = numeroBR(valor);
  const total = Number.isFinite(digitado) && digitado > 0 ? Math.round(digitado * 100) : NaN;
  const temTotal = Number.isInteger(total);
  const ctx = useMemo(() => (temTotal ? contexto(total) : null), [temTotal, total, contexto]);
  const sugerida = ctx ? entradaSugerida(ctx) : 0;
  const entradaDigitada = entradaTxt === null ? null : Math.round(numeroBR(entradaTxt) * 100);
  const entrada = entradaDigitada === null ? sugerida : Number.isFinite(entradaDigitada) ? entradaDigitada : 0;
  const entradaInvalida = modo === 'parcelado' && temTotal && entrada >= total;
  const recomendada = ctx && modo === 'parcelado' && !entradaInvalida ? recomendarParcelas(ctx, entrada) : null;
  const n = modoOutro ? Number(outro) : escolha ?? recomendada?.parcelas ?? 0;
  const opcoes = useMemo(() => (ctx && modo === 'parcelado' && !entradaInvalida ? PARCELAS_NA_TELA.map((k) => ({ k, o: opcaoDeParcelas(ctx, entrada, k) })) : []), [ctx, modo, entrada, entradaInvalida]);
  const escolhida = ctx && modo === 'parcelado' && !entradaInvalida && n >= 1 ? opcaoDeParcelas(ctx, entrada, n) : null;
  const oferta: OfertaDaDona | null = !temTotal ? null : modo === 'avista' ? { entrada: total, parcelas: 0, valorParcela: 0 } : escolhida ? { entrada, parcelas: escolhida.parcelas, valorParcela: escolhida.valorParcela } : null;
  const invalida = oferta ? conferirOfertaDaDona(principal, oferta) : null;
  const cabe = oferta && ctx ? (modo === 'avista' ? cabeNoLimite([...ctx.antes, comoOferta(dividaId, oferta)], ctx.limite) : !!escolhida?.cabe) : false;
  const piorMes = oferta && ctx ? Math.max(0, ...desembolsoPorMes([...ctx.antes, comoOferta(dividaId, oferta)])) : 0;
  const efeito = oferta && !invalida && cabe && impacto ? impacto(oferta) : null;

  let aviso: { tom: 'ok' | 'alerta' | 'neutro'; texto: string };
  if (!temTotal) aviso = { tom: 'neutro', texto: 'Digite quanto você consegue pagar.' };
  else if (modo === 'avista' && total > principal) aviso = { tom: 'alerta', texto: `À vista, o máximo é o valor da dívida: ${brl(principal)}.` };
  else if (modo === 'parcelado' && entradaInvalida) aviso = { tom: 'alerta', texto: 'A entrada tem de ser menor que o total. O resto vira parcelas.' };
  else if (modo === 'parcelado' && modoOutro && !(n >= 2 && n <= MAX_PARCELAS)) aviso = { tom: 'alerta', texto: `Digite entre 2 e ${MAX_PARCELAS} parcelas.` };
  else if (invalida && modo === 'parcelado' && total > principal * 2) aviso = { tom: 'alerta', texto: 'Esse valor passa do dobro da dívida. Confira se digitou certo.' };
  else if (modo === 'parcelado' && !escolhida) aviso = { tom: 'alerta', texto: 'Esse valor não cabe no seu limite do mês, nem em mais parcelas. Tente um valor menor ou outra entrada.' };
  else if (oferta && !cabe) aviso = { tom: 'alerta', texto: `Passa do seu limite: o pior mês usa ${brl(piorMes)} e você pode usar ${brl(ctx?.limite ?? 0)}. Tente um valor menor, outra entrada ou mais parcelas.` };
  else if (efeito && efeito.perdemPrazoDuro.length > 0) aviso = { tom: 'alerta', texto: `Com isso, ${efeito.perdemPrazoDuro.join(' e ')} (prazo duro) deixaria de caber no mês. Pague menos aqui ou parcele em mais vezes.` };
  else if (oferta) aviso = { tom: 'ok', texto: efeito && efeito.mudam.length > 0 ? `Cabe no seu limite do mês. Eu refaço a sugestão de ${efeito.mudam.join(', ')} com o que sobrar.` : 'Cabe no seu limite do mês.' };
  else aviso = { tom: 'neutro', texto: '' };

  const podeUsar = !!oferta && !invalida && cabe && !ocupado && !(efeito && efeito.perdemPrazoDuro.length > 0);
  const menorQueDivida = temTotal && total < principal;

  return (
    <div ref={raiz} className="editor" role="group" aria-label={`Sua proposta para ${maiuscula(nome)}`}>
      <label className="campo-valor" htmlFor={`${id}-valor`}>
        Quanto você paga no total?
        <span className="moeda">
          <span aria-hidden="true">R$</span>
          <input id={`${id}-valor`} inputMode="numeric" autoComplete="off" enterKeyHint="done" value={valor} disabled={ocupado} aria-describedby={`${id}-aviso`} onChange={(e) => { setValor(mascaraMoeda(e.target.value)); }} />
        </span>
      </label>
      <p className="nota">A dívida hoje é de {brl(principal)}.</p>

      <div className="seg" role="group" aria-label="Como pagar">
        <button type="button" aria-pressed={modo === 'avista'} disabled={ocupado} onClick={() => setModo('avista')}>À vista</button>
        <button type="button" aria-pressed={modo === 'parcelado'} disabled={ocupado} onClick={() => setModo('parcelado')}>Parcelado</button>
      </div>

      {modo === 'parcelado' && temTotal && (
        <div className="parcelar">
          <label className="campo-valor" htmlFor={`${id}-entrada`}>
            Entrada
            <span className="moeda">
              <span aria-hidden="true">R$</span>
              <input id={`${id}-entrada`} inputMode="numeric" autoComplete="off" value={entradaTxt ?? mascaraMoeda(String(sugerida))} disabled={ocupado} onChange={(e) => { setEntradaMexida(true); setEntradaTxt(mascaraMoeda(e.target.value)); }} />
            </span>
          </label>
          <p className="nota">
            {entradaTxt === null || !entradaMexida ? 'Entrada sugerida pelo Lume: a maior que cabe no mês. ' : 'Você escolheu a entrada. '}
            {entradaTxt !== null && entradaTxt !== mascaraMoeda(String(sugerida)) && (
              <button type="button" className="link" disabled={ocupado} onClick={() => { setEntradaMexida(false); setEntradaTxt(null); }}>Voltar à sugerida ({brl(sugerida)})</button>
            )}
          </p>

          {!entradaInvalida && (
            <fieldset className="parcelas-escolha">
              <legend>Quantas parcelas</legend>
              <div className="chips-parcelas">
                {opcoes.map(({ k, o }) => (
                  <label key={k} className={`chip-parcela${!modoOutro && n === k ? ' on' : ''}${o && o.cabe ? '' : ' nao-cabe'}`}>
                    <input type="radio" name={`${id}-n`} checked={!modoOutro && n === k} disabled={ocupado || !o || !o.cabe} onChange={() => { setModoOutro(false); setEscolha(k); }} />
                    <strong>{k}x</strong>
                    <small>{o ? brlCurto(o.valorParcela) : '-'}</small>
                    {recomendada?.parcelas === k && <span className="chip">Recomendado</span>}
                    {inicial.parcelas === k && inicial.parcelas > 0 && recomendada?.parcelas !== k && <span className="chip">{rotuloDoInicial}</span>}
                  </label>
                ))}
                <label className={`chip-parcela${modoOutro ? ' on' : ''}`}>
                  <input type="radio" name={`${id}-n`} checked={modoOutro} disabled={ocupado} onChange={() => { setModoOutro(true); if (!outro) setOutro(String(PARCELAS_NA_TELA[PARCELAS_NA_TELA.length - 1]! + 1)); }} />
                  <strong>Outro</strong>
                  <small>digite</small>
                </label>
              </div>
              {modoOutro && (
                <label className="campo-valor outro-n" htmlFor={`${id}-outro`}>
                  Número de parcelas
                  <input id={`${id}-outro`} inputMode="numeric" autoComplete="off" value={outro} disabled={ocupado} onChange={(e) => setOutro(e.target.value.replace(/\D/g, '').slice(0, 2))} />
                  {escolhida && <small className="nota">{escolhida.parcelas} parcelas de {brl(escolhida.valorParcela)}{escolhida.cabe ? '' : ' (não cabe no limite)'}</small>}
                </label>
              )}
              {recomendada && <p className="porque-parcelas">{recomendada.motivo}</p>}
            </fieldset>
          )}
        </div>
      )}

      {menorQueDivida && !invalida && <p className="nota">Você está oferecendo menos que a dívida. Quem decide se aceita é o credor.</p>}
      <p id={`${id}-aviso`} className={`aviso-editor ${aviso.tom}`} aria-live="polite">{aviso.texto}</p>

      <div className="acoes">
        <button type="button" className="primario" disabled={!podeUsar} onClick={() => oferta && usar(oferta)}>{rotuloUsar}</button>
        {voltarAoSugerido && <button type="button" className="link" disabled={ocupado} onClick={voltarAoSugerido}>Voltar ao sugerido</button>}
        <button type="button" className="link" disabled={ocupado} onClick={cancelar}>Fechar</button>
      </div>
    </div>
  );
}

// Contexto simples (sem refazer o plano): quem manda nova proposta depois da contraproposta confere só contra as outras ofertas.
export const contextoSimples = (dividaId: string, taxaMes: number, outras: Oferta[], limite: number) => (total: number): ContextoDaDivida => ({ dividaId, total, limite, antes: outras, reservaDasProximas: [], taxaMes });

// Depois que o credor recusa ou contrapõe, a dona pode mandar outra proposta com o mesmo jeito de escolher.
export function NovaPropostaDaDona({
  p, principal, outras, limite, ocupado, enviar, abrir = 0,
}: {
  p: PropostaVisivel;
  principal: number;
  outras: Oferta[];
  limite: number;
  ocupado: boolean;
  enviar: (p: PropostaVisivel, o: OfertaDaDona) => void;
  abrir?: number; // sobe quando a dona toca em "Mudar uma proposta" no chat: abre o editor aqui
}) {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    if (abrir > 0) setAberto(true);
  }, [abrir]);
  const contexto = useMemo(() => contextoSimples(p.dividaId, 0, outras, limite), [p.dividaId, outras, limite]);
  return (
    <div className="ajuste">
      {!aberto ? (
        <button type="button" className="link" disabled={ocupado} onClick={() => setAberto(true)}>Mandar outra proposta a este credor</button>
      ) : (
        <EditorDaProposta
          nome={p.credor}
          dividaId={p.dividaId}
          principal={principal}
          inicial={{ entrada: p.oferta.entrada, parcelas: p.oferta.parcelas, valorParcela: p.oferta.valorParcela }}
          contexto={contexto}
          ocupado={ocupado}
          rotuloUsar="Enviar nova proposta (simulado)"
          rotuloDoInicial="Proposta anterior"
          usar={(o) => { setAberto(false); enviar(p, o); }}
          cancelar={() => setAberto(false)}
        />
      )}
    </div>
  );
}
