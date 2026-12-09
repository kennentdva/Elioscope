'use client';

import { useEffect, useMemo, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { chooseTheme, mobImage, pickMobs, themeVariables, type InstalledTheme } from './wakfu-skin-logic';

const THEME_KEY = 'elioscope-game-theme';
const MOBS_KEY = 'elioscope-mobs';

/** Installed Wakfu themes (desktop only) and the one the app follows. */
export function useGameTheme() {
  const [themes, setThemes] = useState<InstalledTheme[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    try { setSaved(localStorage.getItem(THEME_KEY)); } catch { /* default choice */ }
    const bridge = getTauriBridge();
    if (!bridge) return;
    bridge.core.invoke<InstalledTheme[]>('wakfu_themes').then(list => setThemes(Array.isArray(list) ? list : [])).catch(() => {});
  }, []);
  const chosen = chooseTheme(themes, saved);
  const vars = useMemo(() => (chosen ? themeVariables(chosen.colors) : {}), [chosen]);
  function choose(id: string) {
    setSaved(id);
    try { localStorage.setItem(THEME_KEY, id); } catch { /* this session only */ }
  }
  return { themes, chosen, vars, choose };
}

/** Walking monsters on/off, saved on this PC. On by default. */
export function useMobsEnabled(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(true);
  useEffect(() => {
    try { setOn(localStorage.getItem(MOBS_KEY) !== 'off'); } catch { /* default on */ }
  }, []);
  return [on, next => {
    setOn(next);
    try { localStorage.setItem(MOBS_KEY, next ? 'on' : 'off'); } catch { /* this session only */ }
  }];
}

function MobPicture({ id, name, size, className }: { id: number; name: string; size: number; className?: string }) {
  return (
    <img className={className} src={mobImage(id)} alt="" title={name} width={size} height={size} loading="lazy" decoding="async"
      referrerPolicy="no-referrer" draggable={false} onError={event => { event.currentTarget.style.display = 'none'; }} />
  );
}

/**
 * Now and then a monster from the rotation crosses the bottom of the window. Pure decoration:
 * no clicks, hidden with «reducir movimiento», and never tied to live data.
 */
export function MobParade({ enabled }: { enabled: boolean }) {
  const [walk, setWalk] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(() => setWalk(1), 2500);
    const timer = setInterval(() => setWalk(count => count + 1), 42_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [enabled]);
  if (!enabled || walk === 0) return null;
  const day = Math.floor(Date.now() / 86_400_000);
  const [mob] = pickMobs(day * 97 + walk, 1);
  const leftward = walk % 2 === 0;
  return (
    <div className="mob-parade" aria-hidden="true">
      <span key={walk} className={leftward ? 'mob-walker leftward' : 'mob-walker'}>
        <MobPicture id={mob.id} name={mob.name} size={64} className="mob-hop" />
      </span>
    </div>
  );
}

/** A monster that hops in place, for empty screens («todavía no hay nada aquí»). */
export function MobBuddy({ seed, size = 72, count = 1 }: { seed: number; size?: number; count?: number }) {
  const mobs = pickMobs(seed, count);
  return (
    <span className="mob-buddies" aria-hidden="true">
      {mobs.map((mob, index) => (
        <MobPicture key={mob.id} id={mob.id} name={mob.name} size={size} className={`mob-bob mob-bob-${index % 3}`} />
      ))}
    </span>
  );
}

/** Theme and monsters controls for the top bar. */
export function SkinControls({ themes, chosenId, onTheme, mobs, onMobs }: {
  themes: InstalledTheme[]; chosenId: string | null; onTheme: (id: string) => void; mobs: boolean; onMobs: (on: boolean) => void;
}) {
  return (
    <>
      {themes.length > 0 && (
        <label className="theme-picker game-theme-picker" title="Usar los colores de un tema de interfaz instalado en Wakfu">
          <span className="sr-only">Tema del juego</span>
          <select aria-label="Tema del juego" value={chosenId ?? 'none'} onChange={event => onTheme(event.target.value)}>
            <option value="none">Colores de Elioscope</option>
            {themes.map(theme => <option key={theme.id} value={theme.id}>Tema de Wakfu: {theme.name}</option>)}
          </select>
        </label>
      )}
      <button type="button" className={mobs ? 'icon-button mob-toggle on' : 'icon-button mob-toggle'} aria-pressed={mobs}
        title={mobs ? 'Ocultar los mobs que pasean' : 'Mostrar mobs que pasean por la app'} onClick={() => onMobs(!mobs)}>
        <img src={mobImage(100100004)} alt="" width={22} height={22} referrerPolicy="no-referrer" />
        <span className="sr-only">Mobs animados</span>
      </button>
    </>
  );
}

/** Where class portraits load from the player's own Wakfu install (desktop), or null. */
export function usePortraitBase(): string | null {
  const [base, setBase] = useState<string | null>(null);
  useEffect(() => {
    getTauriBridge()?.core.invoke<string | null>('combat_portrait_base').then(setBase).catch(() => {});
  }, []);
  return base;
}
