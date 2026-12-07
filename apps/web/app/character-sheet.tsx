'use client';

import type { CharacterSheet } from './character-sheet-logic';
import { fmt } from './builder-logic';
import { WakfuCharacteristicIcon, WakfuElementIcon, WakfuIcon, type WakfuStatIconKey } from './wakfu-icons';

type StatRow = [key: string, label: string, icon: string, unit?: string];

const main: [string, string, WakfuStatIconKey][] = [['hp', 'PdV', 'hp'], ['ap', 'PA', 'ap'], ['mp', 'PM', 'mp'], ['wp', 'PW', 'wp']];
const elementRows = [['fire', 'Fuego'], ['water', 'Agua'], ['earth', 'Tierra'], ['air', 'Aire']] as const;
const fight: StatRow[] = [
  ['critical', 'Golpe crítico', 'FEROCITY', '%'],
  ['block', 'Anticipación', 'BLOCK', '%'],
  ['range', 'Alcance', 'RANGE'],
  ['initiative', 'Iniciativa', 'INIT'],
  ['dodge', 'Esquiva', 'DODGE'],
  ['tackle', 'Placaje', 'TACKLE'],
  ['willpower', 'Voluntad', 'WILLPOWER'],
];
const secondary: StatRow[] = [
  ['damage_final', 'Daños infligidos', 'FINAL_DMG_IN_PERCENT', '%'],
  ['heals_final', 'Curas realizadas', 'FINAL_HEAL_IN_PERCENT', '%'],
  ['damage_indirect', 'Daño indirecto', 'INDIRECT_DMG', '%'],
  ['mastery_critical', 'Dominio crítico', 'CRITICAL_BONUS'],
  ['mastery_rear', 'Dominio espalda', 'BACKSTAB_BONUS'],
  ['mastery_melee', 'Dominio melé', 'MELEE_DMG'],
  ['mastery_distance', 'Dominio distancia', 'RANGED_DMG'],
  ['mastery_heal', 'Dominio cura', 'HEAL_IN_PERCENT'],
  ['mastery_berserk', 'Dominio berserker', 'BERSERK_DMG'],
  ['res_critical', 'Resistencia crítica', 'CRITICAL_RES'],
  ['res_rear', 'Resistencia espalda', 'RES_BACKSTAB'],
  ['barrier', 'Barrera', 'BARRIER'],
  ['heals_received', 'Curas recibidas', 'HEAL_IN_PERCENT', '%'],
  ['armor_hp_percent', 'PdV en armadura', 'ARMOR_PERCENT', '%'],
  ['armor_given', 'Armadura dada', 'ARMOR_GIVEN', '%'],
  ['armor_received', 'Armadura recibida', 'ARMOR_RECEIVED', '%'],
  ['wisdom', 'Sabiduría', 'WISDOM'],
  ['prospecting', 'Prospección', 'PROSPECTION'],
];

function Delta({ now, then, unit = '' }: { now: number; then?: number; unit?: string }) {
  if (then === undefined || then === now) return null;
  const change = then - now;
  return <em className="sheet-delta" data-sign={Math.sign(change)}>{change > 0 ? '+' : ''}{fmt(change)}{unit}</em>;
}

/** Wakfu's character sheet: what the set gives, and what the hovered piece would change. */
export function CharacterSheetView({ sheet, after }: { sheet: CharacterSheet; after?: CharacterSheet | null }) {
  const value = (s: CharacterSheet | null | undefined, key: string) => s ? s.values[key] ?? 0 : undefined;
  const rows = (list: StatRow[], showZero: boolean) => list
    .filter(([key]) => showZero || value(sheet, key) || value(after, key))
    .map(([key, label, icon, unit]) => (
      <div key={key}>
        <dt><WakfuCharacteristicIcon code={icon} size={15} /><span>{label}</span></dt>
        <dd>{fmt(value(sheet, key) ?? 0)}{unit}<Delta now={value(sheet, key) ?? 0} then={value(after, key)} unit={unit} /></dd>
      </div>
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
