import { caixaLivre, limite } from '../src/core/cash';
import { montarPlano } from '../src/core/wave';
import { resumoDoPlano } from '../src/core/resumo';
import { formatarBRL } from '../src/core/money';
import { vinteCenarios } from '../src/fixtures/cenarios';

for (const c of vinteCenarios().slice(0, 6)) {
  const cx = caixaLivre(c.caixa);
  const lim = limite(cx);
  const p = montarPlano(c.dividas, c.ofertas, lim);
  console.log(`\n[${c.id}] caixa livre ${formatarBRL(cx)} | impossivel=${p.impossivel} violaPrazo=${p.violaPrazoDuro}`);
  console.log(resumoDoPlano(p, lim).texto);
}
