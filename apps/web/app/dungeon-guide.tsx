'use client';

import { BookOpen, ExternalLink, NotebookPen } from 'lucide-react';
import type { DungeonEntry } from './builder-data';
import { dungeonNotes } from './dungeon-notes-logic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { dungeonForFight, dungeonGuideUrl, dungeonLabel, dungeonToOpenAlone, findDungeon, GUIDE_CREDIT, searchDungeons, type DungeonInfo } from './dungeon-guide-logic';
import { dungeonTactics } from './dungeon-tactics';

export type FightFoes = { badge?: string | null; enemies: string[] };

/** Elioscope speaks Spanish: guides open translated into it. */
const APP_LANGUAGE = 'es';

let dungeonsPromise: Promise<DungeonInfo[]> | null = null;

/** Dungeon names and levels from the community CDN, loaded once when first needed. */
export function useDungeons(): DungeonInfo[] | null {
  const [dungeons, setDungeons] = useState<DungeonInfo[] | null>(null);
  useEffect(() => {
    let live = true;
    dungeonsPromise ??= fetch('https://vertylo.github.io/wakassets/jsons/dungeons.json', { referrerPolicy: 'no-referrer' })
      .then(response => (response.ok ? response.json() as Promise<DungeonInfo[]> : []))
      .then(list => (Array.isArray(list) ? list.filter(entry => Number.isSafeInteger(entry?.id) && Array.isArray(entry.name) && Number.isFinite(entry.level)) : []))
      .catch(() => { dungeonsPromise = null; return []; });
    void dungeonsPromise.then(list => { if (live) setDungeons(list); });
    return () => { live = false; };
  }, []);
  return dungeons;
}

/**
 * Opens the dungeon's guide in the app's language, at its section: on the desktop in the guide
 * window beside Wakfu (without taking the keyboard from the game unless `focus`), on the web in
 * a new tab.
 */
export async function openDungeonGuide(dungeon: DungeonInfo, focus = true): Promise<string | null> {
  const url = dungeonGuideUrl(dungeon, APP_LANGUAGE);
  const bridge = getTauriBridge();
  if (!bridge) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return null;
  }
  try {
    await bridge.core.invoke('open_dungeon_window', { url, focus });
    return null;
  } catch (error) {
    return typeof error === 'string' ? error : 'No se pudo abrir la guía.';
  }
}

const autoKey = 'elioscope.guide-auto';
export function guideOpensAlone(): boolean {
  try { return localStorage.getItem(autoKey) !== '0'; } catch { return true; }
}

/** How long a guide Elioscope opened by itself stays after the fight: the walk to the next room. */
export const GUIDE_AUTO_CLOSE_MS = 90_000;

/**
 * A fight in a dungeon named by its badge opens the guide by itself, unless the player turned it
 * off. Opened that way, it closes itself when no fight follows within GUIDE_AUTO_CLOSE_MS and
 * opens again in the next room; once the player closes it, it stays closed for that dungeon.
 */
export function useGuideAutoOpen(fight: FightFoes | undefined, live: boolean) {
  const dungeons = useDungeons();
  const shut = useRef(new Set<number>());
  const shown = useRef<number | null>(null);
  const dungeon = live && fight && dungeons ? dungeonToOpenAlone(dungeons, fight) : undefined;
  useEffect(() => {
    if (!dungeon || dungeonTactics(dungeon) || shut.current.has(dungeon.id) || shown.current === dungeon.id || !getTauriBridge() || !guideOpensAlone()) return;
    shown.current = dungeon.id;
    void openDungeonGuide(dungeon, false);
  }, [dungeon]);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (live || shown.current === null || !bridge) return;
    const timer = window.setTimeout(() => {
      const id = shown.current;
      shown.current = null;
      void bridge.core.invoke<boolean>('close_dungeon_window').then(wasOpen => {
        // Already closed: the player did it, so this dungeon's guide no longer opens alone.
        if (!wasOpen && id !== null) shut.current.add(id);
      }).catch(() => {});
    }, GUIDE_AUTO_CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [live]);
}

/** «Lo que aprendiste aquí»: the player's own fights in this dungeon, from the Diario. */
export function DungeonNotesCard({ dungeon, dungeons, journal, compact }: {
  dungeon: DungeonInfo; dungeons: DungeonInfo[]; journal: DungeonEntry[]; compact?: boolean;
}) {
  const notes = useMemo(
    () => dungeonNotes(journal.filter(entry => entry.dungeon && findDungeon(dungeons, entry.dungeon)?.id === dungeon.id)),
    [journal, dungeons, dungeon.id],
  );
  if (!notes) return compact ? null : <p className="dungeon-notes-empty">Aún no tienes combates aquí en el Diario: cuando los tengas, verás tus notas.</p>;
  const lines: string[] = [];
  lines.push(`${notes.runs} combate${notes.runs === 1 ? '' : 's'}: ${notes.wins} ganado${notes.wins === 1 ? '' : 's'}${notes.losses ? `, ${notes.losses} perdido${notes.losses === 1 ? '' : 's'}` : ''}.`);
  if (notes.usualMin) lines.push(`Sueles tardar ${notes.usualMin} min${notes.bestMin && notes.bestMin < notes.usualMin ? ` (récord: ${notes.bestMin} min)` : ''}.`);
  if (notes.stasis) lines.push(`Estasis que más usas aquí: ${notes.stasis}.`);
  for (const name of notes.dangerous) lines.push(`Cuidado con ${name}: sale más en tus derrotas que en tus victorias.`);
  for (const challenge of notes.challenges) {
    lines.push(`Reto «${challenge.name}»: fallado ${challenge.failed} de ${challenge.failed + challenge.passed}${challenge.brokenBy.length ? ` (${challenge.brokenBy.slice(0, 2).join('; ')})` : ''}.`);
  }
  if (notes.consumed.length) lines.push(`Gastas por combate: ${notes.consumed.map(item => `${item.perFight} × ${item.name}`).join(', ')}.`);
  return (
    <section className={compact ? 'dungeon-notes compact' : 'dungeon-notes'} aria-label="Lo que aprendiste aquí">
      <h4><NotebookPen size={14} aria-hidden="true" /> Lo que aprendiste aquí <small>· de tu Diario</small></h4>
      <ul>{lines.map(line => <li key={line}>{line}</li>)}</ul>
    </section>
  );
}

function Credit() {
  return <p className="dungeon-guide-credit">Guía de {GUIDE_CREDIT}, traducida al español por Google. Es su web: Elioscope solo la abre en la mazmorra que toca.</p>;
}

function DungeonTacticsCard({ dungeon, open, compact }: { dungeon: DungeonInfo; open?: () => void; compact?: boolean }) {
  const tactics = dungeonTactics(dungeon);
  if (!tactics) return null;
  return <section className={`dungeon-notes dungeon-tactics${compact ? ' compact' : ''}`} aria-label="Táctica de la mazmorra">
    <h4><BookOpen size={14} aria-hidden="true" /> {dungeonLabel(dungeon)}</h4>
    <ol>
      {tactics.steps.map(step => <li key={step.title}><strong>{step.title}</strong><p>{step.detail}</p></li>)}
    </ol>
    <small>Fuentes: {tactics.sources} · Revisión {tactics.reviewed}</small>
    {open && <button type="button" className="button secondary compact" onClick={open}><ExternalLink size={14} /> Ver guía completa</button>}
  </section>;
}

function AutoToggle() {
  const [on, setOn] = useState(true);
  useEffect(() => setOn(guideOpensAlone()), []);
  return (
    <label className="check dungeon-guide-auto">
      <input type="checkbox" checked={on} onChange={event => {
        setOn(event.target.checked);
        try { localStorage.setItem(autoKey, event.target.checked ? '1' : '0'); } catch { /* only now */ }
      }} /> Abrirla sola al empezar un combate en una mazmorra
    </label>
  );
}

/** Guía › Mazmorras: find any dungeon and open its guide. Starts on the fight's or the Diario's. */
export function DungeonGuide({ recent, fight, journal = [] }: { recent?: string; fight?: FightFoes; journal?: DungeonEntry[] }) {
  const dungeons = useDungeons();
  const sorted = useMemo(() => [...(dungeons ?? [])].sort((a, b) => a.level - b.level || dungeonLabel(a).localeCompare(dungeonLabel(b), 'es')), [dungeons]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const found = useMemo(() => searchDungeons(sorted, query), [sorted, query]);
  const inFight = fight && dungeons ? dungeonForFight(dungeons, fight) : undefined;
  const suggested = inFight ?? (recent && dungeons ? findDungeon(dungeons, recent) : undefined);
  const dungeon = sorted.find(entry => entry.id === chosen) ?? suggested;
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <section className="dungeon-guide" aria-label="Guía de mazmorras">
      <label className="dungeon-guide-search">
        <span className="sr-only">Buscar mazmorra</span>
        <input type="search" value={query} placeholder="Buscar mazmorra o nivel…" disabled={!sorted.length}
          onChange={event => setQuery(event.target.value)} />
      </label>
      {suggested && (
        <p className="dungeon-guide-now">{inFight ? 'En combate ahora:' : 'Tu última mazmorra:'} <b>{dungeonLabel(suggested)}</b> (Niv. {suggested.level})</p>
      )}
      <ul className="dungeon-guide-list" aria-label="Mazmorras">
        {!sorted.length && <li className="dungeon-guide-empty">{dungeons ? 'No se pudo cargar la lista de mazmorras. ¿Hay internet?' : 'Cargando mazmorras…'}</li>}
        {sorted.length > 0 && !found.length && <li className="dungeon-guide-empty">Ninguna mazmorra con «{query}».</li>}
        {found.map(entry => (
          <li key={entry.id}>
            <button type="button" aria-pressed={entry.id === dungeon?.id} onClick={() => {
              setChosen(entry.id);
              setProblem(null);
              if (!dungeonTactics(entry)) void openDungeonGuide(entry).then(setProblem);
            }}>
              <span>{dungeonLabel(entry)}</span><small>Niv. {entry.level}</small>
              {dungeonTactics(entry) ? <BookOpen size={13} aria-hidden="true" /> : <ExternalLink size={13} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
      {problem && <p className="dungeon-guide-problem" role="alert">{problem}</p>}
      {dungeon && <DungeonTacticsCard dungeon={dungeon} open={() => void openDungeonGuide(dungeon).then(setProblem)} />}
      {dungeon && dungeons && <DungeonNotesCard dungeon={dungeon} dungeons={dungeons} journal={journal} />}
      <AutoToggle />
      <Credit />
    </section>
  );
}

/** Combate: the guide of the dungeon being fought, found from the monsters, one click away. */
export function FightDungeonGuide({ fight, journal = [] }: { fight?: FightFoes; journal?: DungeonEntry[] }) {
  const dungeons = useDungeons();
  const dungeon = fight && dungeons ? dungeonForFight(dungeons, fight) : undefined;
  const [problem, setProblem] = useState<string | null>(null);
  if (!dungeon || !dungeons) return null;
  const confirmed = fight?.badge && findDungeon(dungeons, fight.badge)?.id === dungeon.id;
  return (
    <>
    <section className="fight-dungeon-guide" aria-label="Guía de la mazmorra">
      <BookOpen size={18} aria-hidden="true" />
      <div>
        <strong>{dungeonLabel(dungeon)}</strong>
        <small>{problem ?? `Guía de ${GUIDE_CREDIT}, en español`}</small>
      </div>
      <button type="button" className="button primary compact" onClick={() => void openDungeonGuide(dungeon).then(setProblem)}>
        <ExternalLink size={14} /> Ver la guía
      </button>
    </section>
    {confirmed && <DungeonTacticsCard dungeon={dungeon} compact />}
    <DungeonNotesCard dungeon={dungeon} dungeons={dungeons} journal={journal} compact />
    </>
  );
}
