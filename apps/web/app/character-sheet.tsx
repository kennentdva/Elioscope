'use client';

import { masteryScenarios, signedAmount, totalMastery, type CharacterSheet } from './character-sheet-logic';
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
  ['damage_final', 'Daños finales', 'FINAL_DMG_IN_PERCENT', '%'],
  ['heals_final', 'Curas finales', 'FINAL_HEAL_IN_PERCENT', '%'],
  ['damage_indirect', 'Daños indirectos', 'INDIRECT_DMG', '%'],
  ['mastery_critical', 'Dominio crítico', 'CRITICAL_BONUS'],
  ['mastery_rear', 'Dominio espalda', 'BACKSTAB_BONUS'],
  ['mastery_melee', 'Dominio de melé', 'MELEE_DMG'],
  ['mastery_distance', 'Dominio distancia', 'RANGED_DMG'],
  ['mastery_heal', 'Dominio cura', 'HEAL_IN_PERCENT'],
  ['mastery_berserk', 'Dominio berserker', 'BERSERK_DMG'],
  ['res_critical', 'Resistencia crítica', 'CRITICAL_RES'],
  ['res_rear', 'Resistencia por la espalda', 'RES_BACKSTAB'],
  ['barrier', 'Parapeto', 'BARRIER'],
  ['heals_received', 'Curas recibidas', 'HEAL_IN_PERCENT', '%'],
  ['armor_hp_percent', 'Puntos de vida en armadura', 'ARMOR_PERCENT', '%'],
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

/** "Base 6 · Características 2 · Equipo 3": where a number comes from. */
function breakdown(sheet: CharacterSheet, keys: string[], elementalTotal?: number): string {
  const parts = ([['Base', sheet.sources.base], ['Características', sheet.sources.points], ['Equipo y engarces', sheet.sources.gear]] as const)
    .map(([label, source]) => [label, keys.reduce((sum, key) => sum + (source[key] ?? 0), 0)] as const);
  const random = elementalTotal === undefined ? 0 : elementalTotal - parts.reduce((sum, [, n]) => sum + n, 0);
  const text = [...parts, ['Elementos variables del equipo', random] as const]
    .filter(([, amount]) => amount !== 0)
    .map(([label, amount]) => `${label} ${fmt(amount)}`);
  if (keys[0] === 'hp' && sheet.values.hp_percent) text.push(`Multiplicador de PdV: ${fmt(100 + sheet.values.hp_percent)} %`);
  return text.join(' · ');
}

/** Wakfu's character sheet: what the set gives, and what the hovered piece would change. */
export function CharacterSheetView({ sheet, after }: { sheet: CharacterSheet; after?: CharacterSheet | null }) {
  const value = (s: CharacterSheet | null | undefined, key: string) => s ? s.values[key] ?? 0 : undefined;
  const rows = (list: StatRow[], showZero: boolean) => list
    .filter(([key]) => showZero || value(sheet, key) || value(after, key))
    .map(([key, label, icon, unit]) => (
      <div key={key}>
        <dt><WakfuCharacteristicIcon code={icon} size={15} /><span>{label}</span></dt>
        <dd title={breakdown(sheet, [key])}>{fmt(value(sheet, key) ?? 0)}{unit}<Delta now={value(sheet, key) ?? 0} then={value(after, key)} unit={unit} /></dd>
      </div>
    ));
  const extra = rows(secondary, false);
  const maxMastery = Math.max(1, ...sheet.mastery);
  const minResPct = Math.min(...sheet.resistancePercent);
  const maxResPct = Math.max(...sheet.resistancePercent);
  const showWeakRes = maxResPct - minResPct >= 5;
  return (
    <div className="character-sheet">
      <div className="sheet-main">
        {main.map(([key, label, icon]) => (
          <div key={key} className="sheet-main-cell" title={[label, breakdown(sheet, [key])].filter(Boolean).join(' · ')}>
            <WakfuIcon icon={icon} size={18} />
            <span className="sheet-main-label">{label}</span>
            <strong>{fmt(value(sheet, key) ?? 0)}</strong>
            <Delta now={value(sheet, key) ?? 0} then={value(after, key)} />
          </div>
        ))}
      </div>
      <table className="sheet-elements">
        <thead><tr><th /><th>Dominio</th><th>Resistencia</th></tr></thead>
        <tbody>
          {elementRows.map(([element, label], index) => {
            const masteryPct = Math.max(0, Math.min(100, Math.round((sheet.mastery[index] / maxMastery) * 100)));
            const resPct = Math.max(0, Math.min(100, Math.round((sheet.resistancePercent[index] / 90) * 100)));
            const isWeak = showWeakRes && sheet.resistancePercent[index] === minResPct;
            return (
              <tr key={element} className={isWeak ? 'sheet-res-weak' : undefined}>
                <th scope="row"><span className="sheet-element-label" data-element={element}><WakfuElementIcon element={element} size={14} />{label}</span></th>
                <td title={breakdown(sheet, ['mastery_elemental', `mastery_${element}`], sheet.mastery[index])}>
                  <div className="sheet-el-val">{fmt(sheet.mastery[index])}<Delta now={sheet.mastery[index]} then={after?.mastery[index]} /></div>
                  <span className="sheet-el-bar" aria-hidden="true"><i data-element={element} style={{ width: `${masteryPct}%` }} /></span>
                </td>
                <td title={breakdown(sheet, ['res_elemental', `res_${element}`], sheet.resistance[index])}>
                  <div className="sheet-el-val">
                    {fmt(sheet.resistance[index])} <small>({sheet.resistancePercent[index]} %)</small>
                    <Delta now={sheet.resistancePercent[index]} then={after?.resistancePercent[index]} unit=" %" />
                  </div>
                  <span className="sheet-el-bar res" aria-hidden="true"><i data-element={element} style={{ width: `${resPct}%` }} /></span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sheet-total" title="Mejor elemento + melé + distancia + crítico + espalda + berserker (como el «dominio acumulado» de los builders). El dominio de cura va aparte.">
        <WakfuCharacteristicIcon code="DMG_IN_PERCENT" size={15} /> Dominio total: <strong>{fmt(totalMastery(sheet))}</strong>
        <Delta now={totalMastery(sheet)} then={after ? totalMastery(after) : undefined} />
      </p>
      <details className="sheet-total-parts">
        <summary>De dónde sale</summary>
        <ul>
          {masteryScenarios(sheet).map(part => (
            <li key={part.key}>
              <WakfuCharacteristicIcon code={part.icon} size={13} /> <span>{part.label}</span>
              <b>{signedAmount(part.add, fmt)}</b>
              <small title="Dominio con el que pega un golpe en este caso">= {fmt(part.total)}</small>
            </li>
          ))}
        </ul>
        <small className="hint">El total suma todo a la vez (crítico por la espalda con poca vida). En un golpe normal cuenta solo el elemento + melé o distancia.</small>
      </details>
      <dl className="sheet-stats">{rows(fight, true)}</dl>
      <p className="hint sheet-ehp">
        <span>Vida efectiva: <strong>{fmt(Math.round(sheet.effectiveHp))}</strong><Delta now={Math.round(sheet.effectiveHp)} then={after ? Math.round(after.effectiveHp) : undefined} /></span>
        <small>Cuánto daño «bruto» aguantas antes de caer: tus PdV ya contando tu resistencia más baja y la anticipación. Sirve para comparar piezas de defensa; no cuenta armadura ni curas.</small>
      </p>
      {extra.length > 0 && <dl className="sheet-stats">{extra}</dl>}
    </div>
  );
}
