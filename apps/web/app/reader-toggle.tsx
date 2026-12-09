'use client';

import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';

const hint = 'Con Wakfu delante, deja el ratón quieto sobre un hechizo o una pieza: Elioscope lee el recuadro del juego '
  + '(solo la pantalla, como una captura; no toca el juego) y guarda lo leído.';

/** Reader mode switch; only in the desktop app. Every switch reflects the same saved state. */
export function ReaderToggle() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) return;
    const refresh = () => { bridge.core.invoke<boolean>('reader_enabled').then(setOn).catch(() => {}); };
    refresh();
    window.addEventListener('elioscope:reader-toggled', refresh);
    return () => window.removeEventListener('elioscope:reader-toggled', refresh);
  }, []);
  if (on === null) return null;
  return <label className="check" title={hint}>
    <input type="checkbox" checked={on} onChange={() => {
      getTauriBridge()?.core.invoke<boolean>('reader_set_enabled', { enabled: !on })
        .then(value => { setOn(value); window.dispatchEvent(new Event('elioscope:reader-toggled')); }).catch(() => {});
    }} /> Modo lector
  </label>;
}
