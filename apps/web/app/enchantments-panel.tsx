'use client';

import { AlertTriangle, ArrowDown, ArrowUp, Columns3, List, Minus, Plus, Sparkles, Trash2, Wand2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EquipmentIcon, ItemPicture } from './armory';
import { getTauriBridge } from './combat-native';
import { usePersistedState } from './persisted-state';
import {
  slotNames,
  type Characteristics,
  type IndexItem,
  type PieceEnchantment,
  type ShardSocket,
  type SocketColor,
  type SublimationItem,
} from './builder-data';
import { fmt } from './builder-logic';
import {
  compatibleSpecialSublimations,
  compatibleSublimations,
  doubleShardsForSlot,
  enchantmentWarnings,
  getShard,
  isDoubleShardSlot,
  isSocketableSlot,
  matchesSocketPattern,
  maxShardLevel,
  shardCumulativeCost,
  shardDefinitions,
  shardFitsSocket,
  shardValue,
  socketColorNames,
  usualElements,
} from './enchantments-logic';
import { BREED_NAMES, useLocalIconBase, WakfuCharacteristicIcon } from './wakfu-icons';
import { ElementPicker } from './element-picker';
import { recommendedSublimations } from './sublimation-recs';


const slotOrder = [9, 6, 11, 7, 10, 8, 5, 3, 4, 1, 2, 12, 13, 14, 15];

let stateTextsPromise: Promise<Record<string, string>> | null = null;
function useStateTexts(): Record<string, string> {
  const [texts, setTexts] = useState<Record<string, string>>({});
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) return;
    let alive = true;
    stateTextsPromise ??= bridge.core
      .invoke<Record<string, string>>('game_state_texts')
      .catch(() => ({}));
    void stateTextsPromise.then(map => {
      if (alive && map) setTexts(map);
    });
    return () => { alive = false; };
  }, []);
  return texts;
}

function SubHoverCard({
  sub,
  description,
  reason,
  fitsNow,
  rect,
}: {
  sub: SublimationItem;
  description?: string;
  reason?: string;
  fitsNow?: boolean;
  rect: { left: number; right: number; top: number; bottom: number };
}) {
  const width = 290;
  const vw = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const vh = typeof window === 'undefined' ? 800 : window.innerHeight;
  const left = rect.right + 10 + width <= vw ? rect.right + 10 : Math.max(8, rect.left - width - 10);
  const top = Math.max(8, Math.min(rect.top, vh - 220));
  const kind = sub.epic ? 'Sublimación épica' : sub.relic ? 'Sublimación reliquia' : 'Pergamino de sublimación';
  return (
    <aside className="piece-hover-card sub-hover-card" role="tooltip" style={{ left, top }}>
      <header>
        <ItemPicture gfxId={sub.gfx_id} size={30} />
        <div>
          <strong>{sub.name}</strong>
          <small>
            {kind} · +{sub.level} nv.{sub.max_stack ? ` · máx. ${sub.max_stack}` : ''}
          </small>
        </div>
      </header>
      {sub.pattern.length > 0 && (
        <div className="sub-hover-pattern">
          <span>Colores en orden:</span>
          <div className="sub-pattern">
            {sub.pattern.map((c, i) => <ColorPip key={i} color={c} />)}
          </div>
          {fitsNow !== undefined && (
            <small className={fitsNow ? 'sub-fit-ok' : 'sub-fit-no'}>
              {fitsNow ? 'Encaja ahora' : 'Requiere cambiar colores'}
            </small>
          )}
        </div>
      )}
      {reason && <p className="sub-hover-reason">{reason}</p>}
      {description ? (
        <p className="sub-hover-desc">{description}</p>
      ) : (
        <p className="sub-hover-desc muted">
          Efecto pasivo de combate. El JSON público de Ankama no incluye el texto de estado; en Elioscope Desktop con Wakfu instalado se lee automáticamente del juego.
        </p>
      )}
    </aside>
  );
}

// Socket shapes as the game draws them: red square, green pentagon, blue triangle, white round.
const socketFill: Record<number, string> = { 0: 'none', 1: '#e0463a', 2: '#3fbf55', 3: '#2f9be0', 4: '#eef2f6' };
function shapeOf(color: number, inset = 0) {
  const k = (v: number) => 12 + (v - 12) * (1 - inset);
  switch (color) {
    case 1: return <rect x={k(3)} y={k(3)} width={18 * (1 - inset)} height={18 * (1 - inset)} rx={2} />;
    case 2: return <polygon points={[[12, 2], [22, 9.5], [18.2, 21.5], [5.8, 21.5], [2, 9.5]].map(([x, y]) => `${k(x)},${k(y)}`).join(' ')} />;
    case 3: return <polygon points={[[12, 2], [22.5, 21], [1.5, 21]].map(([x, y]) => `${k(x)},${k(y)}`).join(' ')} />;
    default: return <circle cx={12} cy={12} r={9.5 * (1 - inset)} />;
  }
}
/**
 * A socket: the game's own icon (red square, green pentagon, blue triangle, gold circle) from the
 * player's install through the desktop (`/icons/shard/<colour × 10 + full>.png`, never bundled),
 * full with a shard in it (`children`, the shard's stat icon), empty without. Drawn shape otherwise.
 */
export function SocketShape({ color, size = 22, full, children }: { color: number; size?: number; full?: boolean; children?: React.ReactNode }) {
  const base = useLocalIconBase();
  const [failed, setFailed] = useState(false);
  if (base && !failed && color >= 1 && color <= 4) {
    return (
      <span className="socket-shape socket-shape-game" data-color={color} style={{ width: size, height: size }}>
        <img src={`${base}/icons/shard/${color * 10 + (children || full ? 1 : 0)}.png`} alt="" width={size} height={size} onError={() => setFailed(true)} />
        {children && <span className="socket-shape-icon">{children}</span>}
      </span>
    );
  }
  return (
    <span className="socket-shape" data-color={color} style={{ width: size, height: size }}>
      <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
        <g fill={socketFill[color] ?? 'none'} stroke={color ? '#111' : '#8a7d63'} strokeWidth={color ? 1.2 : 1.4} strokeDasharray={color ? undefined : '3 2'}>{shapeOf(color)}</g>
        {color > 0 && !children && <g fill="none" stroke={color === 4 ? '#7d8794' : '#fff'} strokeWidth={1.4}>{shapeOf(color, .45)}</g>}
      </svg>
      {children && <span className="socket-shape-icon">{children}</span>}
    </span>
  );
}

function ColorPip({ color }: { color: SocketColor }) {
  return <span className="socket-pip-shape" title={socketColorNames[color]} aria-label={socketColorNames[color]}><SocketShape color={color} size={18} /></span>;
}

export function EnchantmentsPanel({
  slot,
  onSlot,
  equipped,
  enchantments,
  sublimations,
  job,
  roles,
  ready = true,
  busy = false,
  name,
  graphics,
  itemOf,
  characteristicsOf,
  onChangeSlot,
}: {
  slot: number;
  onSlot: (slot: number) => void;
  equipped: Record<number, number>;
  enchantments: Record<number, PieceEnchantment>;
  sublimations: SublimationItem[];
  /** Active build class ID (1..20) and roles to highlight recommended sublimations. */
  job?: number;
  roles?: string[];
  ready?: boolean;
  busy?: boolean;
  name: (id: number) => string;
  graphics: Map<number, number | undefined>;
  itemOf: (id: number) => Pick<IndexItem, 'level' | 'rarity' | 'no_shards'> | undefined;
  /** The piece's stats, to offer the elements of «Dominio/Resistencia de N elementos». */
  characteristicsOf?: (id: number) => Characteristics | undefined;
  onChangeSlot: (slot: number, next: PieceEnchantment | undefined) => void;
}) {
  const [subSearch, setSubSearch] = usePersistedState('enc.subSearch', '');
  const [showAllSubs, setShowAllSubs] = usePersistedState('enc.showAllSubs', false);
  const [viewMode, setViewMode] = usePersistedState<'piece' | 'columns'>('enc.viewMode', 'piece');
  const [hoveredSub, setHoveredSub] = useState<{
    sub: SublimationItem;
    reason?: string;
    fitsNow?: boolean;
    rect: { left: number; right: number; top: number; bottom: number };
  } | null>(null);
  const stateTexts = useStateTexts();
  const subDescription = (sub: SublimationItem | undefined) =>
    sub?.state_id !== undefined ? stateTexts[String(sub.state_id)] : undefined;
  const recs = useMemo(() => recommendedSublimations(job, roles, sublimations), [job, roles, sublimations]);
  const className = job !== undefined ? BREED_NAMES[job] : undefined;

  const equippedSlots = useMemo(
    () =>
      slotOrder.filter(id => {
        const item = equipped[id];
        if (item === undefined) return false;
        const meta = itemOf(item);
        if (isSocketableSlot(id, meta?.no_shards)) return true;
        // Keep non-socketable pieces (emblem/pet/mount/accessory/offhand) only if they have variable elements to choose.
        const ch = characteristicsOf?.(item);
        return Boolean(ch?.random_masteries?.length || ch?.random_resistances?.length);
      }),
    [equipped, itemOf, characteristicsOf],
  );
  const activeSlot = slot && equippedSlots.includes(slot) ? slot : (equippedSlots[0] ?? 0);
  const itemId = activeSlot ? equipped[activeSlot] : undefined;
  const piece = itemId !== undefined ? itemOf(itemId) : undefined;
  const current: PieceEnchantment = (activeSlot ? enchantments[activeSlot] : undefined) ?? { sockets: [] };
  const canSocket = Boolean(activeSlot && piece && isSocketableSlot(activeSlot, piece.no_shards));
  const maxLv = piece ? maxShardLevel(piece.level) : 0;

  const subById = useMemo(() => new Map(sublimations.map(sub => [sub.id, sub])), [sublimations]);
  const warnings = useMemo(
    () => enchantmentWarnings(equipped, enchantments, sublimations, id => {
      const meta = itemOf(id);
      return meta ? { ...meta, name: name(id) } : undefined;
    }),
    [equipped, enchantments, sublimations, itemOf, name],
  );

  const setShardCost = useMemo(() => {
    let total = 0;
    for (const [sText, id] of Object.entries(equipped)) {
      const s = Number(sText);
      const p = itemOf(id);
      const enc = enchantments[s];
      if (!p || !enc || !isSocketableSlot(s, p.no_shards)) continue;
      const cap = maxShardLevel(p.level);
      for (const sock of enc.sockets) {
        if (sock.shard && shardFitsSocket(sock.shard, sock.color)) {
          total += shardCumulativeCost(Math.min(cap, sock.level ?? cap));
        }
      }
    }
    return total;
  }, [equipped, enchantments, itemOf]);

  const pieceShardCost = useMemo(() => {
    if (!canSocket) return 0;
    return current.sockets.reduce((sum, sock) => (
      sock.shard && shardFitsSocket(sock.shard, sock.color)
        ? sum + shardCumulativeCost(Math.min(maxLv, sock.level ?? maxLv))
        : sum
    ), 0);
  }, [canSocket, current.sockets, maxLv]);

  const standardSubs = useMemo(() => {
    const pool = showAllSubs
      ? sublimations.filter(sub => !sub.epic && !sub.relic && sub.pattern.length === 3)
      : compatibleSublimations(current.sockets, sublimations);
    const needle = subSearch.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
    if (!needle) return pool;
    return pool.filter(sub => sub.name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').includes(needle));
  }, [sublimations, showAllSubs, current.sockets, subSearch]);

  const specialSubs = useMemo(
    () => compatibleSpecialSublimations(piece?.rarity, sublimations),
    [piece?.rarity, sublimations],
  );

  function saveForSlot(targetSlot: number, next: PieceEnchantment) {
    if (!targetSlot) return;
    if (!next.sockets.length && !next.sublimation && !next.specialSublimation && !next.masteryElements?.length && !next.resistanceElements?.length) {
      onChangeSlot(targetSlot, undefined);
    } else {
      onChangeSlot(targetSlot, next);
    }
  }

  function save(next: PieceEnchantment) {
    saveForSlot(activeSlot, next);
  }

  function cycleSlotSocketColor(targetSlot: number, index: number, pieceLevel: number) {
    const enc: PieceEnchantment = enchantments[targetSlot] ?? { sockets: [] };
    const cap = maxShardLevel(pieceLevel);
    const sockets = [...enc.sockets];
    if (index >= sockets.length) {
      while (sockets.length <= index && sockets.length < 4) sockets.push({ color: 1 });
      saveForSlot(targetSlot, { ...enc, sockets });
      return;
    }
    const nextColor = ((sockets[index].color % 4) + 1) as SocketColor;
    const prev = sockets[index];
    const keepShard = prev.shard && shardFitsSocket(prev.shard, nextColor);
    sockets[index] = keepShard ? { ...prev, color: nextColor, level: prev.level ?? Math.max(1, cap) } : { color: nextColor };
    saveForSlot(targetSlot, { ...enc, sockets });
  }

  function setSlotSocketShard(targetSlot: number, index: number, shardId: number | undefined, pieceLevel: number) {
    const enc: PieceEnchantment = enchantments[targetSlot] ?? { sockets: [] };
    const cap = maxShardLevel(pieceLevel);
    const sockets = enc.sockets.map((sock, i) => {
      if (i !== index) return sock;
      if (!shardId) return { color: sock.color };
      return { ...sock, shard: shardId, level: sock.level ? Math.min(cap, sock.level) : Math.max(1, cap) };
    });
    saveForSlot(targetSlot, { ...enc, sockets });
  }

  function updateSocket(index: number, patch: Partial<ShardSocket>) {
    const sockets = current.sockets.map((sock, i) => {
      if (i !== index) return sock;
      const updated = { ...sock, ...patch };
      if (updated.shard && !shardFitsSocket(updated.shard, updated.color)) {
        delete updated.shard;
        delete updated.level;
      }
      if (updated.shard && !updated.level) updated.level = Math.max(1, maxLv);
      return updated;
    });
    save({ ...current, sockets });
  }

  function addSocket(color: SocketColor = 4) {
    if (current.sockets.length >= 4) return;
    save({ ...current, sockets: [...current.sockets, { color }] });
  }

  function removeSocket(index: number) {
    save({ ...current, sockets: current.sockets.filter((_, i) => i !== index) });
  }

  function moveSocket(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= current.sockets.length) return;
    const sockets = [...current.sockets];
    [sockets[index], sockets[target]] = [sockets[target], sockets[index]];
    save({ ...current, sockets });
  }

  function fillFourWhite() {
    const sockets: ShardSocket[] = Array.from({ length: 4 }, (_, i) => {
      const existing = current.sockets[i];
      return existing ? { ...existing, color: 4, ...(existing.shard ? { level: maxLv } : {}) } : { color: 4 };
    });
    save({ ...current, sockets });
  }

  function maxAllSockets() {
    save({
      ...current,
      sockets: current.sockets.map(sock => (sock.shard ? { ...sock, level: maxLv } : sock)),
    });
  }

  function applySublimationAndColors(sub: SublimationItem) {
    const base = [...current.sockets];
    while (base.length < 3) base.push({ color: 4 });
    if (!matchesSocketPattern(base, sub.pattern)) {
      for (let i = 0; i < 3; i++) {
        const color = sub.pattern[i];
        const prev = base[i];
        const keepShard = prev.shard && shardFitsSocket(prev.shard, color);
        base[i] = keepShard ? { ...prev, color } : { color };
      }
    }
    save({ ...current, sockets: base, sublimation: sub.id });
  }

  if (equippedSlots.length === 0) {
    return (
      <div className="enchant-empty" role="status">
        <Sparkles size={22} />
        <strong>Ninguna pieza equipada</strong>
        <p>Equipa primero una o más piezas en la pestaña Equipo para configurar sus engarces y sublimaciones.</p>
      </div>
    );
  }

  const activeSub = current.sublimation ? subById.get(current.sublimation) : undefined;
  const activeSpecial = current.specialSublimation ? subById.get(current.specialSublimation) : undefined;

  const socketableEquipped = useMemo(
    () => equippedSlots.filter(id => isSocketableSlot(id, itemOf(equipped[id])?.no_shards)),
    [equippedSlots, equipped, itemOf],
  );

  return (
    <div className="enchant-wrap">
      <div className="enchant-mode-bar">
        <div className="enchant-mode-tabs" role="group" aria-label="Vista de encantamientos">
          <button
            type="button"
            className="chip"
            aria-pressed={viewMode === 'piece'}
            onClick={() => setViewMode('piece')}
          >
            <List size={13} aria-hidden="true" /> Por pieza
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={viewMode === 'columns'}
            onClick={() => setViewMode('columns')}
          >
            <Columns3 size={13} aria-hidden="true" /> Columnas (todo el set)
          </button>
        </div>
        {setShardCost > 0 && (
          <small className="enchant-total-shards">Total set: <b>{fmt(setShardCost)} esquirlas</b></small>
        )}
      </div>

      {viewMode === 'columns' ? (
        <div className="enchant-columns-wrap">
          {warnings.length > 0 && (
            <details className="enchant-warnings" role="note">
              <summary><AlertTriangle size={13} /> {warnings.length === 1 ? warnings[0] : `${warnings.length} avisos en los engarces del conjunto`}</summary>
              {warnings.length > 1 && warnings.map((warning, i) => <p key={i} className="sheet-warning">{warning}</p>)}
            </details>
          )}
          <div className="enchant-columns" aria-label="Engarces de todo el conjunto en columnas">
            {socketableEquipped.map(id => {
              const eqId = equipped[id];
              const meta = itemOf(eqId);
              const cap = meta ? maxShardLevel(meta.level) : 1;
              const enc: PieceEnchantment = enchantments[id] ?? { sockets: [] };
              const sub = enc.sublimation ? subById.get(enc.sublimation) : undefined;
              const doubles = doubleShardsForSlot(id);
              const cost = enc.sockets.reduce((sum, sock) => (
                sock.shard && shardFitsSocket(sock.shard, sock.color)
                  ? sum + shardCumulativeCost(Math.min(cap, sock.level ?? cap))
                  : sum
              ), 0);
              return (
                <article key={id} className="enchant-col-card">
                  <header className="enchant-col-head">
                    <span className="enchant-col-icon">
                      <EquipmentIcon itemId={eqId} slot={id} graphic={graphics.get(eqId)} />
                    </span>
                    <div className="enchant-col-title">
                      <strong>{slotNames[id]}</strong>
                      <small title={name(eqId)}>{name(eqId)} · Nv. {meta?.level ?? '?'}</small>
                    </div>
                    <button
                      type="button"
                      className="chip"
                      title="Abrir editor completo y sublimaciones de esta pieza"
                      onClick={() => { onSlot(id); setViewMode('piece'); }}
                    >
                      Subli
                    </button>
                  </header>

                  {doubles.length > 0 && (
                    <div className="enchant-col-x2" title={`Engarces ×2 en ${slotNames[id]}`}>
                      <b>×2</b>
                      {doubles.map(d => (
                        <span key={d.id} className="enchant-col-x2-item" data-color={d.color}>
                          <WakfuCharacteristicIcon code={d.icon} size={12} />
                        </span>
                      ))}
                    </div>
                  )}

                  <ul className="enchant-col-sockets">
                    {[0, 1, 2, 3].map(index => {
                      const sock = enc.sockets[index];
                      const shard = getShard(sock?.shard);
                      const effLv = sock?.level ? Math.min(cap, sock.level) : cap;
                      const fits = sock ? shardDefinitions.filter(s => shardFitsSocket(s.id, sock.color)) : [];
                      const gain = sock?.shard ? shardValue(sock.shard, effLv, id, meta?.level) : 0;
                      const isDouble = sock?.shard ? isDoubleShardSlot(sock.shard, id) : false;
                      return (
                        <li key={index} className="enchant-col-sock">
                          <button
                            type="button"
                            className="enchant-col-pip"
                            disabled={!ready || busy}
                            title={sock ? `${socketColorNames[sock.color]} (pulsa para cambiar color)` : 'Pulsa para abrir esta ranura'}
                            aria-label={`${slotNames[id]} ranura ${index + 1}`}
                            onClick={() => cycleSlotSocketColor(id, index, meta?.level ?? 1)}
                          >
                            <SocketShape color={sock?.color ?? 0} size={22}>
                              {shard && <WakfuCharacteristicIcon code={shard.icon} size={11} />}
                            </SocketShape>
                          </button>
                          {sock ? (
                            <>
                              <select
                                aria-label={`Esquirla ranura ${index + 1} de ${slotNames[id]}`}
                                disabled={!ready || busy}
                                value={sock.shard ?? ''}
                                onChange={e => setSlotSocketShard(id, index, e.target.value ? Number(e.target.value) : undefined, meta?.level ?? 1)}
                              >
                                <option value="">— Vacía —</option>
                                {fits.map(opt => (
                                  <option key={opt.id} value={opt.id}>
                                    {isDoubleShardSlot(opt.id, id) ? '★ ×2 ' : ''}{opt.label}
                                  </option>
                                ))}
                              </select>
                              {gain > 0 && (
                                <span className={`enchant-col-val${isDouble ? ' is-x2' : ''}`} title={`Nivel ${effLv}/${cap}`}>
                                  +{gain}
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="enchant-col-closed">Sin abrir</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  <footer className="enchant-col-foot">
                    {sub ? (
                      <span
                        className="enchant-col-sub"
                        onMouseEnter={e => {
                          const r = e.currentTarget.getBoundingClientRect();
                          setHoveredSub({
                            sub,
                            fitsNow: matchesSocketPattern(enc.sockets, sub.pattern),
                            rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                          });
                        }}
                        onMouseLeave={() => setHoveredSub(null)}
                      >
                        <ItemPicture gfxId={sub.gfx_id} size={16} />
                        {sub.name}
                      </span>
                    ) : (
                      <span className="enchant-col-sub muted">Sin sublimación</span>
                    )}
                    {cost > 0 && <small>{fmt(cost)} esq.</small>}
                  </footer>
                </article>
              );
            })}
          </div>
        </div>
      ) : (
      <div className="enchant-panel">
      <div className="enchant-runes" role="tablist" aria-label="Mis runas: piezas equipadas">
        <h3>Mis runas</h3>
        {equippedSlots.map(id => {
          const eqId = equipped[id];
          const enc = enchantments[id];
          const sub = enc?.sublimation ? subById.get(enc.sublimation) : undefined;
          return (
            <button key={id} type="button" role="tab" aria-selected={activeSlot === id} className="rune-row"
              onClick={() => onSlot(id)} title={`${slotNames[id]}: ${name(eqId)}${sub ? ` · ${sub.name}` : ''}`}>
              {[0, 1, 2, 3].map(index => {
                const socket = enc?.sockets[index];
                const shard = getShard(socket?.shard);
                return <SocketShape key={index} color={socket?.color ?? 0} size={26}>
                  {shard && <WakfuCharacteristicIcon code={shard.icon} size={13} />}</SocketShape>;
              })}
              <span className="rune-sub" data-on={Boolean(sub || enc?.specialSublimation)}>
                {sub?.gfx_id ? <ItemPicture gfxId={sub.gfx_id} size={22} /> : <Sparkles size={13} />}
              </span>
              <span className="enchant-chip-icon"><EquipmentIcon itemId={eqId} slot={id} graphic={graphics.get(eqId)} /></span>
            </button>
          );
        })}
      </div>

      <div className="enchant-editor">
      {/* Folded: a wall of notices pushed the piece being edited off the screen. */}
      {warnings.length > 0 && (
        <details className="enchant-warnings" role="note">
          <summary><AlertTriangle size={13} /> {warnings.length === 1 ? warnings[0] : `${warnings.length} avisos en los engarces del conjunto`}</summary>
          {warnings.length > 1 && warnings.map((warning, i) => <p key={i} className="sheet-warning">{warning}</p>)}
        </details>
      )}

      {activeSlot > 0 && itemId !== undefined && (
        <div className="enchant-piece">
          <header className="enchant-piece-head">
            <span className="item-frame">
              <EquipmentIcon itemId={itemId} slot={activeSlot} graphic={graphics.get(itemId)} />
            </span>
            <div className="enchant-piece-meta">
              <strong>{name(itemId)}</strong>
              <small>
                {slotNames[activeSlot]} · Nv. {piece?.level ?? '?'}
                {canSocket && ` · Tope engarce nv. ${maxLv}`}
                {pieceShardCost > 0 && ` · ${fmt(pieceShardCost)} esquirlas`}
                {setShardCost > 0 && setShardCost !== pieceShardCost && ` (${fmt(setShardCost)} total set)`}
              </small>
            </div>
            <div className="enchant-piece-actions">
              {canSocket && (
                <button type="button" className="chip" disabled={!ready || busy} onClick={fillFourWhite} title="Abrir 4 engarces blancos">
                  <Wand2 size={12} /> 4 blancas
                </button>
              )}
              {canSocket && current.sockets.some(s => s.shard && (s.level ?? maxLv) < maxLv) && (
                <button type="button" className="chip" disabled={!ready || busy} onClick={maxAllSockets}>
                  Subir a nv. {maxLv}
                </button>
              )}
              {(current.sockets.length > 0 || current.sublimation || current.specialSublimation) && (
                <button
                  type="button"
                  className="chip clear"
                  disabled={!ready || busy}
                  onClick={() => onChangeSlot(activeSlot, undefined)}
                >
                  <Trash2 size={12} /> Limpiar
                </button>
              )}
            </div>
          </header>

          {(() => {
            const stats = itemId !== undefined ? characteristicsOf?.(itemId) : undefined;
            if (!stats?.random_masteries?.length && !stats?.random_resistances?.length) return null;
            return (
              <section className="enchant-section enchant-elements" aria-label="Elementos de la pieza">
                <div className="enchant-section-head"><h3>Elementos de la pieza</h3></div>
                <ElementPicker characteristics={stats} enchantment={current} usual={usualElements(enchantments)} disabled={!ready || busy} onChange={save} />
              </section>
            );
          })()}

          {canSocket ? (
            <section className="enchant-section" aria-label="Ranuras de engarce">
              <div className="enchant-section-head">
                <h3>Engarces ({current.sockets.length}/4)</h3>
                {current.sockets.length < 4 && (
                  <div className="chip-row">
                    {([1, 2, 3, 4] as SocketColor[]).map(color => (
                      <button
                        key={color}
                        type="button"
                        className="chip socket-add"
                        data-color={color}
                        disabled={!ready || busy}
                        onClick={() => addSocket(color)}
                      >
                        <SocketShape color={color} size={15} /> {socketColorNames[color]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {current.sockets.length === 0 ? (
                <p className="enchant-hint">Añade de 1 a 4 ranuras (o pulsa «4 blancas») para engarzar esquirlas y pergaminos de sublimación.</p>
              ) : (
                <ul className="socket-list">
                  {current.sockets.map((socket, index) => {
                    const shard = getShard(socket.shard);
                    const effLv = Math.min(maxLv, socket.level ?? maxLv);
                    const bonus = shard ? shardValue(shard.id, effLv, activeSlot, piece?.level) : 0;
                    const doubled = shard ? isDoubleShardSlot(shard.id, activeSlot) : false;
                    const options = shardDefinitions.filter(def => shardFitsSocket(def.id, socket.color));
                    return (
                      <li key={index} className="socket-row">
                        <div className="socket-colors" role="group" aria-label={`Color del engarce ${index + 1}`}>
                          {([1, 2, 3, 4] as SocketColor[]).map(color => (
                            <button
                              key={color}
                              type="button"
                              className="socket-color-btn"
                              data-color={color}
                              aria-pressed={socket.color === color}
                              disabled={!ready || busy}
                              title={socketColorNames[color]}
                              aria-label={`${socketColorNames[color]} (engarce ${index + 1})`}
                              onClick={() => updateSocket(index, { color })}
                            >
                              <SocketShape color={color} size={20} />
                            </button>
                          ))}
                        </div>

                        <div className="socket-shard">
                          {shard && <WakfuCharacteristicIcon code={shard.icon} size={16} />}
                          <select
                            aria-label={`Efecto del engarce ${index + 1}`}
                            disabled={!ready || busy}
                            value={socket.shard ?? ''}
                            onChange={event => updateSocket(index, {
                              shard: event.target.value ? Number(event.target.value) : undefined,
                              level: event.target.value ? (socket.level ?? maxLv) : undefined,
                            })}
                          >
                            <option value="">— Sin efecto —</option>
                            {options.map(def => {
                              const val = shardValue(def.id, effLv || 1, activeSlot, piece?.level);
                              const dbl = isDoubleShardSlot(def.id, activeSlot);
                              return (
                                <option key={def.id} value={def.id}>
                                  {dbl ? '★ ' : ''}{def.label} (+{val}{dbl ? ' · ×2' : ''})
                                </option>
                              );
                            })}
                          </select>
                        </div>

                        {shard ? (
                          <div className="socket-level">
                            <span className="socket-bonus" data-double={doubled} title={doubled ? 'Bonificación doble en esta ranura' : undefined}>
                              +{fmt(bonus)}{doubled ? ' ×2' : ''}
                            </span>
                            <button
                              type="button"
                              className="icon-button"
                              disabled={!ready || busy || effLv <= 1}
                              aria-label={`Bajar nivel de ${shard.label}`}
                              onClick={() => updateSocket(index, { level: Math.max(1, effLv - 1) })}
                            >
                              <Minus size={12} />
                            </button>
                            <span className="socket-lv-num" title={`${fmt(shardCumulativeCost(effLv))} esquirlas`}>
                              Nv. {effLv}/{maxLv}
                            </span>
                            <button
                              type="button"
                              className="icon-button"
                              disabled={!ready || busy || effLv >= maxLv}
                              aria-label={`Subir nivel de ${shard.label}`}
                              onClick={() => updateSocket(index, { level: Math.min(maxLv, effLv + 1) })}
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        ) : <span className="socket-level-empty" />}

                        <div className="socket-order">
                          <button
                            type="button"
                            className="icon-button"
                            disabled={!ready || busy || index === 0}
                            aria-label={`Subir engarce ${index + 1}`}
                            onClick={() => moveSocket(index, -1)}
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={!ready || busy || index === current.sockets.length - 1}
                            aria-label={`Bajar engarce ${index + 1}`}
                            onClick={() => moveSocket(index, 1)}
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={!ready || busy}
                            aria-label={`Quitar engarce ${index + 1}`}
                            onClick={() => removeSocket(index)}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : (
            <p className="enchant-hint">Esta ranura ({slotNames[activeSlot]}) no tiene engarces de esquirlas en Wakfu.</p>
          )}

          {canSocket && (
            <section className="enchant-section" aria-label="Sublimación de pergamino">
              <div className="enchant-section-head">
                <h3>Sublimación</h3>
                <label className="enchant-toggle">
                  <input type="checkbox" checked={showAllSubs} onChange={event => setShowAllSubs(event.target.checked)} />
                  Ver todas ({fmt(sublimations.filter(s => !s.epic && !s.relic).length)})
                </label>
              </div>

              {activeSub && (
                <div
                  className="sub-active"
                  onMouseEnter={e => {
                    const r = e.currentTarget.getBoundingClientRect();
                    setHoveredSub({
                      sub: activeSub,
                      fitsNow: matchesSocketPattern(current.sockets, activeSub.pattern),
                      rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                    });
                  }}
                  onMouseLeave={() => setHoveredSub(null)}
                >
                  <ItemPicture gfxId={activeSub.gfx_id} size={26} />
                  <div className="sub-active-text">
                    <strong>{activeSub.name}</strong>
                    <small>
                      +{activeSub.level} nv.{activeSub.max_stack ? ` · máx. ${activeSub.max_stack}` : ''}
                    </small>
                    {subDescription(activeSub) && (
                      <small className="sub-effect-line">{subDescription(activeSub)}</small>
                    )}
                  </div>
                  <div className="sub-pattern">
                    {activeSub.pattern.map((c, i) => <ColorPip key={i} color={c} />)}
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    disabled={!ready || busy}
                    aria-label={`Quitar ${activeSub.name}`}
                    onClick={() => save({ ...current, sublimation: undefined })}
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
              {activeSub && !matchesSocketPattern(current.sockets, activeSub.pattern) && (
                <div className="sub-unmet" role="alert">
                  <strong>Esta pieza no cumple el requisito: en el juego la sublimación no se activará.</strong>
                  <p>Necesita {current.sockets.length < 3 ? 'al menos 3 ranuras' : 'tres ranuras seguidas'} con los colores {activeSub.pattern.map(c => socketColorNames[c]).join(' · ')}, en ese orden (una ranura blanca vale por cualquier color).
                    Opciones: cambia los colores con un reforjado, busca otra copia de la pieza con esos colores o elige otro pergamino de la lista que encaje con los que ya tienes.</p>
                  <button type="button" className="button secondary compact" disabled={!ready || busy} onClick={() => applySublimationAndColors(activeSub)}>Planificar con estos colores</button>
                </div>
              )}

              {recs.standard.length > 0 && (
                <div className="sub-recs" aria-label="Sublimaciones recomendadas para tu clase">
                  <div className="sub-recs-head">
                    <span>
                      <Sparkles size={13} aria-hidden="true" />
                      <strong>Recomendadas{className ? ` para ${className}` : ''}</strong>
                    </span>
                    <small>{recs.roleLabel}</small>
                  </div>
                  <ul className="sub-recs-grid" onMouseLeave={() => setHoveredSub(null)}>
                    {recs.standard.map(({ sub, family, reason }) => {
                      const fitsNow = matchesSocketPattern(current.sockets, sub.pattern);
                      const isChosen = current.sublimation === sub.id;
                      return (
                        <li
                          key={sub.id}
                          className="sub-rec-card"
                          data-selected={isChosen}
                          data-fits={fitsNow}
                          onMouseEnter={e => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setHoveredSub({
                              sub,
                              reason,
                              fitsNow,
                              rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                            });
                          }}
                        >
                          <div className="sub-rec-top">
                            <ItemPicture gfxId={sub.gfx_id} size={22} />
                            <button
                              type="button"
                              className="sub-rec-name"
                              title={`Ver todos los niveles de ${family}`}
                              onClick={() => { setShowAllSubs(true); setSubSearch(family); }}
                            >
                              <strong>{sub.name}</strong>
                              <small>{reason}</small>
                            </button>
                          </div>
                          <div className="sub-rec-foot">
                            <div className="sub-pattern">
                              {sub.pattern.map((c, i) => <ColorPip key={i} color={c} />)}
                            </div>
                            <button
                              type="button"
                              className="chip"
                              disabled={!ready || busy || isChosen}
                              onClick={() => fitsNow ? save({ ...current, sublimation: sub.id }) : applySublimationAndColors(sub)}
                            >
                              {isChosen ? 'Activa' : fitsNow ? 'Aplicar' : 'Adaptar'}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="sub-picker">
                <input
                  type="search"
                  placeholder={current.sockets.length < 3 && !showAllSubs ? 'Activa «Ver todas» o abre 3 ranuras…' : 'Filtrar pergamino (ej. Ruina, Devastación)…'}
                  aria-label="Filtrar sublimaciones"
                  value={subSearch}
                  onChange={event => setSubSearch(event.target.value)}
                />
                {standardSubs.length > 0 ? (
                  <ul className="sub-list" onMouseLeave={() => setHoveredSub(null)}>
                    {standardSubs.slice(0, 40).map(sub => {
                      const fitsNow = matchesSocketPattern(current.sockets, sub.pattern);
                      const isChosen = current.sublimation === sub.id;
                      return (
                        <li
                          key={sub.id}
                          className="sub-row"
                          data-selected={isChosen}
                          onMouseEnter={e => {
                            const r = e.currentTarget.getBoundingClientRect();
                            setHoveredSub({
                              sub,
                              fitsNow,
                              rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                            });
                          }}
                        >
                          <div className="sub-pattern">
                            {sub.pattern.map((c, i) => <ColorPip key={i} color={c} />)}
                          </div>
                          <ItemPicture gfxId={sub.gfx_id} size={22} />
                          <span className="sub-name">
                            <strong>{sub.name}</strong>
                            <small>+{sub.level} nv.{sub.max_stack ? ` (máx. ${sub.max_stack})` : ''}</small>
                          </span>
                          <button
                            type="button"
                            className="chip"
                            disabled={!ready || busy || isChosen}
                            onClick={() => fitsNow ? save({ ...current, sublimation: sub.id }) : applySublimationAndColors(sub)}
                          >
                            {isChosen ? 'Activa' : fitsNow ? 'Aplicar' : 'Adaptar y aplicar'}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <small className="enchant-hint">
                    {current.sockets.length < 3 && !showAllSubs
                      ? 'Se necesitan al menos 3 engarces para ver las sublimaciones compatibles con sus colores (o marca «Ver todas»).'
                      : 'Ninguna sublimación coincide con el filtro.'}
                  </small>
                )}
              </div>
            </section>
          )}

          {(piece?.rarity === 'epic' || piece?.rarity === 'relic') && (
            <section className="enchant-section" aria-label="Runa épica o reliquia">
              <div className="enchant-section-head">
                <h3>Sublimación {piece.rarity === 'epic' ? 'épica' : 'reliquia'}</h3>
              </div>
              <div className="sub-special-row">
                <ItemPicture gfxId={activeSpecial?.gfx_id} size={26} />
                <select
                  aria-label={`Sublimación ${piece.rarity === 'epic' ? 'épica' : 'reliquia'}`}
                  disabled={!ready || busy}
                  value={current.specialSublimation ?? ''}
                  onChange={event => save({
                    ...current,
                    specialSublimation: event.target.value ? Number(event.target.value) : undefined,
                  })}
                >
                  <option value="">— Ninguna —</option>
                  {specialSubs.map(sub => (
                    <option key={sub.id} value={sub.id}>{sub.name}</option>
                  ))}
                </select>
              </div>
              {(() => {
                const specialRecs = piece.rarity === 'epic' ? recs.epic : recs.relic;
                if (!specialRecs.length) return null;
                return (
                  <div className="sub-recs-special" onMouseLeave={() => setHoveredSub(null)}>
                    <small className="sub-recs-special-label">
                      <Sparkles size={12} aria-hidden="true" /> Recomendadas{className ? ` para ${className}` : ''}:
                    </small>
                    <div className="sub-recs-special-chips">
                      {specialRecs.map(({ sub, reason }) => {
                        const on = current.specialSublimation === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            className="chip icon-chip sum-chip"
                            aria-pressed={on}
                            disabled={!ready || busy}
                            onMouseEnter={e => {
                              const r = e.currentTarget.getBoundingClientRect();
                              setHoveredSub({
                                sub,
                                reason,
                                rect: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
                              });
                            }}
                            onClick={() => save({ ...current, specialSublimation: on ? undefined : sub.id })}
                          >
                            <ItemPicture gfxId={sub.gfx_id} size={16} />
                            {sub.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
              {activeSpecial && subDescription(activeSpecial) && (
                <p className="sub-effect-line">{subDescription(activeSpecial)}</p>
              )}
            </section>
          )}

          <small className="enchant-hint">
            Las estadísticas de los engarces se suman en directo a la ficha. Las sublimaciones son efectos pasivos de combate y se comprueban en color, orden y límite de acumulación.
          </small>
        </div>
      )}
      </div>
      </div>
      )}
      {hoveredSub && (
        <SubHoverCard
          sub={hoveredSub.sub}
          description={subDescription(hoveredSub.sub)}
          reason={hoveredSub.reason}
          fitsNow={hoveredSub.fitsNow}
          rect={hoveredSub.rect}
        />
      )}
    </div>
  );
}
