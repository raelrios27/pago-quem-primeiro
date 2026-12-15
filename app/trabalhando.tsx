'use client';

import { useEffect, useState } from 'react';
import type { Passo } from '../src/agent/passos';

// O Lume trabalhando: um orbe animado e as etapas reais, uma a uma. O orbe é só movimento (aria-hidden);
// quem usa leitor de tela ouve a etapa de agora, e só ela, numa região "status".
export function Trabalhando({ passos }: { passos: Passo[] }) {
  const [demora, setDemora] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDemora(true), 9000);
    return () => clearTimeout(t);
  }, []);
  const atual = passos[passos.length - 1];
  return (
    <section className="lume-trabalha" aria-label="O Lume está trabalhando">
      <div className="orbe" aria-hidden="true">
        <i className="halo" />
        <i className="onda a" />
        <i className="onda b" />
        <i className="anel" />
        <i className="sat um" />
        <i className="sat dois" />
        <i className="nucleo" />
      </div>
      <div className="lume-texto">
        <p className="lume-titulo" role="status" aria-live="polite"><span className="brilho">{atual ? atual.texto : 'Lume está pensando'}</span></p>
        {passos.length > 1 && (
          <ol className="lume-passos">
            {passos.slice(0, -1).map((p) => (
              <li key={p.id} className={p.tom === 'alerta' ? 'alerta' : ''}>
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" /></svg>
                <span>{p.texto}</span>
              </li>
            ))}
          </ol>
        )}
        {demora && <p className="lume-demora">Ainda estou nisso. Os modelos gratuitos às vezes demoram um pouco.</p>}
      </div>
    </section>
  );
}
