'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PropostaVisivel } from '../src/agent/estado';
import { cabeProposta, conferirOfertaDaDona, formasDeParcelar, totalDaProposta, type OfertaDaDona } from '../src/core/proposta';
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

export function EditorDaProposta({
  nome, dividaId, principal, inicial, outras, limite, ocupado, rotuloUsar, rotuloDoInicial = 'Sugerido', usar, cancelar, voltarAoSugerido,
}: {
  nome: string;
  dividaId: string;
  principal: number;
  inicial: OfertaDaDona;
  outras: Oferta[];
  limite: number;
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
  // Abre já na forma que o agente sugeriu (mesmo número de parcelas), para "Usar" sem mexer não mudar a proposta.
  const [escolha, setEscolha] = useState(() => {
    if (inicial.parcelas === 0) return 0;
    const fs = formasDeParcelar({ dividaId, total: totalDaProposta(inicial), limite, outras });
    return Math.max(0, fs.findIndex((f) => f.parcelas === inicial.parcelas));
  });

  const digitado = numeroBR(valor);
  const total = Number.isFinite(digitado) && digitado > 0 ? Math.round(digitado * 100) : NaN;
  const temTotal = Number.isInteger(total);
  const formas = useMemo(() => (modo === 'parcelado' && temTotal ? formasDeParcelar({ dividaId, total, limite, outras }) : []), [modo, temTotal, total, dividaId, limite, outras]);
  const sel = Math.min(escolha, Math.max(0, formas.length - 1));
  const oferta: OfertaDaDona | null = !temTotal ? null : modo === 'avista' ? { entrada: total, parcelas: 0, valorParcela: 0 } : formas[sel] ? { entrada: formas[sel]!.entrada, parcelas: formas[sel]!.parcelas, valorParcela: formas[sel]!.valorParcela } : null;
  const invalida = oferta ? conferirOfertaDaDona(principal, oferta) : null;
  const confere = oferta && !invalida ? cabeProposta({ dividaId, oferta, outras, limite }) : null;

  let aviso: { tom: 'ok' | 'alerta' | 'neutro'; texto: string };
  if (!temTotal) aviso = { tom: 'neutro', texto: 'Digite quanto você consegue pagar.' };
  else if (modo === 'avista' && total > principal) aviso = { tom: 'alerta', texto: `À vista, o máximo é o valor da dívida: ${brl(principal)}.` };
  else if (invalida && modo === 'parcelado' && total > principal * 2) aviso = { tom: 'alerta', texto: 'Esse valor passa do dobro da dívida. Confira se digitou certo.' };
  else if (modo === 'parcelado' && formas.length === 0) aviso = { tom: 'alerta', texto: 'Esse valor não cabe no seu limite do mês, nem em mais parcelas. Tente um valor menor.' };
  else if (confere && !confere.cabe) aviso = { tom: 'alerta', texto: `Passa do seu limite: o pior mês usa ${brl(confere.piorMes)} e você pode usar ${brl(limite)}. Tente um valor menor ou parcele.` };
  else if (confere) aviso = { tom: 'ok', texto: 'Cabe no seu limite do mês.' };
  else aviso = { tom: 'neutro', texto: '' };

  const podeUsar = !!oferta && !invalida && !!confere?.cabe && !ocupado;
  const menorQueDivida = temTotal && total < principal;

  return (
    <div ref={raiz} className="editor" role="group" aria-label={`Sua proposta para ${maiuscula(nome)}`}>
      <label className="campo-valor" htmlFor={`${id}-valor`}>
        Quanto você paga no total?
        <span className="moeda">
          <span aria-hidden="true">R$</span>
          <input id={`${id}-valor`} inputMode="numeric" autoComplete="off" enterKeyHint="done" value={valor} disabled={ocupado} aria-describedby={`${id}-aviso`} onChange={(e) => { setValor(mascaraMoeda(e.target.value)); setEscolha(0); }} />
        </span>
      </label>
      <p className="nota">A dívida hoje é de {brl(principal)}.</p>

      <div className="seg" role="group" aria-label="Como pagar">
        <button type="button" aria-pressed={modo === 'avista'} disabled={ocupado} onClick={() => setModo('avista')}>À vista</button>
        <button type="button" aria-pressed={modo === 'parcelado'} disabled={ocupado} onClick={() => { setModo('parcelado'); setEscolha(0); }}>Parcelado</button>
      </div>

      {modo === 'parcelado' && formas.length > 0 && (
        <fieldset className="formas">
          <legend>Como parcelar</legend>
          {formas.map((f, i) => (
            <label key={`${f.parcelas}-${f.entrada}`} className={`forma${i === sel ? ' on' : ''}`}>
              <input type="radio" name={`${id}-forma`} checked={i === sel} disabled={ocupado} onChange={() => setEscolha(i)} />
              <span className="forma-texto">
                {textoCurto(f)}
                {f.parcelas === inicial.parcelas && inicial.parcelas > 0 && totalDaProposta(inicial) - f.total < f.parcelas + 1 && f.total <= totalDaProposta(inicial) && <span className="chip">{rotuloDoInicial}</span>}
              </span>
            </label>
          ))}
        </fieldset>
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

// Depois que o credor recusa ou contrapõe, a dona pode mandar outra proposta com o mesmo jeito de escolher.
export function NovaPropostaDaDona({
  p, principal, outras, limite, ocupado, enviar,
}: {
  p: PropostaVisivel;
  principal: number;
  outras: Oferta[];
  limite: number;
  ocupado: boolean;
  enviar: (p: PropostaVisivel, o: OfertaDaDona) => void;
}) {
  const [aberto, setAberto] = useState(false);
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
          outras={outras}
          limite={limite}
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
