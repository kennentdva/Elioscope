'use client';

import { Hammer, Layers, RotateCcw, Sprout } from 'lucide-react';
import { useEffect, useState } from 'react';
import { clockOf, formatDuration, perHour, sessionActive, timeToLevel, type FarmProgress, type FarmSession } from './farm-session-logic';
import { LootFallbackIcon, WakfuIcon, WakfuJobIcon } from './wakfu-icons';
import { jobIdByName } from './professions-logic';

const whole = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const fmt = (n: number) => whole.format(n);
const rate = (n: number | null) => (n === null ? '—' : `${fmt(n)}/h`);

/** Kamas, XP and gathering of this play session, with per-hour rates and time to the next level. */
export type HarvestCraft = { name: string; quantity: number; recipes: { name: string; batches: number; profit?: number }[] };

export function FarmSessionCard({ session, onReset, busy, hud, onHud, crafts, onOpenRecipes }: {
  session: FarmSession; onReset: () => void; busy?: boolean;
  /** Farming view in the HUD over Wakfu (outside fights). */
  hud?: boolean; onHud?: (on: boolean) => void;
  /** «¿Qué fabrico con lo farmeado?»: recipes ready with what was gathered. */
  crafts?: HarvestCraft[]; onOpenRecipes?: () => void;
}) {
  // Re-render every minute so "active / paused" follows the clock.
  const [now, setNow] = useState(() => clockOf(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setNow(clockOf(new Date())), 60_000);
    return () => clearInterval(timer);
  }, []);
  const active = sessionActive(session, now);
  const net = session.kamasWon - session.kamasLost;
  const rows = (list: FarmProgress[], kind: string) => list.map(entry => {
    const left = timeToLevel(entry, session.elapsedMs);
    const jobId = kind === 'oficio' ? jobIdByName(entry.name) : undefined;
    return (
      <li key={`${kind}:${entry.name}`} className="farm-row">
        <span className="farm-name">{jobId !== undefined ? <WakfuJobIcon jobId={jobId} size={18} /> : <WakfuIcon icon="ally" size={16} />}{entry.name}<small>{kind}</small></span>
        <span><WakfuIcon icon="xp" size={13} /> +{fmt(entry.xp)} XP</span>
        <span className="farm-rate">{rate(perHour(entry.xp, session.elapsedMs))}</span>
        <span className="farm-left">
          {entry.levels > 0 && <b>+{entry.levels} niv. · </b>}
          {left !== null ? `sube en ~${formatDuration(left)}` : entry.toNext !== null ? `faltan ${fmt(entry.toNext)}` : ''}
        </span>
      </li>
    );
  });
  return (
    <section className="rc-drawer single farm-session" aria-label="Sesión de farmeo">
      <div className="farm-head">
        <div className="rc-drawer-cap"><Sprout size={14} aria-hidden="true" /> Sesión de farmeo</div>
        <small className={active ? 'farm-live' : 'farm-paused'}>
          {formatDuration(session.elapsedMs)} · {active ? 'en curso' : 'en pausa (empieza otra tras 30 min sin actividad)'}
        </small>
        {onHud && (
          <button type="button" className={`rc-btn ${hud ? 'on' : ''}`} aria-pressed={Boolean(hud)} onClick={() => onHud(!hud)}
            title="Fuera de combate, el HUD sobre Wakfu muestra kamas/h, XP/h y cuándo subes de nivel">
            <Layers size={13} /> {hud ? 'En el HUD' : 'Mostrar en el HUD'}
          </button>
        )}
        <button type="button" className="rc-btn" disabled={busy} onClick={onReset} title="Empezar la sesión de cero">
          <RotateCcw size={13} /> Nueva sesión
        </button>
      </div>
      <div className="rc-summary-strip">
        <div className="rc-stat"><span>Kamas netas</span><strong>{net < 0 ? '−' : ''}{fmt(Math.abs(net))}</strong>
          <span className="rc-stat-sub">+{fmt(session.kamasWon)} / −{fmt(session.kamasLost)}</span></div>
        <div className="rc-stat"><span>Kamas por hora</span><strong>{rate(perHour(net, session.elapsedMs))}</strong></div>
        <div className="rc-stat"><span><WakfuIcon icon="damage" size={14} /> Combates</span><strong>{fmt(session.fights)}</strong>
          <span className="rc-stat-sub">{rate(perHour(session.fights, session.elapsedMs))}</span></div>
        <div className="rc-stat"><span><WakfuIcon icon="loot" size={14} /> Objetos recogidos</span><strong>{fmt(session.items.reduce((sum, item) => sum + item.quantity, 0))}</strong></div>
      </div>
      {(session.characters.length > 0 || session.jobs.length > 0) && (
        <ul className="farm-list">{rows(session.characters, 'personaje')}{rows(session.jobs, 'oficio')}</ul>
      )}
      {session.items.length > 0 && (
        <ul className="farm-items" aria-label="Lo más recogido">
          {session.items.slice(0, 12).map(item => (
            <li key={item.name} title={item.name}>
              {item.icon ? <img src={item.icon} alt="" width={20} height={20} referrerPolicy="no-referrer" loading="lazy" /> : <LootFallbackIcon name={item.name} size={20} />}
              <span>{item.name}</span><b>{fmt(item.quantity)}</b>
            </li>
          ))}
        </ul>
      )}
      {crafts && crafts.length > 0 && (
        <div className="farm-crafts">
          <div className="farm-crafts-head">
            <strong><Hammer size={13} aria-hidden="true" /> ¿Qué fabrico con lo farmeado?</strong>
            {onOpenRecipes && <button type="button" className="rc-btn" onClick={onOpenRecipes}>Ver en Oficios</button>}
          </div>
          <ul>
            {crafts.slice(0, 4).map(entry => (
              <li key={entry.name}>
                <span>{entry.name} <small>×{fmt(entry.quantity)}</small></span>
                <span>{entry.recipes.map(recipe => `${recipe.name} (×${fmt(recipe.batches)}${recipe.profit ? `, +${fmt(recipe.profit)} ₭` : ''})`).join(' · ')}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="sheet-note">Las tasas salen del tiempo jugado según el registro de Wakfu, y aparecen a partir de 5 minutos.</p>
    </section>
  );
}
