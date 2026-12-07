'use client';

import type { CharacterSheet } from './character-sheet-logic';
import { fmt } from './builder-logic';
import { WakfuElementIcon, WakfuIcon, type WakfuStatIconKey } from './wakfu-icons';

const main: [string, string, WakfuStatIconKey][] = [['hp', 'PdV', 'hp'], ['ap', 'PA', 'ap'], ['mp', 'PM', 'mp'], ['wp', 'PW', 'wp']];
const elementRows = [['fire', 'Fuego'], ['water', 'Agua'], ['earth', 'Tierra'], ['air', 'Aire']] as const;
const fight: [string, string, string?][] = [
  ['critical', 'Golpe crítico', '%'], ['block', 'Anticipación', '%'], ['range', 'Alcance'], ['initiative', 'Iniciativa'],
  ['dodge', 'Esquiva'], ['tackle', 'Placaje'], ['willpower', 'Voluntad'],
];
const secondary: [string, string, string?][] = [
  ['mastery_critical', 'Dominio crítico'], ['mastery_rear', 'Dominio espalda'], ['mastery_melee', 'Dominio melé'],
  ['mastery_distance', 'Dominio distancia'], ['mastery_heal', 'Dominio cura'], ['mastery_berserk', 'Dominio berserker'],
  ['res_critical', 'Resistencia crítica'], ['res_rear', 'Resistencia espalda'],
  ['armor_given', 'Armadura dada', '%'], ['armor_received', 'Armadura recibida', '%'], ['wisdom', 'Sabiduría'], ['prospecting', 'Prospección'],
];

function Delta({ now, then, unit = '' }: { now: number; then?: number; unit?: string }) {
  if (then === undefined || then === now) return null;
  const change = then - now;
  return <em className="sheet-delta" data-sign={Math.sign(change)}>{change > 0 ? '+' : ''}{fmt(change)}{unit}</em>;
}

/** Wakfu's character sheet: what the set gives, and what the hovered piece would change. */
export function CharacterSheetView({ sheet, after }: { sheet: CharacterSheet; after?: CharacterSheet | null }) {
  const value = (s: CharacterSheet | null | undefined, key: string) => s ? s.values[key] ?? 0 : undefined;
  const rows = (list: [string, string, string?][], showZero: boolean) => list
    .filter(([key]) => showZero || value(sheet, key) || value(after, key))
    .map(([key, label, unit]) => (
      <div key={key}><dt>{label}</dt><dd>{fmt(value(sheet, key) ?? 0)}{unit}<Delta now={value(sheet, key) ?? 0} then={value(after, key)} unit={unit} /></dd></div>
    ));
  const extra = rows(secondary, false);
  return (
    <div className="character-sheet">
      <div className="sheet-main">
        {main.map(([key, label, icon]) => (
          <div key={key} className="sheet-main-cell" title={label}>
            <WakfuIcon icon={icon} size={18} />
            <strong>{fmt(value(sheet, key) ?? 0)}</strong>
            <Delta now={value(sheet, key) ?? 0} then={value(after, key)} />
          </div>
        ))}
      </div>
      <table className="sheet-elements">
        <thead><tr><th /><th>Dominio</th><th>Resistencia</th></tr></thead>
        <tbody>
          {elementRows.map(([element, label], index) => (
            <tr key={element}>
              <th><WakfuElementIcon element={element} size={15} title={label} /></th>
              <td>{fmt(sheet.mastery[index])}<Delta now={sheet.mastery[index]} then={after?.mastery[index]} /></td>
              <td>{fmt(sheet.resistance[index])} <small>({sheet.resistancePercent[index]} %)</small>
                <Delta now={sheet.resistancePercent[index]} then={after?.resistancePercent[index]} unit=" %" /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="sheet-stats">{rows(fight, true)}</dl>
      {extra.length > 0 && <dl className="sheet-stats">{extra}</dl>}
    </div>
  );
}
