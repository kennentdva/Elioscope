'use client';

import { Check, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { playRoleNames, playRoles, type PlayRole } from './builder-data';
import { BREED_NAMES, WakfuBreedIcon } from './wakfu-icons';

export type NewBuild = { title: string; level: number; job: number; roles: PlayRole[] };
const classesByName = Object.entries(BREED_NAMES).map(([id, name]) => ({ id: Number(id), name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'));
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export type BuildCard = { id: string; title: string; level: number; pieces: number; active: boolean };

/**
 * Entry of the Constructor, like the «Builds» column of Wakfu: the player picks a build
 * (or makes a new one) before the equipment, spells and characteristics open.
 */
export function BuildsHome({ builds, disabled, onOpen, onCreate }: {
  builds: BuildCard[];
  disabled: boolean;
  onOpen: (id: string) => void;
  onCreate: (build: NewBuild) => void;
}) {
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<{ title: string; level: string; job?: number; roles: PlayRole[]; classQuery: string } | null>(null);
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
      <ul className="builds-grid">
        {shown.map(build => (
          <li key={build.id}>
            <button type="button" className="build-card" data-build={build.id} data-active={build.active} disabled={disabled} onClick={() => onOpen(build.id)}>
              <strong>{build.title}</strong>
              <small>Niv. {build.level} · {build.pieces}/15 piezas</small>
              {build.active && <span className="build-card-active"><Check size={12} /> Última abierta</span>}
            </button>
          </li>
        ))}
        {!shown.length && <li className="sheet-note">No hay builds con ese nombre.</li>}
      </ul>
      {draft ? (
        <form className="build-setup" aria-label="Nueva build" onSubmit={event => {
          event.preventDefault();
          if (canCreate && draft?.job) onCreate({ title: draft.title.trim() || nextTitle(), level: draftLevel, job: draft.job, roles: draft.roles });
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
                  <WakfuBreedIcon breedId={entry.id} size={26} /><span>{entry.name}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Rol * <small>(uno o varios)</small></legend>
            <div className="chip-row">
              {playRoles.map(role => {
                const pressed = draft.roles.includes(role);
                return <button key={role} type="button" className="chip" aria-pressed={pressed}
                  onClick={() => setDraft({ ...draft, roles: pressed ? draft.roles.filter(r => r !== role) : [...draft.roles, role] })}>{playRoleNames[role]}</button>;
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
