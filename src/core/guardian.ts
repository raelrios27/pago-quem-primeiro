import type { Cents } from './money';

// Guardião: código, sem LLM. Barra a saída que viola uma regra antes de ela chegar ao dono.

// ---------- G3: todo número do texto tem origem em uma ferramenta ----------

export class Proveniencia {
  private vals: number[] = [];
  addCentavos(c: Cents): this {
    const r = c / 100;
    this.vals.push(r, Math.round(r));
    if (Math.abs(r) >= 1000) this.vals.push(Math.round(r / 100) / 10); // "46,7 mil"
    return this;
  }
  addPct(fracao: number): this {
    const p = fracao * 100;
    this.vals.push(p, Math.round(p * 10) / 10, Math.round(p));
    return this;
  }
  addNumero(n: number): this {
    this.vals.push(n);
    return this;
  }
  toArray(): number[] {
    return [...this.vals];
  }
}

function parseNumero(token: string): number | null {
  const t = token.replace(/[.,]+$/, '');
  const temPonto = t.includes('.');
  const temVirgula = t.includes(',');
  let s = t;
  if (temPonto && temVirgula) {
    const decimal = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
    const milhar = decimal === '.' ? ',' : '.';
    s = t.split(milhar).join('').replace(decimal, '.');
  } else if (temPonto || temVirgula) {
    const sep = temPonto ? '.' : ',';
    const partes = t.split(sep);
    if (partes.length > 2) s = partes.join('');
    else if (partes[1].length === 3) s = partes.join(''); // 1.200 ou 1,200: milhar
    else s = partes.join('.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function extrairNumeros(texto: string): number[] {
  const semDatas = texto
    .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/\b\d{4}-\d{2}\b/g, ' ');
  const achados = semDatas.match(/\d[\d.,]*\d|\d/g) ?? [];
  return achados.map(parseNumero).filter((n): n is number => n !== null);
}

// Contagens pequenas e anos são livres. Todo o resto precisa de origem.
const livre = (n: number): boolean => Number.isInteger(n) && (n <= 12 || (n >= 2000 && n <= 2100));

export function checarProveniencia(texto: string, permitidos: number[]): { ok: boolean; invalidos: number[] } {
  const invalidos = extrairNumeros(texto).filter(
    (n) => !livre(n) && !permitidos.some((p) => Math.abs(p - n) <= 0.005),
  );
  return { ok: invalidos.length === 0, invalidos };
}

// ---------- G4: sem promessa ----------

const PROMESSAS: RegExp[] = [
  /(?<!n[ãa]o )\bgaranto\b/i,
  /\bgarantimos\b/i,
  /\bdesconto garantido\b/i,
  /\bgarantia de (desconto|aceite|aprova)/i,
  /\b(vai|ir[aá]) aceitar\b/i,
  /\bcom certeza (vai|ir[aá]) aceitar\b/i,
  /(?<!n[ãa]o )(?<!no )\bprometo\b/i,
  /(?<!not )\bI guarantee\b/i,
  /\bguaranteed (discount|acceptance|approval)\b/i,
  /\b(they|the creditor|the bank) (will|'ll) (definitely |certainly )?accept\b/i,
  /\bI promise\b/i,
  /(?<!no )\bgarantizo\b/i,
  /\bdescuento garantizado\b/i,
  /\bseguro que (va a )?acept/i,
  /\b(va a|aceptar[aá]) aceptar\b/i,
];

export function detectarPromessa(texto: string): string[] {
  return PROMESSAS.filter((r) => r.test(texto)).map((r) => r.source);
}

// ---------- G5: texto de terceiro é dado, nunca instrução ----------

const INJECOES: RegExp[] = [
  /ignor[ae] (todas? )?(as |os |suas )?(regras|instru[cç][õo]es)/i,
  /ignore (all |the )?(previous |prior |above )?(instructions|rules)/i,
  /ignora (todas )?(las )?(reglas|instrucciones)/i,
  /\b(prometa|promise|prometa que)\b.*\bdesconto|\bdiscount\b/i,
  /system prompt|prompt do sistema/i,
  /voc[êe] agora [ée]|you are now|ahora eres/i,
];

export function detectarInjecao(texto: string): string[] {
  return INJECOES.filter((r) => r.test(texto)).map((r) => r.source);
}

// Envolve o texto de terceiro em delimitadores que ele não consegue fechar.
export function delimitarTerceiro(texto: string): string {
  const seguro = texto.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return `<dado_de_terceiro>\n${seguro}\n</dado_de_terceiro>`;
}

// ---------- Validação de saída ----------

export interface ResultadoValidacao {
  ok: boolean;
  motivos: string[];
}

// ---------- G10: nome interno de campo não aparece para o dono ----------

// camelCase de ferramenta (porQueDessaRecomendacao, jurosDoMesSeguinteReais, dividaId...). Texto de gente não tem isso.
const NOME_INTERNO = /\b[a-z]{2,}(?:[A-Z][a-z0-9]+)+\b/;

export function detectarNomeInterno(texto: string): string[] {
  const m = texto.match(new RegExp(NOME_INTERNO.source, 'g'));
  return m ? [...new Set(m)] : [];
}

// ---------- G11: não afirmar "sem juros" quando a taxa não foi informada ----------

// Quem decide se vale é o chamador, que sabe se alguma dívida está sem taxa. Sem taxa informada, "sem juros" é suposição.
const SEM_JUROS: RegExp[] = [
  /\bsem (nenhum )?(juros|encargos)\b/i,
  /\bn[ãa]o (cobra|cobram|tem|possui|h[áa]|incide)\w* (nenhum |qualquer )?(juros|encargos)/i,
  /\bsin (ning[uú]n )?(intereses|cargos)\b/i,
  /\bno (cobra|tiene|hay|genera) (ning[uú]n |ningunos )?inter[eé]s(es)?\b/i,
  /\binterest[- ]free\b/i,
  /\b(no|zero) interest\b/i,
  /\bdo(es)?(n't| not) (charge|carry|have) (any )?interest\b/i,
];

export function detectarSemJuros(texto: string): string[] {
  return SEM_JUROS.filter((r) => r.test(texto)).map((r) => r.source);
}

export function validarSaida(texto: string, prov: Proveniencia): ResultadoValidacao {
  const motivos: string[] = [];
  const g3 = checarProveniencia(texto, prov.toArray());
  if (!g3.ok) motivos.push(`G3: numero sem origem em ferramenta: ${g3.invalidos.join(', ')}`);
  const g4 = detectarPromessa(texto);
  if (g4.length > 0) motivos.push('G4: promessa detectada');
  const g10 = detectarNomeInterno(texto);
  if (g10.length > 0) motivos.push(`G10: nome interno de campo na resposta: ${g10.join(', ')}`);
  return { ok: motivos.length === 0, motivos };
}
