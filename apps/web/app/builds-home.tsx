'use client';

import { Check, GitCompare, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { playRoleIcons, playRoleNames, playRoles, type PlayRole } from './builder-data';
import { BREED_NAMES, WakfuCharacteristicIcon, WakfuClassPortrait } from './wakfu-icons';
import { teamNeeds } from './team-comp';

export type NewBuild = { title: string; level: number; job: number; roles: PlayRole[]; sex?: 0 | 1 };
const classesByName = Object.entries(BREED_NAMES).map(([id, name]) => ({ id: Number(id), name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'));
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Main sheet numbers shown on a build card (gear, shards, points and sheet passives included). */
export type BuildCardStats = {
  ap: number; mp: number; range: number; wp: number; hp: number; mastery: number; heal: number;
  resistance: number; critical: number; block: number;
};
export type BuildCard = {
  id: string; title: string; level: number; pieces: number; active: boolean;
  job?: number; roles?: PlayRole[]; sex?: 0 | 1; stats?: BuildCardStats;
};

const n = (value: number) => Math.round(value).toLocaleString('es');
/** One stat with the game's own characteristic icon; the name stays in the tooltip. */
const statLine = (icon: string, label: string, value: string) =>
  <span title={label}><WakfuCharacteristicIcon code={icon} size={15} alt={label} /> <b>{value}</b></span>;

/**
 * Entry of the Constructor, like the «Builds» column of Wakfu: the player picks a build
 * (or makes a new one) before the equipment, spells and characteristics open.
 */
export function BuildsHome({ builds, usual = [], disabled, onOpen, onCreate, onSex, onDelete }: {
  builds: BuildCard[];
  /** Classes you usually fight with (Diario), to show who in your group fills a need. */
  usual?: number[];
  disabled: boolean;
  onOpen: (id: string) => void;
  onCreate: (build: NewBuild) => void;
  onSex: (id: string, sex: 0 | 1) => void;
  /** Deletes a build; the last one can't go (the button is hidden then). */
  onDelete: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [compare, setCompare] = useState<string[]>([]);
  // Deleting takes two clicks on the same button: the first one only arms it for 4 s.
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  const toggleCompare = (id: string) => setCompare(current => current.includes(id)
    ? current.filter(entry => entry !== id) : [...current, id].slice(-2));
  const compared = compare.map(id => builds.find(build => build.id === id)).filter((build): build is BuildCard => Boolean(build));
  // Class faces come from the player's own Wakfu install through the desktop app.
  const [portraitBase, setPortraitBase] = useState<string | null>(null);
  useEffect(() => {
    getTauriBridge()?.core.invoke<string | null>('combat_portrait_base').then(setPortraitBase).catch(() => {});
  }, []);
  const [draft, setDraft] = useState<{ title: string; level: string; job?: number; roles: PlayRole[]; sex?: 0 | 1; classQuery: string } | null>(null);
  const draftLevel = Number(draft?.level);
  const levelOk = Number.isInteger(draftLevel) && draftLevel >= 1 && draftLevel <= 245;
  const canCreate = Boolean(draft && levelOk && draft.job && draft.roles.length);
  const needle = query.trim().toLocaleLowerCase('es');
  const shown = builds.filter(build => !needle || build.title.toLocaleLowerCase('es').includes(needle));
  const nextTitle = () => {
    const taken = new Set(builds.map(build => build.title));
    let n = builds.length + 1;
    while (taken.has(`Build ${n}`)) n++;
    return `Build ${n}`;
  };
  return (
    <section className="builds-home panel" aria-label="Builds">
      <header className="builds-home-head">
        <h2>Builds <small>({builds.length})</small></h2>
        <label className="search builds-search">
          <Search size={15} aria-hidden="true" />
          <input type="search" aria-label="Buscar build" placeholder="Buscar" value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </header>
      {compared.length === 2 && <BuildCompare a={compared[0]} b={compared[1]} onClose={() => setCompare([])} />}
      {compared.length === 1 && <p className="sheet-note">Elige otra build con <GitCompare size={13} aria-hidden="true" /> para compararlas.</p>}
      <ul className="builds-grid">
        {shown.map(build => {
          const stats = build.stats;
          const needs = teamNeeds(build.roles, build.job, usual);
          return <li key={build.id} className="build-row">
            <button type="button" className="build-card" data-build={build.id} data-active={build.active} disabled={disabled} onClick={() => onOpen(build.id)}>
              <span className="build-card-class">{build.job ? <WakfuClassPortrait breedId={build.job} sex={build.sex ?? 0} base={portraitBase} size={52} /> : <span className="build-card-noclass">?</span>}</span>
              <span className="build-card-name">
                <strong>{build.title}</strong>
                <small>Niv. {build.level}{build.job ? ` · ${BREED_NAMES[build.job]}` : ''}{build.sex !== undefined ? ` · ${build.sex ? 'Mujer' : 'Hombre'}` : ''} · {build.pieces}/15 piezas</small>
                <small>{build.roles?.length ? build.roles.map(role => playRoleNames[role]).join(', ') : 'Sin rol elegido'}</small>
                {build.active && <span className="build-card-active"><Check size={12} /> Última abierta</span>}
              </span>
              {stats ? <span className="build-card-stats" aria-label="Estadísticas">
                {statLine('AP', 'PA', String(stats.ap))}{statLine('MP', 'PM', String(stats.mp))}
                {statLine('RANGE', 'Alcance', String(stats.range))}{statLine('WP', 'PW', String(stats.wp))}
                {statLine('HP', 'Puntos de vida', n(stats.hp))}{statLine('DMG_IN_PERCENT', 'Dominio total', n(stats.mastery))}
                {statLine('RES_IN_PERCENT', 'Resistencia (la más baja)', n(stats.resistance))}{statLine('FEROCITY', 'Golpe crítico', `${stats.critical}%`)}
                {stats.heal > 0 && statLine('HEAL_IN_PERCENT', 'Dominio de cura', n(stats.heal))}
                {stats.block > 0 && statLine('BLOCK', 'Anticipación', `${stats.block}%`)}
              </span> : <span className="build-card-stats" />}
              <span className="build-card-team">
                <small>Compo sugerida</small>
                {needs.map(need => <span key={need.role} className="build-card-need" data-usual={need.usual !== undefined || undefined}
                  title={need.usual !== undefined ? `${BREED_NAMES[need.usual]}, de tu grupo habitual` : need.classes.map(id => BREED_NAMES[id]).join(' o ')}>
                  {(need.usual !== undefined ? [need.usual] : need.classes).map(id => <WakfuClassPortrait key={id} breedId={id} base={portraitBase} size={22} />)}
                  {need.role}{need.usual !== undefined && <small> · tu grupo</small>}
                </span>)}
              </span>
            </button>
            <span className="build-card-sex" role="group" aria-label={`Sexo de ${build.title}`}>
              <button type="button" className="chip" aria-pressed={compare.includes(build.id)} title="Comparar con otra build"
                aria-label={`Comparar ${build.title}`} onClick={() => toggleCompare(build.id)}><GitCompare size={14} /></button>
              {([0, 1] as const).map(sex => <button key={sex} type="button" className="chip" aria-pressed={build.sex === sex} disabled={disabled}
                title={sex ? 'Mujer' : 'Hombre'} aria-label={sex ? 'Mujer' : 'Hombre'} onClick={() => onSex(build.id, sex)}>
                {build.job && portraitBase ? <WakfuClassPortrait breedId={build.job} sex={sex} base={portraitBase} size={24} /> : sex ? '♀' : '♂'}</button>)}
              {builds.length > 1 && <button type="button" className="chip build-delete" data-armed={armed === build.id || undefined} disabled={disabled}
                title={armed === build.id ? 'Pulsa otra vez para borrarla' : 'Borrar build'}
                aria-label={armed === build.id ? `Confirmar: borrar ${build.title}` : `Borrar ${build.title}`}
                onClick={() => { if (armed === build.id) { setArmed(null); onDelete(build.id); } else setArmed(build.id); }}>
                <Trash2 size={14} /></button>}
            </span>
          </li>;
        })}
        {!shown.length && <li className="sheet-note">No hay builds con ese nombre.</li>}
      </ul>
      {draft ? (
        <form className="build-setup" aria-label="Nueva build" onSubmit={event => {
          event.preventDefault();
          if (canCreate && draft?.job) onCreate({ title: draft.title.trim() || nextTitle(), level: draftLevel, job: draft.job, roles: draft.roles, sex: draft.sex });
        }}>
          <h3>Nueva build</h3>
          <div className="build-setup-row">
            <label className="field"><span>Nombre</span>
              <input value={draft.title} placeholder={nextTitle()} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
            <label className="field build-setup-level"><span>Nivel *</span>
              <input type="number" min={1} max={245} inputMode="numeric" required placeholder="1–245" value={draft.level} autoFocus
                aria-invalid={draft.level !== '' && !levelOk} onChange={event => setDraft({ ...draft, level: event.target.value })} /></label>
          </div>
          <fieldset className="build-setup-classes">
            <legend>Clase * {draft.job && <b>· {BREED_NAMES[draft.job]}</b>}</legend>
            <label className="search"><Search size={14} aria-hidden="true" />
              <input type="search" aria-label="Buscar clase" placeholder="Buscar clase" value={draft.classQuery}
                onChange={event => setDraft({ ...draft, classQuery: event.target.value })} /></label>
            <div className="class-grid" role="radiogroup" aria-label="Clase">
              {classesByName.filter(entry => !draft.classQuery || fold(entry.name).includes(fold(draft.classQuery))).map(entry => (
                <button key={entry.id} type="button" role="radio" aria-checked={draft.job === entry.id} className="class-choice"
                  onClick={() => setDraft({ ...draft, job: entry.id })}>
                  <WakfuClassPortrait breedId={entry.id} sex={draft.sex ?? 0} base={portraitBase} size={34} /><span>{entry.name}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Sexo <small>(opcional)</small></legend>
            <div className="chip-row">
              {([0, 1] as const).map(sex => <button key={sex} type="button" className="chip" aria-pressed={draft.sex === sex}
                onClick={() => setDraft({ ...draft, sex: draft.sex === sex ? undefined : sex })}>{sex ? '♀ Mujer' : '♂ Hombre'}</button>)}
            </div>
          </fieldset>
          <fieldset>
            <legend>Rol * <small>(uno o varios)</small></legend>
            <div className="chip-row">
              {playRoles.map(role => {
                const pressed = draft.roles.includes(role);
                return <button key={role} type="button" className="chip" aria-pressed={pressed}
                  onClick={() => setDraft({ ...draft, roles: pressed ? draft.roles.filter(r => r !== role) : [...draft.roles, role] })}>
                  <WakfuCharacteristicIcon code={playRoleIcons[role]} size={16} />{playRoleNames[role]}</button>;
              })}
            </div>
          </fieldset>
          <p className="hint">Con nivel, clase y rol el Armador ya sabe qué buscar: objetivos típicos, características y elementos. Todo se puede cambiar después dentro de la build.</p>
          <div className="sheet-actions">
            <button type="button" className="button ghost compact" onClick={() => setDraft(null)}>Cancelar</button>
            <button type="submit" className="button primary compact" disabled={disabled || !canCreate}>Crear build</button>
          </div>
        </form>
      ) : (
        <button type="button" className="button primary builds-new" disabled={disabled} onClick={() => setDraft({ title: '', level: '', roles: [], classQuery: '' })}>
          <Plus size={16} /> Nuevo
        </button>
      )}
    </section>
  );
}

const compareRows: { key: keyof BuildCardStats; label: string; icon: string; percent?: boolean }[] = [
  { key: 'ap', label: 'PA', icon: 'AP' }, { key: 'mp', label: 'PM', icon: 'MP' },
  { key: 'range', label: 'Alcance', icon: 'RANGE' }, { key: 'wp', label: 'PW', icon: 'WP' },
  { key: 'hp', label: 'Puntos de vida', icon: 'HP' }, { key: 'mastery', label: 'Dominio total', icon: 'DMG_IN_PERCENT' },
  { key: 'heal', label: 'Dominio de cura', icon: 'HEAL_IN_PERCENT' },
  { key: 'resistance', label: 'Resistencia (la más baja)', icon: 'RES_IN_PERCENT' },
  { key: 'critical', label: 'Golpe crítico', icon: 'FEROCITY', percent: true },
  { key: 'block', label: 'Anticipación', icon: 'BLOCK', percent: true },
];

/** Two builds side by side; the difference says which one has more (▲) or less (▼) of each stat. */
function BuildCompare({ a, b, onClose }: { a: BuildCard; b: BuildCard; onClose: () => void }) {
  if (!a.stats || !b.stats) return null;
  const show = (value: number, percent?: boolean) => `${n(value)}${percent ? '%' : ''}`;
  return (
    <section className="build-compare" aria-label="Comparar builds">
      <header><strong>Comparar</strong>
        <button type="button" className="icon-button" aria-label="Cerrar comparación" onClick={onClose}><X size={14} /></button></header>
      <table>
        <thead><tr><th scope="col">Stat</th><th scope="col">{a.title}</th><th scope="col">{b.title}</th><th scope="col">{b.title} − {a.title}</th></tr></thead>
        <tbody>
          {compareRows.filter(row => a.stats![row.key] || b.stats![row.key]).map(row => {
            const diff = b.stats![row.key] - a.stats![row.key];
            return <tr key={row.key}>
              <th scope="row"><WakfuCharacteristicIcon code={row.icon} size={15} /> {row.label}</th>
              <td>{show(a.stats![row.key], row.percent)}</td>
              <td>{show(b.stats![row.key], row.percent)}</td>
              <td data-diff={diff > 0 ? 'up' : diff < 0 ? 'down' : 'same'}>{diff === 0 ? '=' : `${diff > 0 ? '▲ +' : '▼ '}${show(diff, row.percent)}`}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </section>
  );
}
