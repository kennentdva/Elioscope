'use client';

import { usePersistedState } from './persisted-state';
import { ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, Lightbulb } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MobBuddy, usePortraitBase } from './wakfu-skin';
import type { Character } from './characters-logic';
import { CharacterFace } from './characters-panel';
import { DungeonGuide } from './dungeon-guide';
import { QuestGuide } from './quests';
import { AchievementGuide } from './achievements';
import { GameTranslator } from './game-translator';
import { GameTip } from './game-tip';
import { BuildOrigins, type OriginContext } from './item-origin';
import { loadProfessionsIndex, playRoleNames, type PlayRole, type ProfessionsIndex } from './builder-data';
import { guideSteps, outgrownPieces, type GuideInput, type GuideStep } from './guide-logic';
import { jobsByLevel } from './job-window-logic';
import { findInventoryOpportunities, mergePrices, PROFESSIONS } from './professions-logic';
import { BREED_NAMES, WakfuClassPortrait, WakfuJobIcon } from './wakfu-icons';


/** «¿Qué hago ahora?»: the player's next steps, each with a button to the right place. */
export function GuidePanel({ input, title, sex, inventory, knownPrices, craftPrices, onGo, characters = [], activeCharacterId, onChooseCharacter, foreignBuild, onClaimBuild, equipped, itemName, itemLevel, itemIcon, origin, recentDungeon, fightFoes, chapterRequest, journal }: {
  /** Dungeon fights of the Diario, for «Lo que aprendiste aquí». */
  journal?: import('./builder-data').DungeonEntry[];
  /** Turn to a chapter from outside (the HUD's guide button); `at` makes each request new. */
  chapterRequest?: { chapter: number; at: number };
  /** Monsters of the fight going on: the «Mazmorras» chapter opens on their dungeon. */
  fightFoes?: import('./dungeon-guide').FightFoes;
  /** Last dungeon in the Diario: the «Mazmorras» chapter opens on its guide. */
  recentDungeon?: string;
  itemIcon?: (id: number, slot: number) => ReactNode;
  /** The open build has no owner yet: make it the chosen character's in one click. */
  onClaimBuild?: () => void;
  itemLevel?: (id: number) => number | undefined;
  /** Bookmarks: one per character, to read another character's quests. */
  characters?: Character[];
  activeCharacterId?: string;
  onChooseCharacter?: (id: string) => void;
  /** The chosen character has no build of its own: the open build is someone else's. */
  foreignBuild?: boolean;
  /** The open build's pieces and where each comes from. */
  equipped?: Record<number, number>;
  itemName?: (id: number) => string;
  origin?: OriginContext;
  /** Character sex for the portrait (0 male, 1 female). */
  sex?: 0 | 1;
  input: Omit<GuideInput, 'readyRecipes' | 'bestProfit'>;
  title: string;
  inventory: Record<number, number>;
  knownPrices: ReadonlyMap<number, number>;
  craftPrices?: Record<number, number>;
  onGo: (action: NonNullable<GuideStep['action']>) => void;
}) {
  // Recipes ready with the stock (and the most profitable one) need the jobs index.
  const [professions, setProfessions] = useState<ProfessionsIndex | null>(null);
  const hasStock = Object.values(inventory).some(quantity => quantity > 0);
  const jobsKnown = Object.values(input.jobLevels).some(level => level > 0);
  useEffect(() => {
    if (!hasStock || !jobsKnown || professions) return;
    let active = true;
    loadProfessionsIndex().then(index => { if (active) setProfessions(index); }).catch(() => {});
    return () => { active = false; };
  }, [hasStock, jobsKnown, professions]);
  const crafting = useMemo(() => {
    if (!professions) return {};
    const prices = mergePrices(knownPrices, craftPrices);
    const found = findInventoryOpportunities(professions, input.jobLevels, inventory, { prices, sortBy: 'profit', limit: 1 });
    const best = found.readyNow[0];
    const earn = best?.profit?.profit;
    return {
      readyRecipes: found.totalReady,
      bestProfit: best && earn && earn > 0 ? { name: best.resultName, kamas: earn * best.craftableBatches } : null,
    };
  }, [professions, knownPrices, craftPrices, input.jobLevels, inventory]);

  const portraitBase = usePortraitBase();
  const steps = guideSteps({ ...input, ...crafting });
  const roles = input.roles.map(role => playRoleNames[role as PlayRole] ?? role).join(', ');
  const visibleChapters = input.desktop ? chapters : webChapters;
  const [openId, setOpenId] = useState<string | null>(null);
  // The chapter read last; a request (HUD guide button) opens its chapter over it.
  const [chapter, setChapter] = usePersistedState('guide.chapter', 0);
  useEffect(() => { if (chapterRequest) setChapter(chapterRequest.chapter); }, [chapterRequest]);
  const safeChapter = chapter < visibleChapters.length ? chapter : 0;
  const turn = (by: number) => setChapter(current => (current + by + visibleChapters.length) % visibleChapters.length);
  const behind = itemLevel ? outgrownPieces(input.level, Object.values(equipped ?? {}).flatMap(id => {
    const level = itemLevel(id);
    return level === undefined ? [] : [{ id, level }];
  })) : [];
  const known = jobsByLevel(PROFESSIONS, input.jobLevels).filter(job => (input.jobLevels[job.id] ?? 0) > 0);
  const characterName = characters.find(character => character.id === activeCharacterId)?.name;
  const open = steps.find(step => step.id === openId) ?? steps[0];
  const groups = ([1, 2, 3] as const).map(priority => ({ priority, steps: steps.filter(step => step.priority === priority) }))
    .filter(group => group.steps.length);
  return (
    <div className="wk-book-wrap">
    {characters.length > 0 && onChooseCharacter && (
      <nav className="wk-bookmarks" aria-label="Personaje de la guía">
        {characters.map(character => (
          <button key={character.id} type="button" className="wk-bookmark" aria-pressed={character.id === activeCharacterId}
            title={`${character.name} · ${character.server}`} onClick={() => onChooseCharacter(character.id)}>
            <CharacterFace character={character} base={portraitBase} size={30} />
            <span>{character.name}</span>
          </button>
        ))}
      </nav>
    )}
    {foreignBuild && (
      <p className="wk-foreign" role="note">
        {onClaimBuild
          ? <>«{title.split(' · ').at(-1)}» aún no es de nadie. ¿Es de {characterName ?? 'este personaje'}?</>
          : <>{characterName ?? 'Este personaje'} aún no tiene build propia: la guía usa «{title.split(' · ').at(-1)}».</>}
        <span className="wk-foreign-actions">
          {onClaimBuild && <button type="button" className="button primary compact" onClick={onClaimBuild}>Sí, es de {characterName ?? 'este personaje'}</button>}
          <button type="button" className="button secondary compact" onClick={() => onGo({ tab: 'builder', label: 'Builds' })}>{onClaimBuild ? 'No, crear otra' : 'Crear o asignar una build'}</button>
        </span>
      </p>
    )}
    <section className="wk-book" aria-labelledby="guide-title">
      <BookCorners />
      {safeChapter >= 3 ? (
        // Whole-book chapters: their lists need the width of both pages.
        <div className="wk-page wk-page-wide" key={visibleChapters[safeChapter]}>
          <p className="wk-chapter">Capítulo {safeChapter + 1} de {visibleChapters.length} · {visibleChapters[safeChapter]}</p>
          {safeChapter === 3
            ? <DungeonGuide recent={recentDungeon} fight={fightFoes} journal={journal} />
            : safeChapter === 4
              ? <QuestGuide level={input.level} characterId={activeCharacterId} />
              : safeChapter === 5
                ? <AchievementGuide characterId={activeCharacterId} />
                : <GameTranslator />}
          <button type="button" className="wk-turn wk-turn-prev" onClick={() => turn(-1)} aria-label={`Página anterior: ${visibleChapters[safeChapter - 1]}`}>
            <ChevronLeft size={16} aria-hidden="true" /> {visibleChapters[safeChapter - 1]}
          </button>
          <button type="button" className="wk-turn wk-turn-next" onClick={() => turn(1)} aria-label={`Página siguiente: ${visibleChapters[(safeChapter + 1) % visibleChapters.length]}`}>
            {visibleChapters[(safeChapter + 1) % visibleChapters.length]} <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      ) : <>
      <div className="wk-page wk-page-left" key={`l${safeChapter}`}>
        <header className="wk-book-head">
          {input.job ? <span className="wk-portrait"><WakfuClassPortrait breedId={input.job} sex={sex ?? 0} base={portraitBase} size={64} /></span> : <Lightbulb size={36} aria-hidden="true" />}
          <div>
            <h2 id="guide-title">¿Qué hago ahora?</h2>
            <p>{input.job
              ? `${title} · ${BREED_NAMES[input.job] ?? 'Clase'} nivel ${input.level}${roles ? ` · ${roles}` : ''}`
              : 'Empieza por decirle a Elioscope quién es tu personaje.'}</p>
          </div>
        </header>
        <p className="wk-chapter">Capítulo {safeChapter + 1} de {visibleChapters.length} · {visibleChapters[safeChapter]}</p>
        {chapter === 0 && <>
        {groups.map(group => (
          <div key={group.priority} className="wk-quest-group">
            <h3>{questGroupLabel[group.priority]}</h3>
            <ul>
              {group.steps.map(step => (
                <li key={step.id}>
                  <button type="button" className="wk-quest" aria-pressed={open?.id === step.id} onClick={() => setOpenId(step.id)}>
                    <span className="wk-quest-mark" data-priority={step.priority} aria-hidden="true">{step.priority === 1 ? '!' : '?'}</span>
                    <span><strong>{step.title}</strong></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!steps.length && <p className="wk-ink-note">No tienes misiones pendientes.</p>}
        </>}
        {chapter === 1 && (equipped && itemName && origin && Object.keys(equipped).length
          ? <BuildOrigins equipped={equipped} name={itemName} index={professions} ctx={origin} icon={itemIcon} levelOf={itemLevel} />
          : <p className="wk-ink-note">Tu build aún no lleva piezas. Equípala en el Constructor y aquí verás de dónde sale cada una.</p>)}
        {chapter === 2 && (known.length ? (
          <ul className="wk-jobs">
            {known.map(job => <li key={job.id}><WakfuJobIcon jobId={job.id} size={28} title={job.name} /><span>{job.name}</span><b>Niv. {input.jobLevels[job.id]}</b></li>)}
          </ul>
        ) : <p className="wk-ink-note">Aún no tienes oficios apuntados. Juega con Elioscope abierto o apúntalos en Oficios.</p>)}
        <button type="button" className="wk-turn wk-turn-prev" onClick={() => turn(-1)} aria-label={`Página anterior: ${visibleChapters[(safeChapter + visibleChapters.length - 1) % visibleChapters.length]}`}>
          <ChevronLeft size={16} aria-hidden="true" /> {visibleChapters[(safeChapter + visibleChapters.length - 1) % visibleChapters.length]}
        </button>
      </div>
      <div className="wk-page wk-page-right" key={`r${safeChapter}`}>
        {chapter === 0 && <>
        {open ? (
          <article className="wk-quest-detail" aria-live="polite">
            <p className="wk-quest-kind">{questGroupLabel[open.priority]}</p>
            <h3>{open.title}</h3>
            <div className="wk-objective">
              <span className="wk-check" aria-hidden="true" />
              <p>{open.detail}</p>
            </div>
            {open.action && (
              <button type="button" className="wk-book-button" onClick={() => onGo(open.action!)}>
                {open.action.label} <ArrowRight size={14} />
              </button>
            )}
          </article>
        ) : (
          <article className="wk-quest-detail">
            <h3><CheckCircle2 size={20} aria-hidden="true" /> Tu build está al día</h3>
            <p>{input.desktop ? 'Juega con Elioscope abierto: el Diario y la sesión de farmeo te dirán cómo te va.' : 'Revisa tu equipo, tus oficios y las misiones de tu nivel cuando quieras.'}</p>
          </article>
        )}
        <GameTip />
        </>}
        {chapter === 1 && (
          <article className="wk-quest-detail">
            <p className="wk-quest-kind">Mejoras</p>
            <h3>{behind.length ? `${behind.length} pieza${behind.length === 1 ? ' se quedó' : 's se quedaron'} atrás` : 'Tu equipo está a tu altura'}</h3>
            {behind.length > 0 ? (
              <ul className="wk-behind">
                {behind.map(piece => {
                  const slot = Number(Object.entries(equipped ?? {}).find(([, id]) => id === piece.id)?.[0]);
                  return <li key={piece.id}><span>{Number.isFinite(slot) ? itemIcon?.(piece.id, slot) : null}{itemName?.(piece.id)}</span><b>Niv. {piece.level}</b></li>;
                })}
              </ul>
            ) : <p>Ninguna pieza se ha quedado muy por debajo de tu nivel {input.level}.</p>}
            <p className="wk-ink-note">Las reliquias y los épicos se comparan con la mejor pieza normal de su hueco en la ficha de cada pieza.</p>
            <button type="button" className="wk-book-button" onClick={() => onGo({ tab: 'builder', label: 'Equipo', view: 'gear' })}>
              Abrir el equipo <ArrowRight size={14} />
            </button>
          </article>
        )}
        {chapter === 2 && (
          <article className="wk-quest-detail">
            <p className="wk-quest-kind">Con lo que tienes</p>
            <h3>{crafting.readyRecipes ? `Puedes fabricar ${crafting.readyRecipes} receta${crafting.readyRecipes === 1 ? '' : 's'} ya` : 'Nada listo para fabricar'}</h3>
            {crafting.bestProfit
              ? <p>Lo que más deja: <b>{crafting.bestProfit.name}</b>, unos {crafting.bestProfit.kamas.toLocaleString('es')} kamas con lo que tienes.</p>
              : <p>{hasStock ? 'Con los precios que conoces ninguna receta deja ganancia.' : 'Pasa tu inventario a Elioscope para ver qué puedes fabricar.'}</p>}
            <button type="button" className="wk-book-button" onClick={() => onGo({ tab: 'professions', label: 'Oficios' })}>
              Abrir Oficios <ArrowRight size={14} />
            </button>
          </article>
        )}
        <div className="wk-page-foot">
          <MobBuddy seed={steps.length * 31 + (input.level || 1) + chapter} size={64} count={2} />
          <p>{input.desktop ? `La guía se basa en la build de ${characterName ?? 'tu personaje'}, su inventario y tu diario.` : `La guía se basa en la build de ${characterName ?? 'tu personaje'}, su inventario y sus oficios.`}</p>
        </div>
        <button type="button" className="wk-turn wk-turn-next" onClick={() => turn(1)} aria-label={`Página siguiente: ${visibleChapters[(safeChapter + 1) % visibleChapters.length]}`}>
          {visibleChapters[(safeChapter + 1) % visibleChapters.length]} <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      </>}
    </section>
    </div>
  );
}

const webChapters = ['Qué hago', 'Tu equipo', 'Oficios', 'Mazmorras', 'Misiones de Wakfu', 'Logros'] as const;
const chapters = [...webChapters, 'Traductor (ES/EN/FR)'] as const;

const questGroupLabel: Record<GuideStep['priority'], string> = { 1: 'Misiones principales', 2: 'Misiones secundarias', 3: 'Cuando tengas tiempo' };

/** The book's metal corners with a cog, drawn for Elioscope (not taken from the game). */
function BookCorners() {
  const corner = (
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <path d="M4 4h40l-8 8H12v24l-8 8z" className="wk-corner-plate" />
      <g transform="translate(16 16)" className="wk-corner-cog">
        <circle r="9.5" />
        {Array.from({ length: 8 }, (_, i) => <rect key={i} x="-2.2" y="-13" width="4.4" height="5" rx="1" transform={`rotate(${i * 45})`} />)}
        <circle r="3.6" className="wk-corner-hole" />
      </g>
    </svg>
  );
  return (
    <>
      {(['tl', 'tr', 'bl', 'br'] as const).map(at => <span key={at} className={`wk-corner wk-corner-${at}`}>{corner}</span>)}
    </>
  );
}
