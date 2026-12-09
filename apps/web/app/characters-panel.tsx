'use client';

import { Check, ChevronDown, Pencil, Plus, Trash2, UserRound, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { BREED_NAMES, WakfuClassPortrait } from './wakfu-icons';
import { groupCharacters, type Character, type CharacterDraft } from './characters-logic';
import { usePortraitBase } from './wakfu-skin';

const classesByName = Object.entries(BREED_NAMES).map(([id, name]) => ({ id: Number(id), name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'es'));

export function CharacterFace({ character, base, size }: { character?: Character; base: string | null; size: number }) {
  if (!character?.job) return <span className="char-face-empty" style={{ width: size, height: size }}><UserRound size={Math.round(size * .6)} aria-hidden="true" /></span>;
  return <WakfuClassPortrait breedId={character.job} sex={character.sex ?? 0} base={base} size={size} />;
}

const characterLine = (character: Character) =>
  [character.job ? BREED_NAMES[character.job] : null, character.level ? `Niv. ${character.level}` : null].filter(Boolean).join(' · ');

/** Top bar: who you are playing now. Everything (Guía, Oficios, inventory) follows this choice. */
export function CharacterSwitcher({ characters, activeId, onChoose, onManage, disabled }: {
  characters: Character[]; activeId?: string; onChoose: (id: string | undefined) => void; onManage: () => void; disabled?: boolean;
}) {
  const base = usePortraitBase();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', escape); };
  }, [open]);
  const active = characters.find(character => character.id === activeId);
  return (
    <div className="char-switch" ref={box}>
      <button type="button" className="char-switch-button" aria-haspopup="menu" aria-expanded={open} disabled={disabled}
        title={active ? `Jugando con ${active.name}` : 'Elige con qué personaje juegas'} onClick={() => setOpen(!open)}>
        <CharacterFace character={active} base={base} size={26} />
        <span className="char-switch-name">{active?.name ?? (characters.length ? 'Sin personaje' : 'Personajes')}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="char-menu" role="menu" aria-label="Personajes">
          {groupCharacters(characters).map(account => (
            <div key={account.account} className="char-menu-account">
              <p className="char-menu-head">{account.account}</p>
              {account.servers.map(server => (
                <div key={server.server}>
                  <p className="char-menu-server">{server.server}</p>
                  {server.characters.map(character => (
                    <button key={character.id} type="button" role="menuitemradio" aria-checked={character.id === activeId} className="char-menu-item"
                      onClick={() => { setOpen(false); onChoose(character.id); }}>
                      <CharacterFace character={character} base={base} size={30} />
                      <span><strong>{character.name}</strong><small>{characterLine(character)}</small></span>
                      {character.id === activeId && <Check size={14} aria-hidden="true" />}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ))}
          {characters.length > 0 && (
            <button type="button" role="menuitemradio" aria-checked={!activeId} className="char-menu-item char-menu-none" onClick={() => { setOpen(false); onChoose(undefined); }}>
              <CharacterFace base={base} size={30} /><span><strong>Sin personaje</strong><small>Builds para otros o de prueba</small></span>
            </button>
          )}
          <button type="button" className="button ghost compact char-menu-manage" onClick={() => { setOpen(false); onManage(); }}>
            <Pencil size={13} /> {characters.length ? 'Gestionar personajes' : 'Añadir mis personajes'}
          </button>
        </div>
      )}
    </div>
  );
}

type Draft = { name: string; job?: number; sex?: 0 | 1; level: string; account: string; server: string; takeShown: boolean };

/**
 * «Mis personajes» in Builds: account › server › characters, with add, edit and delete.
 * Names seen in the Diario are suggested.
 */
export function CharactersManager({ characters, activeId, suggestions, hasLooseProgress, onAdd, onEdit, onRemove, onChoose, disabled }: {
  characters: Character[];
  activeId?: string;
  suggestions: string[];
  /** Job levels or inventory typed before having characters (offered to the new one). */
  hasLooseProgress: boolean;
  onAdd: (draft: CharacterDraft, takeShown: boolean) => void;
  onEdit: (id: string, draft: CharacterDraft) => void;
  onRemove: (id: string) => void;
  onChoose: (id: string) => void;
  disabled?: boolean;
}) {
  const base = usePortraitBase();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(timer);
  }, [armed]);
  const accounts = [...new Set(characters.map(character => character.account))];
  const servers = [...new Set(characters.map(character => character.server))];
  const last = characters.at(-1);
  const blank = (): Draft => ({ name: '', level: '', account: last?.account ?? 'Mi cuenta', server: last?.server ?? '', takeShown: !characters.length && hasLooseProgress });
  const level = Number(draft?.level);
  const levelOk = !draft?.level || (Number.isInteger(level) && level >= 1 && level <= 245);
  const canSave = Boolean(draft && draft.name.trim() && levelOk && draft.server.trim());
  const save = () => {
    if (!draft || !canSave) return;
    const value: CharacterDraft = { name: draft.name, job: draft.job, sex: draft.sex, level: draft.level ? level : undefined, account: draft.account, server: draft.server };
    if (editing) onEdit(editing, value); else onAdd(value, draft.takeShown);
    setDraft(null);
    setEditing(null);
  };
  return (
    <section className="chars-panel" aria-labelledby="chars-title">
      <header className="chars-head">
        <h2 id="chars-title">Mis personajes <small>({characters.length})</small></h2>
        {!draft && <button type="button" className="button secondary compact" disabled={disabled} onClick={() => { setEditing(null); setDraft(blank()); }}><Plus size={14} /> Personaje</button>}
      </header>
      {!characters.length && !draft && (
        <p className="sheet-note">Añade los personajes con los que juegas. Cada uno tendrá sus oficios, su inventario y sus builds; el banco se comparte por cuenta y servidor, como en Wakfu.</p>
      )}
      {groupCharacters(characters).map(account => (
        <div key={account.account} className="chars-account">
          <h3>{account.account}</h3>
          {account.servers.map(server => (
            <div key={server.server} className="chars-server">
              <p className="chars-server-name">{server.server}</p>
              <ul className="chars-list">
                {server.characters.map(character => (
                  <li key={character.id} className="chars-item" data-active={character.id === activeId || undefined}>
                    <button type="button" className="chars-open" disabled={disabled} title="Jugar con este personaje" onClick={() => onChoose(character.id)}>
                      <CharacterFace character={character} base={base} size={42} />
                      <span><strong>{character.name}</strong><small>{character.id === activeId && <b className="chars-now"><Check size={11} /> Ahora · </b>}{characterLine(character) || 'Sin clase'}</small></span>
                    </button>
                    <button type="button" className="chip" aria-label={`Editar ${character.name}`} title="Editar" disabled={disabled}
                      onClick={() => { setEditing(character.id); setDraft({ name: character.name, job: character.job, sex: character.sex, level: character.level ? String(character.level) : '', account: character.account, server: character.server, takeShown: false }); }}>
                      <Pencil size={13} /></button>
                    <button type="button" className="chip build-delete" data-armed={armed === character.id || undefined} disabled={disabled}
                      aria-label={armed === character.id ? `Confirmar: borrar ${character.name}` : `Borrar ${character.name}`}
                      title={armed === character.id ? 'Pulsa otra vez. Sus builds pasan a «Otras builds»' : 'Borrar personaje'}
                      onClick={() => { if (armed === character.id) { setArmed(null); onRemove(character.id); } else setArmed(character.id); }}>
                      <Trash2 size={13} /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ))}
      {draft && (
        <form className="chars-form" aria-label={editing ? 'Editar personaje' : 'Nuevo personaje'} onSubmit={event => { event.preventDefault(); save(); }}>
          <h3>{editing ? 'Editar personaje' : 'Nuevo personaje'}</h3>
          <div className="chars-form-row">
            <label className="field"><span>Nombre en el juego *</span>
              <input value={draft.name} list="chars-suggest" required autoFocus maxLength={40} onChange={event => setDraft({ ...draft, name: event.target.value })} />
              <datalist id="chars-suggest">{suggestions.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="field"><span>Clase</span>
              <select value={draft.job ?? ''} onChange={event => setDraft({ ...draft, job: Number(event.target.value) || undefined })}>
                <option value="">—</option>
                {classesByName.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label className="field chars-level"><span>Nivel</span>
              <input type="number" min={1} max={245} inputMode="numeric" value={draft.level} aria-invalid={!levelOk}
                onChange={event => setDraft({ ...draft, level: event.target.value })} /></label>
            <div className="field"><span>Sexo</span>
              <div className="chip-row">
                {([0, 1] as const).map(sex => <button key={sex} type="button" className="chip" aria-pressed={draft.sex === sex}
                  onClick={() => setDraft({ ...draft, sex: draft.sex === sex ? undefined : sex })}>{sex ? '♀' : '♂'}</button>)}
              </div>
            </div>
          </div>
          <div className="chars-form-row">
            <label className="field"><span>Cuenta</span>
              <input value={draft.account} list="chars-accounts" maxLength={40} onChange={event => setDraft({ ...draft, account: event.target.value })} />
              <datalist id="chars-accounts">{accounts.map(name => <option key={name} value={name} />)}</datalist>
            </label>
            <label className="field"><span>Servidor *</span>
              <input value={draft.server} list="chars-servers" required maxLength={40} placeholder="Ogrest, Pandora…" onChange={event => setDraft({ ...draft, server: event.target.value })} />
              <datalist id="chars-servers">{servers.map(name => <option key={name} value={name} />)}</datalist>
            </label>
          </div>
          {!editing && hasLooseProgress && (
            <label className="check-line">
              <input type="checkbox" checked={draft.takeShown} onChange={event => setDraft({ ...draft, takeShown: event.target.checked })} />
              Darle los niveles de oficio y el inventario que ya tienes apuntados
            </label>
          )}
          <p className="hint">El nombre sirve para reconocerlo en tus combates. Los personajes de la misma cuenta y servidor comparten banco.</p>
          <div className="sheet-actions">
            <button type="button" className="button ghost compact" onClick={() => { setDraft(null); setEditing(null); }}><X size={13} /> Cancelar</button>
            <button type="submit" className="button primary compact" disabled={disabled || !canSave}>{editing ? 'Guardar' : 'Añadir'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
