import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import './workbench.css';

export const metadata: Metadata = {
  title: 'Elioscope',
  description: 'Planifica tu equipo de Wakfu y registra lo que realmente inviertes.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <meta name="referrer" content="no-referrer" />
      </head>
      <body>{children}</body>
    </html>
  );
}
