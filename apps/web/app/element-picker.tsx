'use client';

import type { Characteristics, PieceEnchantment } from './builder-data';
import { fmt } from './builder-logic';
import { chosenElements, type UsualElements } from './enchantments-logic';
import { WakfuElementIcon } from './wakfu-icons';

const choices = [
  { id: 0, key: 'fire', label: 'Fuego' }, { id: 1, key: 'water', label: 'Agua' },
  { id: 2, key: 'earth', label: 'Tierra' }, { id: 3, key: 'air', label: 'Aire' },
] as const;

/**
 * «Dominio/Resistencia de N elementos» of one piece, one compact row each: the elements you
 * marked, or (dimmed) the ones you usually pick, as the game offers them. Touching an element
 * fixes the choice starting from what is shown.
 */
export function ElementPicker({ characteristics, enchantment, usual, disabled, onChange }: {
  characteristics?: Characteristics;
  enchantment?: PieceEnchantment;
  usual: UsualElements;
  disabled?: boolean;
  onChange: (next: PieceEnchantment) => void;
}) {
  const spreads = [
    ...(characteristics?.random_masteries ?? []).slice(0, 1).map(spread => ({ ...spread, kind: 'masteryElements' as const, label: 'Dominio', usual: usual.mastery })),
    ...(characteristics?.random_resistances ?? []).slice(0, 1).map(spread => ({ ...spread, kind: 'resistanceElements' as const, label: 'Resistencia', usual: usual.resistance })),
  ];
  if (!spreads.length) return null;
  const current: PieceEnchantment = enchantment ?? { sockets: [] };
  return (
    <div className="element-picker">
      {spreads.map(spread => {
        const marked = current[spread.kind];
        const shown = chosenElements(marked, spread.usual, spread.elements);
        const on = shown.elements ?? marked ?? [];
        const state = shown.predicted ? 'predicho, toca para fijar' : on.length === spread.elements ? '' : `elige ${spread.elements}`;
        return (
          <div key={spread.kind} className="element-pick" role="group" aria-label={`${spread.label} de ${spread.elements} elementos`} data-predicted={shown.predicted || undefined}>
            <span>{fmt(spread.value)} {spread.label}{state && <small> · {state}</small>}</span>
            {choices.map(({ id, key, label }) => {
              const pressed = on.includes(id);
              return (
                <button key={id} type="button" className="element-toggle" aria-pressed={pressed} disabled={disabled}
                  aria-label={`${label} (${spread.label.toLowerCase()})`} title={label}
                  onClick={() => onChange({ ...current, [spread.kind]: pressed ? on.filter(e => e !== id) : [...on, id].slice(-spread.elements).sort() })}>
                  <WakfuElementIcon element={key} size={16} />
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
