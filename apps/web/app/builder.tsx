'use client';

import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowUpRight,
  Ban,
  BookOpen,
  CircleDot,
  Coins,
  Compass,
  Crosshair,
  Download,
  Flame,
  Footprints,
  Hammer,
  Layers3,
  Minimize2,
  Palette as PaletteIcon,
  Pin,
  Receipt,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Wallet,
  Zap,
} from 'lucide-react';
import { Orb, RadialMenu, type ShellMode, type ShellSection } from './orb-shell';
import { appendBreaks, appendDevotion, appendFights, clearHistory, deleteSalida, tellLevel, fightKey, isJournalable, journalNeeds, nameSalida } from './journal-logic';
import { allRows, deleteFightDetails, deleteFightDetailsBetween, fightArchiveKeys, fightArchiveUsage, loadFightDetails, saveFightDetails } from './fight-archive';
import type { NativeFight } from './combat-native';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Armory, EquipmentIcon, RunningJalato, palettes, type Palette } from './armory';
import { NumberField, OwnedInput, Stat } from './builder-controls';
import {
  exampleCatalog,
  initialWorkspace,
  loadEngine,
  loadCatalogIndex,
  loadMarketItems,
  legacyBuildId,
  readWorkspace,
  changeWorkspace,
  slotNames,
  type BuildResult,
  type CatalogIndex,
  type DungeonEntry,
  type IndexItem,
  type MarketItem,
  type Movement,
  type Trade,
  type TradeCorrection,
  type Workspace,
} from './builder-data';
import {
  aptitudeLimitWarnings,
  buildLedgerExport,
  applyMarketTrade,
  duplicateTradeMessage,
  findShiftedSaleNotices,
  hasMatchingTrade,
  importScopedLedger,
  listBuilds,
  listSetEquipment,
  openBuild,
  buildSolvePayload,
  currency,
  correctMarketTrade,
  deleteMarketRecord,
  extractLedgerTotals,
  fmt,
  formatAdjustment,
  formatCount,
  localMidnightUtcMs,
  mergeLedgerRecords,
  normalizeWorkspace,
  parseCatalog,
  parseLedgerImport,
  promoteIndexItemToCatalog,
  removeCatalogItem,
  saveSetProposal,
  summarizeEquippedSet,
} from './builder-logic';
import { CatalogExplorer } from './catalog-explorer';
import { CombatAnalyzer } from './combat-analyzer';
import { buildMarketPriceBook, getTauriBridge, type NativeCombatState } from './combat-native';
import { DungeonJournal } from './dungeon-journal';
import { MarketPanel } from './market-panel';
import { ProfessionsPanel } from './professions-panel';
import { SetComparison } from './set-comparison';

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

function solveInWorker(payload: ReturnType<typeof buildSolvePayload>): Promise<BuildResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/solve-worker.mjs', { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ error?: string; result?: BuildResult }>) => {
      worker.terminate();
      if (data.result) resolve(data.result);
      else reject(new Error(data.error ?? 'El motor no devolvió un resultado.'));
    };
    const fail = () => {
      worker.terminate();
      reject(new Error('No se pudo iniciar el motor en segundo plano.'));
    };
    worker.onerror = fail;
    worker.onmessageerror = fail;
    worker.postMessage(payload);
  });
}

type Tab = 'builder' | 'catalog' | 'professions' | 'market' | 'combat' | 'journal';
type LedgerTotals = { purchaseKamas: number; setSpent: number; salesKamas: number; saleUnits: number };

function downloadJson(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function Builder() {
  const [tab, setTab] = useState<Tab>('combat');
  // Desktop: the window is an orb that opens a radial menu and a panel.
  const [shellMode, setShellMode] = useState<ShellMode>('panel');
  const openPanelRef = useRef<(next: Tab) => void>(() => {});
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [ready, setReady] = useState(false);
  const pendingWrite = useRef<Promise<unknown>>(Promise.resolve());
  const [storage, setStorage] = useState('Abriendo espacio local');
  const [newBuild, setNewBuild] = useState('');
  const [switchingBuild, setSwitchingBuild] = useState(false);
  const [result, setResult] = useState<BuildResult | null>(null);
  const [resistance, setResistance] = useState(0);
  const [ledger, setLedger] = useState<LedgerTotals>({ purchaseKamas: 0, setSpent: 0, salesKamas: 0, saleUnits: 0 });
  const [ranking, setRanking] = useState<{ item_id: number; units: number; revenue_kamas: number }[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [slot, setSlot] = useState(0);
  const [equipmentIndex, setEquipmentIndex] = useState<CatalogIndex | null>(null);
  const [equipmentIndexError, setEquipmentIndexError] = useState('');
  const [equipmentIndexAttempt, setEquipmentIndexAttempt] = useState(0);
  const [purchase, setPurchase] = useState(0);
  const [purchaseSlot, setPurchaseSlot] = useState(0);
  const [price, setPrice] = useState('');
  const [recording, setRecording] = useState(false);
  const [palette, setPalette] = useState<Palette>('wakfu');
  const [desktop, setDesktop] = useState(false);
  const [pinnedOnTop, setPinnedOnTop] = useState(false);
  const [nativeCombat, setNativeCombat] = useState<NativeCombatState | null>(null);
  const [updateStatus, setUpdateStatus] = useState<{
    state: string;
    currentVersion: string;
    availableVersion: string | null;
    notes: string | null;
    progress: number | null;
    error: string | null;
  } | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [titleDraft, setTitleDraft] = useState(initialWorkspace.title);
  const [titleFocused, setTitleFocused] = useState(false);
  const [pendingLogImport, setPendingLogImport] = useState<{
    notices: Movement[];
    conflicts: number;
    dateIso: string;
    offset: string;
  } | null>(null);
  const [marketItems, setMarketItems] = useState<MarketItem[]>([]);
  const catalogPanel = useRef<HTMLElement>(null);
  const revision = useRef(0);
  const solvedInput = useRef<string | null>(null);
  const [savingProposal, setSavingProposal] = useState(false);

  useEffect(() => {
    if (tab !== 'builder' || equipmentIndex) return;
    let active = true;
    loadCatalogIndex().then(index => {
      if (active) setEquipmentIndex(index);
    }).catch(error => {
      if (active) setEquipmentIndexError(errorText(error));
    });
    return () => { active = false; };
  }, [tab, equipmentIndex, equipmentIndexAttempt]);

  useEffect(() => {
    if (tab !== 'market' && workspace.records.length === 0) return;
    if (marketItems.length > 0) return;
    let active = true;
    loadMarketItems()
      .then(index => { if (active) setMarketItems(index.items); })
      .catch(() => { /* Fallback gracefully to active catalog equipment names. */ });
    return () => { active = false; };
  }, [tab, workspace.records.length, marketItems.length]);

  useEffect(() => {
    if (!titleFocused) setTitleDraft(workspace.title);
  }, [titleFocused, workspace.title]);

  useEffect(() => {
    const isDesktop = Boolean(window.__TAURI__?.core);
    setDesktop(isDesktop);
    if (isDesktop) {
      setShellMode('orb');
      document.documentElement.classList.add('desktop-shell');
    }
    try {
      const stored = localStorage.getItem('elioscope-theme');
      if (stored && Object.hasOwn(palettes, stored)) setPalette(stored as Palette);
    } catch { /* The default palette is available without local storage. */ }
  }, []);

  // Native Rust combat engine subscription (push events + safe fallback sync).
  useEffect(() => {
    if (!desktop) return;
    const bridge = getTauriBridge();
    if (!bridge) return;
    let cancelled = false;
    let unlistenUpdate: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    let unlistenAppUpdate: (() => void) | undefined;

    const refresh = async () => {
      try {
        const next = await bridge.core.invoke<NativeCombatState>('combat_get_state');
        if (!cancelled) setNativeCombat(next);
      } catch {
        /* wait for backend */
      }
    };

    void refresh();
    void bridge.core
      .invoke<{
        state: string;
        currentVersion: string;
        availableVersion: string | null;
        notes: string | null;
        progress: number | null;
        error: string | null;
      }>('updater_get_status')
      .then(st => { if (!cancelled) setUpdateStatus(st); })
      .catch(() => {});

    if (bridge.event?.listen) {
      bridge.event
        .listen<NativeCombatState>('combat:update', event => {
          if (!cancelled && event?.payload) setNativeCombat(event.payload);
        })
        .then(fn => {
          if (cancelled) fn();
          else unlistenUpdate = fn;
        })
        .catch(() => { /* fallback timer covers updates */ });

      bridge.event
        .listen('combat:focus-tab', () => {
          if (!cancelled) openPanelRef.current('combat');
        })
        .then(fn => {
          if (cancelled) fn();
          else unlistenFocus = fn;
        })
        .catch(() => {});

      bridge.event
        .listen<{
          state: string;
          currentVersion: string;
          availableVersion: string | null;
          notes: string | null;
          progress: number | null;
          error: string | null;
        }>('updater:status', event => {
          if (!cancelled && event?.payload) {
            setUpdateStatus(event.payload);
            if (event.payload.state === 'available') setUpdateDismissed(false);
            if (event.payload.state === 'up_to_date') {
              setMessage(`Elioscope v${event.payload.currentVersion} ya está actualizado.`);
            } else if (event.payload.state === 'error' && event.payload.error) {
              setMessage(event.payload.error);
            }
          }
        })
        .then(fn => {
          if (cancelled) fn();
          else unlistenAppUpdate = fn;
        })
        .catch(() => {});
    }

    // Gentle safety poll in case WebView event listeners drop across reloads
    const timer = window.setInterval(() => {
      void refresh();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (unlistenUpdate) unlistenUpdate();
      if (unlistenFocus) unlistenFocus();
      if (unlistenAppUpdate) unlistenAppUpdate();
    };
  }, [desktop]);

  // Diario: every finished fight is saved on its own, once; a dungeon badge read
  // after the fight ended marks it later.
  const journalingRef = useRef(false);
  useEffect(() => {
    if (!ready || !nativeCombat || journalingRef.current) return;
    if (!journalNeeds(workspace.journal, nativeCombat.fights, workspace.journalLearning)) return;
    journalingRef.current = true;
    const fights = nativeCombat.fights;
    void persist(current => ({ ...current, journal: appendFights(current.journal, fights, current.journalLearning) }), true)
      .catch(() => undefined)
      .finally(() => { journalingRef.current = false; });
    // persist is stable enough for this effect; it reads the stored workspace itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, nativeCombat, workspace.journal, workspace.journalLearning]);

  // Breaking items into Polvo / Esquirlas: saved to the Diario as it happens.
  const breakingRef = useRef(false);
  useEffect(() => {
    if (!ready || !nativeCombat?.breaks?.length || breakingRef.current) return;
    if (appendBreaks(workspace.breaks, nativeCombat.breaks) === workspace.breaks) return;
    breakingRef.current = true;
    const live = nativeCombat.breaks;
    void persist(current => ({ ...current, breaks: appendBreaks(current.breaks, live) }), true)
      .catch(() => undefined)
      .finally(() => { breakingRef.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, nativeCombat, workspace.breaks]);

  const savingDevotion = useRef(false);
  useEffect(() => {
    const live = nativeCombat?.devotion;
    if (!ready || !live?.length || savingDevotion.current) return;
    const next = appendDevotion(workspace.devotion, live, workspace.journalLearning?.ignored);
    if (next.length === 0 || next === workspace.devotion) return;
    savingDevotion.current = true;
    void persist(current => ({
      ...current,
      devotion: appendDevotion(current.devotion, live, current.journalLearning?.ignored),
    }), true).catch(() => undefined).finally(() => { savingDevotion.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, nativeCombat?.devotion, workspace.devotion, workspace.journalLearning?.ignored]);

  // Full detail of each finished fight, compressed apart (see fight-archive.ts).
  // Saved again when late data arrives (loot, XP, the dungeon badge).
  const archivedRef = useRef(new Map<string, string>());
  const [archivedKeys, setArchivedKeys] = useState<Set<string>>(new Set());
  useEffect(() => {
    void fightArchiveKeys().then(setArchivedKeys).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!ready || !nativeCombat) return;
    const ignored = new Set(workspace.journalLearning?.ignored ?? []);
    const due: { key: string; fight: NativeFight; signature: string }[] = [];
    for (const fight of nativeCombat.fights) {
      if (!isJournalable(fight)) continue;
      const key = fightKey(fight);
      if (ignored.has(key)) continue;
      const signature = [fight.endedAt, fight.totalDamage, fight.totalXp, fight.kamas, JSON.stringify(fight.loot), JSON.stringify(fight.consumed), fight.devotionPoints,
        fight.dungeon?.inDungeon, fight.dungeon?.stasis].join('|');
      if (archivedRef.current.get(key) === signature) continue;
      archivedRef.current.set(key, signature);
      due.push({ key, fight, signature });
    }
    if (due.length === 0) return;
    void saveFightDetails(due)
      .then(() => setArchivedKeys(previous => new Set([...previous, ...due.map(item => item.key)])))
      .catch(() => { for (const item of due) archivedRef.current.delete(item.key); });
  }, [ready, nativeCombat, workspace.journalLearning]);

  // A salida opened from the Diario in the Combate view, with every detail.
  const [journalStudy, setJournalStudy] = useState<{ label: string; fights: NativeFight[]; focus: string | null } | null>(null);
  async function studyJournalFights(keys: string[], label: string, focusKey?: string) {
    const loaded = await loadFightDetails(keys);
    if (loaded.length === 0) {
      setMessage('No hay detalle guardado de estos combates (son anteriores a esta versión).');
      return;
    }
    const fights = loaded
      .map(({ key, fight }) => ({ ...fight, id: `diario:${key}`, live: false, isNew: false }))
      .sort((a, b) => b.startedAt - a.startedAt);
    setJournalStudy({ label, fights, focus: focusKey ? `diario:${focusKey}` : null });
    openPanelRef.current('combat');
  }

  async function toggleAlwaysOnTop() {
    const bridge = window.__TAURI__;
    if (!bridge) return;
    try {
      const next = await bridge.core.invoke('set_always_on_top', { enabled: !pinnedOnTop });
      setPinnedOnTop(next);
      setMessage(next ? 'Ventana fijada encima de Wakfu (modo overlay).' : 'Ventana en modo normal.');
    } catch (error) {
      setMessage(errorText(error));
    }
  }

  function changePalette(palette: Palette) {
    setPalette(palette);
    try { localStorage.setItem('elioscope-theme', palette); } catch { /* Keep the preference for this session. */ }
  }

  function filterSlot(id: number) {
    setSlot(slot === id ? 0 : id);
    setSearch('');
    catalogPanel.current?.scrollIntoView({ block: 'nearest' });
    catalogPanel.current?.focus({ preventScroll: true });
  }

  const catalog = workspace.catalog ?? exampleCatalog;
  const activeBuildId = workspace.activeBuildId ?? legacyBuildId;
  const builds = listBuilds(workspace);
  const names = useMemo(() => new Map([
    ...(equipmentIndex?.items ?? []).map(item => [item.item_id, item.name] as const),
    ...catalog.equipment.flatMap(item => item.name.es ? [[item.item_id, item.name.es] as const] : []),
  ]), [catalog, equipmentIndex]);
  const marketItemNames = new Map(marketItems.map(item => [item.id, item.name]));
  const combatPriceBook = tab === 'combat' || tab === 'journal'
    ? buildMarketPriceBook(
      workspace.records,
      new Map([...marketItemNames, ...catalog.equipment.flatMap(item => item.name.es ? [[item.item_id, item.name.es] as const] : [])]),
      (tab === 'combat' ? catalog : workspace.catalog)?.candidates.map(c => ({ item_id: c.item_id, kamas: c.option.kamas })),
    )
    : undefined;
  const graphics = useMemo(() => new Map([
    ...(equipmentIndex?.items ?? []).map(item => [item.item_id, item.gfx_id] as const),
    ...catalog.equipment.flatMap(item => item.gfx_id ? [[item.item_id, item.gfx_id] as const] : []),
  ]), [catalog, equipmentIndex]);
  const name = (id: number) => names.get(id) ?? marketItemNames.get(id) ?? `Objeto ${id}`;
  const visible = useMemo(() => tab === 'builder'
    ? listSetEquipment(workspace.catalog, equipmentIndex, workspace.level, slot, search) : [],
  [tab, workspace.catalog, equipmentIndex, workspace.level, slot, search]);
  const equipmentMaxLevel = useMemo(() => (equipmentIndex?.items ?? []).reduce((max, item) => Math.max(max, item.level), 0), [equipmentIndex]);
  const uniqueItems = [...new Map(catalog.candidates.map(item => [item.item_id, item])).values()];
  const selected = result?.build;
  const equipped = workspace.equipped ?? {};
  const savedProposal = workspace.savedProposal;
  const currentSetStats = tab === 'builder'
    ? summarizeEquippedSet(workspace, workspace.catalog ?? { version: '', candidates: [], equipment: [] }, equipmentIndex) : null;
  const canCompareProposal = Boolean(selected || (savedProposal
    && savedProposal.catalogVersion === catalog.version
    && savedProposal.sample === !workspace.catalog && savedProposal.level === workspace.level));
  const waiting = selected?.items.filter(item => item.source === 'pending_quote').length ?? 0;
  const purchaseSlots = [...new Set(catalog.candidates.filter(item => item.item_id === purchase).map(item => item.option.slot))];
  const currentPurchase = catalog.candidates.find(item => item.item_id === purchase && item.option.slot === purchaseSlot);
  const recentPurchases = workspace.records.filter(record => record.kind === 'purchase').slice(-3).reverse();
  const reviewedCount = workspace.catalog ? new Set(workspace.catalog.candidates.map(c => c.item_id)).size : 0;

  const activeAptitudes = [
    workspace.aptitudes.ap > 0 ? `+${workspace.aptitudes.ap} PA` : null,
    workspace.aptitudes.mp > 0 ? `+${workspace.aptitudes.mp} PM` : null,
    workspace.aptitudes.critical > 0 ? `+${workspace.aptitudes.critical}% crít.` : null,
    workspace.aptitudes.resistance > 0 ? `+${workspace.aptitudes.resistance} res.` : null,
  ].filter(Boolean);
  const aptitudeWarnings = aptitudeLimitWarnings(workspace.level, workspace.aptitudes);

  useEffect(() => {
    let subscribed = true;
    readWorkspace()
      .then(value => {
        if (!subscribed) return;
        if (value) setWorkspace(normalizeWorkspace(value));
        setStorage('Guardado en este equipo');
        setReady(true);
      })
      .catch(() => {
        if (subscribed) setStorage('Almacenamiento local no disponible');
      });
    return () => { subscribed = false; };
  }, []);

  useEffect(() => {
    let subscribed = true;
    loadEngine()
      .then(engine => {
        const summary = JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records: workspace.records })));
        if (!subscribed) return;
        setLedger(extractLedgerTotals(summary, activeBuildId));
        setRanking(summary.ranking);
      })
      .catch(() => {
        if (subscribed) setMessage('No se pudo cargar el libro local. Recarga la página para reintentar.');
      });
    return () => { subscribed = false; };
  }, [workspace.records, activeBuildId]);

  /** `quiet`: background saves (the Diario) keep the optimizer result and the message. */
  function persist(change: (current: Workspace) => Workspace, quiet = false) {
    revision.current++;
    if (!quiet) {
      setResult(null);
      setMessage('');
    }
    const commit = pendingWrite.current.then(async () => {
      if (!ready) throw new Error('El almacenamiento local no está disponible. Recarga Elioscope para reintentar.');
      const next = await changeWorkspace(stored => change(normalizeWorkspace(stored)));
      revision.current++;
      if (!quiet) setResult(null);
      setWorkspace(next);
      setStorage('Guardado en este equipo');
    });
    pendingWrite.current = commit.catch(() => {});
    return commit;
  }

  function updateAsync(change: (current: Workspace) => Workspace) {
    return persist(current => {
      if ((current.activeBuildId ?? legacyBuildId) !== activeBuildId) {
        throw new Error('El conjunto activo cambió en otra pestaña. Recarga Elioscope.');
      }
      return change(current);
    });
  }

  function update(change: (current: Workspace) => Workspace) {
    void updateAsync(change).catch(error => setMessage(`Cambios sin guardar. ${errorText(error)}`));
  }

  async function selectBuild(id: string, title?: string) {
    setSwitchingBuild(true);
    try {
      await persist(current => openBuild(current, id, title));
      setNewBuild('');
      setPurchase(0);
      setPurchaseSlot(0);
      setPrice('');
      setSlot(0);
      setMessage('Conjunto activo guardado.');
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSwitchingBuild(false);
    }
  }

  async function optimize() {
    if (!workspace.catalog?.candidates.length) {
      setMessage('Marca al menos una pieza como revisada para que el optimizador pueda usarla.');
      return;
    }
    const submitted = revision.current;
    solvedInput.current = null;
    setBusy(true);
    setMessage('');
    try {
      const payload = buildSolvePayload(workspace, catalog);
      const [next, engine] = await Promise.all([solveInWorker(payload), loadEngine()]);
      if (submitted !== revision.current) return;
      solvedInput.current = JSON.stringify([catalog.version, !workspace.catalog, payload]);
      setResult(next);
      if (next.build) setResistance(engine.resistancePercent(Math.min(...next.build.stats.resistance)));
    } catch (error) {
      if (submitted === revision.current) setMessage(`No se pudo calcular el conjunto. ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
  }

  async function keepProposal(build: NonNullable<BuildResult['build']>) {
    const expected = solvedInput.current;
    setSavingProposal(true);
    try {
      await persist(current => {
        const currentCatalog = current.catalog ?? exampleCatalog;
        if ((current.activeBuildId ?? legacyBuildId) !== activeBuildId
            || !expected || JSON.stringify([currentCatalog.version, !current.catalog, buildSolvePayload(current, currentCatalog)]) !== expected) {
          throw new Error('El conjunto cambió. Vuelve a calcular la propuesta antes de guardarla.');
        }
        return saveSetProposal(current, currentCatalog, build);
      }, true);
      setMessage('Propuesta guardada en este conjunto.');
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSavingProposal(false);
    }
  }

  function setEquipped(position: number, itemId?: number) {
    update(current => {
      const next = { ...current.equipped };
      if (itemId === undefined) delete next[position];
      else next[position] = itemId;
      return { ...current, equipped: next };
    });
  }

  async function importCatalog(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw new Error('El catálogo supera 10 MB.');
      const data = parseCatalog(await file.text());
      await persist(value => ({ ...value, catalog: data, pins: {}, excluded: [] }));
      setSlot(0);
      setPurchase(0);
      setPurchaseSlot(0);
      setMessage('Catálogo importado en este equipo.');
    } catch (error) {
      setMessage(errorText(error));
    }
  }

  async function reviewIndexedEquipment(version: string, item: IndexItem) {
    try {
      await updateAsync(value => {
        if (value.catalog && value.catalog.version !== version) {
          throw new Error('El catálogo revisado corresponde a otro parche. Puedes equipar la pieza y conservar tu catálogo actual.');
        }
        const existing = value.catalog?.candidates.filter(candidate => candidate.item_id === item.item_id) ?? [];
        const missingSlots = item.slot_ids.filter(position => !existing.some(candidate => candidate.option.slot === position));
        if (!missingSlots.length) return value;
        const catalog = promoteIndexItemToCatalog(value.catalog, version, { ...item, slot_ids: missingSlots }, null);
        return { ...value, catalog: { ...catalog, candidates: [...catalog.candidates, ...existing] } };
      });
      setMessage(`${item.name} disponible para optimizar. Precio pendiente de cotizar.`);
    } catch (error) {
      setMessage(errorText(error));
    }
  }
  async function promoteExplorerItem(version: string, item: IndexItem, kamas: number | null) {
    try {
      await updateAsync(value => ({ ...value, catalog: promoteIndexItemToCatalog(value.catalog, version, item, kamas) }));
      setMessage(`${item.name} añadida al catálogo activo${kamas ? ` (${currency(kamas)})` : ' (sin precio)'}.`);
    } catch (error) {
      setMessage(`Cambios sin guardar. ${errorText(error)}`);
    }
  }

  async function removeExplorerItem(itemId: number) {
    try {
      await updateAsync(value => {
        if (!value.catalog) return value;
        const nextCatalog = removeCatalogItem(value.catalog, itemId);
        return {
          ...value,
          catalog: nextCatalog,
          excluded: value.excluded.filter(id => id !== itemId),
          pins: Object.fromEntries(Object.entries(value.pins).filter(([, id]) => id !== itemId)),
        };
      });
      setMessage('Pieza retirada del catálogo activo.');
    } catch (error) {
      setMessage(`Cambios sin guardar. ${errorText(error)}`);
    }
  }

  function exportCatalog() {
    if (!workspace.catalog) return;
    downloadJson(`elioscope-catalog-${workspace.catalog.version}.json`, workspace.catalog);
    setMessage('Catálogo revisado exportado.');
  }

  async function recordPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const kamas = Number(price);
    if (!currentPurchase || !Number.isSafeInteger(kamas) || kamas < 1) {
      setMessage('Selecciona una pieza e indica los kamas pagados.');
      return;
    }
    setRecording(true);
    try {
      const id = crypto.randomUUID();
      await confirmTrade(
        { kind: 'purchase', id, occurred_at: Date.now(), item_id: purchase, quantity: 1, kamas },
        slotNames[currentPurchase.option.slot],
      );
      setPrice('');
      setMessage('Compra registrada en el conjunto y añadida al inventario.');
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setRecording(false);
    }
  }

  async function confirmTrade(trade: Trade, slot?: string, deductStock = false, allowDuplicate?: boolean) {
    const engine = await loadEngine();
    await persist(current => {
      if (allowDuplicate === false && hasMatchingTrade(current.records, trade)) throw new Error(duplicateTradeMessage);
      const allocation = slot && trade.kind === 'purchase' ? {
        kind: 'set_purchase' as const, id: crypto.randomUUID(), purchase_id: trade.id,
        set_id: activeBuildId, slot, quantity: 1,
      } : undefined;
      const next = applyMarketTrade(current, trade, allocation, deductStock);
      engine.summarizeMarketLedger(JSON.stringify({ records: next.records }));
      return next;
    });
  }

  async function correctTrade(previous: Trade, correction: TradeCorrection, adjustUnknown: boolean) {
    const engine = await loadEngine();
    await persist(current => {
      const next = correctMarketTrade(current, previous, correction, adjustUnknown);
      try {
        engine.summarizeMarketLedger(JSON.stringify({ records: next.records }));
      } catch (error) {
        const explanations: Record<string, string> = {
          'fee exceeds proceeds': 'El importe es menor que la comisión registrada.',
          'sales exceed notice revenue': 'El total de las ventas conciliadas supera el importe del aviso asociado.',
          'sales exceed notice quantity': 'Las unidades de las ventas conciliadas superan las del aviso asociado.',
          'allocation exceeds purchased quantity': 'La cantidad es menor que las unidades asignadas a conjuntos.',
          'sale notice reconciliation leaves inconsistent amounts': 'El importe corregido no cuadra con la cantidad y el total del aviso asociado.',
        };
        const reason = errorText(error);
        throw new Error(explanations[reason] ?? reason);
      }
      return next;
    });
  }

  async function deleteRecord(
    target: Extract<Movement, { kind: 'purchase' | 'sale' | 'sale_notice' }>,
    revertUnknown: boolean,
  ) {
    const engine = await loadEngine();
    await persist(current => {
      const next = deleteMarketRecord(current, target, revertUnknown);
      engine.summarizeMarketLedger(JSON.stringify({ records: next.records }));
      return next;
    });
  }

  async function importLedger(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setRecording(true);
    try {
      if (file.size > 5_000_000) throw new Error('El libro de movimientos supera 5 MB.');
      const parsed = parseLedgerImport(await file.text());
      const engine = await loadEngine();
      let added = 0;
      await persist(current => {
        const merged = importScopedLedger(current, parsed);
        engine.summarizeMarketLedger(JSON.stringify({ records: merged.workspace.records }));
        added = merged.added;
        return merged.workspace;
      });
      setMessage(
        added > 0
          ? `Libro importado: ${formatCount(added, 'movimiento añadido', 'movimientos añadidos')}.`
          : 'Libro verificado: no había movimientos nuevos por añadir.',
      );
    } catch (error) {
      setMessage(`No se pudo importar el libro. ${errorText(error)}`);
    } finally {
      setRecording(false);
    }
  }

  async function importLog(source: File | Movement[], dateIso: string, offset: string, allowDateShift = false) {
    setRecording(true);
    setPendingLogImport(null);
    try {
      const engine = await loadEngine();
      let parsed: Movement[];
      if (source instanceof File) {
        if (source.size > 25_000_000) throw new Error('El archivo de log supera 25 MB.');
        const anchor = localMidnightUtcMs(dateIso, offset);
        parsed = JSON.parse(engine.parseMarketSaleNotices(new Uint8Array(await source.arrayBuffer()), anchor));
      } else {
        parsed = source;
      }
      if (!parsed.length) {
        setMessage('No se detectaron avisos de venta en español en ese log.');
        return;
      }
      let added = 0;
      let shiftedCount = 0;
      try {
        await persist(current => {
          if (!allowDateShift) {
            const shifted = findShiftedSaleNotices(current.records, parsed);
            if (shifted.length > 0) {
              shiftedCount = shifted.length;
              throw new Error('SHIFTED_SALE_NOTICE');
            }
          }
          const merged = mergeLedgerRecords(current.records, parsed);
          engine.summarizeMarketLedger(JSON.stringify({ records: merged.records }));
          added = merged.added;
          return { ...current, records: merged.records };
        });
      } catch (error) {
        if (shiftedCount > 0 && error instanceof Error && error.message === 'SHIFTED_SALE_NOTICE') {
          setPendingLogImport({ notices: parsed, conflicts: shiftedCount, dateIso, offset });
          setMessage(
            `Posible reimportación con fecha distinta: ${formatCount(shiftedCount, 'aviso coincide', 'avisos coinciden')} en hora exacta, unidades e importe con otro día. Revisa la fecha final del log o confirma si son ventas distintas.`,
          );
          return;
        }
        throw error;
      }
      setMessage(
        added > 0
          ? `Log importado: ${formatCount(added, 'aviso de venta añadido', 'avisos de venta añadidos')}.`
          : 'Log revisado: todos los avisos ya estaban registrados.',
      );
    } catch (error) {
      setMessage(`No se pudo leer el log. ${errorText(error)}`);
    } finally {
      setRecording(false);
    }
  }

  async function exportLedger() {
    try {
      await pendingWrite.current;
      const saved = normalizeWorkspace(await readWorkspace());
      downloadJson('elioscope-ledger.json', buildLedgerExport(saved));
      setMessage('Libro local exportado en formato compatible con pnpm ledger import.');
    } catch (error) {
      setMessage(`No se pudo exportar el libro. ${errorText(error)}`);
    }
  }

  function setJobLevel(jobId: number, level: number) {
    update(current => ({
      ...current,
      jobLevels: { ...current.jobLevels, [jobId]: Math.max(0, Math.min(245, level)) },
    }));
  }

  function setAllJobLevels(levels: Record<number, number>) {
    update(current => ({ ...current, jobLevels: levels }));
  }

  function setInventoryItem(itemId: number, quantity: number) {
    update(current => {
      const next = { ...current.inventory };
      if (quantity <= 0) delete next[itemId];
      else next[itemId] = Math.min(4_294_967_295, Math.trunc(quantity));
      return { ...current, inventory: next };
    });
  }

  async function mergeInventoryResources(updates: { itemId: number; quantity: number }[], mode: 'add' | 'replace') {
    await updateAsync(current => {
      const next = { ...current.inventory };
      for (const { itemId, quantity } of updates) {
        const base = mode === 'add' ? (next[itemId] ?? 0) : 0;
        const total = Math.min(4_294_967_295, base + Math.max(0, Math.trunc(quantity)));
        if (total > 0) next[itemId] = total;
      }
      return { ...current, inventory: next };
    });
  }

  async function replaceInventory(nextInventory: Record<number, number>) {
    await updateAsync(current => ({ ...current, inventory: nextInventory }));
  }

  async function addJournalEntry(entry: DungeonEntry) {
    await persist(current => ({ ...current, journal: [entry, ...current.journal] }));
    setMessage(`Carrera en ${entry.dungeon} guardada en el diario local.`);
  }

  async function nameJournalSalida(entryIds: string[], name: string, stasis: number) {
    await persist(current => {
      const named = nameSalida(current.journal, current.journalLearning, entryIds, name, stasis);
      return { ...current, journal: named.journal, journalLearning: named.learning };
    }, true);
  }

  async function deleteJournalSalida(entryIds: string[]) {
    const keys = workspace.journal
      .filter(entry => entryIds.includes(entry.id) && entry.fight_key)
      .map(entry => entry.fight_key as string);
    await deleteFightDetails(keys).catch(() => undefined);
    setArchivedKeys(previous => new Set([...previous].filter(key => !keys.includes(key))));
    await persist(current => {
      const removed = deleteSalida(current.journal, current.journalLearning, entryIds);
      return { ...current, journal: removed.journal, journalLearning: removed.learning };
    }, true);
  }

  function exportJournal() {
    downloadJson('elioscope-diario.json', { entries: workspace.journal, devotion: workspace.devotion });
    setMessage('Diario de mazmorras exportado.');
  }

  const shellSections: ShellSection[] = [
    { id: 'combat', label: 'Combate', icon: <Activity size={18} />, badge: nativeCombat?.fights.length || undefined },
    { id: 'builder', label: 'Constructor', icon: <Swords size={18} /> },
    { id: 'catalog', label: 'Catálogo', icon: <Compass size={18} />, badge: reviewedCount || undefined },
    { id: 'professions', label: 'Oficios', icon: <Hammer size={18} /> },
    { id: 'market', label: 'Libro', icon: <Receipt size={18} />, badge: workspace.records.length || undefined },
    { id: 'journal', label: 'Diario', icon: <BookOpen size={18} />, badge: workspace.journal.length || undefined },
  ];
  const fightLive = nativeCombat?.reader?.status === 'receiving';
  const updateWaiting = Boolean(updateStatus && updateStatus.state === 'available' && !updateDismissed);

  /** Grow the window before showing bigger content; shrink it after hiding it. */
  async function goShell(mode: ShellMode) {
    const bridge = getTauriBridge();
    if (!desktop || !bridge) {
      setShellMode(mode === 'orb' ? 'panel' : mode);
      return;
    }
    const order: Record<ShellMode, number> = { orb: 0, menu: 1, panel: 2 };
    const call = () => bridge.core.invoke('shell_mode', { mode, onTop: mode !== 'panel' || pinnedOnTop }).catch(() => {});
    if (order[mode] > order[shellMode]) {
      await call();
      setShellMode(mode);
    } else {
      setShellMode(mode);
      requestAnimationFrame(() => void call());
    }
  }
  openPanelRef.current = (next: Tab) => {
    setTab(next);
    void goShell('panel');
  };

  if (desktop && shellMode !== 'panel') {
    return (
      <div className="shell-compact" data-theme={palette}>
        {shellMode === 'orb' ? (
          <div className="orb-window">
            <Orb
              live={fightLive}
              alert={updateWaiting}
              draggable
              title={updateWaiting ? 'Elioscope · hay una actualización' : fightLive ? 'Elioscope · combate en curso' : 'Elioscope'}
              onActivate={() => void goShell('menu')}
            />
          </div>
        ) : (
          <RadialMenu
            sections={shellSections}
            active={tab}
            live={fightLive}
            alert={updateWaiting}
            onPick={id => openPanelRef.current(id as Tab)}
            onClose={() => void goShell('orb')}
          />
        )}
      </div>
    );
  }

  const activeSection = shellSections.find(section => section.id === tab);

  return (
    <div className={desktop ? 'app-shell framed' : 'app-shell'} data-theme={palette}>
      {!desktop && shellMode === 'menu' && (
        <RadialMenu
          floating
          sections={shellSections}
          active={tab}
          live={fightLive}
          onPick={id => { setTab(id as Tab); setShellMode('panel'); }}
          onClose={() => setShellMode('panel')}
        />
      )}
      <header className="topbar" data-tauri-drag-region>
        <div className="topbar-inner" data-tauri-drag-region>
          <Orb
            size={40}
            live={fightLive}
            alert={updateWaiting}
            title={desktop ? 'Recoger en el orbe' : 'Secciones'}
            onActivate={() => void (desktop ? goShell('orb') : setShellMode('menu'))}
          />
          <div className="panel-title" data-tauri-drag-region>
            {activeSection?.icon}
            <span data-tauri-drag-region>{activeSection?.label ?? 'Elioscope'}</span>
          </div>
          <nav className="tabs" role="tablist" aria-label="Secciones de Elioscope">
            {shellSections.map(section => (
              <button
                key={section.id}
                type="button"
                role="tab"
                aria-selected={tab === section.id}
                aria-label={section.label}
                title={section.label}
                className={tab === section.id ? 'tab active' : 'tab'}
                onClick={() => setTab(section.id as Tab)}
              >
                {section.icon}
                {section.badge ? <span className="tab-badge">{section.badge}</span> : null}
              </button>
            ))}
          </nav>
          <label className="theme-picker"><PaletteIcon size={17} /><span className="sr-only">Paleta</span>
            <select aria-label="Paleta" value={palette} onChange={event => changePalette(event.target.value as Palette)}>
              {Object.entries(palettes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {desktop && (
            <>
              <button
                type="button"
                className="icon-button"
                aria-pressed={pinnedOnTop}
                title={pinnedOnTop ? 'Desfijar ventana de encima' : 'Fijar Elioscope encima de Wakfu'}
                aria-label={pinnedOnTop ? 'Desfijar ventana' : 'Fijar ventana encima'}
                onClick={() => void toggleAlwaysOnTop()}
              >
                <Pin size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="Buscar actualizaciones de Elioscope"
                aria-label="Buscar actualizaciones"
                onClick={() => {
                  const bridge = getTauriBridge();
                  if (bridge) {
                    setUpdateDismissed(false);
                    setMessage('Buscando actualizaciones…');
                    void bridge.core.invoke('updater_check');
                  }
                }}
              >
                <Download size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="Ocultar en la bandeja del sistema (mantiene activo el HUD sobre Wakfu)"
                aria-label="Ocultar en bandeja"
                onClick={() => {
                  const bridge = getTauriBridge();
                  if (bridge) void bridge.core.invoke('hide_to_tray');
                }}
              >
                <Minimize2 size={15} />
              </button>
            </>
          )}
          <span className="storage" title={storage}><CircleDot size={13} /></span>
        </div>
      </header>

      <main className="page">
        {desktop &&
          updateStatus &&
          !updateDismissed &&
          (updateStatus.state === 'available' ||
            updateStatus.state === 'downloading' ||
            updateStatus.state === 'installing') && (
            <div className="update-banner" role="status">
              <div className="update-banner-text">
                <strong>
                  {updateStatus.state === 'installing'
                    ? `Instalando Elioscope v${updateStatus.availableVersion}…`
                    : updateStatus.state === 'downloading'
                      ? `Descargando v${updateStatus.availableVersion} (${updateStatus.progress ?? 0}%)…`
                      : `Nueva versión disponible: v${updateStatus.availableVersion}`}
                </strong>
                {updateStatus.state === 'available' && (
                  <span>Tu versión actual es v{updateStatus.currentVersion}. Se actualizará y reiniciará sola.</span>
                )}
              </div>
              {updateStatus.state === 'available' && (
                <div className="update-banner-actions">
                  <button
                    type="button"
                    className="rc-btn primary"
                    onClick={() => {
                      const bridge = getTauriBridge();
                      if (bridge) void bridge.core.invoke('updater_install_and_restart');
                    }}
                  >
                    <Download size={13} /> Actualizar y reiniciar
                  </button>
                  <button
                    type="button"
                    className="rc-btn"
                    onClick={() => setUpdateDismissed(true)}
                  >
                    Después
                  </button>
                </div>
              )}
            </div>
          )}
        {(tab === 'builder' || tab === 'market') && (
          <form className="ledger-actions" onSubmit={event => {
            event.preventDefault();
            const title = newBuild.trim();
            if (title) void selectBuild(crypto.randomUUID(), title);
          }}>
            <label className="field">
              <span>Conjunto activo</span>
              <select value={activeBuildId} disabled={!ready || recording || switchingBuild} onChange={event => void selectBuild(event.target.value)}>
                {builds.map(build => <option key={build.id} value={build.id}>{build.title}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Nombre del nuevo conjunto</span>
              <input maxLength={60} required value={newBuild} onChange={event => setNewBuild(event.target.value)} />
            </label>
            <button type="submit" className="button secondary" disabled={!ready || recording || switchingBuild || !newBuild.trim()}>Crear conjunto</button>
          </form>
        )}
        {tab === 'builder' && (
          <>
            <div className="intro">
              <div>
                <div className="version">WAKFU <span /> {workspace.catalog?.version ?? equipmentIndex?.version ?? 'Catálogo local'}</div>
                <h1>Constructor táctico</h1>
                <div className="set-heading-fields">
                <label className="set-name">
                  <span>Nombre del conjunto</span>
                  <input
                    maxLength={60}
                    value={titleDraft}
                    onFocus={() => setTitleFocused(true)}
                    onChange={event => {
                      const title = event.target.value;
                      setTitleDraft(title);
                      update(value => ({ ...value, title }));
                    }}
                    onBlur={() => setTitleFocused(false)}
                  />
                </label>
                <NumberField label="Nivel del conjunto" value={workspace.level} min={1} max={999} change={level => update(value => ({ ...value, level: level ?? 1 }))} />
                </div>
              </div>
              <div className="heading-actions">
                <button className="button secondary" type="button" onClick={() => filterSlot(0)}>
                  <Search size={16} /> Elegir equipo
                </button>
                <button className="button primary" type="button" onClick={optimize} disabled={!ready || busy || recording}>
                  {busy ? <RunningJalato /> : <Sparkles size={17} />} {busy ? 'Calculando…' : 'Optimizar conjunto'} <ArrowUpRight size={16} />
                </button>
              </div>
            </div>


          </>
        )}

        <p className="notice" role="status">
          {message}
        </p>

        {tab === 'builder' && (
          <div className="columns builder-columns">
            <Armory title={workspace.title} level={workspace.level} pins={workspace.pins} equipped={equipped} items={selected?.items}
              activeSlot={slot} busy={busy} name={name} graphics={graphics} onSlot={filterSlot} />
            <section className="panel catalog" ref={catalogPanel} tabIndex={-1} aria-label="Equipo para el conjunto">
              <div className="section-heading">
                <div>
                  <h2><Layers3 size={19} /> Catálogo</h2>
                  <p>{equipmentIndex ? `${fmt(equipmentIndex.items.length)} piezas del catálogo · hasta nivel ${equipmentMaxLevel}` : 'Equipo del catálogo local'}</p>
                </div>
                <div className="heading-actions">
                  <label className="button secondary import">
                    <ArrowDownToLine size={16} /> <span>Importar catálogo</span>
                    <input type="file" accept=".json,application/json" onChange={importCatalog} aria-label="Importar catálogo revisado" />
                  </label>
                </div>
              </div>
              {equipmentIndex && reviewedCount === 0 && (
                <p className="callout"><strong>Equipar</strong> registra la pieza en tu set. <strong>Verificar</strong> la habilita para optimizar cuando hayas comprobado sus condiciones en Wakfu.</p>
              )}
              <div className="catalog-filter">
                <label className="search">
                  <Search size={17} />
                  <input type="search" aria-label="Buscar equipo" placeholder="Buscar equipo" value={search} onChange={event => setSearch(event.target.value)} />
                </label>
                <select aria-label="Filtrar por ranura" value={slot} onChange={event => setSlot(Number(event.target.value))}>
                  <option value={0}>Todas las ranuras</option>
                  {Object.entries(slotNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select>
              </div>
              {equipmentIndexError && (
                <p className="callout">{equipmentIndexError} <button type="button" className="button secondary compact" onClick={() => {
                  setEquipmentIndexError('');
                  setEquipmentIndexAttempt(attempt => attempt + 1);
                }}>Reintentar</button></p>
              )}
              {!equipmentIndex && !equipmentIndexError && <p className="notice">Cargando catálogo de Wakfu…</p>}
              <div className="item-list">
                {visible.slice(0, 100).map((item, index) => {
                  const id = item.id;
                  const position = item.slot;
                  const owned = workspace.inventory[id] ?? 0;
                  const pinned = workspace.pins[position] === id;
                  const excluded = workspace.excluded.includes(id);
                  const minimum = Math.min(...item.stats.resistance);
                  const publicItem = item.publicItem;
                  return (
                    <div className="item" key={`${id}-${position}-${index}`}>
                      <div className="item-icon"><EquipmentIcon itemId={id} slot={position} graphic={graphics.get(id)} /></div>
                      <div className="item-info">
                        <strong>{item.name}</strong>
                        <small>{slotNames[position]} · Nv. {item.level}{item.level > workspace.level ? ' · Supera el nivel del set' : ''}</small>
                        <div className="item-stats">
                          {item.stats.ap !== 0 && <span>{item.stats.ap > 0 ? '+' : ''}{item.stats.ap} PA</span>}
                          {item.stats.mp !== 0 && <span>{item.stats.mp > 0 ? '+' : ''}{item.stats.mp} PM</span>}
                          {minimum !== 0 && <span>{minimum > 0 ? '+' : ''}{minimum} res.</span>}
                          {item.stats.critical !== 0 && <span>{item.stats.critical > 0 ? '+' : ''}{item.stats.critical}% crítico</span>}
                        </div>
                      </div>
                      <div className="item-actions">
                        <button type="button" className="button secondary compact" aria-pressed={equipped[position] === id}
                          disabled={!ready || busy} title="Registrar en tu equipo actual"
                          aria-label={`Equipar ${name(id)} en ${slotNames[position]}`}
                          onClick={() => setEquipped(position, id)}>
                          {equipped[position] === id ? 'Equipado' : 'Equipar'}
                        </button>
                        <OwnedInput
                          label={`Copias de ${name(id)}`}
                          value={owned}
                          change={count => update(value => ({ ...value, inventory: { ...value.inventory, [id]: count } }))}
                        />
                        {item.reviewed ? <>
                        <button
                          type="button"
                          className="icon-button"
                          aria-pressed={pinned}
                          title={pinned ? 'Desfijar' : 'Fijar ranura'}
                          aria-label={`${pinned ? 'Desfijar' : 'Fijar'} ${name(id)}`}
                          onClick={() => update(value => {
                            const pins = { ...value.pins };
                            if (pinned) delete pins[position];
                            else pins[position] = id;
                            return { ...value, pins, excluded: value.excluded.filter(entry => entry !== id) };
                          })}
                        >
                          <Pin size={16} />
                        </button>
                        <button
                          type="button"
                          className="icon-button"
                          aria-pressed={excluded}
                          title={excluded ? 'Volver a incluir' : 'Excluir'}
                          aria-label={`${excluded ? 'Incluir' : 'Excluir'} ${name(id)}`}
                          onClick={() => update(value => ({
                            ...value,
                            excluded: excluded ? value.excluded.filter(entry => entry !== id) : [...value.excluded, id],
                            pins: Object.fromEntries(Object.entries(value.pins).filter(([, entry]) => entry !== id)),
                          }))}
                        >
                          <Ban size={16} />
                        </button>
                        </> : publicItem && equipmentIndex && (
                          <button type="button" className="button ghost compact" disabled={!ready || busy}
                            title="Confirma que verificaste la pieza en Wakfu y que se puede usar sin condiciones adicionales."
                            aria-label={`Verificar ${item.name} para el optimizador`}
                            onClick={() => void reviewIndexedEquipment(equipmentIndex.version, publicItem)}>
                            Verificar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!visible.length && (equipmentIndex || equipmentIndexError) && <p className="empty">No hay piezas que coincidan con los filtros.</p>}
                {visible.length > 100 && <p className="empty">Se muestran 100 variantes. Usa los filtros para acotar la lista.</p>}
              </div>
            </section>

            <div className="right-column">
            <div className="stats-grid">
              <Stat icon={<Zap size={15} />} label="Puntos de acción" value={selected ? fmt(selected.stats.ap) : '—'} detail={`Meta · ${workspace.ap} PA`} />
              <Stat icon={<Footprints size={15} />} label="Puntos de movimiento" value={selected ? fmt(selected.stats.mp) : '—'} detail={`Meta · ${workspace.mp} PM`} />
              <Stat icon={<Flame size={15} />} label="Golpe crítico" value={selected ? `${fmt(selected.stats.critical)}%` : '—'} detail={workspace.critical > 0 ? `Meta · ${workspace.critical}%` : 'Sin meta'} />
              <Stat icon={<Shield size={15} />} label="Resistencia mínima" value={selected ? `${resistance}%` : '—'} detail={`Meta · ${workspace.resistance}%`} />
              <Stat wide icon={<Coins size={15} />} label="Gasto confirmado" value={currency(ledger.setSpent)} detail="Compras de este conjunto" />
            </div>

            <SetComparison equipped={equipped} current={currentSetStats} proposal={selected ?? savedProposal}
              compatible={canCompareProposal} name={name} onRemove={position => setEquipped(position)} />

            <section className="panel goals-panel" aria-label="Metas, aptitudes y presupuesto">
              <div className="goals">
                <NumberField label="PA objetivo" value={workspace.ap} max={99} change={ap => update(value => ({ ...value, ap: ap ?? 0 }))} />
                <NumberField label="PM objetivo" value={workspace.mp} max={99} change={mp => update(value => ({ ...value, mp: mp ?? 0 }))} />
                <NumberField label="Crítico (%)" value={workspace.critical} max={100} change={critical => update(value => ({ ...value, critical: critical ?? 0 }))} />
                <NumberField label="Resistencia (%)" value={workspace.resistance} max={90} change={resistance => update(value => ({ ...value, resistance: resistance ?? 0 }))} />
                <NumberField label="Presupuesto (K)" value={workspace.budget} max={999999999999} placeholder="Sin límite" allowEmpty change={budget => update(value => ({ ...value, budget }))} />
              </div>
              <details className="aptitudes">
                <summary>
                  <span className="aptitudes-title"><SlidersHorizontal size={14} /> Aptitudes fijas</span>
                  <span className="aptitudes-summary">{activeAptitudes.length ? activeAptitudes.join(' · ') : 'Sin bonos de aptitudes'}</span>
                </summary>
                <div className="aptitudes-grid">
                  <NumberField label="Aptitud PA" value={workspace.aptitudes.ap} max={10} change={ap => update(value => ({ ...value, aptitudes: { ...value.aptitudes, ap: ap ?? 0 } }))} />
                  <NumberField label="Aptitud PM" value={workspace.aptitudes.mp} max={10} change={mp => update(value => ({ ...value, aptitudes: { ...value.aptitudes, mp: mp ?? 0 } }))} />
                  <NumberField label="Aptitud crítico (%)" value={workspace.aptitudes.critical} max={100} change={critical => update(value => ({ ...value, aptitudes: { ...value.aptitudes, critical: critical ?? 0 } }))} />
                  <NumberField label="Aptitud res. plana" value={workspace.aptitudes.resistance} max={500} change={resistance => update(value => ({ ...value, aptitudes: { ...value.aptitudes, resistance: resistance ?? 0 } }))} />
                </div>
                {aptitudeWarnings.length > 0 && (
                  <p className="callout" role="note">
                    Simulación sin validar por nivel: {aptitudeWarnings.join(' ')}
                  </p>
                )}
              </details>
            </section>
              <section className="panel outcome">
                <div className="section-heading">
                  <div>
                    <h2><Swords size={19} /> Conjunto propuesto</h2>
                    <p>{selected ? formatCount(selected.items.length, 'pieza propuesta', 'piezas propuestas')
                      : savedProposal ? 'Propuesta guardada en este conjunto' : 'Resultado del optimizador'}</p>
                  </div>
                  {selected && (
                    <button type="button" className="button secondary compact" disabled={busy || savingProposal}
                      onClick={() => void keepProposal(selected)}>
                      {savingProposal ? 'Guardando…' : 'Guardar propuesta'}
                    </button>
                  )}
                </div>
                {aptitudeWarnings.length > 0 && selected && (
                  <p className="callout" role="note">
                    Resultado en modo simulación: los aportes manuales exceden las aptitudes del nivel {workspace.level}. {aptitudeWarnings.join(' ')}
                  </p>
                )}
                {result?.assessments.filter(item => item.adjusted).map(item => (
                  <p className="callout" key={item.metric}>{formatAdjustment(item)}</p>
                ))}
                {result?.status === 'limit_reached' && (
                  <p className="callout">La búsqueda alcanzó su límite. El resultado puede mejorar.</p>
                )}
                {selected ? (
                  <>
                    {selected.items.map(item => (
                      <div className="result-item" key={item.slot}>
                        <div>
                          <strong>{name(item.item_id)}</strong>
                          <small>{slotNames[item.slot]}</small>
                        </div>
                        <span className={item.source === 'pending_quote' ? 'tag quote' : 'tag'}>
                          {item.source === 'owned' ? 'En inventario' : item.source === 'market' ? 'Comprar' : 'Por cotizar'}
                        </span>
                      </div>
                    ))}
                    {!selected.items.length && <p className="empty">El conjunto alcanza estas metas con sus estadísticas base.</p>}
                    <div className="totals">
                      <span>Coste adicional {waiting > 0 && '(parcial)'}</span>
                      <strong>{currency(selected.known_kamas)}</strong>
                    </div>
                    {waiting > 0 && (
                      <p className="callout">
                        {formatCount(waiting, 'pieza sin precio', 'piezas sin precio')}. Presupuesto por confirmar.
                      </p>
                    )}
                  </>
                ) : (
                  <div className="empty result-empty">
                    <Crosshair size={27} />
                    {result?.status === 'infeasible' ? (
                      <p>
                        {result.condition_failure
                          ? `La condición de ${name(result.condition_failure.item_id)} impide una combinación.`
                          : 'No se encontró un conjunto compatible con estas restricciones.'}
                      </p>
                    ) : (
                      <p>
                        {result?.status === 'limit_reached'
                          ? 'No se encontró un conjunto antes del límite.'
                          : savedProposal ? 'Consulta la propuesta guardada en Comparar equipo.' : 'Ajusta tus metas y pulsa Optimizar conjunto.'}
                      </p>
                    )}
                  </div>
                )}
              </section>

              <section className="panel purchase">
                <div className="section-heading">
                  <div>
                    <h2><Wallet size={19} /> Registrar compra</h2>
                    <p>Vincula un pago real a este conjunto.</p>
                  </div>
                </div>
                <form onSubmit={recordPurchase}>
                  <label className="field">
                    <span>Pieza</span>
                    <select
                      value={purchase}
                      onChange={event => {
                        const id = Number(event.target.value);
                        setPurchase(id);
                        setPurchaseSlot(catalog.candidates.find(item => item.item_id === id)?.option.slot ?? 0);
                      }}
                      required
                    >
                      <option value={0} disabled>Selecciona una pieza</option>
                      {uniqueItems.map(item => <option key={item.item_id} value={item.item_id}>{name(item.item_id)}</option>)}
                    </select>
                  </label>
                  {purchaseSlots.length > 1 && (
                    <label className="field">
                      <span>Ranura</span>
                      <select value={purchaseSlot} onChange={event => setPurchaseSlot(Number(event.target.value))}>
                        {purchaseSlots.map(id => <option key={id} value={id}>{slotNames[id]}</option>)}
                      </select>
                    </label>
                  )}
                  <label className="field">
                    <span>Kamas pagados</span>
                    <input type="number" inputMode="numeric" min={1} step={1} required value={price} onChange={event => setPrice(event.target.value)} placeholder="0" />
                  </label>
                  <div className="ledger-actions">
                    <button type="submit" className="button secondary" disabled={!ready || recording || busy}>Guardar compra</button>
                    <label className="button ghost import">
                      <ArrowDownToLine size={15} /> <span>Importar libro</span>
                      <input type="file" accept=".json,application/json" onChange={importLedger} aria-label="Importar libro de movimientos" />
                    </label>
                    <button type="button" className="button ghost" onClick={exportLedger} disabled={!ready || !workspace.records.length}>
                      <ArrowUpFromLine size={15} /> Exportar libro
                    </button>
                  </div>
                </form>
                {ledger.salesKamas > 0 && (
                  <div className="totals">
                    <span>Ventas confirmadas</span>
                    <strong>{currency(ledger.salesKamas)}</strong>
                  </div>
                )}
                {recentPurchases.map(record => (
                  <div className="result-item" key={record.id}>
                    <strong>{name(record.item_id)}</strong>
                    <span className="tag">{currency(record.kamas)}</span>
                  </div>
                ))}
              </section>
            </div>
          </div>
        )}

        {tab === 'catalog' && (
          <CatalogExplorer
            workspaceLevel={workspace.level}
            activeCatalog={workspace.catalog}
            onPromote={promoteExplorerItem}
            onRemove={removeExplorerItem}
            onExportCatalog={exportCatalog}
          />
        )}

        {tab === 'professions' && (
          <ProfessionsPanel
            jobLevels={workspace.jobLevels ?? {}}
            inventory={workspace.inventory}
            onSetJobLevel={setJobLevel}
            onSetAllJobLevels={setAllJobLevels}
            onSetInventoryItem={setInventoryItem}
            onMergeInventory={mergeInventoryResources}
            onReplaceInventory={replaceInventory}
            onStatus={setMessage}
          />
        )}

        {tab === 'market' && (
          <MarketPanel
            key={activeBuildId}
            buildTitle={workspace.title}
            catalog={catalog}
            marketItems={marketItems}
            ranking={ranking}
            ledgerScope={workspace.ledgerScope}
            inventory={workspace.inventory}
            inventoryTrades={workspace.inventoryTrades}
            onTrade={confirmTrade}
            onCorrectTrade={correctTrade}
            onDeleteRecord={deleteRecord}
            records={workspace.records}
            itemName={name}
            totals={ledger}
            busy={recording}
            onImportLedger={importLedger}
            onExportLedger={exportLedger}
            onImportLog={importLog}
            pendingLogImport={pendingLogImport}
            onConfirmShiftedLogImport={() => {
              if (pendingLogImport) {
                void importLog(pendingLogImport.notices, pendingLogImport.dateIso, pendingLogImport.offset, true);
              }
            }}
            onCancelShiftedLogImport={() => {
              setPendingLogImport(null);
              setMessage('Importación de avisos cancelada. Ajusta la fecha final del log antes de reintentar.');
            }}
          />
        )}

        {tab === 'combat' && (
          <CombatAnalyzer
            desktop={desktop}
            nativeState={nativeCombat}
            priceBook={combatPriceBook}
            onNativeStateChange={setNativeCombat}
            onStatus={setMessage}
            study={journalStudy}
            onExitStudy={() => setJournalStudy(null)}
          />
        )}

        {tab === 'journal' && (
          <DungeonJournal
            entries={workspace.journal}
            priceBook={combatPriceBook}
            breaks={workspace.breaks}
            devotion={workspace.devotion}
            learning={workspace.journalLearning}
            onAdd={addJournalEntry}
            onName={nameJournalSalida}
            onDelete={deleteJournalSalida}
            onTellLevel={async (name, level, at) => {
              await persist(current => ({ ...current, journalLearning: tellLevel(current.journalLearning, name, level, at) }), true);
            }}
            archived={archivedKeys}
            onStudy={(keys, label, focus) => void studyJournalFights(keys, label, focus)}
            usage={fightArchiveUsage}
            rows={allRows}
            onClear={async (range, what) => {
              const details = what.detail || what.salidas ? await deleteFightDetailsBetween(range.from, range.to) : 0;
              let fights = 0;
              let removedBreaks = 0;
              let removedDevotion = 0;
              if (what.salidas || what.breaks || what.devotion) {
                await persist(current => {
                  const cleared = clearHistory(current.journal, current.journalLearning, current.breaks, range, what, current.devotion);
                  fights = cleared.removedFights;
                  removedBreaks = cleared.removedBreaks;
                  removedDevotion = cleared.removedDevotion;
                  return { ...current, journal: cleared.journal, journalLearning: cleared.learning, breaks: cleared.breaks, devotion: cleared.devotion };
                }, true);
              }
              setArchivedKeys(await fightArchiveKeys());
              const parts = [
                what.salidas ? `${fights} combates del Diario` : '',
                details ? `el detalle de ${details} combates` : '',
                what.breaks ? `${removedBreaks} registros de rotura` : '',
                what.devotion ? `${removedDevotion} avisos de Devoción` : '',
              ].filter(Boolean);
              return parts.length ? `Borrado: ${parts.join(', ')}.` : 'No había nada en ese periodo.';
            }}
            onExport={exportJournal}
          />
        )}
      </main>
    </div>
  );
}
