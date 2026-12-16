'use client';

import { useEffect, useState } from 'react';
import type { ContaIncompleta, ImportacaoPendente, OrigemImportacao } from '../src/agent/estado';
import { cnpjValido, formatarCnpj } from '../src/core/cnpj';
import { linkDoPrazo, rotuloDoPrazo, tipoDoPrazo } from '../src/core/editais';
import { dataBR, situacaoDoVencimento } from '../src/core/retrato';
import type { Divida } from '../src/core/types';
import { mascaraMoeda } from './proposta';
import { NOME_FONTE, brl, maiuscula, numeroBR, LinkEdital } from './util';

// De onde cada conta veio. A origem é parte da confiança: uma conta do banco, uma lida de e-mail e uma anotada
// no caderno não têm o mesmo peso, e a dona precisa ver isso sem abrir nada.

type Fonte = NonNullable<Divida['fonte']>;

function Icone({ fonte }: { fonte: Fonte }) {
  const p = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;
  if (fonte === 'email') return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></svg>;
  if (fonte === 'foto') return <svg {...p}><path d="M4 8h3l1.6-2h6.8L17 8h3v11H4z" /><circle cx="12" cy="13" r="3.3" /></svg>;
  if (fonte === 'pdf') return <svg {...p}><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v4h4M9.5 13h5M9.5 16.5h5" /></svg>;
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
      {d.recorrente && <span className="chip">Se repete todo mês</span>}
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

// Uma linha da ficha: rótulo à esquerda, valor à direita.
const Campo = ({ nome, children, vazio }: { nome: string; children: React.ReactNode; vazio?: boolean }) => (
  <div className="campo-ficha">
    <dt>{nome}</dt>
    <dd className={vazio ? 'sem-dado' : ''}>{children}</dd>
  </div>
);

const vencimentoTexto = (iso: string | null | undefined) => {
  if (!iso) return null;
  const s = situacaoDoVencimento(iso);
  return `${dataBR(iso)}${s ? ` (${s.atrasada ? `atrasada há ${s.dias} d` : s.texto})` : ''}`;
};

// O que o agente tirou do documento, campo a campo. A dona confere sem precisar ver a foto nem o PDF.
function Ficha({ nome, descricao, doc, valor, vencimento, taxaMesPct, prazoDuro, aviso, acao }: {
  nome: string;
  descricao: string;
  doc: string | null | undefined;
  valor: number | null;
  vencimento: string | null | undefined;
  taxaMesPct: number | null;
  prazoDuro: { data: string; motivo: string } | null | undefined;
  aviso?: string;
  acao?: React.ReactNode;
}) {
  const v = vencimentoTexto(vencimento);
  return (
    <article className="ficha-conta">
      <dl className="ficha">
        <Campo nome="Quem cobra">
          {maiuscula(nome)}
          {doc && cnpjValido(doc) && <small className="nota"> CNPJ {formatarCnpj(doc)}</small>}
        </Campo>
        <Campo nome="O que é" vazio={!descricao}>{descricao ? maiuscula(descricao) : 'Não informado'}</Campo>
        <Campo nome="Vencimento" vazio={!v}>{v ?? 'Não informado'}</Campo>
        <Campo nome="Falta pagar" vazio={valor === null}>{valor === null ? 'Não consegui ler' : <strong>{brl(Math.round(valor * 100))}</strong>}</Campo>
        <Campo nome="Juros" vazio={taxaMesPct === null}>{taxaMesPct === null ? 'Não informado' : `${String(taxaMesPct).replace('.', ',')}% ao mês`}</Campo>
        <Campo nome={prazoDuro ? rotuloDoPrazo(prazoDuro) : 'Data crítica'} vazio={!prazoDuro}>{prazoDuro ? <>{tipoDoPrazo(prazoDuro) === 'adesao' ? maiuscula(prazoDuro.motivo) : `${maiuscula(prazoDuro.motivo)} em ${dataBR(prazoDuro.data)}`}{linkDoPrazo(prazoDuro) && <> <LinkEdital href={linkDoPrazo(prazoDuro)!} /></>}</> : 'Nenhum'}</Campo>
      </dl>
      {aviso && <p className="aviso-linha">{aviso}</p>}
      {acao}
    </article>
  );
}

const TITULO_DA_LEITURA: Record<OrigemImportacao, string> = {
  email: 'Achei no seu e-mail',
  caderno: 'Li a foto do caderno',
  boleto_pdf: 'Li o boleto em PDF',
  recorrente: 'Contas que se repetem todo mês',
};

// O que a dona marcou e corrigiu em cada conta achada. Só vão para o servidor os campos que ela mudou.
export interface ItemSelecionado {
  indice: number;
  credorNome?: string;
  descricao?: string;
  valorReais?: number;
  vencimento?: string | null;
  taxaMesPct?: number | null;
  credorDoc?: string | null;
}
export interface SelecaoDaLeitura { selecao: ItemSelecionado[]; invalida: boolean }

interface Edicao { nome: string; descricao: string; valor: string; venc: string; taxa: string; cnpj: string }
const edicaoDe = (d: Divida): Edicao => ({
  nome: d.credorNome,
  descricao: d.descricao,
  valor: mascaraMoeda(String(d.principal)),
  venc: d.vencimento ?? '',
  taxa: d.taxaMes === null ? '' : String(Math.round(d.taxaMes * 10000) / 100).replace('.', ','),
  cnpj: d.credorDoc ? (cnpjValido(d.credorDoc) ? formatarCnpj(d.credorDoc) : d.credorDoc) : '',
});
const errosDaEdicao = (e: Edicao) => ({
  nome: !e.nome.trim() ? 'Diga quem cobra.' : '',
  valor: !(numeroBR(e.valor) > 0) ? 'Diga quanto falta pagar.' : '',
  taxa: e.taxa.trim() && !(numeroBR(e.taxa) >= 0 && numeroBR(e.taxa) <= 100) ? 'Use um número entre 0 e 100.' : '',
  cnpj: e.cnpj.trim() && !cnpjValido(e.cnpj) ? 'Esse CNPJ não parece válido. Confira os 14 números ou deixe em branco.' : '',
});

// O que o agente achou num documento e ainda não entrou no caso. A dona marca quais entram, corrige o que quiser e confirma
// no botão da mensagem ("Adicionar N contas"). Nada entra sem esse passo.
export function CartaoImportacao({ imp, completar, aoMudar }: { imp: ImportacaoPendente | null; completar: (indice: number) => void; aoMudar?: (s: SelecaoDaLeitura) => void }) {
  const inicial = (imp?.itens ?? []).map(edicaoDe);
  const [marcado, setMarcado] = useState<boolean[]>(() => (imp?.itens ?? []).map(() => true));
  const [edits, setEdits] = useState<Edicao[]>(() => inicial);
  const [aberto, setAberto] = useState<number | null>(null);
  useEffect(() => {
    if (!imp || !aoMudar) return;
    const selecao: ItemSelecionado[] = [];
    let invalida = false;
    imp.itens.forEach((d, k) => {
      if (!marcado[k]) return;
      const e = edits[k]!;
      const o = edicaoDe(d);
      if (Object.values(errosDaEdicao(e)).some(Boolean)) invalida = true;
      const it: ItemSelecionado = { indice: k };
      if (e.nome.trim() !== o.nome) it.credorNome = e.nome.trim();
      if (e.descricao.trim() !== o.descricao) it.descricao = e.descricao.trim();
      if (e.valor !== o.valor) it.valorReais = numeroBR(e.valor);
      if (e.venc !== o.venc) it.vencimento = e.venc || null;
      if (e.taxa.trim() !== o.taxa) it.taxaMesPct = e.taxa.trim() ? numeroBR(e.taxa) : null;
      if (e.cnpj.trim() !== o.cnpj) it.credorDoc = e.cnpj.trim() || null;
      selecao.push(it);
    });
    aoMudar({ selecao, invalida });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marcado, edits, imp]);
  if (!imp) return null;
  const titulo = TITULO_DA_LEITURA[imp.origem];
  const muda = (k: number, campo: keyof Edicao, v: string) => setEdits((l) => l.map((e, i) => (i === k ? { ...e, [campo]: campo === 'valor' ? mascaraMoeda(v) : v } : e)));
  return (
    <section className="cartao-chat" aria-label={titulo}>
      <h3>
        {titulo}
        {imp.modo === 'regras' && imp.origem !== 'recorrente' && <span className="etiqueta alerta">Leitura por regras</span>}
      </h3>
      {imp.itens.map((d, k) => {
        const e = edits[k] ?? edicaoDe(d);
        const er = errosDaEdicao(e);
        const taxa = e.taxa.trim() ? numeroBR(e.taxa) : null;
        return (
          <div key={d.id} className={`conta-lida${marcado[k] ? '' : ' fora'}`}>
            <Ficha nome={e.nome} descricao={e.descricao} doc={e.cnpj.trim() ? e.cnpj : null} valor={numeroBR(e.valor) > 0 ? numeroBR(e.valor) : null} vencimento={e.venc || null} taxaMesPct={taxa !== null && Number.isFinite(taxa) ? taxa : null} prazoDuro={d.prazoDuro}
              acao={(
                <div className="escolher-conta">
                  <label className="marca">
                    <input type="checkbox" checked={!!marcado[k]} onChange={(ev) => setMarcado((l) => l.map((x, i) => (i === k ? ev.target.checked : x)))} />
                    <span>Adicionar esta conta</span>
                  </label>
                  <button type="button" className="link" aria-expanded={aberto === k} onClick={() => setAberto(aberto === k ? null : k)}>{aberto === k ? 'Fechar a edição' : 'Corrigir dados'}</button>
                </div>
              )}
            />
            {aberto === k && (
              <div className="form-conta editar-lida">
                <label><span>Quem cobra</span><input value={e.nome} onChange={(ev) => muda(k, 'nome', ev.target.value)} maxLength={80} autoComplete="off" aria-invalid={!!er.nome} />{er.nome && <small className="erro-campo" role="alert">{er.nome}</small>}</label>
                <label><span>O que é</span><input value={e.descricao} onChange={(ev) => muda(k, 'descricao', ev.target.value)} maxLength={120} autoComplete="off" /></label>
                <label><span>Falta pagar (R$)</span><input value={e.valor} onChange={(ev) => muda(k, 'valor', ev.target.value)} inputMode="numeric" autoComplete="off" aria-invalid={!!er.valor} />{er.valor && <small className="erro-campo" role="alert">{er.valor}</small>}</label>
                <div className="duas">
                  <label><span>Vence em</span><input type="date" value={e.venc} onChange={(ev) => muda(k, 'venc', ev.target.value)} /></label>
                  <label><span>Juros ao mês (%)</span><input value={e.taxa} onChange={(ev) => muda(k, 'taxa', ev.target.value)} inputMode="decimal" placeholder="Se tiver" autoComplete="off" aria-invalid={!!er.taxa} />{er.taxa && <small className="erro-campo" role="alert">{er.taxa}</small>}</label>
                </div>
                <label><span>CNPJ do credor</span><input value={e.cnpj} onChange={(ev) => muda(k, 'cnpj', ev.target.value)} inputMode="numeric" placeholder="Se tiver" autoComplete="off" aria-invalid={!!er.cnpj} />{er.cnpj && <small className="erro-campo" role="alert">{er.cnpj}</small>}</label>
                <p className="nota">O que você corrigir passa a valer como "dita por você" e eu confiro de novo antes de planejar.</p>
              </div>
            )}
          </div>
        );
      })}
      {imp.incompletas.map((c, k) => (
        <Ficha
          key={`${c.credorNome}-${k}`}
          nome={c.credorNome}
          descricao={c.descricao}
          doc={c.credorDoc}
          valor={c.ultimoValorReais}
          vencimento={c.vencimento}
          taxaMesPct={c.taxaMesPct}
          prazoDuro={null}
          aviso={c.ultimoValorReais === null ? 'Não consegui ler o valor. Eu deixo o resto preenchido e você completa.' : 'Valor do mês passado. Confira o deste mês.'}
          acao={<button type="button" className="opcao" onClick={() => completar(k)}>{c.ultimoValorReais === null ? 'Completar' : 'Conferir o valor'}</button>}
        />
      ))}
      {imp.repetidas.length > 0 && <p className="nota">Já estava na lista, não repeti: {imp.repetidas.join(', ')}.</p>}
      {imp.incompletas.length === 0 && imp.duvidas.length > 0 && (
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
      {imp.leitura.length > 0 && (
        <details className="leitura">
          <summary>{imp.origem === 'email' ? 'Ver os e-mails que li' : 'Ver o texto que li'}</summary>
          {imp.leitura.map((x) => (
            <div className="leitura-item" key={x.titulo}>
              <strong>{x.titulo}</strong>
              <small className="nota">{x.de}</small>
              {imp.origem !== 'email' && <pre className="texto-lido">{x.texto}</pre>}
            </div>
          ))}
        </details>
      )}
    </section>
  );
}

// Bottom sheet "Anexar cobrança": a dona escolhe o que o protótipo vai simular que ela anexou.
export function FolhaAnexar({ feitas, ocupado, escolher }: { feitas: OrigemImportacao[]; ocupado: boolean; escolher: (exemplo: 'caderno' | 'boleto_pdf') => void }) {
  const opcoes = [
    { id: 'caderno' as const, titulo: 'Foto do caderno', detalhe: 'Anotações de fiado e de contas combinadas de palavra' },
    { id: 'boleto_pdf' as const, titulo: 'Boleto em PDF', detalhe: 'O arquivo PDF do boleto, sem senha para abrir' },
  ];
  return (
    <>
      <p className="lead">Pode ser qualquer coisa que cobre algo: boleto, fatura, anotações do caderno.</p>
      <p className="nota">Aqui é um protótipo: escolha qual exemplo eu vou ler. No produto de verdade, você enviaria o arquivo (o boleto tem de ser PDF, sem senha).</p>
      <div className="escolhas">
        {opcoes.map((o) => (
          <button key={o.id} type="button" className="escolha" disabled={ocupado || feitas.includes(o.id)} onClick={() => escolher(o.id)}>
            <strong>{o.titulo} (exemplo)</strong>
            <small>{feitas.includes(o.id) ? 'Já li este neste caso.' : o.detalhe}</small>
          </button>
        ))}
      </div>
    </>
  );
}

export interface DadosDaConta {
  indice?: number;
  credorNome: string | null; // vazio quando vale o CNPJ: o nome vem da Receita (BrasilAPI)
  descricao: string;
  valorReais: number;
  vencimento: string | null;
  taxaMesPct: number | null;
  credorDoc: string | null;
  recorrente: boolean;
}

// Formulário curto de conta. Só o que o agente precisa para planejar: quem, quanto falta, quando vence e juros.
// CNPJ é opcional: sem ele (fiado, vizinho) a dívida fica fora da Serasa, sem proposta.
// Com CNPJ, o agente consulta a Receita (BrasilAPI) e preenche o nome do credor, a situação e o tipo. Com CNPJ válido, o nome pode ficar em branco.
export function FormularioConta({ pre, indice, ocupado, enviar }: { pre: ContaIncompleta | null; indice?: number; ocupado: boolean; enviar: (d: DadosDaConta) => void }) {
  const [nome, setNome] = useState(pre?.credorNome ?? '');
  const [descricao, setDescricao] = useState(pre?.descricao ?? '');
  const [valor, setValor] = useState(pre?.ultimoValorReais ? String(pre.ultimoValorReais).replace('.', ',') : '');
  const [venc, setVenc] = useState(pre?.vencimento ?? '');
  const [taxa, setTaxa] = useState(pre?.taxaMesPct !== null && pre?.taxaMesPct !== undefined ? String(pre.taxaMesPct).replace('.', ',') : '');
  const [cnpj, setCnpj] = useState(pre?.credorDoc ? formatarCnpj(pre.credorDoc) : '');
  const [recorrente, setRecorrente] = useState(pre?.recorrente ?? false);
  const [tentou, setTentou] = useState(false);

  const v = valor.trim() ? numeroBR(valor) : NaN;
  const t = taxa.trim() ? numeroBR(taxa) : null;
  const erros = {
    nome: !nome.trim() && !(cnpj.trim() && cnpjValido(cnpj)) ? 'Diga quem você deve ou informe o CNPJ.' : '',
    valor: !(v > 0) ? 'Diga quanto falta pagar, por exemplo 320,00.' : '',
    taxa: t !== null && !(t >= 0 && t <= 100) ? 'Use um número entre 0 e 100.' : '',
    cnpj: cnpj.trim() && !cnpjValido(cnpj) ? 'Esse CNPJ não parece válido. Confira os 14 números ou deixe em branco.' : '',
  };
  const ok = !Object.values(erros).some(Boolean);
  const mostrar = (k: keyof typeof erros) => (tentou && erros[k] ? <small className="erro-campo" role="alert">{erros[k]}</small> : null);

  return (
    <form
      className="form-conta"
      onSubmit={(ev) => {
        ev.preventDefault();
        setTentou(true);
        if (!ok) return;
        enviar({ indice, credorNome: nome.trim() || null, descricao: descricao.trim(), valorReais: v, vencimento: venc || null, taxaMesPct: t, credorDoc: cnpj.trim() || null, recorrente });
      }}
      noValidate
    >
      {pre && <p className="lead">{pre.ultimoValorReais !== null ? 'Esta conta se repete. Confira o valor deste mês.' : 'Eu já deixei preenchido o que consegui ler. Falta só o que está em branco.'}</p>}
      <label>
        <span>CNPJ do credor</span>
        <input value={cnpj} onChange={(e) => setCnpj(e.target.value)} inputMode="numeric" placeholder="Se tiver. Pode deixar em branco" autoComplete="off" aria-invalid={tentou && !!erros.cnpj} />
        <small className="nota">Com o CNPJ eu confiro o credor na Receita (BrasilAPI) e preencho o nome. Sem ele (fiado, vizinho), eu só acompanho a dívida: você paga direto e eu não mando proposta.</small>
        {mostrar('cnpj')}
      </label>
      <label>
        <span>Quem você deve {cnpj.trim() && cnpjValido(cnpj) ? '(opcional com CNPJ)' : '*'}</span>
        <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} autoComplete="off" aria-invalid={tentou && !!erros.nome} />
        {mostrar('nome')}
      </label>
      <label>
        <span>O que é</span>
        <input value={descricao} onChange={(e) => setDescricao(e.target.value)} maxLength={120} placeholder="Ex.: ovos da granja" autoComplete="off" />
      </label>
      <label>
        <span>Quanto falta pagar (R$) *</span>
        <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="Ex.: 320,00" autoComplete="off" aria-invalid={tentou && !!erros.valor} />
        {mostrar('valor')}
      </label>
      <div className="duas">
        <label>
          <span>Vence em</span>
          <input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} />
        </label>
        <label>
          <span>Juros ao mês (%)</span>
          <input value={taxa} onChange={(e) => setTaxa(e.target.value)} inputMode="decimal" placeholder="Se tiver" autoComplete="off" aria-invalid={tentou && !!erros.taxa} />
          {mostrar('taxa')}
        </label>
      </div>
      <label className="marca">
        <input type="checkbox" checked={recorrente} onChange={(e) => setRecorrente(e.target.checked)} />
        <span>
          Esta conta se repete todo mês
          <small className="nota">No mês seguinte eu trago ela de volta e você só confere o valor.</small>
        </span>
      </label>
      <button type="submit" className="primario" disabled={ocupado}>{pre ? 'Salvar esta conta' : 'Adicionar esta conta'}</button>
    </form>
  );
}
