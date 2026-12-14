import type { ReactNode } from 'react';
import './globals.css';

export const metadata = { title: 'Pago Quem Primeiro', description: 'Agente que ordena as dívidas de uma pequena empresa e monta o plano de pagamento dentro do caixa.' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
