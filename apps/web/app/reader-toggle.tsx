'use client';

import { ScanText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { loadCatalogIndex } from './builder-data';

const hint = 'Con Wakfu delante, deja el ratón quieto sobre un hechizo o una pieza: Elioscope lee el recuadro del juego '
  + '(solo la pantalla, como una captura; no toca el juego) y guarda lo leído.';

/** Reader mode switch; only in the desktop app. Every switch reflects the same saved state. */
export function ReaderToggle({ compact }: { compact?: boolean } = {}) {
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
  const toggle = () => {
    getTauriBridge()?.core.invoke<boolean>('reader_set_enabled', { enabled: !on })
      .then(value => {
        setOn(value);
        window.dispatchEvent(new Event('elioscope:reader-toggled'));
        // Load the item catalog now, so the first piece read is not waiting for it.
        if (value) void loadCatalogIndex().catch(() => {});
      }).catch(() => {});
  };
  if (compact) {
    // Top bar button: always in sight, whatever section is open.
    return <button type="button" className={`icon-button reader-button${on ? ' on' : ''}`} aria-pressed={on}
      title={`Modo lector: ${on ? 'encendido' : 'apagado'}. ${hint}`} aria-label={on ? 'Apagar modo lector' : 'Encender modo lector'} onClick={toggle}>
      <ScanText size={15} />{on && <span className="reader-dot" aria-hidden="true" />}
    </button>;
  }
  return <label className="check" title={hint}>
    <input type="checkbox" checked={on} onChange={toggle} /> Modo lector
  </label>;
}
