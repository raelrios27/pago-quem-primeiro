'use client';

import { useEffect, useState } from 'react';
import type { Passo } from '../src/agent/passos';

// O Lume trabalhando: um passo a passo calmo. Cada etapa é real (vem do servidor) e aparece em sequência,
// com o check da anterior e um aro girando na de agora. Quem usa leitor de tela ouve só a etapa atual.
export function Trabalhando({ passos }: { passos: Passo[] }) {
  const [demora, setDemora] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDemora(true), 9000);
    return () => clearTimeout(t);
  }, []);
  const atual = passos[passos.length - 1];
  return (
    <section className="lume-passos-card" aria-label="O Lume está trabalhando">
      <p className="lume-cab"><span className="ponto" aria-hidden="true" />Lume está trabalhando</p>
      <p className="so-leitor" role="status" aria-live="polite">{atual?.texto ?? ''}</p>
      <ol className="lume-linha" aria-hidden="true">
        {passos.map((p, i) => {
          const agora = i === passos.length - 1;
          return (
            <li key={p.id} className={`${agora ? 'agora' : 'feito'}${p.tom === 'alerta' ? ' alerta' : ''}`}>
              <span className="marca">
                {!agora && (
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>
                )}
              </span>
              <span className="texto">{p.texto}</span>
            </li>
          );
        })}
      </ol>
      {demora && <p className="lume-demora">Ainda estou nisso. Os modelos gratuitos às vezes demoram um pouco.</p>}
    </section>
  );
}

// As três bolinhas de "estou escrevendo": antes de cada resposta do Lume. `atraso` evita um piscar quando a
// primeira etapa chega logo em seguida.
export function Digitando({ atraso = false }: { atraso?: boolean }) {
  return (
    <div className={`lume-digitando${atraso ? ' com-atraso' : ''}`} role="status" aria-label="O Lume está escrevendo">
      <i /><i /><i />
    </div>
  );
}
