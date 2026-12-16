import type { Acordo, EstadoCaso, PropostaVisivel } from '../src/agent/estado';
import type { Cobertura } from '../src/core/cobertura';
import type { Objetivo } from '../src/core/objetivo';
import type { Evento } from '../src/agent/trilha';

export type BotaoAgente = { rotulo: string; acao: Record<string, unknown> };
export type Msg = { de: 'dono' | 'agente'; texto: string; opcoes?: string[]; botoes?: BotaoAgente[]; tom?: 'erro' | 'seguro'; cartao?: Cartao };
export type Cartao = 'retrato' | 'importacao' | 'sugestoes' | 'propostas' | 'pagamentos' | 'acordos' | 'recomeco' | 'pagamento_direto';
export const CARTAO_DA_ACAO: Record<string, Cartao> = { conectar: 'retrato', editar_caixa: 'retrato', adicionar_receita: 'retrato', cobertura: 'retrato', ler_email: 'importacao', ler_anexo: 'importacao', adicionar_conta: 'retrato', confirmar_importacao: 'retrato', objetivo: 'sugestoes', conferir_ajuste: 'sugestoes', voltar_ao_plano: 'sugestoes', aprovar: 'propostas', contraproposta: 'propostas', nova_proposta: 'propostas', credor_responde: 'propostas', ver_respostas: 'propostas', ver_acordos: 'acordos', como_pagar: 'pagamento_direto', cancelar: 'acordos', fechar_acordos: 'pagamentos', pagamento: 'pagamentos', avancar_mes: 'recomeco', credor_confirma: 'pagamentos', simular_pagamento_direto: 'sugestoes', convite: 'sugestoes' };
export type Aba = 'retrato' | 'plano' | 'cobertura' | 'propostas' | 'credor' | 'pagamentos' | 'trilha';
export const ABA_DA_ACAO: Record<string, Aba> = { conectar: 'retrato', editar_caixa: 'retrato', adicionar_receita: 'retrato', objetivo: 'plano', contraproposta: 'propostas', nova_proposta: 'propostas', credor_responde: 'propostas', credor_confirma: 'credor', consultar_cnpj: 'credor', pagamento: 'pagamentos' };
export type Item = Evento | { tipo: 'turno'; n: number; texto: string };
export type CenarioId = 'prazo_primeiro' | 'menor_custo' | 'menos_credores';
export type DividaResumo = { id: string; credor: string; principal: number };
export type Caso = { onda: number; propostas: PropostaVisivel[] | null; acordos: Acordo[]; cobertura: Cobertura; dividas: DividaResumo[] };
export const CASO_VAZIO: Caso = { onda: 1, propostas: null, acordos: [], cobertura: {}, dividas: [] };
export type Lancamento = { credorNome: string; valorReais: number; taxaMesPct: number | null; uniao: boolean; vencimento?: string };
export const numeroBR = (t: string) => Number(t.trim().replace(/\./g, '').replace(',', '.'));

export const EXEMPLO =
  'Oi, sou a Maria e tenho uma confeitaria. Estou com contas atrasadas: a luz da Enel, R$ 1.200, com juros de 3% ao mês, e eles avisaram que cortam a energia dia 28/12/2026. O cheque especial do banco, R$ 4.000, a 14% ao mês. E o fiado com o Sr. João do mercadinho, R$ 800. Não sei por onde começar.';

// O agente abre a conversa: o primeiro passo é dele, sem chamar modelo (é texto fixo).
// O nome do agente aparece na abertura. Um nome só, definido aqui.
export const NOME_DO_AGENTE = 'Meza';

export const ABERTURA: Msg = {
  de: 'agente',
  texto: `Oi, Dona Maria! Eu sou a ${NOME_DO_AGENTE}.\nEu organizo as suas dívidas e digo o que pagar primeiro, sem passar do que cabe no seu caixa.\nPara começar, preciso conectar os seus bancos pelo Open Finance. Eu vou puxar:\n• o saldo das suas contas\n• as entradas e saídas dos últimos 3 meses\n• as parcelas que você já paga\n• as dívidas e boletos que os bancos já conhecem\nNão puxo senha e não pago nada sem a sua confirmação.`,
  botoes: [{ rotulo: 'Conectar minhas contas (simulado)', acao: { tipo: 'conectar' } }],
};

export const brlCurto = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: centavos % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 });
export const brl = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const NOME_CENARIO = { prazo_primeiro: 'Prazo primeiro', menor_custo: 'Menor custo', menos_credores: 'Menos credores' } as const;
export const OBJETIVOS: Objetivo[] = ['evitar_corte', 'menos_credores', 'menor_custo', 'decidir_por_mim'];
export const NOME_FONTE = { open_finance: 'Open Finance', base_serasa: 'Base Serasa', boleto: 'Boleto no banco', declarada: 'Dita por você', email: 'E-mail', foto: 'Foto do caderno', pdf: 'Boleto em PDF' } as const;
export const quandoBR = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const NOME_ORIGEM = { real: 'API real', salva: 'taxa salva', simulada: 'simulado', codigo: 'código', modelo: 'modelo' } as const;
export const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
// Markdown mínimo que os modelos costumam escrever: **negrito**, títulos com # e listas com * ou -. Nada vira HTML.
export function Linha({ texto }: { texto: string }) {
  return (
    <>
      {texto.split(/\*\*(.+?)\*\*/g).map((parte, i) => (i % 2 === 1 ? <strong key={i}>{parte}</strong> : parte))}
    </>
  );
}
// Alerta dentro do chat: ícone e contorno destacado, sem fundo preenchido.
export function AlertaChat({ children }: { children: React.ReactNode }) {
  return (
    <div className="alerta-chat" role="note">
      <svg className="alerta-icone" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 4 3 19.5h18L12 4Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 10v4.2M12 17h.01" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <div>{children}</div>
    </div>
  );
}
export function Rico({ texto }: { texto: string }) {
  // Uma linha que começa com "?? " é a pergunta de um bloco recolhido: o resto da fala fica dentro dele, fechado até a dona abrir.
  const todas = texto.split('\n');
  const abre = todas.findIndex((l) => /^\?\?\s+\S/.test(l.trim()));
  if (abre >= 0) {
    return (
      <>
        <Rico texto={todas.slice(0, abre).join('\n')} />
        <details className="mais pergunta">
          <summary>{todas[abre]!.trim().replace(/^\?\?\s+/, '')}</summary>
          <Rico texto={todas.slice(abre + 1).join('\n')} />
        </details>
      </>
    );
  }
  // Parágrafos separados por linha em branco; linhas com "*", "-" ou "•" viram lista. Tudo vira texto, nada vira HTML.
  // Linhas que começam com "!! " formam um alerta dentro do chat: ícone e contorno, sem fundo preenchido (a primeira linha é o título).
  const blocos: { lista: boolean; alerta?: boolean; linhas: string[] }[] = [];
  for (const bruta of texto.split('\n')) {
    const l = bruta.trim();
    if (!l) { blocos.push({ lista: false, linhas: [] }); continue; }
    const t = l.match(/^#{1,6}\s+(.*)$/);
    const li = l.match(/^[*•-]\s+(.*)$/);
    const al = l.match(/^!!\s+(.*)$/);
    const ultimo = blocos[blocos.length - 1];
    if (al) {
      if (ultimo && ultimo.alerta) ultimo.linhas.push(al[1]);
      else blocos.push({ lista: false, alerta: true, linhas: [al[1]] });
    } else if (li) {
      if (ultimo && ultimo.lista) ultimo.linhas.push(li[1]);
      else blocos.push({ lista: true, linhas: [li[1]] });
    } else if (ultimo && !ultimo.lista && !ultimo.alerta && ultimo.linhas.length > 0) {
      ultimo.linhas.push(t ? `**${t[1]}**` : l);
    } else if (ultimo && !ultimo.lista && !ultimo.alerta && ultimo.linhas.length === 0) {
      ultimo.linhas.push(t ? `**${t[1]}**` : l);
    } else blocos.push({ lista: false, linhas: [t ? `**${t[1]}**` : l] });
  }
  return (
    <>
      {blocos.filter((b) => b.linhas.length > 0).map((b, i) =>
        b.alerta ? (
          <AlertaChat key={i}>{b.linhas.map((l, k) => <p key={k}><Linha texto={l} /></p>)}</AlertaChat>
        ) : b.lista ? (
          <ul key={i}>{b.linhas.map((l, k) => <li key={k}><Linha texto={l} /></li>)}</ul>
        ) : (
          <p key={i}>{b.linhas.map((l, k) => <span key={k}>{k > 0 && <br />}<Linha texto={l} /></span>)}</p>
        ),
      )}
    </>
  );
}
export const curto = (v: unknown, n = 220) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};

// Só frases curtas e claras: "limpar o nome" (dívida) nunca conta como pedido de reinício.
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export function pedeReiniciar(texto: string): boolean {
  const t = semAcento(texto);
  if (t.length === 0 || t.length > 45 || /\bnome\b/.test(t)) return false;
  const sozinho = /\b(reiniciar|reinicia|resetar|reseta|recomecar|recomeca)\b/.test(t);
  const verbo = /\b(limpar|limpa|apagar|apaga|zerar|zera|comecar|comeca)\b/.test(t);
  const objeto = /\b(chat|conversa|tudo|caso|zero|de novo)\b/.test(t);
  return (sozinho && (objeto || t.split(' ').length <= 4)) || (verbo && objeto) || t === 'novo caso';
}

// Link oficial do edital. O endereço é fixo no código (nunca vem do modelo) e abre em outra aba.
export function LinkEdital({ href }: { href: string }) {
  return <a className="link-edital" href={href} target="_blank" rel="noopener noreferrer">Ver edital</a>;
}
