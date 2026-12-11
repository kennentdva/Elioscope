'use client';

import { usePersistedState } from './persisted-state';
import { ArrowUp, BarChart3, BookOpen, Castle, Check, ChevronDown, Clock, Download, Hammer, HardDrive, Pencil, Plus, Search, Swords, Trash2, Trophy, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { BreakEntry, DevotionEntry, DungeonEntry, JournalLearning } from './builder-data';
import { createDungeonEntry } from './builder-logic';
import { challengeMoment, breakSessions, dungeonStats, estimateSalidaNetKamas, formatTurnPace, groupSalidas, historyRanges, knownLevels, levelForecast, levelProgress, levelSizes, lootKind, type BreakSession, type HistoryRange, type Salida, type SalidaAlly } from './journal-logic';
import { LootFallbackIcon, WakfuElementIcon } from './wakfu-icons';

/** Breaking done up to this long after a salida counts as "after this salida". */
const BREAK_AFTER_MS = 20 * 60 * 1000;
import { MobBuddy } from './wakfu-skin';
import { CombatHistory } from './combat-history';

const num = new Intl.NumberFormat('es-CO');
const compact = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 });
const dayFormat = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFormat = new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' });

function Thumb({ src, name, size = 30 }: { src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return <span className="dj-thumb dj-thumb-ini" style={{ width: size, height: size }}>
      {lootKind(name) ? <LootFallbackIcon name={name} size={size} /> : name.slice(0, 1)}
    </span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="dj-thumb" src={src} alt="" width={size} height={size} onError={() => setBroken(true)} />
  );
}

function salidaTitle(salida: Salida) {
  if (salida.name) return salida.name;
  return salida.enemies[0]?.name ?? 'Combate';
}

/** Loose: fought outside a dungeon (badge absent), or an old unnamed single fight. */
const isLoose = (salida: Salida) => !salida.manual && !salida.name
  && (salida.inDungeon === false || (salida.inDungeon === null && salida.fights === 1));

const fightKeys = (salida: Salida) => salida.entries.map(entry => entry.fight_key).filter((key): key is string => Boolean(key));

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

export function DungeonJournal({
  entries,
  priceBook,
  breaks,
  devotion,
  learning,
  onAdd,
  onName,
  onDelete,
  onExport,
  onTellLevel,
  archived,
  onStudy,
  usage,
  rows,
  onClear,
}: {
  entries: DungeonEntry[];
  priceBook?: ReadonlyMap<string, number>;
  breaks?: BreakEntry[];
  devotion?: DevotionEntry[];
  learning?: JournalLearning;
  onAdd: (entry: DungeonEntry) => Promise<void>;
  onName: (entryIds: string[], name: string, stasis: number) => Promise<void>;
  onDelete: (entryIds: string[]) => Promise<void>;
  onExport: () => void;
  onTellLevel?: (name: string, level: number, at: number) => Promise<void>;
  /** Fights whose full detail is saved (they open in Combate). */
  archived?: Set<string>;
  onStudy?: (keys: string[], label: string, focusKey?: string) => void;
  usage?: () => Promise<{ fights: number; bytes: number }>;
  rows?: () => Promise<{ startedAt: number; bytes: number }[]>;
  onClear?: (range: HistoryRange, what: ClearChoice) => Promise<string>;
}) {
  const [view, setView] = usePersistedState<'salidas' | 'dungeons' | 'history' | 'breaks'>('journal.view', 'salidas', (v): v is 'salidas' | 'dungeons' | 'history' | 'breaks' => v === 'salidas' || v === 'dungeons' || v === 'history' || v === 'breaks');
  const [query, setQuery] = usePersistedState('journal.query', '');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showLoose, setShowLoose] = usePersistedState('journal.showLoose', false);
  const [showManual, setShowManual] = useState(false);

  const salidas = useMemo(() => groupSalidas(entries), [entries]);
  const devotionPoints = salidas.reduce((sum, salida) => sum + salida.devotionPoints, 0)
    + (devotion ?? []).reduce((sum, notice) => sum + notice.points, 0);
  const stats = useMemo(() => dungeonStats(salidas), [salidas]);
  const knownNames = useMemo(
    () => [...new Set([...stats.map(row => row.name), ...Object.values(learning?.enemies ?? {})])].sort(),
    [stats, learning],
  );

  const needle = query.trim().toLocaleLowerCase('es');
  const matches = (salida: Salida) => !needle
    || salida.name.toLocaleLowerCase('es').includes(needle)
    || salida.enemies.some(enemy => enemy.name.toLocaleLowerCase('es').includes(needle))
    || salida.entries.some(entry => entry.notes.toLocaleLowerCase('es').includes(needle));
  const visible = salidas.filter(matches);
  const main = visible.filter(salida => !isLoose(salida));
  const loose = visible.filter(isLoose);
  const selected = salidas.find(salida => salida.id === selectedId) ?? main[0] ?? loose[0] ?? null;

  const named = salidas.filter(salida => salida.name);
  const winRate = named.length ? Math.round((named.filter(salida => salida.victory).length / named.length) * 100) : null;
  const totalXp = salidas.reduce((sum, salida) => sum + salida.xp, 0);
  const totalKamas = salidas.reduce((sum, salida) => sum + salida.kamas, 0);

  // Group the main list by day.
  const days: { label: string; items: Salida[] }[] = [];
  for (const salida of main) {
    const label = dayFormat.format(salida.start);
    const last = days[days.length - 1];
    if (last?.label === label) last.items.push(salida);
    else days.push({ label, items: [salida] });
  }

  return (
    <section className="dj">
      <div className="dj-top">
        <div className="dj-views" role="tablist" aria-label="Vista del diario">
          <button type="button" role="tab" aria-selected={view === 'salidas'} className={view === 'salidas' ? 'on' : ''} onClick={() => setView('salidas')}>
            Salidas
          </button>
          <button type="button" role="tab" aria-selected={view === 'dungeons'} className={view === 'dungeons' ? 'on' : ''} onClick={() => setView('dungeons')}>
            Mazmorras
          </button>
          <button type="button" role="tab" aria-selected={view === 'history'} className={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>
            Historial
          </button>
          <button type="button" role="tab" aria-selected={view === 'breaks'} className={view === 'breaks' ? 'on' : ''} onClick={() => setView('breaks')}>
            Rotura
          </button>
        </div>
        <div className="dj-chips">
          <span><b>{salidas.length}</b> salidas</span>
          {stats.length > 0 && <span><b>{stats.length}</b> mazmorras</span>}
          {winRate !== null && <span><b>{winRate}%</b> victorias</span>}
          {totalXp > 0 && <span><b>{compact.format(totalXp)}</b> XP</span>}
          {totalKamas > 0 && <span className="gold"><b>{compact.format(totalKamas)}</b> kamas</span>}
          <span title="Puntos positivos de ciudadanía por Devoción registrados dentro y fuera de combates.">
            {devotionPoints > 0 ? <><b>{num.format(devotionPoints)}</b> pts de ciudadanía</> : 'Sin puntos de ciudadanía registrados'}
          </span>
        </div>
        <label className="dj-search">
          <Search size={14} />
          <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar mazmorra o monstruo" aria-label="Buscar en el diario" />
        </label>
        <button type="button" className="dj-icon" title="Añadir una salida a mano" aria-label="Añadir a mano" onClick={() => setShowManual(open => !open)}>
          <Plus size={16} />
        </button>
        <button type="button" className="dj-icon" title="Exportar el diario (JSON)" aria-label="Exportar" onClick={onExport} disabled={entries.length === 0 && !devotion?.length}>
          <Download size={15} />
        </button>
      </div>

      {showManual && <ManualForm knownNames={knownNames} onClose={() => setShowManual(false)} onAdd={onAdd} />}

      {view === 'breaks' ? (
        <BreakView breaks={breaks} />
      ) : view === 'history' ? (
        <CombatHistory entries={entries} />
      ) : salidas.length === 0 ? (
        <div className="dj-empty">
          <MobBuddy seed={7} size={70} count={3} />
          <strong>Tu diario se llena solo</strong>
          <p>Los combates terminados aparecen aquí, agrupados por salida. Al nombrar una mazmorra, las siguientes salidas se reconocen solas.</p>
        </div>
      ) : view === 'dungeons' ? (
        <DungeonTable stats={stats} onOpen={name => {
          const latest = salidas.find(salida => salida.name === name);
          if (latest) {
            setSelectedId(latest.id);
            setView('salidas');
          }
        }} />
      ) : (
        <div className="dj-body">
          <aside className="dj-list" aria-label="Salidas">
            {days.map(day => (
              <div key={day.label} className="dj-day">
                <div className="dj-day-label">{day.label}</div>
                {day.items.map(salida => (
                  <SalidaRow key={salida.id} salida={salida} active={selected?.id === salida.id} onSelect={() => setSelectedId(salida.id)} />
                ))}
              </div>
            ))}
            {loose.length > 0 && (
              <div className="dj-day">
                <button type="button" className="dj-loose-toggle" aria-expanded={showLoose} onClick={() => setShowLoose(open => !open)}>
                  <ChevronDown size={14} className={showLoose ? 'open' : ''} /> Combates sueltos <span>{loose.length}</span>
                </button>
                {showLoose && loose.map(salida => (
                  <SalidaRow key={salida.id} salida={salida} active={selected?.id === salida.id} onSelect={() => setSelectedId(salida.id)} />
                ))}
              </div>
            )}
            {main.length === 0 && loose.length === 0 && <p className="dj-none">Nada coincide con «{query}».</p>}
            {usage && <StorageNote entries={entries} breaks={breaks} devotion={devotion} archived={archived} usage={usage} rows={rows} onClear={onClear} />}
          </aside>
          {selected && (
            <SalidaDetail
              key={selected.id}
              salida={selected}
              priceBook={priceBook}
              stats={stats.find(row => row.name === selected.name)}
              knownNames={knownNames}
              learning={learning}
              levels={knownLevels(entries, selected.end, learning?.levels)}
              onTellLevel={onTellLevel}
              sizes={levelSizes(entries)}
              breaks={breakSessions(breaks, selected.start, selected.end + BREAK_AFTER_MS)}
              archived={archived}
              onStudy={onStudy}
              onName={onName}
              onDelete={async ids => {
                await onDelete(ids);
                setSelectedId(null);
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}

function SalidaRow({ salida, active, onSelect }: { salida: Salida; active: boolean; onSelect: () => void }) {
  const boss = salida.enemies[0];
  return (
    <button type="button" className={`dj-row${active ? ' active' : ''}`} onClick={onSelect}>
      <Thumb src={boss?.icon} name={salidaTitle(salida)} />
      <span className="dj-row-main">
        <span className={`dj-row-name${salida.name ? '' : ' unnamed'}`}>{salidaTitle(salida)}</span>
        <span className="dj-row-sub">
          {timeFormat.format(salida.start)} · {salida.durationMin} min
          {salida.fights > 1 ? ` · ${salida.fights} combates` : ''}
          {!salida.name && !salida.manual && salida.inDungeon !== false ? ' · sin nombre' : ''}
          {salida.inDungeon === false ? ' · fuera de mazmorra' : ''}
        </span>
      </span>
      {salida.inDungeon && <Castle size={13} className="dj-tower" aria-label="Mazmorra" />}
      {(salida.name || salida.stasisSeen) && <span className="dj-stasis"><WakfuElementIcon element="stasis" size={12} /> S{salida.stasis}</span>}
      <span className={`dj-result ${salida.victory ? 'win' : 'loss'}`} title={salida.victory ? 'Victoria' : 'Derrota'}>
        {salida.victory ? <Check size={13} /> : <X size={13} />}
      </span>
    </button>
  );
}

function SalidaDetail({
  salida,
  priceBook,
  stats,
  knownNames,
  learning,
  levels,
  sizes,
  breaks,
  onTellLevel,
  archived,
  onStudy,
  onName,
  onDelete,
}: {
  salida: Salida;
  priceBook?: ReadonlyMap<string, number>;
  levels: Map<string, number>;
  sizes: Map<number, number>;
  breaks: BreakSession[];
  onTellLevel?: (name: string, level: number, at: number) => Promise<void>;
  stats?: ReturnType<typeof dungeonStats>[number];
  knownNames: string[];
  learning?: JournalLearning;
  archived?: Set<string>;
  onStudy?: (keys: string[], label: string, focusKey?: string) => void;
  onName: (entryIds: string[], name: string, stasis: number) => Promise<void>;
  onDelete: (entryIds: string[]) => Promise<void>;
}) {
  const [editing, setEditing] = useState(!salida.name && !salida.manual && salida.inDungeon !== false);
  const keys = fightKeys(salida);
  const netKamas = priceBook ? estimateSalidaNetKamas(salida, priceBook) : null;
  const studyKeys = keys.filter(key => archived?.has(key));
  const canStudy = Boolean(onStudy) && studyKeys.length > 0;
  const study = (focus?: string) => onStudy?.(studyKeys, salidaTitle(salida), focus);
  const [name, setName] = useState(salida.name);
  const [stasis, setStasis] = useState(salida.stasis);
  const [saving, setSaving] = useState(false);
  const [armed, setArmed] = useState(false);
  const ids = salida.entries.map(entry => entry.id);
  const topDamage = salida.allies[0]?.damage || 1;
  const allyTotal = salida.allies.reduce((sum, ally) => sum + ally.damage, 0) || 1;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onName(ids, name, stasis);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="dj-detail">
      <header className="dj-head">
        {editing ? (
          <form className="dj-name-form" onSubmit={save}>
            <label className="dj-name-input">
              <span>¿Qué mazmorra era?</span>
              <input
                autoFocus
                list="dj-known-names"
                value={name}
                maxLength={80}
                placeholder="Ej. Jalatós, Tripulación del Pulpo…"
                onChange={event => {
                  setName(event.target.value);
                  const known = learning?.stasis[event.target.value.trim()];
                  if (known && !salida.stasisSeen) setStasis(known);
                }}
              />
              <datalist id="dj-known-names">{knownNames.map(known => <option key={known} value={known} />)}</datalist>
            </label>
            <div className="dj-stasis-pick" role="radiogroup" aria-label="Estasis">
              {Array.from({ length: 10 }, (_, index) => index + 1).map(level => (
                <button key={level} type="button" role="radio" aria-checked={stasis === level} className={stasis === level ? 'on' : ''} onClick={() => setStasis(level)}>
                  {level}
                </button>
              ))}
            </div>
            <div className="dj-name-actions">
              <button type="submit" className="dj-btn primary" disabled={!name.trim() || saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
              {salida.name && <button type="button" className="dj-btn" onClick={() => { setName(salida.name); setEditing(false); }}>Cancelar</button>}
            </div>
            {!salida.name && (
              <p className="dj-hint">
                {salida.stasisSeen ? `Vi la torre de mazmorra y la estasis ${salida.stasis} en pantalla. ` : salida.inDungeon ? 'Vi la torre de mazmorra en pantalla. ' : ''}
                Wakfu solo muestra el nombre al pasar el ratón por la torre: dímelo una vez y la próxima vez que aparezcan estos monstruos la salida se nombrará sola.
              </p>
            )}
          </form>
        ) : (
          <div className="dj-title">
            <h2>{salidaTitle(salida)}</h2>
            {(salida.name || salida.stasisSeen) && (
              <span className="dj-stasis big" title={salida.stasisSeen ? 'Leída en pantalla' : 'Indicada por ti'}>
                {salida.inDungeon && <Castle size={12} />} Estasis {salida.stasis}
              </span>
            )}
            {!salida.name && salida.inDungeon === false && <span className="dj-stasis big muted">Fuera de mazmorra</span>}
            {!salida.manual && (
              <button type="button" className="dj-icon" title="Cambiar nombre o estasis" aria-label="Editar nombre" onClick={() => setEditing(true)}>
                <Pencil size={14} />
              </button>
            )}
          </div>
        )}
        <p className="dj-when">
          {dayFormat.format(salida.start)} · {timeFormat.format(salida.start)}
          {!salida.manual && ` – ${timeFormat.format(salida.end)}`}
        </p>
      </header>

      <div className="dj-facts">
        <span className={salida.victory ? 'win' : 'loss'}>{salida.victory ? <Trophy size={14} /> : <X size={14} />} {salida.victory ? 'Victoria' : 'Derrota'}</span>
        <span><Clock size={14} /> {salida.durationMin} min</span>
        {salida.fights > 1 && <span><Swords size={14} /> {salida.fights} combates</span>}
        {salida.xp > 0 && <span><b>{num.format(salida.xp)}</b> XP</span>}
        {salida.kamas > 0 && <span className="gold"><b>{num.format(salida.kamas)}</b> kamas</span>}
        {salida.challenges.total > 0 && <span>Retos {salida.challenges.passed}/{salida.challenges.total}</span>}
        {canStudy && (
          <button type="button" className="dj-btn primary dj-study" onClick={() => study()} title="Abre estos combates en Combate con todo el desglose: hechizos, turnos, estados, curas…">
            <BarChart3 size={14} /> Estudiar en Combate
          </button>
        )}
      </div>

      {stats && stats.runs > 1 && (
        <div className="dj-history">
          <span className="dj-section-label">En {stats.name}</span>
          <span><b>{stats.runs}</b> salidas</span>
          <span><b>{Math.round((stats.wins / stats.runs) * 100)}%</b> victorias</span>
          {stats.bestMin !== null && <span>mejor <b>{stats.bestMin} min</b></span>}
          <span>media <b>{stats.avgMin} min</b></span>
          {stats.xpPerHour > 0 && <span><b>{compact.format(stats.xpPerHour)}</b> XP/h</span>}
          {stats.kamasPerHour > 0 && <span className="gold"><b>{compact.format(stats.kamasPerHour)}</b> kamas/h</span>}
        </div>
      )}

      {salida.allies.length > 0 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Equipo <small>barra dorada: daño · barra turquesa: progreso del nivel (o de lo que faltaba, si aún no conozco ese nivel)</small></h3>
          {salida.allies.map(ally => (
            <div key={ally.name} className="dj-ally">
              <Thumb src={ally.classIcon} name={ally.name} size={24} />
              <span className="dj-ally-name">
                {ally.name}
                <AllyProgress ally={ally} level={ally.level ?? levels.get(ally.name) ?? null} kills={salida.kills}
                  onTell={onTellLevel && !salida.manual ? level => onTellLevel(ally.name, level, salida.end) : undefined} />
              </span>
              <span className="dj-ally-bars">
                <span className="dj-ally-bar" title="Daño"><i style={{ width: `${Math.max(2, (ally.damage / topDamage) * 100)}%` }} /></span>
                <XpBar ally={ally} progress={levelProgress(ally.level ?? levels.get(ally.name) ?? null, ally.xpToNext, sizes)} level={ally.level ?? levels.get(ally.name) ?? null} />
              </span>
              <span className="dj-ally-num">
                <span title="Daño infligido y porcentaje del daño del equipo">{num.format(ally.damage)} <small>daño · {Math.round((ally.damage / allyTotal) * 100)}%</small></span>
                <small title="Media de segundos devueltos en los turnos registrados de la salida.">{formatTurnPace(ally.turnPace)}</small>
              </span>
            </div>
          ))}
        </section>
      )}

      {!salida.manual && (
        <section className="dj-block">
          <h3 className="dj-section-label" title="Compañeros identificados por avisos de grupo, aunque no atacaran.">Grupo de la salida</h3>
          {salida.party.length > 0 ? (
            <div className="dj-foes-wrap">
              {salida.party.map(name => <span key={name} className="dj-foe">{name}</span>)}
            </div>
          ) : <small>El registro no indicó quién estaba en el grupo.</small>}
        </section>
      )}

      {salida.devotionPoints > 0 && <p title="Puntos positivos de ciudadanía por Devoción vinculados a los combates de la salida.">
        <b>+{num.format(salida.devotionPoints)}</b> pts de ciudadanía
      </p>}

      {salida.entries.length > 1 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Combates</h3>
          {salida.entries.map((entry, index) => (
            <div
              key={entry.id}
              className={`dj-fight${entry.fight_key && archived?.has(entry.fight_key) && onStudy ? ' studyable' : ''}`}
              {...(entry.fight_key && archived?.has(entry.fight_key) && onStudy ? {
                role: 'button',
                tabIndex: 0,
                title: 'Ver este combate con todo el detalle',
                onClick: () => study(entry.fight_key),
                onKeyDown: (event: React.KeyboardEvent) => { if (event.key === 'Enter') study(entry.fight_key); },
              } : {})}
            >
              <span className="dj-fight-n">{index + 1}</span>
              <span className="dj-fight-foes">
                {(entry.enemies ?? []).map(enemy => (
                  <span key={enemy.name} className="dj-foe" title={enemy.name}>
                    <Thumb src={enemy.icon} name={enemy.name} size={20} />
                    {enemy.count > 1 ? `${enemy.count}× ` : ''}{enemy.name}
                  </span>
                ))}
              </span>
              <span className="dj-fight-meta">{entry.duration_min} min</span>
              <span className={`dj-result ${entry.outcome === 'victory' ? 'win' : 'loss'}`}>{entry.outcome === 'victory' ? <Check size={12} /> : <X size={12} />}</span>
            </div>
          ))}
        </section>
      )}

      {salida.challenges.total > 0 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Retos <small>quién tenía el turno cuando falló · Wakfu no nombra al culpable</small></h3>
          <div className="dj-challenges">
            {salida.entries.flatMap((entry, index) => (entry.challenges ?? []).map(challenge => (
              <span key={`${entry.id}:${challenge.name}`} className={`dj-challenge ${challenge.passed ? 'ok' : 'fail'}`} title={challengeMoment(challenge) ?? undefined}>
                {challenge.passed ? <Check size={12} /> : <X size={12} />}
                {salida.entries.length > 1 ? `${index + 1}. ` : ''}{challenge.name}
                {!challenge.passed && challenge.turnOf && <small> · {challenge.allyTurn ? '' : 'enemigo '}{challenge.turnOf}{challenge.spell ? ` (${challenge.spell})` : ''}</small>}
              </span>
            )))}
          </div>
        </section>
      )}

      {salida.entries.length === 1 && salida.enemies.length > 0 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Enemigos</h3>
          <div className="dj-foes-wrap">
            {salida.enemies.map(enemy => (
              <span key={enemy.name} className="dj-foe" title={enemy.name}>
                <Thumb src={enemy.icon} name={enemy.name} size={20} />
                {enemy.count > 1 ? `${enemy.count}× ` : ''}{enemy.name}
              </span>
            ))}
          </div>
        </section>
      )}

      {salida.loot.length > 0 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Botín <small title="El registro de Wakfu dice «Has recogido», sin nombrar al personaje.">del grupo · Wakfu no dice qué personaje lo recogió</small></h3>
          <div className="dj-loot">
            {salida.loot.map(item => (
              <span key={item.name} className="dj-item" title={item.name}>
                <Thumb src={item.icon} name={item.name} size={28} />
                <b>{item.quantity}</b>
                <span>{item.name}</span>
              </span>
            ))}
          </div>
        </section>
      )}

      {!salida.manual && (
        <section className="dj-block">
          <h3 className="dj-section-label">Consumido</h3>
          {salida.consumed.length === 0 ? (
            <small>Sin consumos registrados.</small>
          ) : (
            <div className="dj-loot">
              {salida.consumed.map(item => (
                <span key={item.name} className="dj-item" title={item.quantity > 0
                  ? 'Unidades descontadas del inventario según el registro.'
                  : 'Wakfu registró el uso. La cantidad descontada es desconocida.'}>
                  <Thumb src={item.icon} name={item.name} size={28} />
                  <b>{item.quantity > 0 ? item.quantity : `${item.uses} ${item.uses === 1 ? 'uso' : 'usos'}`}</b>
                  <span>{item.name}</span>
                </span>
              ))}
            </div>
          )}
          {netKamas !== null && <p title="Kamas y valor estimado del botín menos las pérdidas registradas, a precios del mercado local.">
            Ganancia neta estimada <b>{num.format(netKamas)} kamas</b>
          </p>}
        </section>
      )}

      {breaks.length > 0 && (
        <section className="dj-block">
          <h3 className="dj-section-label">Rotura después de la salida</h3>
          {breaks.map(session => <BreakRow key={session.start} session={session} />)}
        </section>
      )}

      {salida.manual && salida.entries[0].notes && (
        <section className="dj-block">
          <h3 className="dj-section-label">Notas</h3>
          <p className="dj-notes">{salida.entries[0].notes}</p>
        </section>
      )}

      <footer className="dj-foot">
        {armed ? (
          <>
            <span>¿Borrar esta salida{salida.fights > 1 ? ` y sus ${salida.fights} combates` : ''}?</span>
            <button type="button" className="dj-btn danger" onClick={() => void onDelete(ids)}>Borrar</button>
            <button type="button" className="dj-btn" onClick={() => setArmed(false)}>No</button>
          </>
        ) : (
          <button type="button" className="dj-btn ghost" onClick={() => setArmed(true)}><Trash2 size={13} /> Borrar salida</button>
        )}
      </footer>
    </article>
  );
}

function DungeonTable({ stats, onOpen }: { stats: ReturnType<typeof dungeonStats>; onOpen: (name: string) => void }) {
  if (stats.length === 0) {
    return (
      <div className="dj-empty">
        <BookOpen size={36} />
        <strong>Aún no hay mazmorras con nombre</strong>
        <p>Abre una salida en «Salidas» y elige su mazmorra para ver aquí tiempos, victorias y botín.</p>
      </div>
    );
  }
  return (
    <div className="dj-table" role="table" aria-label="Mazmorras">
      <div className="dj-table-head" role="row">
        <span>Mazmorra</span><span>Salidas</span><span>Victorias</span><span>Mejor</span><span>Media</span><span>XP/h</span><span>Kamas/h</span><span>Botín frecuente</span>
      </div>
      {stats.map(row => (
        <button type="button" key={row.name} className="dj-table-row" role="row" onClick={() => onOpen(row.name)}>
          <span className="dj-table-name">{row.name} <small>S{row.stasis}</small></span>
          <span>{row.runs}</span>
          <span>{Math.round((row.wins / row.runs) * 100)}%</span>
          <span>{row.bestMin !== null ? `${row.bestMin} min` : '—'}</span>
          <span>{row.avgMin} min</span>
          <span>{row.xpPerHour > 0 ? compact.format(row.xpPerHour) : '—'}</span>
          <span className="gold">{row.kamasPerHour > 0 ? compact.format(row.kamasPerHour) : '—'}</span>
          <span className="dj-table-loot">
            {row.loot.slice(0, 4).map(item => <Thumb key={item.name} src={item.icon} name={item.name} size={22} />)}
          </span>
        </button>
      ))}
    </div>
  );
}

function ManualForm({ knownNames, onClose, onAdd }: { knownNames: string[]; onClose: () => void; onAdd: (entry: DungeonEntry) => Promise<void> }) {
  const [dungeon, setDungeon] = useState('');
  const [stasis, setStasis] = useState(1);
  const [minutes, setMinutes] = useState('15');
  const [outcome, setOutcome] = useState<'victory' | 'defeat'>('victory');
  const [kamas, setKamas] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await onAdd({
        ...createDungeonEntry({ dungeon, stasis, durationMin: Number(minutes), outcome, kamasLoot: Number(kamas), notes }),
        source: 'manual',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <form className="dj-manual" onSubmit={submit}>
      <input list="dj-known-names-manual" placeholder="Mazmorra" value={dungeon} maxLength={80} onChange={event => setDungeon(event.target.value)} aria-label="Mazmorra" required />
      <datalist id="dj-known-names-manual">{knownNames.map(known => <option key={known} value={known} />)}</datalist>
      <label>S<input type="number" min={1} max={10} value={stasis} onChange={event => setStasis(Number(event.target.value))} aria-label="Estasis" /></label>
      <label><input type="number" min={0} max={999} value={minutes} onChange={event => setMinutes(event.target.value)} aria-label="Minutos" />min</label>
      <select value={outcome} onChange={event => setOutcome(event.target.value as 'victory' | 'defeat')} aria-label="Resultado">
        <option value="victory">Victoria</option>
        <option value="defeat">Derrota</option>
      </select>
      <label><input type="number" min={0} value={kamas} onChange={event => setKamas(event.target.value)} aria-label="Kamas" />K</label>
      <input placeholder="Notas (opcional)" value={notes} maxLength={240} onChange={event => setNotes(event.target.value)} aria-label="Notas" className="dj-manual-notes" />
      <button type="submit" className="dj-btn primary">Añadir</button>
      <button type="button" className="dj-icon" aria-label="Cerrar" onClick={onClose}><X size={15} /></button>
      {error && <p className="dj-error">{error}</p>}
    </form>
  );
}

export type ClearChoice = { detail: boolean; salidas: boolean; breaks: boolean; devotion: boolean };

function StorageNote({ entries, breaks, devotion, archived, usage, rows, onClear }: {
  entries: DungeonEntry[];
  breaks?: BreakEntry[];
  devotion?: DevotionEntry[];
  archived?: Set<string>;
  usage: () => Promise<{ fights: number; bytes: number }>;
  rows?: () => Promise<{ startedAt: number; bytes: number }[]>;
  onClear?: (range: HistoryRange, what: ClearChoice) => Promise<string>;
}) {
  const [info, setInfo] = useState<{ fights: number; bytes: number } | null>(null);
  const [stored, setStored] = useState<{ startedAt: number; bytes: number }[]>([]);
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState('older6');
  const [what, setWhat] = useState<ClearChoice>({ detail: true, salidas: false, breaks: false, devotion: false });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    let alive = true;
    void usage().then(next => { if (alive) setInfo(next); }).catch(() => undefined);
    if (rows) void rows().then(next => { if (alive) setStored(next); }).catch(() => undefined);
    return () => { alive = false; };
  }, [usage, rows, archived]);

  const [now] = useState(() => Date.now());
  const ranges = historyRanges(now);
  const chosen = ranges.find(item => item.id === period) ?? ranges[0];
  const inRange = (at: number) => at >= chosen.range.from && at <= chosen.range.to;
  const details = stored.filter(row => inRange(row.startedAt));
  const detailBytes = details.reduce((sum, row) => sum + row.bytes, 0);
  const salidaFights = entries.filter(entry => entry.source === 'auto' && inRange(entry.occurred_at)).length;
  const breakCount = (breaks ?? []).filter(entry => inRange(entry.at)).length;
  const devotionCount = (devotion ?? []).filter(entry => inRange(entry.at)).length;
  const nothing = !what.detail && !what.salidas && !what.breaks && !what.devotion;
  const empty = (!what.detail || details.length === 0) && (!what.salidas || salidaFights === 0) && (!what.breaks || breakCount === 0) && (!what.devotion || devotionCount === 0);

  return (
    <div className="dj-storage">
      <HardDrive size={13} />
      <span>{info && info.fights > 0 ? <>Detalle de <b>{info.fights}</b> combates · <b>{formatBytes(info.bytes)}</b></> : 'Sin detalle guardado'}</span>
      {onClear && <button type="button" className="dj-link" onClick={() => { setOpen(value => !value); setNote(''); }}>{open ? 'Cerrar' : 'Borrar historial'}</button>}
      {open && onClear && (
        <div className="dj-clear">
          <label className="dj-clear-period">
            <span>Periodo</span>
            <select value={period} onChange={event => setPeriod(event.target.value)}>
              {ranges.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="dj-check">
            <input type="checkbox" checked={what.detail} disabled={what.salidas} onChange={event => setWhat({ ...what, detail: event.target.checked })} />
            <span>Detalle de combates <small>{details.length} · {formatBytes(detailBytes)} · se conserva el resumen</small></span>
          </label>
          <label className="dj-check">
            <input type="checkbox" checked={what.salidas} onChange={event => setWhat({ ...what, salidas: event.target.checked, detail: event.target.checked || what.detail })} />
            <span>Salidas completas <small>{salidaFights} combates · con su detalle</small></span>
          </label>
          <label className="dj-check">
            <input type="checkbox" checked={what.breaks} onChange={event => setWhat({ ...what, breaks: event.target.checked })} />
            <span>Rotura <small>{breakCount} registros</small></span>
          </label>
          <label className="dj-check">
            <input type="checkbox" checked={what.devotion} onChange={event => setWhat({ ...what, devotion: event.target.checked })} />
            <span>Devoción fuera de combate <small>{devotionCount} avisos</small></span>
          </label>
          <p className="dj-hint">Las entradas que añadiste a mano no se borran.</p>
          <button type="button" className="dj-btn danger" disabled={busy || nothing || empty} onClick={async () => {
            setBusy(true);
            try {
              setNote(await onClear(chosen.range, what));
              setOpen(false);
            } finally {
              setBusy(false);
            }
          }}>{busy ? 'Borrando…' : `Borrar · ${chosen.label.toLocaleLowerCase('es')}`}</button>
        </div>
      )}
      {note && <small>{note}</small>}
    </div>
  );
}

function AllyProgress({ ally, level, kills, onTell }: { ally: SalidaAlly; level: number | null; kills: number; onTell?: (level: number) => Promise<void> }) {
  const forecast = levelForecast(ally, kills);
  const [asking, setAsking] = useState(false);
  const [value, setValue] = useState('');
  if (!ally.xp && !level) return null;
  return (
    <small className="dj-ally-xp">
      {level ? <b>Niv. {level}</b> : onTell && (asking ? (
        <form className="dj-level-form" onSubmit={async event => {
          event.preventDefault();
          const n = Number(value);
          if (Number.isInteger(n) && n >= 1 && n <= 300) {
            await onTell(n);
            setAsking(false);
          }
        }}>
          <input autoFocus type="number" min={1} max={300} value={value} onChange={event => setValue(event.target.value)} aria-label={`Nivel de ${ally.name}`} placeholder="219" />
          <button type="submit" className="dj-link">OK</button>
        </form>
      ) : (
        <button type="button" className="dj-link" title="Wakfu solo escribe el nivel cuando sube. Dímelo una vez y desde ahí llevo la cuenta." onClick={() => setAsking(true)}>Niv. ?</button>
      ))}
      {ally.levelsGained > 0 && <span className="up"><ArrowUp size={11} />{ally.levelsGained} {ally.levelsGained === 1 ? 'nivel' : 'niveles'}</span>}
      {ally.xp > 0 && <span>+{compact.format(ally.xp)} XP</span>}
      {ally.xpToNext ? (
        <span title="XP que le falta para el siguiente nivel, según el registro de Wakfu">
          faltan {compact.format(ally.xpToNext)}
          {forecast && forecast.enemies > 0 ? ` ≈ ${num.format(forecast.enemies)} enemigos` : ''}
          {forecast && forecast.salidas > 1 ? ` (${num.format(forecast.salidas)} salidas así)` : ''}
        </span>
      ) : null}
    </small>
  );
}

function BreakRow({ session }: { session: BreakSession }) {
  return (
    <div className="dj-break">
      <Hammer size={14} />
      <span className="dj-break-when">{timeFormat.format(session.start)}</span>
      <span><b>{num.format(session.objects)}</b> {session.objects === 1 ? 'objeto roto' : 'objetos rotos'}</span>
      <span className="dj-break-items">
        {session.items.map(item => (
          <span key={item.name} className="dj-item small" title={item.name}>
            <Thumb src={item.icon} name={item.name} size={20} />
            <b>{num.format(item.quantity)}</b> {item.name}
          </span>
        ))}
      </span>
    </div>
  );
}

function BreakView({ breaks }: { breaks?: BreakEntry[] }) {
  const sessions = breakSessions(breaks);
  if (sessions.length === 0) {
    return (
      <div className="dj-empty">
        <Hammer size={36} />
        <strong>Aún no has roto objetos con Elioscope abierto</strong>
        <p>Objetos rotos en Wakfu, con el Polvo y las Esquirlas obtenidas, por sesión y por día.</p>
      </div>
    );
  }
  const totals = new Map<string, { name: string; quantity: number; icon: string | null }>();
  let objects = 0;
  for (const session of sessions) {
    objects += session.objects;
    for (const item of session.items) {
      const seen = totals.get(item.name);
      if (seen) seen.quantity += item.quantity;
      else totals.set(item.name, { ...item });
    }
  }
  const days: { label: string; items: BreakSession[] }[] = [];
  for (const session of sessions) {
    const label = dayFormat.format(session.start);
    const last = days[days.length - 1];
    if (last?.label === label) last.items.push(session);
    else days.push({ label, items: [session] });
  }
  return (
    <div className="dj-breaks">
      <div className="dj-history">
        <span className="dj-section-label">En total</span>
        <span><b>{num.format(objects)}</b> objetos rotos</span>
        {[...totals.values()].sort((a, b) => b.quantity - a.quantity).map(item => (
          <span key={item.name}><b>{num.format(item.quantity)}</b> {item.name}</span>
        ))}
      </div>
      {days.map(day => (
        <section key={day.label} className="dj-block">
          <h3 className="dj-section-label">{day.label}</h3>
          {day.items.map(session => <BreakRow key={session.start} session={session} />)}
        </section>
      ))}
    </div>
  );
}

/**
 * XP toward the next level. The log gives the XP won and what is still missing,
 * not the size of the level, so the bar is the share of the missing XP this
 * salida covered; a level-up fills it.
 */
function XpBar({ ally, progress, level }: { ally: SalidaAlly; progress: { size: number; done: number } | null; level: number | null }) {
  if (ally.xp <= 0) return null;
  if (progress) {
    const percent = Math.floor(progress.done * 100);
    const title = `Nivel ${level}: ${percent}% hecho (${num.format(progress.size - (ally.xpToNext ?? 0))} de ${num.format(progress.size)} XP)`;
    return (
      <span className={`dj-xp-bar${ally.levelsGained > 0 ? ' up' : ''}`} title={title} aria-label={title}>
        <i style={{ width: `${Math.max(2, progress.done * 100)}%` }} />
        <em>{ally.levelsGained > 0 ? `↑ ${ally.levelsGained} · ` : ''}niv. {level} · {percent}%</em>
      </span>
    );
  }
  const up = ally.levelsGained > 0;
  const share = up ? 1 : ally.xpToNext ? ally.xp / (ally.xp + ally.xpToNext) : 0;
  const percent = Math.round(share * 100);
  const title = up
    ? `Subió ${ally.levelsGained} ${ally.levelsGained === 1 ? 'nivel' : 'niveles'} en esta salida`
    : ally.xpToNext
      ? `Esta salida cubrió el ${percent}% de la XP que le faltaba para subir`
      : `+${num.format(ally.xp)} XP`;
  return (
    <span className={`dj-xp-bar${up ? ' up' : ''}`} title={title} aria-label={title}>
      <i style={{ width: `${Math.max(2, share * 100)}%` }} />
      <em>{up ? `↑ ${ally.levelsGained} niv.` : ally.xpToNext ? `${percent}% de lo que faltaba` : ''}</em>
    </span>
  );
}
