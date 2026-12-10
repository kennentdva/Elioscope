'use client';

import { AlertTriangle, ArrowDown, ArrowUp, Ban, CopyPlus, Hammer, Pin, Plus, SlidersHorizontal, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import { NumberField } from './builder-controls';
import { slotNames, type CatalogIndex, type Characteristics, type IndexItem, type PieceEnchantment, type PlayRole } from './builder-data';
import { fmt } from './builder-logic';
import { aptitudesFromPoints, characteristicBonus, clampPoints, totalPointsSummary, typicalPoints, type Points } from './characteristics-logic';
import { enchantmentSummaryBonus, resolveRandomElements, usualElements, maxShardLevel, planShards, shardDefinitions, type ShardFocus } from './enchantments-logic';
import templatesData from './class-templates.json';
import { InventoryScan } from './inventory-scan';
import { UpgradePanel } from './upgrade-panel';
import { BREED_NAMES, WakfuCharacteristicIcon, WakfuElementIcon } from './wakfu-icons';
import {
  levelBracket, targetsAtLevel,
  applyTemplate, baseCharacter, genericClass, buildForgeRequest, costLine, damageExtraNames, defaultForm, describeShortfall, elementNames, isPresetPoints, kamasText,
  missingNationRings, priorityNames, roleNames, setSheet, styleNames, typicalAt,
  type ClassTemplates, type DamageExtra, type ForgeForm, type ForgeProposal, type ForgeResult, type Priority, type Role,
} from './set-forge-logic';

const fileTemplates = templatesData as ClassTemplates;
// Classes without public builds yet (Belíade) get roles built from the typical values of all classes.
const newClasses = [{ id: 20, name: BREED_NAMES[20] }];
const templates: ClassTemplates = {
  ...fileTemplates,
  classes: [
    ...fileTemplates.classes,
    ...newClasses.filter(c => !fileTemplates.classes.some(e => e.id === c.id)).map(c => genericClass(fileTemplates.typical, c.id, c.name)),
  ],
};
const formKey = 'elioscope-forge-form';

/** Elements the player last chose in the forge, so the sheet places random masteries there. */
export function savedForgeElements(): number[] {
  try {
    const elements = JSON.parse(localStorage.getItem(formKey) ?? 'null')?.form?.elements;
    return Array.isArray(elements) ? elements.filter((e: unknown) => Number.isInteger(e) && (e as number) >= 0 && (e as number) <= 3) : defaultForm.elements;
  } catch { return defaultForm.elements; }
}
const pricesKey = 'elioscope-forge-prices';
const elementColors = ['#e9672f', '#3cb4f6', '#7fb72a', '#b07cff'];
const elementKeys = ['fire', 'water', 'earth', 'air'] as const;
// Wakfu's own characteristic icons (same as Características and the sheet).
const extraIcons: Record<DamageExtra, string> = { mastery_rear: 'BACKSTAB_BONUS', mastery_critical: 'CRITICAL_BONUS', mastery_berserk: 'BERSERK_DMG', mastery_heal: 'HEAL_IN_PERCENT' };
const priorityIcons: Partial<Record<Priority, string>> = { mastery: 'DMG_IN_PERCENT', resistance: 'RES_IN_PERCENT', hp: 'HP', critical: 'FEROCITY',
  range: 'RANGE', dodge: 'DODGE', tackle: 'TACKLE', initiative: 'INIT', wp: 'WP' };

function forgeInWorker(request: ReturnType<typeof buildForgeRequest>): Promise<ForgeResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/forge-worker.mjs', { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ error?: string; result?: ForgeResult }>) => {
      worker.terminate();
      if (data.result) resolve(data.result);
      else reject(new Error(data.error ?? 'El motor no devolvió propuestas.'));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('No se pudo iniciar el motor en segundo plano.'));
    };
    worker.postMessage(request);
  });
}

type Sheet = ReturnType<typeof setSheet>;

function Delta({ value, suffix = '' }: { value: number; suffix?: string }) {
  if (!value) return null;
  return <small className={value > 0 ? 'delta up' : 'delta down'}>{value > 0 ? '+' : ''}{fmt(value)}{suffix}</small>;
}

function SheetLine({ sheet, current }: { sheet: Sheet; current: Sheet | null }) {
  const t = sheet.totals;
  const row = (label: string, key: string, suffix = '') => (
    <span><b>{fmt(t[key] ?? 0)}{suffix}</b> {label}{current && <Delta value={(t[key] ?? 0) - (current.totals[key] ?? 0)} />}</span>
  );
  return (
    <div className="forge-sheet">
      <div className="forge-sheet-gems">
        {row('PA', 'ap')}{row('PM', 'mp')}{row('PW', 'wp')}{row('Alc.', 'range')}{row('Crít.', 'critical', ' %')}
      </div>
      <div className="forge-sheet-main">
        <span><b>{fmt(t.hp ?? 0)}</b> PdV{current && <Delta value={(t.hp ?? 0) - (current.totals.hp ?? 0)} />}</span>
        <span><b>{fmt(sheet.mastery)}</b> dominio{current && <Delta value={sheet.mastery - current.mastery} />}</span>
      </div>
      <div className="forge-sheet-res" aria-label="Resistencia por elemento">
        {sheet.resistancePercent.map((percent, element) => (
          <span key={element} style={{ ['--el' as string]: elementColors[element] }} title={`Resistencia de ${elementNames[element]}: ${fmt(sheet.resistance[element])} puntos`}>
            <WakfuElementIcon element={elementKeys[element]} size={13} title={elementNames[element]} /> {percent} %{current && <Delta value={percent - current.resistancePercent[element]} />}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SetForgePanel({ buildId, index, level, points, onPoints, onOpenCharacteristics, extraCharacteristics = [], pins, excluded, onTogglePin, onToggleExclude, verified, equipped, enchantments, name, graphics, onEquipSet, inventory, prices, onInventory, owner, onSaveAsSet, onSendMissing, identity, onIdentity, onProposals, elements, onElements }: {
  buildId: string;
  index: CatalogIndex | null;
  level: number;
  points: Points;
  onPoints: (next: Points) => void;
  onOpenCharacteristics?: () => void;
  /** Extra characteristics on the equipped set (per-piece shards). */
  extraCharacteristics?: Characteristics[];
  pins: Record<number, number>;
  excluded: number[];
  onTogglePin?: (slot: number, id: number) => void;
  onToggleExclude?: (id: number) => void;
  verified: Set<number>;
  equipped: Record<number, number>;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  enchantments: Record<number, PieceEnchantment>;
  onEquipSet: (equipped: Record<number, number>, restore?: Record<number, PieceEnchantment>) => Promise<void>;
  inventory: Record<number, number>;
  prices: Map<number, number>;
  /** Pieces read from the game: counted as owned. */
  onInventory: (ids: number[], where: 'character' | 'bank') => void;
  /** Active character (bag or shared bank for read pieces). */
  owner?: { name: string; bank: string };
  onSaveAsSet: (equipped: Record<number, number>, title: string) => void;
  onSendMissing: (equipped: Record<number, number>, title: string) => void;
  identity: { job?: number; roles?: PlayRole[] };
  onIdentity: (job: number | undefined, roles: PlayRole[]) => void;
  /** Current proposals, so Comunidad can tell a forged set from a chosen one. */
  onProposals?: (sets: Record<number, number>[]) => void;
  elements?: number[];
  onElements: (elements: number[]) => void;
}) {
  const [settings, setForm] = useState<ForgeForm>(defaultForm);
  const form = elements ? { ...settings, elements } : settings;
  const job = identity.job ?? '';
  const [role, setRole] = useState<Role>('damage');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ proposals: ForgeProposal[]; form: ForgeForm; inputs: string } | null>(null);
  const [undo, setUndo] = useState<{ pieces: Record<number, number>; enchantments: Record<number, PieceEnchantment> } | null>(null);
  const [applying, setApplying] = useState(false);
  const proposalsHeading = useRef<HTMLHeadingElement>(null);
  const [loaded, setLoaded] = useState(false);
  /** Prices the player typed for pieces nobody had priced; they win over everything else. */
  const [typedPrices, setTypedPrices] = useState<Record<number, number>>({});
  const preferencesKey = `${formKey}:${buildId}`;
  /** This build never opened the Armador: it starts from its class and role. */
  const fresh = useRef(false);

  useEffect(() => {
    try {
      const own = localStorage.getItem(preferencesKey);
      fresh.current = own === null;
      const saved = JSON.parse(own ?? localStorage.getItem(formKey) ?? 'null');
      if (saved && typeof saved === 'object') setForm({ ...defaultForm, ...saved.form, targets: { ...defaultForm.targets, ...saved.form?.targets }, bonus: { ...defaultForm.bonus, ...saved.form?.bonus } });
      if (saved?.role) setRole(saved.role);
    } catch { /* a broken saved form starts fresh */ }
    try {
      const typed = JSON.parse(localStorage.getItem(pricesKey) ?? '{}');
      if (typed && typeof typed === 'object') setTypedPrices(Object.fromEntries(Object.entries(typed).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])));
    } catch { /* ignore */ }
    setLoaded(true);
  }, [preferencesKey]);
  useEffect(() => {
    // Only after reading: saving first would overwrite the stored form with the defaults.
    if (loaded) localStorage.setItem(preferencesKey, JSON.stringify({ form: settings, role }));
  }, [loaded, preferencesKey, settings, role]);

  const byId = useMemo(() => new Map<number, IndexItem>((index?.items ?? []).map(item => [item.item_id, item])), [index]);
  const jobTemplates = templates.classes.find(entry => entry.id === job);
  const roleTemplate = jobTemplates?.roles.find(entry => entry.role === role);
  const typical = templates.typical.length ? typicalAt(templates, level) : null;
  const shown = result?.form ?? form;
  const clampedPoints = useMemo(() => clampPoints(points, level), [points, level]);
  const charBonus = useMemo(() => characteristicBonus(clampedPoints), [clampedPoints]);
  const [shardMode, setShardMode] = useState<'none' | 'auto' | 'mine' | 'manual'>(() =>
    form.bonus.mastery || form.bonus.resistance || form.bonus.hp || form.bonus.critical ? 'manual' : 'none');
  const shardFocus: ShardFocus = role === 'defensive' ? 'hp' : role === 'healing' ? 'mastery_heal' : form.reach === 'distance' ? 'mastery_distance' : 'mastery_melee';
  const shardPlan = useMemo(() => planShards(level, shardFocus, form.extras), [level, shardFocus, form.extras]);
  // «Los mejores»: the usual plan follows level, role and reach while it is chosen.
  useEffect(() => {
    if (shardMode !== 'auto') return;
    const bonus = enchantmentSummaryBonus([shardPlan.totals as Characteristics]);
    setForm(value => ({ ...value, bonus: { ...value.bonus, ...bonus } }));
  }, [shardMode, shardPlan]);
  const aptitudes = useMemo(() => aptitudesFromPoints(clampedPoints), [clampedPoints]);
  const pointsSummary = useMemo(() => totalPointsSummary(clampedPoints, level), [clampedPoints, level]);
  const equippedShardBonus = useMemo(() => enchantmentSummaryBonus(extraCharacteristics), [extraCharacteristics]);
  const hasEquippedShards = equippedShardBonus.mastery > 0 || equippedShardBonus.resistance > 0 || equippedShardBonus.hp > 0;
  const hpPercent = charBonus.hp_percent ?? 0;
  const base = baseCharacter(level, aptitudes, shown.bonus, clampedPoints);
  const allPrices = useMemo(() => new Map([...prices, ...Object.entries(typedPrices).map(([id, kamas]) => [Number(id), kamas] as const)]), [prices, typedPrices]);
  const [filledNote, setFilledNote] = useState('');
  // Closest level with public builds for this class and role: a guide before typing goals.
  const reference = roleTemplate?.targets.length ? targetsAtLevel(roleTemplate.targets, level) : null;
  // Changing the build level moves the goals to what that level usually looks for.
  const lastLevel = useRef(level);
  // First open of a build made with class and role: goals, elements and characteristics from its template.
  useEffect(() => {
    if (!loaded || !fresh.current || !identity.job) return;
    fresh.current = false;
    const first = identity.roles?.[0];
    const wanted: Role = first === 'tank' ? 'defensive' : first === 'heal' ? 'healing' : first === 'support' || first === 'placement' ? 'support' : 'damage';
    setRole(wanted);
    useTemplate(identity.job, wanted);
    if (first === 'dmg_melee' || first === 'dmg_distance') setForm(value => ({ ...value, reach: first === 'dmg_melee' ? 'melee' : 'distance' }));
  }, [loaded, identity.job]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (lastLevel.current === level) return;
    lastLevel.current = level;
    if (reference) setForm(value => ({ ...value, targets: { ...value.targets, ap: reference.ap, mp: reference.mp, range: reference.range, wp: reference.wp, critical: reference.critical } }));
  }, [level]); // eslint-disable-line react-hooks/exhaustive-deps
  const inputs = JSON.stringify([level, form, clampedPoints, pins, excluded, inventory, [...allPrices], [...verified], index?.version]);
  const stale = result !== null && result.inputs !== inputs;
  useEffect(() => {
    const heading = proposalsHeading.current;
    if (result && !running && !stale && heading && heading.offsetParent !== null) {
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: 'nearest' });
    }
  }, [result, running, stale]);
  function typePrice(id: number, kamas: number | null) {
    setTypedPrices(before => {
      const next = { ...before };
      if (kamas && kamas > 0) next[id] = kamas; else delete next[id];
      localStorage.setItem(pricesKey, JSON.stringify(next));
      return next;
    });
  }
  const current = Object.keys(equipped).length
    ? setSheet([
      ...Object.entries(equipped).map(([slot, id]) => ({ characteristics: resolveRandomElements(byId.get(id)?.characteristics, enchantments[Number(slot)], usualElements(enchantments)) })),
      ...extraCharacteristics.map(characteristics => ({ characteristics })),
    ], shown, baseCharacter(level, aptitudes, undefined, clampedPoints), hpPercent)
    : null;

  const patch = ({ elements: nextElements, ...next }: Partial<ForgeForm>) => {
    if (nextElements) onElements(nextElements);
    setForm(value => ({ ...value, ...next }));
  };
  const target = (key: keyof ForgeForm['targets'], value: number | null) => patch({ targets: { ...form.targets, [key]: value ?? 0 } });

  function useTemplate(nextJob: number | '', nextRole: Role) {
    const entry = templates.classes.find(c => c.id === nextJob);
    const template = entry?.roles.find(r => r.role === nextRole) ?? entry?.roles[0];
    if (!template) return;
    if (template.role !== nextRole) setRole(template.role);
    const next = applyTemplate(form, template, level);
    const { elements: chosen, ...preferences } = next;
    setForm(value => ({ ...value, ...preferences }));
    onElements(chosen);
    // Fill typical characteristics when none are set or they are still an untouched role preset.
    if (isPresetPoints(points, level)) {
      onPoints(typicalPoints(level, { role: template.role, reach: template.reach, extras: template.extras }));
    }
    if (nextJob) {
      const mappedRole: PlayRole = template.role === 'defensive' ? 'tank'
        : template.role === 'healing' ? 'heal'
        : template.role === 'support' ? 'support'
        : template.reach === 'distance' ? 'dmg_distance' : 'dmg_melee';
      onIdentity(nextJob, identity.job === nextJob && identity.roles?.length ? identity.roles : [mappedRole]);
    }
  }

  async function run() {
    if (!index) return;
    setRunning(true);
    setError('');
    try {
      // Free characteristic points would leave the solver short: fill them with the role's typical split first.
      let usedPoints = clampedPoints;
      setFilledNote('');
      if (pointsSummary.spent < pointsSummary.total) {
        usedPoints = clampPoints(typicalPoints(level, { role: roleTemplate?.role ?? role, reach: form.reach, extras: form.extras }), level);
        onPoints(usedPoints);
        setFilledNote(`Tenías ${fmt(pointsSummary.total - pointsSummary.spent)} puntos de características sin repartir: se aplicó el reparto típico de ${roleNames[role].toLowerCase()} (${form.reach === 'melee' ? 'melé' : 'distancia'}). Puedes cambiarlo en Características.`);
      }
      const request = buildForgeRequest(form, index, { level, aptitudes, points: usedPoints, pinned: pins, banned: excluded, verified, inventory, prices: allPrices });
      const answer = await forgeInWorker(request);
      const proposals = answer.proposals.filter(proposal => Object.entries(request.pinned).every(([slot, id]) =>
        proposal.items.some(item => item.slot === Number(slot) && item.item_id === id)));
      setResult({ proposals, form, inputs: JSON.stringify([level, form, usedPoints, pins, excluded, inventory, [...allPrices], [...verified], index?.version]) });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setRunning(false);
    }
  }

  const piecesOf = (proposal: ForgeProposal) => Object.fromEntries(proposal.items.map(item => [item.slot, item.item_id]));
  useEffect(() => {
    onProposals?.((stale ? [] : result?.proposals ?? []).map(piecesOf));
  }, [result, stale]); // eslint-disable-line react-hooks/exhaustive-deps
  async function applySet(pieces: Record<number, number>, restore = false) {
    setApplying(true);
    setError('');
    try {
      await onEquipSet(pieces, restore ? undo?.enchantments : undefined);
      setUndo(restore ? null : { pieces: equipped, enchantments });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setApplying(false);
    }
  }

  const unused = (Object.keys(priorityNames) as Priority[]).filter(p => !form.priorities.includes(p));
  const goalFields: [keyof ForgeForm['targets'], string, string, number][] = [
    ['ap', 'PA', 'AP', 30], ['mp', 'PM', 'MP', 20], ['range', 'Alcance', 'RANGE', 10],
    ['wp', 'PW', 'WP', 30], ['critical', 'Crítico %', 'FEROCITY', 100], ['resistance', 'Resistencia %', 'RES_IN_PERCENT', 90],
  ];

  return (
    <section className="panel set-forge" aria-label="Armar set desde cero">
      <div className="set-forge-head">
        <h2>Armador automático</h2>
        <p>{index ? `${fmt(index.items.length)} piezas en el catálogo` : 'Cargando catálogo…'} · {Object.keys(pins).length} fijadas</p>
      </div>
      <div className="forge-cards">
      <section className="forge-card" aria-label="Qué buscas">
        <h3>Qué buscas</h3>
      <div className="forge-quick">
        <label className="field compact-field"><span>Clase</span>
          <select value={job} onChange={event => {
            const next = event.target.value ? Number(event.target.value) : '';
            if (next) useTemplate(next, role);
            else onIdentity(undefined, []);
          }}>
            <option value="">Elegir…</option>
            {templates.classes.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label className="field compact-field"><span>Rol</span>
          <select value={role} disabled={!jobTemplates} onChange={event => { const next = event.target.value as Role; setRole(next); useTemplate(job, next); }}>
            {(jobTemplates?.roles ?? []).map(entry => <option key={entry.role} value={entry.role}>{roleNames[entry.role]}</option>)}
            {!jobTemplates && <option value="damage">Daño</option>}
          </select>
        </label>
        <div className="field compact-field"><span>Elementos</span>
          <div className="chip-row" role="group" aria-label="Elementos">
            {elementNames.map((label, element) => {
              const on = form.elements.includes(element);
              return <button key={label} type="button" className="chip element-chip" aria-pressed={on} style={{ ['--el' as string]: elementColors[element] }}
                title={`${on ? 'Quitar' : 'Buscar'} piezas con dominio de ${label}. Con varios, el armador sube el dominio más bajo de los elegidos para que todos queden parejos.`}
                onClick={() => patch({ elements: on ? form.elements.filter(e => e !== element) : [...form.elements, element].sort() })}>
                <WakfuElementIcon element={elementKeys[element]} size={16} />{label}</button>;
            })}
          </div>
        </div>
        <div className="field compact-field"><span>Golpes</span>
          <div className="chip-row" role="group" aria-label="Distancia">
            {(['melee', 'distance'] as const).map(reach => (
              <button key={reach} type="button" className="chip icon-chip" aria-pressed={form.reach === reach} onClick={() => patch({ reach })}
                title={reach === 'melee' ? 'Busca Dominio de melé: golpes a 1 o 2 casillas' : 'Busca Dominio distancia: golpes a 3 casillas o más'}>
                <WakfuCharacteristicIcon code={reach === 'melee' ? 'MELEE_DMG' : 'RANGED_DMG'} size={16} />{reach === 'melee' ? 'Melé' : 'Distancia'}</button>
            ))}
          </div>
        </div>
        <div className="field compact-field"><span>Dominios extra</span>
          <div className="chip-row" role="group" aria-label="Dominios extra">
            {(Object.keys(damageExtraNames) as DamageExtra[]).map(extra => {
              const on = form.extras.includes(extra);
              return <button key={extra} type="button" className="chip icon-chip" aria-pressed={on} title={`Dominio ${damageExtraNames[extra].toLowerCase()}`}
                onClick={() => patch({ extras: on ? form.extras.filter(e => e !== extra) : [...form.extras, extra] })}>
                <WakfuCharacteristicIcon code={extraIcons[extra]} size={16} />{damageExtraNames[extra]}</button>;
            })}
          </div>
        </div>
      </div>
      {roleTemplate && (
        <small className="hint">
          {roleTemplate.builds > 0 ? `Plantilla: media de ${fmt(roleTemplate.builds)} builds de ${jobTemplates?.name} (${roleNames[role].toLowerCase()}).` : `${jobTemplates?.name} es nueva y aún no hay builds públicos: la plantilla parte de los valores típicos de todas las clases; ajústala a tu build.`}
          {!isPresetPoints(points, level) && (
            <> · <button type="button" className="dj-link" onClick={() => onPoints(typicalPoints(level, { role: roleTemplate.role, reach: roleTemplate.reach, extras: roleTemplate.extras }))}>Aplicar reparto típico de {roleNames[role].toLowerCase()}</button></>
          )}
        </small>
      )}
      {pointsSummary.spent < pointsSummary.total && (
        <small className="hint">
          Tienes {fmt(pointsSummary.total - pointsSummary.spent)} puntos de características sin repartir.{' '}
          <button type="button" className="dj-link" onClick={() => onPoints(typicalPoints(level, { role: roleTemplate?.role ?? role, reach: roleTemplate?.reach ?? form.reach, extras: roleTemplate?.extras ?? form.extras }))}>
            Rellenar reparto típico
          </button>
          {onOpenCharacteristics && <> · <button type="button" className="dj-link" onClick={onOpenCharacteristics}>Editar características</button></>}
        </small>
      )}

      </section>

      <section className="forge-card" aria-label="Objetivos de la ficha">
        <h3>Objetivos de la ficha</h3>
        <div className="goal-grid">
          {goalFields.map(([key, label, icon, max]) => (
            <div className="goal-field" key={key}>
              <WakfuCharacteristicIcon code={icon} size={18} />
              <NumberField label={label} value={form.targets[key]} max={max} change={v => target(key, v)} />
            </div>
          ))}
        </div>
        <small className="hint">Totales como en la ficha del juego: base + características + equipo{shardMode !== 'none' ? ' + engarces' : ''}. 0 = sin mínimo.</small>
        {reference && (
          <div className="goal-reference">
            <p><b>Lo que busca la gente</b> · {jobTemplates?.name} {roleNames[role].toLowerCase()} a nv. {level}{roleTemplate?.builds ? ` (${fmt(roleTemplate.builds)} builds; ${reference.from})` : ''}:</p>
            <p className="goal-reference-values">
              <span><WakfuCharacteristicIcon code="AP" size={14} />{reference.ap} PA</span>
              <span><WakfuCharacteristicIcon code="MP" size={14} />{reference.mp} PM</span>
              <span><WakfuCharacteristicIcon code="RANGE" size={14} />{reference.range} alc.</span>
              <span><WakfuCharacteristicIcon code="WP" size={14} />{reference.wp} PW</span>
              <span><WakfuCharacteristicIcon code="FEROCITY" size={14} />{reference.critical} % crít.</span>
            </p>
            {typical && <p className="hint">Media de todas las clases cerca del nv. {typical.level}: {fmt(Math.round(typical.hp))} PdV · {fmt(Math.round(typical.mastery))} dominio · {fmt(Math.round(typical.resistance))} % res.</p>}
            <button type="button" className="button ghost compact" onClick={() => patch({ targets: { ...form.targets, ap: reference.ap, mp: reference.mp, range: reference.range, wp: reference.wp, critical: reference.critical } })}>Usar estos objetivos</button>
          </div>
        )}
        {!reference && <small className="hint">Elige clase y rol en «Qué buscas» para ver lo que suele buscar la gente a tu nivel.</small>}
      </section>

      <section className="forge-card" aria-label="Contar con">
        <h3>Contar con</h3>
        <p className="forge-count-line"><b>Características</b> {fmt(pointsSummary.spent)}/{fmt(pointsSummary.total)} pts
          {charBonus.ap ? ` · +${charBonus.ap} PA` : ''}{charBonus.mp ? ` · +${charBonus.mp} PM` : ''}{charBonus.range ? ` · +${charBonus.range} Alc.` : ''}
          {charBonus.res_elemental ? ` · +${charBonus.res_elemental} res.` : ''}
          {onOpenCharacteristics && <> · <button type="button" className="dj-link" onClick={onOpenCharacteristics}>Editar</button></>}
        </p>
        <div className="field compact-field"><span>Engarces</span>
          <div className="chip-row" role="group" aria-label="Engarces">
            <button type="button" className="chip" aria-pressed={shardMode === 'none'} onClick={() => { setShardMode('none'); patch({ bonus: { mastery: 0, resistance: 0, hp: 0, critical: 0 } }); }}>Sin engarces</button>
            <button type="button" className="chip" aria-pressed={shardMode === 'auto'} title="Las runas que el juego duplica en cada pieza para tu rol; en el resto, resistencias" onClick={() => setShardMode('auto')}>Los mejores</button>
            <button type="button" className="chip" aria-pressed={shardMode === 'mine'} disabled={!hasEquippedShards}
              title={hasEquippedShards ? 'Suma los engarces que pusiste en Encantamientos' : 'Aún no hay engarces en Encantamientos'}
              onClick={() => { setShardMode('mine'); patch({ bonus: { ...form.bonus, ...equippedShardBonus } }); }}>Mis engarces actuales</button>
            <button type="button" className="chip" aria-pressed={shardMode === 'manual'} onClick={() => setShardMode('manual')}>A mano</button>
          </div>
        </div>
        {shardMode === 'auto' && (
          <div className="shard-plan">
            <ul>
              {shardPlan.slots.map(entry => {
                const def = shardDefinitions.find(shard => shard.id === entry.shardId);
                return <li key={entry.slot} title={`${slotNames[entry.slot]}: 4 × ${def?.label} (${fmt(entry.perSocket)} c/u${entry.doubled ? ', duplicado' : ''})`}>
                  <span className="shard-plan-slot">{slotNames[entry.slot]}</span>
                  {def && <WakfuCharacteristicIcon code={def.icon} size={14} />}
                  <b>{fmt(entry.perSocket * 4)}</b>{entry.doubled && <em className="shard-double">×2</em>}
                </li>;
              })}
            </ul>
            <small className="hint">4 runas nv. {maxShardLevel(level)} por pieza. Dominio principal donde el juego lo duplica, luego {form.extras.length ? 'tus dominios extra, ' : ''}y en el resto la resistencia duplicada, repartida entre los 4 elementos. Los colores de ranura se consiguen reforjando.</small>
          </div>
        )}
        {shardMode === 'manual' && <div className="mini-grid">
          <NumberField label="+Dominio" value={form.bonus.mastery} max={5000} change={v => patch({ bonus: { ...form.bonus, mastery: v ?? 0 } })} />
          <NumberField label="+Res. pts" value={form.bonus.resistance} max={2000} change={v => patch({ bonus: { ...form.bonus, resistance: v ?? 0 } })} />
          <NumberField label="+PdV" value={form.bonus.hp} max={20000} change={v => patch({ bonus: { ...form.bonus, hp: v ?? 0 } })} />
          <NumberField label="+Crít. %" value={form.bonus.critical} max={100} change={v => patch({ bonus: { ...form.bonus, critical: v ?? 0 } })} />
        </div>}
        <small className="hint">Sublimaciones: el armador aún no las recomienda; las que pongas en Encantamientos se suman a la ficha.</small>
        <NumberField label="Presupuesto (K)" value={form.budget} max={999999999999} placeholder="Sin límite" allowEmpty change={v => patch({ budget: v })} />
      </section>
      <section className="forge-card forge-settings" aria-label="Ajustes">
        <h3>Ajustes</h3>
      <div className="set-forge-form">
        <fieldset>
          <legend>Prioridad</legend>
          <ol className="priority-list">
            {form.priorities.map((priority, position) => (
              <li key={priority}>
                <span>{position + 1}. {priorityIcons[priority] && <WakfuCharacteristicIcon code={priorityIcons[priority]!} size={15} />} {priorityNames[priority]}</span>
                <button type="button" className="icon-button" aria-label={`Subir ${priorityNames[priority]}`} disabled={position === 0}
                  onClick={() => { const next = [...form.priorities]; [next[position - 1], next[position]] = [next[position], next[position - 1]]; patch({ priorities: next }); }}><ArrowUp size={14} /></button>
                <button type="button" className="icon-button" aria-label={`Bajar ${priorityNames[priority]}`} disabled={position === form.priorities.length - 1}
                  onClick={() => { const next = [...form.priorities]; [next[position + 1], next[position]] = [next[position], next[position + 1]]; patch({ priorities: next }); }}><ArrowDown size={14} /></button>
                <button type="button" className="icon-button" aria-label={`Quitar ${priorityNames[priority]}`} disabled={form.priorities.length === 1}
                  onClick={() => patch({ priorities: form.priorities.filter(p => p !== priority) })}><X size={14} /></button>
              </li>
            ))}
          </ol>
          {unused.length > 0 && (
            <label className="field compact-field add-priority"><span><Plus size={12} /> Añadir</span>
              <select value="" onChange={event => event.target.value && patch({ priorities: [...form.priorities, event.target.value as Priority] })}>
                <option value="">…</option>
                {unused.map(p => <option key={p} value={p}>{priorityNames[p]}</option>)}
              </select>
            </label>
          )}
          <label className="check"><input type="checkbox" checked={form.allowNation} onChange={event => patch({ allowNation: event.target.checked })} /> Piezas de nación (piden rango JcJ)</label>
          <label className="check"><input type="checkbox" checked={form.onlyOwned} onChange={event => patch({ onlyOwned: event.target.checked })} /> Solo piezas que tengo ({fmt(Object.values(inventory).filter(n => n > 0).length)})</label>
          <label className="field compact-field">
            <span>Rareza máxima</span>
            <select aria-label="Rareza máxima" value={form.maxQuality ?? ''} onChange={event => patch({ maxQuality: event.target.value === '' ? null : Number(event.target.value) })}>
              <option value="">Todas</option>
              <option value="2">Hasta raro</option>
              <option value="3">Hasta mítico</option>
              <option value="4">Hasta legendario</option>
            </select>
          </label>
          <small className="hint">Con precio: {fmt(allPrices.size)} piezas.{form.budget != null ? ' Con presupuesto, las legendarias, reliquias y épicas sin precio se descartan: contarían como gratis.' : ''}</small>
          <NumberField label="Piezas hasta N niveles por debajo" value={form.floor} max={245} change={v => patch({ floor: v ?? 0 })} />
          <small className="hint">0 = solo piezas de tu tramo (nv. {levelBracket(level)}–{level}). Si no llega a los objetivos, prueba con 15 o 30.</small>
        </fieldset>
      </div>

        <div className="forge-locks">
          <b>Fijadas ({Object.keys(pins).length})</b>
          {Object.entries(pins).map(([slot, id]) => <button key={slot} type="button" className="chip" aria-pressed="true" title="Quitar: el armador podrá cambiarla"
            onClick={() => onTogglePin?.(Number(slot), id)}><Pin size={12} /> {name(id)} <X size={11} /></button>)}
          <b>Descartadas ({excluded.length})</b>
          {excluded.map(id => <button key={id} type="button" className="chip" title="Volver a permitirla"
            onClick={() => onToggleExclude?.(id)}><Ban size={12} /> {name(id)} <X size={11} /></button>)}
          {!Object.keys(pins).length && !excluded.length && <small className="hint">Fija una pieza que ya tienes para que salga en todos los sets, o descarta las imposibles o carísimas, con <Pin size={11} /> y <Ban size={11} /> en cada propuesta o en la ficha de Equipo.</small>}
        </div>
      </section>
      </div>

      <button type="button" className="button primary forge-run-button" disabled={!index || running || !form.elements.length} onClick={() => void run()}>
        {running ? <RunningJalato /> : <Hammer size={17} />} {running ? 'Armando…' : 'Armar set'}
      </button>


      <div className="set-forge-run">
        {typical && role === 'damage' && <small className="hint">Media de {typical.builds} builds de daño, nv. {typical.level}: {fmt(Math.round(typical.ap))} PA · {fmt(Math.round(typical.mp))} PM · {fmt(Math.round(typical.critical))} % crít. · {fmt(Math.round(typical.mastery))} dominio · {fmt(Math.round(typical.resistance))} % res. (con engarces).</small>}
        {Object.keys(pins).length > 0 && <small className="hint">Respeta las {Object.keys(pins).length} piezas fijadas.</small>}
      </div>
      {filledNote && <p className="notice" role="status">{filledNote}</p>}
      {error && <p className="callout" role="alert">{error}</p>}
      {undo && (
        <p className="notice forge-undo" role="status">Set equipado. <button type="button" className="button ghost compact" disabled={applying} onClick={() => void applySet(undo.pieces, true)}><Undo2 size={14} /> Deshacer</button></p>
      )}

      {index && Object.keys(equipped).length > 0 && (
        <UpgradePanel items={index.items} level={level} equipped={equipped} enchantments={enchantments} form={form}
          base={baseCharacter(level, aptitudes, undefined, clampedPoints)} hpPercent={hpPercent} pins={pins} excluded={excluded}
          prices={allPrices} inventory={inventory} name={name} graphics={graphics} busy={applying}
          onApply={pieces => void applySet(pieces)} onTogglePin={onTogglePin} />
      )}

      {result && (
        <div className="forge-proposals">
          <h3 ref={proposalsHeading} tabIndex={-1} className="workbench-proposals-heading">Propuestas ({result.proposals.length})</h3>
          {stale && <p className="notice" role="status">Los ajustes cambiaron. Vuelve a armar el set para aplicar una propuesta.</p>}
          {result.proposals.length === 0 && <p className="notice">No hay piezas de tu nivel para estas condiciones.</p>}
          {result.proposals.map((proposal, position) => {
            const sheet = setSheet(proposal.items.map(item => byId.get(item.item_id)), result.form, base, hpPercent);
            const missingRings = missingNationRings(proposal.items.map(item => item.item_id));
            return (
              <article key={position} className={`forge-proposal style-${proposal.style}`}>
                <header>
                  <strong>{styleNames[proposal.style].title}</strong>
                  <small>{styleNames[proposal.style].hint}</small>
                </header>
                <SheetLine sheet={sheet} current={current} />
                <p className="forge-cost">{costLine(proposal)}</p>
                {result.form.budget !== null && proposal.unpriced_pieces > 0 && <p className="sheet-note">Presupuesto pendiente de confirmar: faltan precios.</p>}
                {proposal.shortfalls.map((shortfall, n) => (
                  <p key={n} className={shortfall.impossible ? 'sheet-warning' : 'sheet-note'}><AlertTriangle size={13} /> {describeShortfall(shortfall)}</p>
                ))}
                <ul className="forge-pieces">
                  {proposal.items.map(item => {
                    const piece = byId.get(item.item_id);
                    return (
                      <li key={item.slot} title={item.unverified ? 'Condiciones de uso sin verificar' : undefined}>
                        <span className="item-frame"><EquipmentIcon itemId={item.item_id} slot={item.slot} graphic={graphics.get(item.item_id)} /></span>
                        <span>{name(item.item_id)}<small>{slotNames[item.slot]} · Nv. {piece?.level ?? '?'}{piece?.rarity === 'epic' ? ' · épica' : piece?.rarity === 'relic' ? ' · reliquia' : ''}</small></span>
                        <span className="forge-piece-tools">
                          <button type="button" className="icon-button" aria-pressed={pins[item.slot] === item.item_id} title="Fijar: saldrá en todos los sets"
                            aria-label={`Fijar ${name(item.item_id)}`} onClick={() => onTogglePin?.(item.slot, item.item_id)}><Pin size={13} /></button>
                          <button type="button" className="icon-button" title="Descartar: no volverá a salir" aria-label={`Descartar ${name(item.item_id)}`}
                            onClick={() => onToggleExclude?.(item.item_id)}><Ban size={13} /></button>
                        </span>
                        {item.owned ? <em className="owned">La tienes</em>
                          : item.kamas ? <em className="priced">{kamasText(item.kamas)}</em>
                          : <input className="price-input" type="number" min={0} step={1000} inputMode="numeric" placeholder="Precio"
                            aria-label={`Precio de ${name(item.item_id)} en kamas`} title="Escribe lo que cuesta en el mercado; se usa al volver a armar"
                            defaultValue={typedPrices[item.item_id] ?? ''}
                            onBlur={event => typePrice(item.item_id, event.target.value ? Number(event.target.value) : null)} />}
                      </li>
                    );
                  })}
                </ul>
                <footer>
                  <button type="button" className="button primary compact" disabled={applying || stale || running || missingRings.length > 0} onClick={() => void applySet(piecesOf(proposal))}>Equipar este set</button>
                  <button type="button" className="button secondary compact" disabled={stale || running} title="Crea un conjunto nuevo con estas piezas y deja el actual como está"
                    onClick={() => onSaveAsSet(piecesOf(proposal), `${styleNames[proposal.style].title} · Nv. ${level}`)}><CopyPlus size={14} /> Guardar como conjunto nuevo</button>
                  <button type="button" className="button secondary compact" onClick={() => onSendMissing(piecesOf(proposal), `${styleNames[proposal.style].title} · Nv. ${level}`)}>Enviar faltantes a Oficios</button>
                  {missingRings.map(({ sword, ring }) => (
                <p key={sword} className="sheet-warning"><AlertTriangle size={13} /> {byId.get(sword)?.name ?? 'El arma de nación'} no se puede portar sin {byId.get(ring)?.name ?? 'su anillo de nación'}: añádelo a mano o fíjalo.</p>
              ))}
              {proposal.unverified_pieces > 0 && <small>Revisa en el juego las condiciones de {proposal.unverified_pieces} piezas.</small>}
                </footer>
              </article>
            );
          })}
        </div>
      )}

      <InventoryScan index={index} level={level} name={name} graphics={graphics} owned={inventory}
        onSave={onInventory} owner={owner} onKamas={kamas => patch({ budget: kamas })} />

    </section>
  );
}
