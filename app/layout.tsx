import type { ReactNode } from 'react';

export const metadata = { title: 'Pago Quem Primeiro', description: 'Agente que ordena as dívidas de uma pequena empresa e monta o plano de pagamento dentro do caixa.' };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: '2rem', maxWidth: 720 }}>{children}</body>
    </html>
  );
}
