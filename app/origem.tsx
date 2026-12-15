import type { ImportacaoPendente } from '../src/agent/estado';
import { dataBR, situacaoDoVencimento } from '../src/core/retrato';
import type { Divida } from '../src/core/types';
import { NOME_FONTE, brl, maiuscula } from './util';

// De onde cada conta veio. A origem é parte da confiança: uma conta do banco, uma lida de e-mail e uma anotada
// no caderno não têm o mesmo peso, e a dona precisa ver isso sem abrir nada.

type Fonte = NonNullable<Divida['fonte']>;

function Icone({ fonte }: { fonte: Fonte }) {
  const p = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  if (fonte === 'email') return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></svg>;
  if (fonte === 'foto') return <svg {...p}><path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.3" /></svg>;
  if (fonte === 'declarada') return <svg {...p}><path d="M5 19l1-4 9.5-9.5 3 3L9 18z" /><path d="M14 7l3 3" /></svg>;
  return <svg {...p}><path d="M3 10l9-5 9 5" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18" /></svg>; // banco: open finance, base e boleto no banco
}

const TEXTO_DO_SELO = { registrada: 'Fonte registrada', documento: 'Lida de um documento', dita_pelo_dono: 'Dita por você' } as const;

// Cartão da conta com a origem: ícone, nome da fonte, uma linha de detalhe e o selo de confiança.
export function CartaoDeOrigem({ d }: { d: Divida }) {
  const fonte: Fonte = d.fonte ?? 'declarada';
  return (
    <div className={`origem origem-${fonte}`}>
      <span className="origem-icone"><Icone fonte={fonte} /></span>
      <div className="origem-texto">
        <strong>{NOME_FONTE[fonte]}</strong>
        <small>{d.origemDetalhe ?? (d.selo === 'dita_pelo_dono' ? 'Você me contou na conversa.' : 'Fonte registrada.')}</small>
      </div>
      <span className="origem-selo">{TEXTO_DO_SELO[d.selo]}</span>
    </div>
  );
}

// Versão de uma linha, para o cartão do chat.
export function OrigemMini({ d }: { d: Divida }) {
  const fonte: Fonte = d.fonte ?? 'declarada';
  return (
    <span className={`origem-mini origem-${fonte}`}>
      <Icone fonte={fonte} />
      {NOME_FONTE[fonte]}
    </span>
  );
}

// O que o agente achou num documento e ainda não entrou no caso. A dona decide pelos botões da mensagem.
export function CartaoImportacao({ imp }: { imp: ImportacaoPendente | null }) {
  if (!imp) return null;
  const foto = imp.origem !== 'email';
  const titulo = imp.origem === 'email' ? 'Achei no seu e-mail' : imp.origem === 'foto_caderno' ? 'Li a foto do caderno' : 'Li a foto do boleto';
  return (
    <section className="cartao-chat" aria-label={titulo}>
      <h3>{titulo}</h3>
      {foto && imp.leitura[0] && (
        <figure className="foto-exemplo">
          <figcaption>Foto de exemplo. A leitura da imagem é simulada.</figcaption>
          <pre className={imp.origem === 'foto_caderno' ? 'papel-caderno' : 'papel-boleto'}>{imp.leitura[0].texto}</pre>
        </figure>
      )}
      {imp.itens.map((d) => {
        const s = situacaoDoVencimento(d.vencimento);
        return (
          <div className="linha-item achada" key={d.id}>
            <div>
              <strong>{maiuscula(d.credorNome)}</strong>
              {d.descricao && <small className="nota"> {d.descricao}</small>}
              <div className="chips">
                {s && <span className={`chip ${s.atrasada ? 'alerta' : ''}`}>{s.atrasada ? `Atrasada há ${s.dias} d` : maiuscula(s.texto)}</span>}
                {d.prazoDuro && <span className="chip aviso">Prazo duro {dataBR(d.prazoDuro.data)}</span>}
              </div>
              <OrigemMini d={d} />
            </div>
            <span className="valor">{brl(d.principal)}</span>
          </div>
        );
      })}
      {imp.repetidas.length > 0 && <p className="nota">Já estava na lista, não repeti: {imp.repetidas.join(', ')}.</p>}
      {imp.duvidas.length > 0 && (
        <ul className="duvidas">
          {imp.duvidas.map((t) => <li key={t}>{t}</li>)}
        </ul>
      )}
      {imp.ignorados.length > 0 && (
        <div className="deixei">
          <h4>Deixei de fora</h4>
          {imp.ignorados.map((x) => (
            <div className="linha-deixei" key={x.titulo}>
              <span className={`chip ${x.suspeito ? 'alerta' : ''}`}>{x.suspeito ? 'Parece golpe' : 'Não é cobrança'}</span>
              <span><strong>{x.titulo}</strong><small className="nota"> {x.motivo}</small></span>
            </div>
          ))}
        </div>
      )}
      <details className="leitura">
        <summary>{foto ? 'Ver o texto que li na foto' : 'Ver os e-mails que li'}</summary>
        {imp.leitura.map((x) => (
          <div className="leitura-item" key={x.titulo}>
            <strong>{x.titulo}</strong>
            <small className="nota">{x.de}</small>
          </div>
        ))}
      </details>
    </section>
  );
}
