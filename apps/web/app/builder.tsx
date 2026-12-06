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
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Wallet,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Armory, EquipmentIcon, RunningJalato, palettes, type Palette } from './armory';
import { NumberField, OwnedInput, Stat } from './builder-controls';
import {
  exampleCatalog,
  initialWorkspace,
  loadEngine,
  loadMarketItems,
  legacyBuildId,
  readWorkspace,
  changeWorkspace,
  slotNames,
  type BuildResult,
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
} from './builder-logic';
import { CatalogExplorer } from './catalog-explorer';
import { CombatAnalyzer } from './combat-analyzer';
import { buildMarketPriceBook, getTauriBridge, type NativeCombatState } from './combat-native';
import { DungeonJournal } from './dungeon-journal';
import { MarketPanel } from './market-panel';
import { ProfessionsPanel } from './professions-panel';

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
  const [tab, setTab] = useState<Tab>('builder');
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
          if (!cancelled) setTab('combat');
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
  const names = new Map(catalog.equipment.map(item => [item.item_id, item.name.es ?? `Objeto ${item.item_id}`]));
  const marketItemNames = new Map(marketItems.map(item => [item.id, item.name]));
  const graphics = new Map(catalog.equipment.map(item => [item.item_id, item.gfx_id]));
  const name = (id: number) => names.get(id) ?? marketItemNames.get(id) ?? `Objeto ${id}`;
  const visible = catalog.candidates.filter(
    item =>
      (!slot || item.option.slot === slot)
      && name(item.item_id).toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es')),
  );
  const uniqueItems = [...new Map(catalog.candidates.map(item => [item.item_id, item])).values()];
  const selected = result?.build;
  const waiting = selected?.items.filter(item => item.source === 'pending_quote').length ?? 0;
  const purchaseSlots = [...new Set(catalog.candidates.filter(item => item.item_id === purchase).map(item => item.option.slot))];
  const currentPurchase = catalog.candidates.find(item => item.item_id === purchase && item.option.slot === purchaseSlot);
  const recentPurchases = workspace.records.filter(record => record.kind === 'purchase').slice(-3).reverse();
  const availableSlots = [...new Set(catalog.candidates.map(item => item.option.slot))].sort((a, b) => a - b);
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

  function persist(change: (current: Workspace) => Workspace) {
    revision.current++;
    setResult(null);
    setMessage('');
    const commit = pendingWrite.current.then(async () => {
      if (!ready) throw new Error('El almacenamiento local no está disponible. Recarga Elioscope para reintentar.');
      const next = await changeWorkspace(stored => change(normalizeWorkspace(stored)));
      revision.current++;
      setResult(null);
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
    const submitted = revision.current;
    setBusy(true);
    setMessage('');
    try {
      const payload = buildSolvePayload(workspace, catalog);
      const [next, engine] = await Promise.all([solveInWorker(payload), loadEngine()]);
      if (submitted !== revision.current) return;
      setResult(next);
      if (next.build) setResistance(engine.resistancePercent(Math.min(...next.build.stats.resistance)));
    } catch (error) {
      if (submitted === revision.current) setMessage(`No se pudo calcular el conjunto. ${errorText(error)}`);
    } finally {
      setBusy(false);
    }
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

  async function resetCatalog() {
    try {
      await updateAsync(value => ({ ...value, catalog: null, pins: {}, excluded: [] }));
      setSlot(0);
      setPurchase(0);
      setPurchaseSlot(0);
      setMessage('Catálogo restablecido al equipo de muestra.');
    } catch (error) {
      setMessage(`Cambios sin guardar. ${errorText(error)}`);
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

  function deleteJournalEntry(id: string) {
    void persist(current => ({ ...current, journal: current.journal.filter(entry => entry.id !== id) }))
      .then(() => setMessage('Entrada eliminada del diario local.'))
      .catch(error => setMessage(`Entrada sin eliminar. ${errorText(error)}`));
  }

  function exportJournal() {
    downloadJson('elioscope-diario.json', { entries: workspace.journal });
    setMessage('Diario de mazmorras exportado.');
  }

  return (
    <div className="app-shell" data-theme={palette}>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-icon"><Layers3 size={20} /></span>
            <span>Elioscope</span>
          </div>
          <span className="topbar-divider" />
          <nav className="tabs" role="tablist" aria-label="Secciones de Elioscope">
            <button type="button" role="tab" aria-selected={tab === 'builder'} className={tab === 'builder' ? 'tab active' : 'tab'} onClick={() => setTab('builder')}>
              <Swords size={14} /> <span>Constructor</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'catalog'} className={tab === 'catalog' ? 'tab active' : 'tab'} onClick={() => setTab('catalog')}>
              <Compass size={14} /> <span>Catálogo 1.94</span>
              {reviewedCount > 0 && <span className="tab-badge">{reviewedCount}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'professions'} className={tab === 'professions' ? 'tab active' : 'tab'} onClick={() => setTab('professions')}>
              <Hammer size={14} /> <span>Oficios</span>
            </button>
            <button type="button" role="tab" aria-selected={tab === 'market'} className={tab === 'market' ? 'tab active' : 'tab'} onClick={() => setTab('market')}>
              <Receipt size={14} /> <span>Libro y Logs</span>
              {workspace.records.length > 0 && <span className="tab-badge">{workspace.records.length}</span>}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'combat'} className={tab === 'combat' ? 'tab active' : 'tab'} onClick={() => setTab('combat')}>
              <Activity size={14} /> <span>Combate</span>
              {nativeCombat && nativeCombat.fights.length > 0 && (
                <span className="tab-badge">{nativeCombat.fights.length}</span>
              )}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'journal'} className={tab === 'journal' ? 'tab active' : 'tab'} onClick={() => setTab('journal')}>
              <BookOpen size={14} /> <span>Diario</span>
              {workspace.journal.length > 0 && <span className="tab-badge">{workspace.journal.length}</span>}
            </button>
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
          <span className="storage"><CircleDot size={13} /> {storage}</span>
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
                <div className="version">WAKFU <span /> {catalog.version}</div>
                <h1>Constructor táctico</h1>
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
              </div>
              <button className="button primary" type="button" onClick={optimize} disabled={!ready || busy || recording}>
                {busy ? <RunningJalato /> : <Sparkles size={17} />} {busy ? 'Calculando…' : 'Optimizar conjunto'} <ArrowUpRight size={16} />
              </button>
            </div>


          </>
        )}

        <p className="notice" role="status">
          {message || (tab === 'builder' && !workspace.catalog
            ? 'Modo de prueba · Equipo del Jalató Real con condiciones simuladas. Usa la pestaña Catálogo 1.94 o importa un catálogo revisado.'
            : '')}
        </p>

        {tab === 'builder' && (
          <div className="columns builder-columns">
            <Armory title={workspace.title} level={workspace.level} pins={workspace.pins} items={selected?.items ?? []}
              activeSlot={slot} busy={busy} name={name} graphics={graphics} onSlot={filterSlot} />
            <section className="panel catalog" ref={catalogPanel} tabIndex={-1} aria-label="Equipo para el conjunto">
              <div className="section-heading">
                <div>
                  <h2><Layers3 size={19} /> Catálogo</h2>
                  <p>{formatCount(visible.length, 'variante de equipo', 'variantes de equipo')}</p>
                </div>
                <div className="heading-actions">
                  {workspace.catalog && (
                    <button type="button" className="button ghost" onClick={resetCatalog} disabled={busy || recording}>
                      <RotateCcw size={15} /> Usar muestra
                    </button>
                  )}
                  <label className="button secondary import">
                    <ArrowDownToLine size={16} /> <span>Importar catálogo</span>
                    <input type="file" accept=".json,application/json" onChange={importCatalog} aria-label="Importar catálogo revisado" />
                  </label>
                </div>
              </div>
              <div className="catalog-filter">
                <label className="search">
                  <Search size={17} />
                  <input type="search" aria-label="Buscar equipo" placeholder="Buscar equipo" value={search} onChange={event => setSearch(event.target.value)} />
                </label>
                <select aria-label="Filtrar por ranura" value={slot} onChange={event => setSlot(Number(event.target.value))}>
                  <option value={0}>Todas las ranuras</option>
                  {availableSlots.map(id => <option key={id} value={id}>{slotNames[id]}</option>)}
                </select>
              </div>
              <div className="item-list">
                {visible.slice(0, 100).map((item, index) => {
                  const id = item.item_id;
                  const position = item.option.slot;
                  const owned = workspace.inventory[id] ?? 0;
                  const pinned = workspace.pins[position] === id;
                  const excluded = workspace.excluded.includes(id);
                  const minimum = Math.min(...item.option.stats.resistance);
                  return (
                    <div className="item" key={`${id}-${position}-${index}`}>
                      <div className="item-icon"><EquipmentIcon itemId={id} slot={position} graphic={graphics.get(id)} /></div>
                      <div className="item-info">
                        <strong>{name(id)}</strong>
                        <small>{slotNames[position]} · Nv. {item.option.required_level}</small>
                        <div className="item-stats">
                          {item.option.stats.ap !== 0 && <span>{item.option.stats.ap > 0 ? '+' : ''}{item.option.stats.ap} PA</span>}
                          {item.option.stats.mp !== 0 && <span>{item.option.stats.mp > 0 ? '+' : ''}{item.option.stats.mp} PM</span>}
                          {minimum !== 0 && <span>{minimum > 0 ? '+' : ''}{minimum} res.</span>}
                          {item.option.stats.critical !== 0 && <span>{item.option.stats.critical > 0 ? '+' : ''}{item.option.stats.critical}% crítico</span>}
                        </div>
                      </div>
                      <div className="item-actions">
                        <OwnedInput
                          label={`Copias de ${name(id)}`}
                          value={owned}
                          change={count => update(value => ({ ...value, inventory: { ...value.inventory, [id]: count } }))}
                        />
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
                      </div>
                    </div>
                  );
                })}
                {!visible.length && <p className="empty">No hay piezas que coincidan con los filtros.</p>}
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

            <section className="panel goals-panel" aria-label="Metas, aptitudes y presupuesto">
              <div className="goals">
                <NumberField label="Nivel" value={workspace.level} min={1} max={999} change={level => update(value => ({ ...value, level: level ?? 1 }))} />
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
                    <p>{selected ? formatCount(selected.items.length, 'pieza equipada', 'piezas equipadas') : 'Resultado del optimizador'}</p>
                  </div>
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
                          : 'Ajusta tus metas y pulsa Optimizar conjunto.'}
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
            priceBook={(() => {
              const idNames = new Map<number, string>();
              for (const eq of catalog.equipment) {
                if (eq.name.es) idNames.set(eq.item_id, eq.name.es);
              }
              for (const item of marketItems) {
                if (!idNames.has(item.id)) idNames.set(item.id, item.name);
              }
              return buildMarketPriceBook(
                workspace.records,
                idNames,
                catalog.candidates.map(c => ({ item_id: c.item_id, kamas: c.option.kamas })),
              );
            })()}
            onNativeStateChange={setNativeCombat}
            onStatus={setMessage}
            onSaveToJournal={addJournalEntry}
          />
        )}

        {tab === 'journal' && (
          <DungeonJournal
            entries={workspace.journal}
            onAdd={addJournalEntry}
            onDelete={deleteJournalEntry}
            onExport={exportJournal}
          />
        )}
      </main>
    </div>
  );
}
