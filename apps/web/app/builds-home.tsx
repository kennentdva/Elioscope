'use client';

import { Check, Plus, Search } from 'lucide-react';
import { useState } from 'react';

export type BuildCard = { id: string; title: string; level: number; pieces: number; active: boolean };

/**
 * Entry of the Constructor, like the «Builds» column of Wakfu: the player picks a build
 * (or makes a new one) before the equipment, spells and characteristics open.
 */
export function BuildsHome({ builds, disabled, onOpen, onCreate }: {
  builds: BuildCard[];
  disabled: boolean;
  onOpen: (id: string) => void;
  onCreate: (title: string) => void;
}) {
  const [query, setQuery] = useState('');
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
      <button type="button" className="button primary builds-new" disabled={disabled} onClick={() => onCreate(nextTitle())}>
        <Plus size={16} /> Nuevo
      </button>
    </section>
  );
}
