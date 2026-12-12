'use client';

import { Check, ExternalLink, ScrollText } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { WakfuIcon } from './wakfu-icons';
import {
  defaultQuestTypes, localizeQuests, normalizeQuests, questKey, questTypeLabels, questView, WIKI_CREDIT, WIKI_SITE, wikiUrl,
  type Quest, type QuestTexts, type QuestType,
} from './quests-logic';
import { usePersistedState } from './persisted-state';

const API = `${WIKI_SITE}/api.php`;
const FIELDS = '_pageName=page,questGroup,name,level,xp,kamas,rewards,type';
const cacheKey = 'elioscope.quests-cache';
const WEEK = 7 * 24 * 3600_000;

let questsPromise: Promise<Quest[]> | null = null;

/** The wiki's quest table, in pages of 500, kept a week on this PC so the wiki isn't asked again. */
async function loadQuests(): Promise<Quest[]> {
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) ?? 'null') as { at: number; rows: unknown[] } | null;
    if (cached && Date.now() - cached.at < WEEK && Array.isArray(cached.rows) && cached.rows.length) return normalizeQuests(cached.rows);
  } catch { /* fetch again */ }
  const rows: unknown[] = [];
  for (let offset = 0; offset < 5000; offset += 500) {
    const url = `${API}?action=cargoquery&tables=Quests&fields=${encodeURIComponent(FIELDS)}&limit=500&offset=${offset}&format=json&origin=*`;
    const response = await fetch(url, { referrerPolicy: 'no-referrer' });
    if (!response.ok) throw new Error(`wiki ${response.status}`);
    const page = ((await response.json()) as { cargoquery?: unknown[] }).cargoquery ?? [];
    rows.push(...page);
    if (page.length < 500) break;
  }
  try { localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), rows })); } catch { /* only this session */ }
  return normalizeQuests(rows);
}

let namesPromise: Promise<QuestTexts | null> | null = null;

/** Spanish names of quests and achievements from the player's install (desktop only), read once. */
export function gameQuestTexts(): Promise<QuestTexts | null> {
  const bridge = getTauriBridge();
  if (!bridge) return Promise.resolve(null);
  namesPromise ??= bridge.core.invoke<QuestTexts>('game_quest_texts').catch(() => null);
  return namesPromise;
}

function useQuests(): { quests: Quest[] | null; failed: boolean } {
  const [state, setState] = useState<{ quests: Quest[] | null; failed: boolean }>({ quests: null, failed: false });
  const [names, setNames] = useState<QuestTexts | null>(null);
  useEffect(() => {
    // Spanish names from the player's own Wakfu install (desktop only); never stored by Elioscope.
    let live = true;
    void gameQuestTexts().then(map => { if (live) setNames(map); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    let live = true;
    questsPromise ??= loadQuests().catch(error => { questsPromise = null; throw error; });
    questsPromise.then(quests => { if (live) setState({ quests, failed: false }); }, () => { if (live) setState({ quests: [], failed: true }); });
    return () => { live = false; };
  }, []);
  const quests = useMemo(() => (state.quests ? localizeQuests(state.quests, names) : null), [state.quests, names]);
  return { quests, failed: state.failed };
}

const doneKey = (characterId: string | undefined) => `elioscope.quests-done.${characterId ?? 'sin-personaje'}`;
const fmt = new Intl.NumberFormat('es-ES');

function openOutside(url: string) {
  const bridge = getTauriBridge();
  // The desktop opens the player's browser only for the guide and wiki sites (`links.rs`).
  if (bridge) void bridge.core.invoke('open_dungeon_guide', { url }).catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
  else window.open(url, '_blank', 'noopener,noreferrer');
}

/** Guía › Misiones de Wakfu: the quests of the player's level band, by questline. */
export function QuestGuide({ level, characterId }: { level: number; characterId?: string }) {
  const { quests, failed } = useQuests();
  const [query, setQuery] = usePersistedState('quests.query', '');
  const [types, setTypes] = usePersistedState<QuestType[]>('quests.types', defaultQuestTypes);
  const [showDone, setShowDone] = usePersistedState('quests.showDone', false);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    try { setDone(new Set(JSON.parse(localStorage.getItem(doneKey(characterId)) ?? '[]') as string[])); } catch { setDone(new Set()); }
  }, [characterId]);
  const toggle = (quest: Quest) => {
    const next = new Set(done);
    const key = questKey(quest);
    if (next.has(key)) next.delete(key); else next.add(key);
    setDone(next);
    try { localStorage.setItem(doneKey(characterId), JSON.stringify([...next])); } catch { /* only this session */ }
  };
  const view = useMemo(() => questView(quests ?? [], Math.max(1, level || 1), { query, types, done, showDone }), [quests, level, query, types, done, showDone]);

  return (
    <section className="quest-guide" aria-label="Misiones de Wakfu">
      <div className="quest-tools">
        <label className="quest-search">
          <span className="sr-only">Buscar misión</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar misión, arco o recompensa…" />
        </label>
        <div className="quest-types" role="group" aria-label="Tipos de misión">
          {(Object.keys(questTypeLabels) as QuestType[]).map(type => (
            <button key={type} type="button" aria-pressed={types.includes(type)}
              onClick={() => setTypes(types.includes(type) ? types.filter(entry => entry !== type) : [...types, type])}>
              {questTypeLabels[type]}
            </button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={showDone} onChange={event => setShowDone(event.target.checked)} /> Ver las hechas</label>
      </div>

      <p className="quest-summary">
        {quests === null ? 'Cargando misiones de la wiki…'
          : failed ? 'No se pudieron cargar las misiones. ¿Hay internet?'
            : query ? `${view.count} misiones con «${query}».`
              : <>Nivel {view.from}–{view.to}: <b>{view.count}</b> misiones · <WakfuIcon icon="xp" size={13} /> <b>{fmt.format(view.xpLeft)}</b> XP por hacer.</>}
      </p>

      <div className="quest-list">
        {view.groups.map(group => (
          <article key={group.group} className="quest-arc">
            <header>
              <ScrollText size={15} aria-hidden="true" />
              <h4>{group.group}</h4>
              <small>niv. {group.level} · {group.quests.length} {group.quests.length === 1 ? 'misión' : 'misiones'}{group.xp ? ` · ${fmt.format(group.xp)} XP` : ''}</small>
              <button type="button" className="quest-wiki" onClick={() => openOutside(wikiUrl(group.quests[0].page))} aria-label={`Ver «${group.group}» en la wiki`}>
                <ExternalLink size={13} /> Wiki
              </button>
            </header>
            <ol>
              {group.quests.map(quest => {
                const isDone = done.has(questKey(quest));
                return (
                  <li key={questKey(quest)} className={isDone ? 'done' : undefined}>
                    <button type="button" className="quest-check" aria-pressed={isDone} onClick={() => toggle(quest)}
                      aria-label={isDone ? `Desmarcar «${quest.name}»` : `Marcar «${quest.name}» como hecha`}>
                      {isDone && <Check size={12} />}
                    </button>
                    <span className="quest-level">{quest.level}</span>
                    <span className="quest-name" title={quest.description ? `${quest.local ? `${quest.name} — ` : ''}${quest.description}` : quest.local ? quest.name : undefined}>
                      {quest.local ?? quest.name}<small>{questTypeLabels[quest.type]}</small>
                      {quest.description && <em className="quest-desc">{quest.description}</em>}
                    </span>
                    <span className="quest-reward">
                      {quest.xp > 0 && <b><WakfuIcon icon="xp" size={13} /> {fmt.format(quest.xp)} XP</b>}
                      {quest.kamas > 0 && <b>{fmt.format(quest.kamas)} ₭</b>}
                      {quest.rewards.length > 0 && <small>{(quest.localRewards ?? quest.rewards).join(' · ')}</small>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </article>
        ))}
        {quests !== null && !failed && view.count === 0 && <p className="quest-empty">Nada por aquí con estos filtros.</p>}
      </div>

      <p className="quest-credit">
        Misiones de {WIKI_CREDIT}. Las marcas de «hecha» se guardan localmente en este equipo, por personaje.
      </p>
    </section>
  );
}
