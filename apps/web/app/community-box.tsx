'use client';

import { RefreshCw, Share2, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EquipmentIcon } from './armory';
import { playRoleNames, playRoles, slotNames, type DungeonEntry, type PlayRole } from './builder-data';
import { fmt } from './builder-logic';
import {
  communityReady, compositionsAt, loadSummary, setSharing, setsFor, share, sharingOn, unsent, type CommunitySummary,
} from './community';
import { encodeFight, encodeSet, fightFromEntry, type SetSource } from './share-format';
import { BREED_NAMES } from './wakfu-icons';

const roleCode: Record<PlayRole, string> = { dmg_melee: 'm', dmg_distance: 'd', tank: 't', support: 's', heal: 'h', placement: 'p' };

/**
 * The active set's class and roles, opt-in sharing of sets and group
 * fights, and what the community wears and plays at this level.
 */
export function CommunityBox({ level, job, roles, onIdentity, equipped, forged, journal, name, graphics, onEquipSet }: {
  level: number;
  job?: number;
  roles?: PlayRole[];
  onIdentity: (job: number | undefined, roles: PlayRole[]) => void;
  equipped: Record<number, number>;
  /** Sets the engine proposed: equipping one untouched is not what a player chose. */
  forged: Record<number, number>[];
  journal: DungeonEntry[];
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  onEquipSet: (equipped: Record<number, number>) => void;
}) {
  const [on, setOn] = useState(false);
  const [summary, setSummary] = useState<CommunitySummary | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    setOn(sharingOn());
    void loadSummary().then(setSummary);
  }, []);

  const chosen = roles ?? [];
  const source: SetSource = forged.some(set => sameSet(set, equipped)) ? 'f' : 'm';
  const setLine = job && chosen.length && Object.keys(equipped).length >= 10
    ? encodeSet({ job, roles: chosen, level, source, pieces: equipped, elements: [] }) : null;
  const fightLines = useMemo(() => journal.flatMap(entry => {
    const fight = fightFromEntry(entry, level);
    return fight ? [encodeFight(fight)] : [];
  }), [journal, level]);
  const pending = on ? unsent([...(setLine ? [setLine] : []), ...fightLines]) : [];

  // Share what changed, a little after the player stops editing.
  useEffect(() => {
    if (!on || !communityReady() || !pending.length) return;
    const timer = setTimeout(() => {
      share(pending).then(sent => sent && setStatus(`Compartidas ${sent} líneas anónimas.`))
        .catch(error => setStatus(error instanceof Error ? error.message : String(error)));
    }, 20_000);
    return () => clearTimeout(timer);
  }, [on, pending.join('\n')]); // eslint-disable-line react-hooks/exhaustive-deps

  const community = job ? setsFor(summary, job, chosen[0] ? roleCode[chosen[0]] : '*', level) ?? setsFor(summary, job, '*', level) : null;
  const comps = compositionsAt(summary, level).slice(0, 5);
  const mostWorn = community ? Object.fromEntries(Object.entries(community.slots).map(([slot, top]) => [Number(slot), top[0][0]])) : null;

  return (
    <div className="community-box">
      <div className="community-identity">
        <label className="field compact-field"><span>Este conjunto es para</span>
          <select value={job ?? ''} onChange={event => onIdentity(event.target.value ? Number(event.target.value) : undefined, chosen)}>
            <option value="">Clase…</option>
            {Object.entries(BREED_NAMES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <div className="chip-row" role="group" aria-label="Roles del conjunto">
          {playRoles.map(role => {
            const pressed = chosen.includes(role);
            return <button key={role} type="button" className="chip" aria-pressed={pressed}
              onClick={() => onIdentity(job, pressed ? chosen.filter(r => r !== role) : [...chosen, role])}>{playRoleNames[role]}</button>;
          })}
        </div>
      </div>

      <details className="community-share">
        <summary><Users size={14} /> Comunidad {communityReady() ? '' : <small>(servidor sin configurar)</small>}</summary>
        <label className="check">
          <input type="checkbox" checked={on} disabled={!communityReady()}
            onChange={event => { setSharing(event.target.checked); setOn(event.target.checked); }} />
          Compartir mis conjuntos y combates en grupo, de forma anónima
        </label>
        <p className="hint">
          Se envía solo esto: clase, roles, nivel y piezas del conjunto; de cada combate en grupo, las clases y qué parte del daño y la curación hizo cada una,
          si se ganó, los minutos y la mazmorra. Nunca nombres, cuenta ni chat. A cambio ves lo que monta la gente (grupos de 5 jugadores o más).
        </p>
        {on && <details><summary>Ver lo que se enviará ({fmt(pending.length)})</summary><pre className="community-lines">{pending.join('\n') || 'Nada nuevo.'}</pre></details>}
        {status && <p className="hint" role="status">{status}</p>}
        <button type="button" className="button ghost compact" disabled={!communityReady()} onClick={() => void loadSummary(true).then(setSummary)}>
          <RefreshCw size={13} /> Actualizar datos{summary ? ` (de ${new Date(summary.at).toLocaleString('es')})` : ''}
        </button>
      </details>

      {community && mostWorn && (
        <div className="community-sets">
          <p><Share2 size={14} /> Lo que montan {fmt(community.players)} jugadores de {BREED_NAMES[job!]}{chosen[0] ? ` (${playRoleNames[chosen[0]].toLowerCase()})` : ''} cerca del nivel {level}:</p>
          <ul className="forge-pieces">
            {Object.entries(community.slots).sort((a, b) => Number(a[0]) - Number(b[0])).map(([slot, top]) => (
              <li key={slot}>
                <span className="item-frame"><EquipmentIcon itemId={top[0][0]} slot={Number(slot)} graphic={graphics.get(top[0][0])} /></span>
                <span>{name(top[0][0])}<small>{slotNames[Number(slot)]}{top[1] ? ` · también ${name(top[1][0])}` : ''}</small></span>
                <em className="priced">{Math.round(top[0][1] * 100)} %</em>
              </li>
            ))}
          </ul>
          <button type="button" className="button secondary compact" onClick={() => onEquipSet(mostWorn)}>Equipar lo más usado</button>
        </div>
      )}
      {comps.length > 0 && (
        <div className="community-comps">
          <p><Users size={14} /> Grupos más jugados cerca del nivel {level}:</p>
          <ul>
            {comps.map(comp => (
              <li key={comp.jobs.join('.')}>{comp.jobs.map(j => BREED_NAMES[j] ?? `Clase ${j}`).join(' + ')}
                <small> · {fmt(comp.fights)} combates · gana {Math.round(comp.win_rate * 100)} % · {fmt(Math.round(comp.minutes))} min</small></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function sameSet(a: Record<number, number>, b: Record<number, number>) {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(slot => a[Number(slot)] === b[Number(slot)]);
}
