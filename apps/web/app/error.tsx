'use client';

import { useEffect } from 'react';

/**
 * When a section crashes, say what broke instead of Next's bare «This page couldn't load»: the
 * player can retry, and the message tells whoever fixes it where to look. Only the error text is
 * shown, nothing of the player's data.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  const message = error instanceof Error ? error.message : String(error);
  const where = error instanceof Error ? (error.stack ?? '').split('\n').slice(0, 6).join('\n') : '';
  return (
    <main className="app-error" role="alert">
      <h1>Algo se rompió en Elioscope</h1>
      <p>Tus datos están a salvo. Prueba otra vez; si vuelve a pasar, copia este mensaje para arreglarlo.</p>
      <pre>{message}{where && `\n\n${where}`}</pre>
      <div>
        <button type="button" className="button primary" onClick={() => retry()}>Reintentar</button>
        <button type="button" className="button ghost" onClick={() => window.location.reload()}>Recargar Elioscope</button>
      </div>
    </main>
  );
}
