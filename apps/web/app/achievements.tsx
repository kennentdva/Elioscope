'use client';

import { Check, ExternalLink, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { WakfuIcon } from './wakfu-icons';
import {
  achievementGroupLabels, achievementKey, achievementView, groupLabel, localizeAchievements, normalizeAchievements, shownName, type Achievement,
} from './achievements-logic';
import { WIKI_CREDIT, WIKI_SITE, wikiUrl, type QuestTexts } from './quests-logic';
import { gameQuestTexts } from './quests';
import { usePersistedState } from './persisted-state';

const API = `${WIKI_SITE}/api.php`;
const FIELDS = '_pageName=page,name,achievementGroup,achievementSubgroup,objectives,rewards,xp,kamas';
const cacheKey = 'elioscope.achievements-cache';
const WEEK = 7 * 24 * 3600_000;

let achievementsPromise: Promise<Achievement[]> | null = null;

/** The wiki's achievement table, in pages of 500, kept a week on this PC so the wiki isn't asked again. */
async function loadAchievements(): Promise<Achievement[]> {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null') as { at: number; rows: unknown[] } | null;
    if (cached && Date.now() - cached.at < WEEK && Array.isArray(cached.rows) && cached.rows.length) return normalizeAchievements(cached.rows);
  } catch { /* fetch again */ }
  const rows: unknown[] = [];
  for (let offset = 0; offset < 10000; offset += 500) {
    const url = `${API}?action=cargoquery&tables=Achievements&fields=${encodeURIComponent(FIELDS)}&limit=500&offset=${offset}&format=json&origin=*`;
    const response = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`wiki ${response.status}`);
    const page = ((await response.json()) as { cargoquery?: unknown[] }).cargoquery ?? [];
    rows.push(...page);
    if (page.length < 500) break;
  }
  try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), rows })); } catch { /* only this session */ }
  return normalizeAchievements(rows);
}

const doneKey = (characterId: string | undefined) => `elioscope.achievements-done.${characterId ?? 'sin-personaje'}`;
const fmt = new Intl.NumberFormat('es-ES');

function openOutside(url: string) {
  const bridge = getTauriBridge();
  // The desktop opens the player's browser only for the guide and wiki sites (`links.rs`).
  if (bridge) void bridge.core.invoke('open_dungeon_guide', { url }).catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Guía › Logros: the game's achievements by group and subgroup, with «hecho» marks per character. */
export function AchievementGuide({ characterId }: { characterId?: string }) {
  const [state, setState] = useState<{ achievements: Achievement[] | null; failed: boolean }>({ achievements: null, failed: false });
  useEffect(() => {
    let live = true;
    achievementsPromise ??= loadAchievements().catch(error => { achievementsPromise = null; throw error; });
    achievementsPromise.then(achievements => { if (live) setState({ achievements, failed: false }); }, () => { if (live) setState({ achievements: [], failed: true }); });
    return () => { live = false; };
  }, []);
  const [names, setNames] = useState<QuestTexts | null>(null);
  useEffect(() => {
    let live = true;
    void gameQuestTexts().then(map => { if (live) setNames(map); });
    return () => { live = false; };
  }, []);
  const [query, setQuery] = usePersistedState('achievements.query', '');
  const [groups, setGroups] = usePersistedState<string[]>('achievements.groups', ['Discovery']);
  const [showDone, setShowDone] = usePersistedState('achievements.showDone', false);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try { setDone(new Set(JSON.parse(localStorage.getItem(doneKey(characterId)) ?? '[]') as string[])); } catch { setDone(new Set()); }
  }, [characterId]);
  const toggle = (achievement: Achievement) => {
    const next = new Set(done);
    const key = achievementKey(achievement);
    if (next.has(key)) next.delete(key); else next.add(key);
    setDone(next);
    try { localStorage.setItem(doneKey(characterId), JSON.stringify([...next])); } catch { /* only this session */ }
  };
  const { failed } = state;
  const achievements = useMemo(() => (state.achievements ? localizeAchievements(state.achievements, names) : null), [state.achievements, names]);
  const view = useMemo(() => achievementView(achievements ?? [], { query, groups, done, showDone }), [achievements, query, groups, done, showDone]);

  return (
    <section className="quest-guide" aria-label="Logros de Wakfu">
      <div className="quest-tools">
        <label className="quest-search">
          <span className="sr-only">Buscar logro</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar logro, objetivo o recompensa…" />
        </label>
        <div className="quest-types" role="group" aria-label="Grupos de logros">
          {Object.keys(achievementGroupLabels).map(group => (
            <button key={group} type="button" aria-pressed={groups.includes(group)}
              onClick={() => setGroups(groups.includes(group) ? groups.filter(entry => entry !== group) : [...groups, group])}>
              {groupLabel(group)}
            </button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={showDone} onChange={event => setShowDone(event.target.checked)} /> Ver los hechos</label>
      </div>

      <p className="quest-summary">
        {achievements === null ? 'Cargando logros de la wiki…'
          : failed ? 'No se pudieron cargar los logros. ¿Hay internet?'
            : query ? `${view.count} logros con «${query}».`
              : <><b>{view.done}</b> de <b>{view.total}</b> logros hechos{groups.length ? ` en ${groups.map(groupLabel).join(', ')}` : ''}.</>}
      </p>

      <div className="quest-list">
        {view.subgroups.map(entry => (
          <details key={entry.subgroup} className="quest-arc achievement-arc" open={Boolean(query) || view.subgroups.length <= 3}>
            <summary>
              <Trophy size={15} aria-hidden="true" />
              <h4>{entry.subgroup}</h4>
              <small>{entry.achievements.length} {entry.achievements.length === 1 ? 'logro' : 'logros'}{entry.done ? ` · ${entry.done} hechos` : ''}</small>
            </summary>
            <ol>
              {entry.achievements.map(achievement => {
                const isDone = done.has(achievementKey(achievement));
                return (
                  <li key={achievementKey(achievement)} className={isDone ? 'done' : undefined}>
                    <button type="button" className="quest-check" aria-pressed={isDone} onClick={() => toggle(achievement)}
                      aria-label={isDone ? `Desmarcar «${shownName(achievement)}»` : `Marcar «${shownName(achievement)}» como hecho`}>
                      {isDone && <Check size={12} />}
                    </button>
                    <span className="quest-name" title={achievement.local ? achievement.name : undefined}>
                      {shownName(achievement)}
                      {(achievement.description || achievement.objectives.length > 0) && <em className="quest-desc">{achievement.description ?? achievement.objectives.join(' · ')}</em>}
                    </span>
                    <span className="quest-reward">
                      {achievement.xp > 0 && <b><WakfuIcon icon="xp" size={13} /> {fmt.format(achievement.xp)} XP</b>}
                      {achievement.kamas > 0 && <b>{fmt.format(achievement.kamas)} ₭</b>}
                      {achievement.rewards.length > 0 && <small>{(achievement.localRewards ?? achievement.rewards).join(' · ')}</small>}
                      <button type="button" className="quest-wiki" onClick={() => openOutside(wikiUrl(achievement.page))} aria-label={`Ver «${shownName(achievement)}» en la wiki`}>
                        <ExternalLink size={13} /> Wiki
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          </details>
        ))}
        {achievements !== null && !failed && view.count === 0 && <p className="quest-empty">Nada por aquí con estos filtros.</p>}
      </div>

      <p className="quest-credit">
        Logros de {WIKI_CREDIT}. Con Wakfu instalado, los nombres salen en español de tu propio juego; si no, en inglés, como en la wiki. Las marcas de «hecho» se guardan localmente en este equipo, por personaje.
      </p>
    </section>
  );
}
