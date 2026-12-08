'use client';

import { AlertTriangle, ArrowDown, ArrowUp, CopyPlus, Hammer, Plus, SlidersHorizontal, Undo2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EquipmentIcon, RunningJalato } from './armory';
import { NumberField } from './builder-controls';
import { slotNames, type CatalogIndex, type Characteristics, type DungeonEntry, type IndexItem, type PlayRole } from './builder-data';
import { fmt } from './builder-logic';
import { aptitudesFromPoints, characteristicBonus, clampPoints, totalPointsSummary, typicalPoints, type Points } from './characteristics-logic';
import { enchantmentSummaryBonus } from './enchantments-logic';
import templatesData from './class-templates.json';
import { InventoryScan } from './inventory-scan';
import { CommunityBox } from './community-box';
import {
  applyTemplate, baseCharacter, buildForgeRequest, costLine, damageExtraNames, defaultForm, describeShortfall, elementNames, isPresetPoints, kamasText,
  missingNationRings, priorityNames, roleNames, setSheet, styleNames, typicalAt,
  type ClassTemplates, type DamageExtra, type ForgeForm, type ForgeProposal, type ForgeResult, type Priority, type Role,
} from './set-forge-logic';

const templates = templatesData as ClassTemplates;
const formKey = 'elioscope-forge-form';

/** Elements the player last chose in the forge, so the sheet places random masteries there. */
export function savedForgeElements(): number[] {
  try {
    const elements = JSON.parse(localStorage.getItem(formKey) ?? 'null')?.form?.elements;
    return Array.isArray(elements) ? elements.filter((e: unknown) => Number.isInteger(e) && (e as number) >= 0 && (e as number) <= 3) : [];
  } catch { return []; }
}
const pricesKey = 'elioscope-forge-prices';
const elementColors = ['#e9672f', '#3cb4f6', '#7fb72a', '#b07cff'];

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
          <span key={element} style={{ ['--el' as string]: elementColors[element] }} title={`${elementNames[element]}: ${fmt(sheet.resistance[element])} puntos`}>
            {percent} %{current && <Delta value={percent - current.resistancePercent[element]} />}
          </span>
        ))}
      </div>
    </div>
  );
}

export function SetForgePanel({ index, level, points, onPoints, onOpenCharacteristics, extraCharacteristics = [], pins, excluded, verified, equipped, name, graphics, onEquipSet, inventory, prices, onInventory, onSaveAsSet, identity, onIdentity, journal, onElements }: {
  index: CatalogIndex | null;
  level: number;
  points: Points;
  onPoints: (next: Points) => void;
  onOpenCharacteristics?: () => void;
  /** Extra characteristics on the equipped set (per-piece shards). */
  extraCharacteristics?: Characteristics[];
  pins: Record<number, number>;
  excluded: number[];
  verified: Set<number>;
  equipped: Record<number, number>;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  onEquipSet: (equipped: Record<number, number>) => void;
  inventory: Record<number, number>;
  prices: Map<number, number>;
  /** Pieces read from the game: counted as owned. */
  onInventory: (ids: number[]) => void;
  onSaveAsSet: (equipped: Record<number, number>, title: string) => void;
  identity: { job?: number; roles?: PlayRole[] };
  onIdentity: (job: number | undefined, roles: PlayRole[]) => void;
  journal: DungeonEntry[];
  onElements?: (elements: number[]) => void;
}) {
  const [form, setForm] = useState<ForgeForm>(defaultForm);
  const [job, setJob] = useState<number | ''>('');
  const [role, setRole] = useState<Role>('damage');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ proposals: ForgeProposal[]; ms: number; form: ForgeForm } | null>(null);
  const [undo, setUndo] = useState<Record<number, number> | null>(null);
  const [loaded, setLoaded] = useState(false);
  /** Prices the player typed for pieces nobody had priced; they win over everything else. */
  const [typedPrices, setTypedPrices] = useState<Record<number, number>>({});

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(formKey) ?? 'null');
      if (saved && typeof saved === 'object') setForm({ ...defaultForm, ...saved.form, targets: { ...defaultForm.targets, ...saved.form?.targets }, bonus: { ...defaultForm.bonus, ...saved.form?.bonus } });
      if (saved?.job) setJob(saved.job);
      if (saved?.role) setRole(saved.role);
    } catch { /* a broken saved form starts fresh */ }
    try {
      const typed = JSON.parse(localStorage.getItem(pricesKey) ?? '{}');
      if (typed && typeof typed === 'object') setTypedPrices(Object.fromEntries(Object.entries(typed).filter(([, v]) => Number(v) > 0).map(([k, v]) => [k, Number(v)])));
    } catch { /* ignore */ }
    setLoaded(true);
  }, []);
  useEffect(() => {
    // Only after reading: saving first would overwrite the stored form with the defaults.
    if (loaded) localStorage.setItem(formKey, JSON.stringify({ form, job, role }));
  }, [loaded, form, job, role]);

  useEffect(() => { if (loaded) onElements?.(form.elements); }, [loaded, form.elements, onElements]);

  const byId = useMemo(() => new Map<number, IndexItem>((index?.items ?? []).map(item => [item.item_id, item])), [index]);
  const jobTemplates = templates.classes.find(entry => entry.id === job);
  const roleTemplate = jobTemplates?.roles.find(entry => entry.role === role);
  const typical = templates.typical.length ? typicalAt(templates, level) : null;
  const shown = result?.form ?? form;
  const clampedPoints = useMemo(() => clampPoints(points, level), [points, level]);
  const charBonus = useMemo(() => characteristicBonus(clampedPoints), [clampedPoints]);
  const aptitudes = useMemo(() => aptitudesFromPoints(clampedPoints), [clampedPoints]);
  const pointsSummary = useMemo(() => totalPointsSummary(clampedPoints, level), [clampedPoints, level]);
  const equippedShardBonus = useMemo(() => enchantmentSummaryBonus(extraCharacteristics), [extraCharacteristics]);
  const hasEquippedShards = equippedShardBonus.mastery > 0 || equippedShardBonus.resistance > 0 || equippedShardBonus.hp > 0;
  const hpPercent = charBonus.hp_percent ?? 0;
  const base = baseCharacter(level, aptitudes, shown.bonus, clampedPoints);
  const allPrices = useMemo(() => new Map([...prices, ...Object.entries(typedPrices).map(([id, kamas]) => [Number(id), kamas] as const)]), [prices, typedPrices]);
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
      ...Object.values(equipped).map(id => byId.get(id)),
      ...extraCharacteristics.map(characteristics => ({ characteristics })),
    ], shown, baseCharacter(level, aptitudes, undefined, clampedPoints), hpPercent)
    : null;

  const patch = (next: Partial<ForgeForm>) => setForm(value => ({ ...value, ...next }));
  const target = (key: keyof ForgeForm['targets'], value: number | null) => patch({ targets: { ...form.targets, [key]: value ?? 0 } });

  function useTemplate(nextJob: number | '', nextRole: Role) {
    const entry = templates.classes.find(c => c.id === nextJob);
    const template = entry?.roles.find(r => r.role === nextRole) ?? entry?.roles[0];
    if (!template) return;
    if (template.role !== nextRole) setRole(template.role);
    setForm(value => applyTemplate(value, template, level));
    // Fill typical characteristics when none are set or they are still an untouched role preset.
    if (isPresetPoints(points, level)) {
      onPoints(typicalPoints(level, { role: template.role, reach: template.reach, extras: template.extras }));
    }
    if (nextJob) {
      const mappedRole: PlayRole = template.role === 'defensive' ? 'tank'
        : template.role === 'healing' ? 'heal'
        : template.role === 'support' ? 'support'
        : template.reach === 'distance' ? 'dmg_distance' : 'dmg_melee';
      if (!identity.job || identity.job === nextJob) {
        onIdentity(nextJob, identity.roles?.length ? identity.roles : [mappedRole]);
      }
    }
  }

  async function run() {
    if (!index) return;
    setRunning(true);
    setError('');
    try {
      const request = buildForgeRequest(form, index, { level, aptitudes, points: clampedPoints, pinned: pins, banned: excluded, verified, inventory, prices: allPrices });
      const started = performance.now();
      const answer = await forgeInWorker(request);
      setResult({ proposals: answer.proposals, ms: performance.now() - started, form });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setRunning(false);
    }
  }

  const piecesOf = (proposal: ForgeProposal) => Object.fromEntries(proposal.items.map(item => [item.slot, item.item_id]));
  function equipProposal(proposal: ForgeProposal) {
    setUndo(equipped);
    onEquipSet(piecesOf(proposal));
  }

  const unused = (Object.keys(priorityNames) as Priority[]).filter(p => !form.priorities.includes(p));

  return (
    <section className="panel set-forge" aria-label="Armar set desde cero">
      <div className="set-forge-head">
        <h2>Armar set desde cero</h2>
        <p>{fmt(index?.items.length ?? 0)} piezas. Los valores son los de la ficha del juego: base, características, equipo, engarces y sublimaciones.</p>
      </div>

      <div className="forge-quick">
        <label className="field compact-field"><span>Clase</span>
          <select value={job} onChange={event => {
            const next = event.target.value ? Number(event.target.value) : '';
            setJob(next);
            useTemplate(next, role);
            if (next && !identity.job) onIdentity(next, identity.roles ?? []);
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
              return <button key={label} type="button" className="chip" aria-pressed={on} style={{ ['--el' as string]: elementColors[element] }}
                onClick={() => patch({ elements: on ? form.elements.filter(e => e !== element) : [...form.elements, element].sort() })}>{label}</button>;
            })}
          </div>
        </div>
        <button type="button" className="button primary" disabled={!index || running || !form.elements.length} onClick={() => void run()}>
          {running ? <RunningJalato /> : <Hammer size={17} />} {running ? 'Armando…' : 'Armar set'}
        </button>
      </div>
      {roleTemplate && (
        <small className="hint">
          Plantilla: media de {fmt(roleTemplate.builds)} builds de {jobTemplates?.name} ({roleNames[role].toLowerCase()}).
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

      <details className="forge-advanced">
        <summary>Ajustes avanzados</summary>
      <div className="set-forge-form">
        <fieldset>
          <legend>Alcance y dominios extra</legend>
          <div className="chip-row" role="group" aria-label="Distancia">
            {(['melee', 'distance'] as const).map(reach => (
              <button key={reach} type="button" className="chip" aria-pressed={form.reach === reach} onClick={() => patch({ reach })}>
                {reach === 'melee' ? 'Melé' : 'Distancia'}</button>
            ))}
          </div>
          <div className="chip-row" role="group" aria-label="Dominios extra">
            {(Object.keys(damageExtraNames) as DamageExtra[]).map(extra => {
              const on = form.extras.includes(extra);
              return <button key={extra} type="button" className="chip" aria-pressed={on}
                onClick={() => patch({ extras: on ? form.extras.filter(e => e !== extra) : [...form.extras, extra] })}>{damageExtraNames[extra]}</button>;
            })}
          </div>
        </fieldset>

        <fieldset>
          <legend>Mínimos en la ficha</legend>
          <div className="mini-grid">
            <NumberField label="PA" value={form.targets.ap} max={30} change={v => target('ap', v)} />
            <NumberField label="PM" value={form.targets.mp} max={20} change={v => target('mp', v)} />
            <NumberField label="Alcance" value={form.targets.range} max={10} change={v => target('range', v)} />
            <NumberField label="PW" value={form.targets.wp} max={30} change={v => target('wp', v)} />
            <NumberField label="Crít. %" value={form.targets.critical} max={100} change={v => target('critical', v)} />
            <NumberField label="Res. %" value={form.targets.resistance} max={90} change={v => target('resistance', v)} />
          </div>
          <small className="hint">
            0 = sin mínimo. Características ({fmt(pointsSummary.spent)}/{fmt(pointsSummary.total)} pts):
            {charBonus.ap ? ` +${charBonus.ap} PA` : ''}
            {charBonus.mp ? ` · +${charBonus.mp} PM` : ''}
            {charBonus.range ? ` · +${charBonus.range} Alc.` : ''}
            {charBonus.res_elemental ? ` · +${charBonus.res_elemental} res.` : ''}
            {charBonus.hp_percent ? ` · +${charBonus.hp_percent} % PdV` : ''}
          </small>
          {onOpenCharacteristics && (
            <button type="button" className="button ghost compact" onClick={onOpenCharacteristics}>
              <SlidersHorizontal size={14} /> Editar características
            </button>
          )}
          <small className="hint">
            Engarces y sublimaciones (estimados para las propuestas):
            {hasEquippedShards && (
              <> · <button type="button" className="dj-link" onClick={() => patch({ bonus: { ...form.bonus, ...equippedShardBonus } })}>Usar suma de mis engarces actuales</button></>
            )}
          </small>
          <div className="mini-grid">
            <NumberField label="+Dominio" value={form.bonus.mastery} max={5000} change={v => patch({ bonus: { ...form.bonus, mastery: v ?? 0 } })} />
            <NumberField label="+Res. pts" value={form.bonus.resistance} max={2000} change={v => patch({ bonus: { ...form.bonus, resistance: v ?? 0 } })} />
            <NumberField label="+PdV" value={form.bonus.hp} max={20000} change={v => patch({ bonus: { ...form.bonus, hp: v ?? 0 } })} />
            <NumberField label="+Crít. %" value={form.bonus.critical} max={100} change={v => patch({ bonus: { ...form.bonus, critical: v ?? 0 } })} />
          </div>
        </fieldset>

        <fieldset>
          <legend>Prioridad</legend>
          <ol className="priority-list">
            {form.priorities.map((priority, position) => (
              <li key={priority}>
                <span>{position + 1}. {priorityNames[priority]}</span>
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
          <NumberField label="Presupuesto (K)" value={form.budget} max={999999999999} placeholder="Sin límite" allowEmpty change={v => patch({ budget: v })} />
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
        </fieldset>
      </div>

      </details>

      <div className="set-forge-run">
        {typical && role === 'damage' && <small className="hint">Media de {typical.builds} builds de daño, nv. {typical.level}: {fmt(Math.round(typical.ap))} PA · {fmt(Math.round(typical.mp))} PM · {fmt(Math.round(typical.critical))} % crít. · {fmt(Math.round(typical.mastery))} dominio · {fmt(Math.round(typical.resistance))} % res. (con engarces).</small>}
        {Object.keys(pins).length > 0 && <small className="hint">Respeta las {Object.keys(pins).length} piezas fijadas.</small>}
      </div>
      {error && <p className="callout" role="alert">{error}</p>}
      {undo && (
        <p className="notice forge-undo" role="status">Set equipado. <button type="button" className="button ghost compact" onClick={() => { onEquipSet(undo); setUndo(null); }}><Undo2 size={14} /> Deshacer</button></p>
      )}

      {result && (
        <div className="forge-proposals">
          {result.proposals.length === 0 && <p className="notice">No hay piezas de tu nivel para estas condiciones.</p>}
          {result.proposals.map((proposal, position) => {
            const sheet = setSheet(proposal.items.map(item => byId.get(item.item_id)), result.form, base, hpPercent);
            return (
              <article key={position} className={`forge-proposal style-${proposal.style}`}>
                <header>
                  <strong>{styleNames[proposal.style].title}</strong>
                  <small>{styleNames[proposal.style].hint}</small>
                </header>
                <SheetLine sheet={sheet} current={current} />
                <p className="forge-cost">{costLine(proposal)}</p>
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
                  <button type="button" className="button primary compact" onClick={() => equipProposal(proposal)}>Equipar este set</button>
                  <button type="button" className="button secondary compact" title="Crea un conjunto nuevo con estas piezas y deja el actual como está"
                    onClick={() => onSaveAsSet(piecesOf(proposal), `${styleNames[proposal.style].title} · Nv. ${level}`)}><CopyPlus size={14} /> Guardar como conjunto nuevo</button>
                  {missingNationRings(proposal.items.map(item => item.item_id)).map(({ sword, ring }) => (
                <p key={sword} className="sheet-warning"><AlertTriangle size={13} /> {byId.get(sword)?.name ?? 'El arma de nación'} no se puede portar sin {byId.get(ring)?.name ?? 'su anillo de nación'}: añádelo a mano o fíjalo.</p>
              ))}
              {proposal.unverified_pieces > 0 && <small>Revisa en el juego las condiciones de {proposal.unverified_pieces} piezas.</small>}
                </footer>
              </article>
            );
          })}
          <small className="hint">{fmt(Math.round(result.ms))} ms.</small>
        </div>
      )}
      <CommunityBox level={level} job={identity.job} roles={identity.roles} onIdentity={onIdentity} equipped={equipped}
        forged={(result?.proposals ?? []).map(piecesOf)} journal={journal} name={name} graphics={graphics}
        onEquipSet={next => { setUndo(equipped); onEquipSet(next); }} />

      <InventoryScan index={index} level={level} name={name} graphics={graphics} owned={inventory}
        onSave={onInventory} onKamas={kamas => patch({ budget: kamas })} />

    </section>
  );
}
