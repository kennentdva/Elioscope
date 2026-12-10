'use client';

import { ArrowLeft, ArrowRight, Plus, Swords, Trash2, Wand2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { getTauriBridge, type NativeCombatState, type NativeFight } from './combat-native';
import { COMBO_MAX_PER_FIGHTER, COMBO_MAX_STEPS, comboFighters, comboName, seenSpells, usualTurn, type ComboPlan } from './combo-logic';

function SpellIcon({ name, icon }: { name: string; icon: string | null | undefined }) {
  const [broken, setBroken] = useState(false);
  if (!icon || broken) return <span className="combo-fb" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>;
  return <img src={icon} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
}

/**
 * Combate › Combos: the spell order for a character's turn, built from the spells the log has
 * seen them cast (so the names match). Saved in the desktop; the HUD lights the next step.
 */
export function ComboEditor({ fights, combos, onSaved, onStatus }: {
  fights: NativeFight[];
  combos: ComboPlan[];
  onSaved: (next: NativeCombatState) => void;
  onStatus: (message: string) => void;
}) {
  const fighters = useMemo(() => comboFighters(fights), [fights]);
  const [picked, setPicked] = useState<string | null>(null);
  const fighter = picked && fighters.includes(picked) ? picked : fighters[0];
  const spells = useMemo(() => (fighter ? seenSpells(fights, fighter) : []), [fights, fighter]);
  const usual = useMemo(() => (fighter ? usualTurn(fights, fighter) : []), [fights, fighter]);
  const mine = combos.filter(combo => combo.fighter === fighter);
  // The combo being edited, by name; a new one exists only here until its first spell is added.
  const [selected, setSelected] = useState<{ fighter: string; name: string } | null>(null);
  const [newName, setNewName] = useState<string | null>(null);
  // `fighter` is undefined until an ally is identified: `selected?.fighter === fighter` would then be true with nothing selected.
  const editing = selected && selected.fighter === fighter ? selected.name : (mine[0]?.name ?? '');
  const isDraft = !mine.some(combo => combo.name === editing) && mine.length > 0;
  const plan = mine.find(combo => combo.name === editing);
  const steps = plan?.steps ?? [];
  const label = editing.trim() || 'Principal';
  // Icon of a spell: seen in the fights, or kept with the combo (old fights may be gone).
  const describe = (name: string) => spells.find(spell => spell.name === name)?.description ?? null;
  const iconOf = (name: string) => spells.find(spell => spell.name === name)?.icon || plan?.icons[steps.indexOf(name)] || '';

  async function save(next: string[]) {
    const bridge = getTauriBridge();
    if (!bridge || !fighter) return;
    try {
      const state = await bridge.core.invoke<NativeCombatState>('combat_set_combo', {
        fighter, name: editing, steps: next, icons: next.map(iconOf),
      });
      onSaved(state);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : String(error));
    }
  }
  const move = (from: number, by: number) => {
    const to = from + by;
    if (to < 0 || to >= steps.length) return;
    const next = [...steps];
    [next[from], next[to]] = [next[to], next[from]];
    void save(next);
  };

  return (
    <details className="combo-editor">
      <summary><Swords size={15} aria-hidden="true" /> Combos <small>· el HUD ilumina el siguiente hechizo de tu turno</small></summary>
      {!fighters.length ? (
        <p className="combo-empty">Juega un combate: aquí saldrán tus personajes y los hechizos que lancen, con el nombre que usa el registro.</p>
      ) : (
        <div className="combo-body">
          <label className="combo-who">
            <span>Personaje</span>
            <select value={fighter} onChange={event => setPicked(event.target.value)}>
              {fighters.map(name => (
                <option key={name} value={name}>{name}{(() => {
                  const count = combos.filter(combo => combo.fighter === name).length;
                  return count ? ` · ${count} combo${count === 1 ? '' : 's'}` : '';
                })()}</option>
              ))}
            </select>
          </label>

          <div className="combo-tabs" role="tablist" aria-label={`Combos de ${fighter}`}>
            {mine.map(combo => (
              <button key={combo.name} type="button" role="tab" aria-selected={combo.name === editing}
                onClick={() => { setSelected({ fighter: fighter!, name: combo.name }); setNewName(null); }}>
                {comboName(combo)} <small>{combo.steps.length}</small>
              </button>
            ))}
            {isDraft && <button type="button" role="tab" aria-selected="true">{label} <small>nuevo</small></button>}
            {newName === null ? (
              mine.length > 0 && mine.length < COMBO_MAX_PER_FIGHTER && !isDraft && (
                <button type="button" className="combo-new" onClick={() => setNewName('')}><Plus size={13} /> Otro combo</button>
              )
            ) : (
              <form className="combo-new-form" onSubmit={event => {
                event.preventDefault();
                const name = newName.trim().slice(0, 30);
                if (!name) return;
                if (mine.some(combo => comboName(combo).toLowerCase() === name.toLowerCase())) {
                  onStatus(`${fighter} ya tiene un combo «${name}».`);
                  return;
                }
                setSelected({ fighter: fighter!, name });
                setNewName(null);
              }}>
                <input autoFocus value={newName} maxLength={30} placeholder="Nombre: Un enemigo, Grupo, Jefe…" aria-label="Nombre del combo"
                  onChange={event => setNewName(event.target.value)} />
                <button type="submit" className="button primary compact">Crear</button>
                <button type="button" className="button ghost compact" onClick={() => setNewName(null)}>Cancelar</button>
              </form>
            )}
          </div>
          {mine.length > 1 && <p className="combo-hint">En el turno, el HUD empieza con «{comboName(mine[0])}» y cambia solo al combo que mejor siga tus lanzamientos.</p>}

          <div className="combo-plan" aria-label={`Combo ${label} de ${fighter}`}>
            {steps.length === 0 && <p className="combo-empty">{isDraft ? `Combo «${label}» vacío.` : 'Sin combo.'} Pulsa hechizos de abajo en el orden en que los lanzas.</p>}
            <ol>
              {steps.map((step, index) => (
                <li key={`${step}-${index}`}>
                  <span className="combo-tile"><SpellIcon name={step} icon={iconOf(step)} /><b>{index + 1}</b></span>
                  <span className="combo-name" title={describe(step) ?? undefined}>{step}</span>
                  <span className="combo-actions">
                    <button type="button" aria-label={`Antes: ${step}`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowLeft size={13} /></button>
                    <button type="button" aria-label={`Después: ${step}`} disabled={index === steps.length - 1} onClick={() => move(index, 1)}><ArrowRight size={13} /></button>
                    <button type="button" aria-label={`Quitar ${step}`} onClick={() => void save(steps.filter((_, at) => at !== index))}><X size={13} /></button>
                  </span>
                </li>
              ))}
            </ol>
            <div className="combo-row">
              {usual.length > 0 && usual.join() !== steps.join() && (
                <button type="button" className="button ghost compact" onClick={() => void save(usual)}>
                  <Wand2 size={14} /> Usar mi turno habitual ({usual.length})
                </button>
              )}
              {steps.length > 0 && (
                <button type="button" className="button ghost compact" onClick={() => { void save([]); setSelected(null); }}>
                  <Trash2 size={14} /> Borrar «{label}»
                </button>
              )}
            </div>
          </div>

          <div className="combo-spells">
            <p>Hechizos que {fighter} ha lanzado {steps.length >= COMBO_MAX_STEPS && <em>· máximo {COMBO_MAX_STEPS} pasos</em>}</p>
            <div>
              {spells.map(spell => (
                <button key={spell.name} type="button" disabled={steps.length >= COMBO_MAX_STEPS}
                  onClick={() => void save([...steps, spell.name])} title={`Añadir ${spell.name} (${spell.casts} veces)${spell.description ? `\n${spell.description}` : ''}`}>
                  <span className="combo-tile"><SpellIcon name={spell.name} icon={spell.icon} /></span>
                  {spell.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </details>
  );
}
