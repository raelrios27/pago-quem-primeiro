import { reais } from '../core/money';
import type { Faixa } from '../core/creditor';
import type { Divida, EntradaDeCaixa, Oferta } from '../core/types';

// Todos os dados são sintéticos. Taxas de 3% e 14% ao mês são definidas para o caso.
export interface Persona {
  id: string;
  nome: string;
  negocio: string;
  caixa: EntradaDeCaixa;
  dividas: Divida[];
  ofertas: Map<string, Oferta>;
  faixas: Record<string, Faixa>;
}

type Base = Pick<Divida, 'id' | 'credorNome' | 'tipoCredor' | 'principal'> & Partial<Divida>;

export const divida = (p: Base): Divida => ({
  credorId: p.id,
  idiomaCredor: 'pt',
  descricao: '',
  taxaMes: null,
  selo: 'registrada',
  prazoDuro: null,
  critica: false,
  ...p,
});

const aVista = (dividaId: string, valor: number): Oferta => ({
  dividaId,
  entrada: reais(valor),
  parcelas: 0,
  valorParcela: 0,
  mesInicio: 1,
});

const parcelado = (dividaId: string, entrada: number, parcelas: number, valorParcela: number): Oferta => ({
  dividaId,
  entrada: reais(entrada),
  parcelas,
  valorParcela: reais(valorParcela),
  mesInicio: 1,
});

// Dona Maria: confeitaria (ME de comércio), o fio da história e da demo.
// Caixa livre R$ 3.750 e limite R$ 3.000. A lista vem fora de ordem de propósito.
export const donaMaria: Persona = {
  id: 'dona-maria',
  nome: 'Dona Maria',
  negocio: 'confeitaria',
  caixa: {
    entradasUltimos3Meses: [reais(9000), reais(10200), reais(11000)],
    saidasEssenciais: reais(4500),
    parcelasEmCurso: reais(750),
  },
  dividas: [
    divida({ id: 'joao', credorNome: 'Mercadinho do Sr. João', tipoCredor: 'informal', principal: reais(800), selo: 'dita_pelo_dono', descricao: 'fiado' }),
    divida({ id: 'banco', credorNome: 'Banco', tipoCredor: 'banco', principal: reais(4000), taxaMes: 0.14, descricao: 'cheque especial' }),
    divida({
      id: 'enel',
      credorNome: 'Enel',
      tipoCredor: 'energia',
      principal: reais(1200),
      taxaMes: 0.03,
      descricao: 'conta de luz',
      prazoDuro: { data: '2026-12-28', motivo: 'aviso de corte de energia' },
    }),
  ],
  ofertas: new Map<string, Oferta>([
    ['enel', aVista('enel', 1200)],
    ['banco', parcelado('banco', 1800, 5, 440)],
    ['joao', aVista('joao', 800)],
  ]),
  faixas: {
    enel: { minPctPrincipal: 1, maxParcelas: 0, minEntradaPct: 1 },
    banco: { minPctPrincipal: 1, maxParcelas: 4, minEntradaPct: 0.45 },
  },
};

// Marina: salão (ME de serviços). O fornecedor suspende a entrega.
export const marina: Persona = {
  id: 'marina',
  nome: 'Marina',
  negocio: 'salão',
  caixa: {
    entradasUltimos3Meses: [reais(7500), reais(8200), reais(7900)],
    saidasEssenciais: reais(4200),
    parcelasEmCurso: reais(600),
  },
  dividas: [
    divida({ id: 'banco', credorNome: 'Banco', tipoCredor: 'banco', principal: reais(5000), taxaMes: 0.0184, descricao: 'capital de giro' }),
    divida({ id: 'energia', credorNome: 'Energia', tipoCredor: 'energia', principal: reais(450), taxaMes: 0.03, descricao: 'conta de luz' }),
    divida({ id: 'cosmeticos', credorNome: 'Distribuidora de cosméticos', tipoCredor: 'fornecedor', principal: reais(3000), taxaMes: 0.02, critica: true, descricao: 'fornecedor suspende a entrega' }),
  ],
  ofertas: new Map<string, Oferta>([
    ['cosmeticos', parcelado('cosmeticos', 1000, 4, 500)],
    ['energia', aVista('energia', 450)],
    ['banco', parcelado('banco', 1500, 6, 584)],
  ]),
  faixas: {},
};

// Renata: oficina (EPP) com prazo do Simples.
export const renata: Persona = {
  id: 'renata',
  nome: 'Renata',
  negocio: 'oficina',
  caixa: {
    entradasUltimos3Meses: [reais(22000), reais(25000), reais(21000)],
    saidasEssenciais: reais(15000),
    parcelasEmCurso: reais(1500),
  },
  dividas: [
    divida({ id: 'pecas', credorNome: 'Fornecedor de peças', tipoCredor: 'fornecedor', principal: reais(4000), taxaMes: 0.015 }),
    divida({ id: 'banco', credorNome: 'Banco', tipoCredor: 'banco', principal: reais(8000), taxaMes: 0.0184, descricao: 'capital de giro' }),
    divida({
      id: 'das',
      credorNome: 'Receita Federal',
      tipoCredor: 'uniao',
      principal: reais(6000),
      taxaMes: 0.01,
      descricao: 'DAS em atraso',
      prazoDuro: { data: '2026-12-30', motivo: 'Termo de Exclusão do Simples' },
    }),
  ],
  ofertas: new Map<string, Oferta>([
    ['das', parcelado('das', 1000, 12, 450)],
    ['banco', parcelado('banco', 1500, 10, 720)],
    ['pecas', parcelado('pecas', 800, 8, 400)],
  ]),
  faixas: {},
};

export const personas: Persona[] = [donaMaria, marina, renata];
