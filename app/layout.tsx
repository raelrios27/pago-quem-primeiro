import type { ReactNode } from 'react';
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque';
import './globals.css';

export const viewport = { themeColor: '#f7f6fb', width: 'device-width', initialScale: 1 };
export const metadata = { title: 'Pago Quem Primeiro', description: 'Agente que ordena as dívidas de uma pequena empresa e monta o plano de pagamento dentro do caixa.' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
