'use client';

import { Power } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getTauriBridge } from './combat-native';

type Launch = { followWakfu: boolean; autoUpdate: boolean; startWithWindows: boolean };

/**
 * «Arranque» in the top bar (desktop): start with Windows, show/hide with Wakfu and update on its
 * own after a fight. Everything starts off; the player turns each one on.
 */
export function LaunchSettings({ onMessage }: { onMessage: (text: string) => void }) {
  const [value, setValue] = useState<Launch | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) return;
    bridge.core.invoke<Launch>('launch_get').then(setValue).catch(() => {});
    // Once after an automatic update.
    bridge.core.invoke<string | null>('launch_take_update_notice')
      .then(version => { if (version) onMessage(`Elioscope se actualizó solo a la v${version}.`); })
      .catch(() => {});
  }, [onMessage]);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!value) return null;
  async function change(next: Launch) {
    const bridge = getTauriBridge();
    if (!bridge) return;
    setBusy(true);
    try {
      setValue(await bridge.core.invoke<Launch>('launch_set', next));
    } catch (error) {
      onMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }
  const line = (key: keyof Launch, label: string, hint: string) => (
    <label className="launch-line">
      <input type="checkbox" checked={value[key]} disabled={busy} onChange={event => void change({ ...value, [key]: event.target.checked })} />
      <span><strong>{label}</strong><small>{hint}</small></span>
    </label>
  );
  return (
    <div className="launch-settings" ref={box}>
      <button type="button" className="icon-button" aria-expanded={open} title="Arranque y actualizaciones" onClick={() => setOpen(!open)}>
        <Power size={17} /><span className="sr-only">Arranque y actualizaciones</span>
      </button>
      {open && (
        <div className="launch-menu" role="dialog" aria-label="Arranque y actualizaciones">
          {line('startWithWindows', 'Iniciar con Windows', 'Elioscope arranca oculto al encender el PC.')}
          {line('followWakfu', 'Abrirse y cerrarse con Wakfu', 'Aparece al abrir Wakfu y se oculta cuando cierras el último cliente.')}
          {line('autoUpdate', 'Actualizar sola', 'Instala las versiones nuevas y se reinicia al terminar un combate, nunca en mitad de uno.')}
          <p className="hint">Busca actualizaciones al arrancar y cada 4 horas.</p>
        </div>
      )}
    </div>
  );
}
