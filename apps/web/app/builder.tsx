'use client';

import {
  Activity,
  Pause,
  Play,
  Square,
  ArrowDownToLine,
  ArrowUpFromLine,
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
  Lightbulb,
  Maximize2,
  Minimize2,
  Palette as PaletteIcon,
  Lock,
  LockOpen,
  Pin,
  RefreshCw,
  Receipt,
  Shield,
  SlidersHorizontal,
  Swords,
  Wallet,
  Redo2,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { applyBuildState, buildState, emptyUndo, recordChange, redoStep, undoStep, type UndoStack } from './build-undo-logic';
import { buildImagePieces } from './build-image-logic';
import { shareBuildImage } from './build-image';
import { AcquisitionPlanner } from './acquisition-planner';
import { Orb, RadialMenu, type ShellMode, type ShellSection } from './orb-shell';
import { appendBreaks, appendDevotion, appendFights, clearHistory, deleteSalida, tellLevel, fightKey, isJournalable, journalNeeds, learnRosters, nameSalida } from './journal-logic';
import { allRows, deleteFightDetails, deleteFightDetailsBetween, fightArchiveKeys, fightArchiveUsage, loadFightDetails, saveFightDetails } from './fight-archive';
import type { NativeFight } from './combat-native';
import { Activity as KeepState, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import { idleScanState, pauseScan, resumeScan, scanState, stopScan, subscribeScan, type ScanBeat } from './market-scan-store';
import { EquipmentIcon, RunningJalato, palettes, type Palette } from './armory';
import { NumberField, OwnedInput, Stat } from './builder-controls';
import {
  exampleCatalog,
  initialWorkspace,
  loadEngine,
  loadCatalogIndex,
  loadProfessionsIndex,
  type ProfessionsIndex,
  loadMarketItems,
  legacyBuildId,
  playRoleNames,
  readWorkspace,
  changeWorkspace,
  slotNames,
  type BuildResult,
  type Catalog,
  type CatalogIndex,
  type DungeonEntry,
  type IndexItem,
  type MarketItem,
  type Movement,
  type PieceEnchantment,
  type Trade,
  type TradeCorrection,
  type Stats,
  type Workspace,
  type Characteristics,
} from './builder-data';
import { applyJobLevelUps, mergePrices, professionName, recipesForHarvest } from './professions-logic';
import type { HarvestCraft } from './farm-session';
import {
  aptitudeLimitWarnings,
  blockedSlotsMap,
  buildLedgerExport,
  applyMarketTrade,
  duplicateTradeMessage,
  findShiftedSaleNotices,
  hasMatchingTrade,
  importScopedLedger,
  listBuilds,
  listSetEquipment,
  openBuild,
  deleteBuild,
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
  previewEquip,
  equipWith,
  equipmentEnchantmentsAfterChange,
} from './builder-logic';
import { BuildsHome } from './builds-home';
import { CatalogExplorer } from './catalog-explorer';
import { CombatAnalyzer } from './combat-analyzer';
import { buildMarketPriceBook, getTauriBridge, type NativeCombatState } from './combat-native';
import { DungeonJournal } from './dungeon-journal';
import { MarketPanel } from './market-panel';
import { ProfessionsPanel } from './professions-panel';
import { BuildHistory } from './build-history';
import { appendBuildSnapshot, diffSnapshots, removeBuildSnapshot, type BuildSnapshot } from './build-history-logic';
import { SetComparison } from './set-comparison';
import { characterSheet, totalMastery } from './character-sheet-logic';
import { CharacterSheetView } from './character-sheet';
import { aptitudesFromPoints, clampPoints, totalPointsSummary, type Points } from './characteristics-logic';
import { CharacteristicsPanel } from './characteristics-panel';
import { ElementPicker } from './element-picker';
import { countEnchantedSlots, isSocketableSlot, resolveRandomElements, usualElements, setEnchantmentCharacteristics, shardDefinitions, shardValue } from './enchantments-logic';
import { EnchantmentsPanel, SocketShape } from './enchantments-panel';
import { EquipmentForge, qualityStyle, type ForgeView } from './equipment-forge';
import { ComboEditor } from './combo-editor';
import { FightDungeonGuide, openDungeonGuide, useDungeons, useGuideAutoOpen } from './dungeon-guide';
import { dungeonTactics } from './dungeon-tactics';
import { dungeonForFight, findDungeon } from './dungeon-guide-logic';
import { GuidePanel } from './guide-panel';
import { MobParade, SkinControls, useGameTheme, useMobsEnabled } from './wakfu-skin';
import { CharacterSwitcher, CharactersManager } from './characters-panel';
import { LaunchSettings } from './launch-settings';
import { CloudAccount } from './cloud-account';
import { usePersistedState } from './persisted-state';
import { activeCharacter, fightCharacter, whoHas, addCharacter, bankKey, editCharacter, scopedInventory, storeStock, removeCharacter, suggestCharacterNames, switchCharacter, type CharacterDraft } from './characters-logic';
import { SetForgePanel, savedForgeElements } from './set-forge-panel';
import { knownPrices } from './set-forge-logic';
import { parsePieceList } from './piece-list-logic';
import { buildPiecesInLoot, buildShareUrl, decodeBuild, encodeBuild, extractBuildCodeFromHash, importBuild, missingBuildItems, PUBLIC_WEB_URL, type BuildCode, type MissingBuildItem } from './build-code';
import { buildShoppingList, compareBuildSheets, formatShoppingListText } from './shopping-list-logic';
import { BREED_NAMES } from './wakfu-icons';
import { ForgeSpells } from './forge-spells';
import { CommunityBox } from './community-box';
import { communityReady, setSharing, sharingAsked } from './community';
import { normalizeBuildDeck } from './build-deck';
import { deckPassiveCharacteristics } from './passive-stats';
import { marketInfoOf, storedScanOffers, storedScanPrices } from './market-scan-logic';
import { normalizeServer, pickMarket, type CommunityPrice } from './market-share-logic';
import { cachedCommunityPrices, loadCommunityPrices } from './market-share';
import { setScanServer } from './market-scan-store';
import { blurCollapses, isSwitchKey } from './panel-focus-logic';
import { findItemBox, findSpellBox, readBoxBounds, readEnchantment, storedAveragePrices, forgetItemRead, looksLikeItemBox, storedItemReads, storedReaderMisses, storeItemRead, storeReaderMiss, storeSpellRead, type ReadItem, type ReaderMiss, type ReadLine } from './reader-logic';
import { ReaderToggle } from './reader-toggle';
import { usualClasses } from './team-comp';
import { breedOfClassKey, WakfuCharacteristicIcon } from './wakfu-icons';
import deckIdRows from './spell-deck-ids.json';

/** Every spell name of every class, to recognise the game's spell box in reader mode. */
const knownSpells = Object.values(deckIdRows as unknown as Record<string, [number, number, string][]>)
  .flatMap(rows => rows.map(([spell, , name]) => ({ spell, name })));

/** The deck stores icons; passives with sheet effects are listed by spell id. */
const spellOfIcon = new Map<number, number>(Object.values(deckIdRows as unknown as Record<string, [number, number][]>)
  .flatMap(rows => rows.map(([spell, icon]) => [icon, spell] as [number, number])));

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

type Tab = 'guide' | 'builder' | 'catalog' | 'professions' | 'market' | 'combat' | 'journal';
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
  const [tab, setTab] = usePersistedState<Tab>('nav.tab', 'builder');
  // Desktop: the window is an orb that opens a radial menu and a panel.
  const [shellMode, setShellMode] = useState<ShellMode>('panel');
  const [orbQuickRestart, setOrbQuickRestart] = useState(false);
  const openPanelRef = useRef<(next: Tab) => void>(() => {});
  const openGuideRef = useRef<() => void>(() => {});
  const collapseRef = useRef<() => void>(() => {});
  // The panel fades out before the window shrinks back to the orb.
  const [shellClosing, setShellClosing] = useState(false);
  const [workspace, setWorkspace] = useState(initialWorkspace);
  const [ready, setReady] = useState(false);
  const pendingWrite = useRef<Promise<unknown>>(Promise.resolve());
  const [storage, setStorage] = useState('Abriendo espacio local');
  const [newBuild, setNewBuild] = useState('');
  const [switchingBuild, setSwitchingBuild] = useState(false);
  const [buildCode, setBuildCode] = useState('');
  const [copiedBuildCode, setCopiedBuildCode] = useState('');
  // Ctrl+Z / Ctrl+Y of the open build, kept in memory (see `build-undo-logic`).
  const [undo, setUndo] = useState<UndoStack>(emptyUndo);
  const [pendingSharedBuild, setPendingSharedBuild] = useState<{ code: string; parsed: BuildCode } | null>(null);
  const [comparisonId, setComparisonId] = useState('');
  const [craftHandoff, setCraftHandoff] = useState<{ title: string; items: MissingBuildItem[] }>();
  const [result, setResult] = useState<BuildResult | null>(null);
  const [resistance, setResistance] = useState(0);
  const [ledger, setLedger] = useState<LedgerTotals>({ purchaseKamas: 0, setSpent: 0, salesKamas: 0, saleUnits: 0 });
  const [ranking, setRanking] = useState<{ item_id: number; units: number; revenue_kamas: number }[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = usePersistedState('builder.search', '');
  const [slot, setSlot] = useState(0);
  const [forgeView, setForgeView] = usePersistedState<ForgeView>('nav.forgeView', 'gear');
  // Like Wakfu, the Constructor opens on the list of builds; a build opens when the player picks it.
  const [buildOpen, setBuildOpen] = usePersistedState('nav.buildOpen', false);
  // Reader mode on/off, for the Guía's hint (the switches announce every change).
  const [readerOn, setReaderOn] = useState<boolean | null>(null);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) return;
    const refresh = () => { bridge.core.invoke<boolean>('reader_enabled').then(setReaderOn).catch(() => {}); };
    refresh();
    window.addEventListener('elioscope:reader-toggled', refresh);
    return () => window.removeEventListener('elioscope:reader-toggled', refresh);
  }, []);
  // First start: ask once whether to share with the community, instead of hiding it in a tab.
  const [askSharing, setAskSharing] = useState(false);
  useEffect(() => { setAskSharing(communityReady() && !sharingAsked()); }, []);
  const equipmentIndexRef = useRef<CatalogIndex | null>(null);
  const [readItems, setReadItems] = useState<ReadItem[]>([]);
  const [readerMisses, setReaderMisses] = useState<ReaderMiss[]>([]);
  useEffect(() => setReaderMisses(storedReaderMisses()), []);
  const [desktopApp, setDesktopApp] = useState(false);
  const usualTeam = useMemo(() => usualClasses(workspace.journal ?? [], breedOfClassKey), [workspace.journal]);
  // Names of players in your fights (not monsters), to suggest when adding a character.
  const characterSuggestions = useMemo(() => suggestCharacterNames(
    (workspace.journal ?? []).flatMap(entry => [...(entry.party ?? []), ...(entry.allies ?? []).map(ally => ally.name)]),
    workspace.characters ?? [],
  ), [workspace.journal, workspace.characters]);
  // What the reader just read, shown for a moment on the orb (the player is looking at Wakfu).
  const [readFlash, setReadFlash] = useState<{ label: string; ok: boolean } | null>(null);
  // Market scan over Wakfu: the orb shows pages read and flashes ✓ or ? on each page.
  const scan = useSyncExternalStore(subscribeScan, scanState, idleScanState);
  const [scanFlash, setScanFlash] = useState<ScanBeat | null>(null);
  useEffect(() => {
    if (!scan.beat) return;
    setScanFlash(scan.beat);
    const timer = setTimeout(() => setScanFlash(null), 2500);
    return () => clearTimeout(timer);
  }, [scan.beat]);
  const scanCount = scan.total ? `${scan.done}/${scan.total}` : `${scan.pages} pág.`;
  const scanBadge = scan.on ? scanCount : scan.paused ? `⏸ ${scanCount}` : undefined;
  // Under the orb in its menu: pause, resume or end the scan without opening the panel.
  const scanTask = scan.on || scan.paused ? {
    label: scan.on ? `Mercado ${scanCount}` : `En pausa ${scanCount}`,
    actions: [
      scan.on
        ? { label: 'Pausar escaneo', icon: <Pause size={14} />, onClick: () => void pauseScan() }
        : { label: 'Seguir escaneando', icon: <Play size={14} />, onClick: () => void resumeScan() },
      { label: 'Terminar escaneo', icon: <Square size={13} />, onClick: () => void stopScan() },
    ],
  } : undefined;
  const scanTitle = scanFlash
    ? (scanFlash.ok ? `Mercado: página leída, ${scanFlash.saved} ${scanFlash.saved === 1 ? 'precio guardado' : 'precios guardados'}` : `Mercado: ${scanFlash.message ?? 'no pude leer la página'}`)
    : scan.on ? `Mercado: ${scan.total ? `${scan.done} de ${scan.total} páginas` : `${scan.pages} páginas`} · ${scan.prices} precios nuevos` : null;
  const readFlashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flashRead = (label: string, ok = true, notice?: string, lines?: ReadLine[]) => {
    setReadFlash({ label, ok });
    // The player is looking at Wakfu: say it there too (HUD notice and a glow around the box).
    const rect = lines ? readBoxBounds(lines) : null;
    void getTauriBridge()?.core.invoke('combat_reader_toast', { text: notice ?? (ok ? `Leído: ${label}` : label), ok, rect }).catch(() => {});
    clearTimeout(readFlashTimer.current);
    readFlashTimer.current = setTimeout(() => setReadFlash(null), 2500);
  };
  useEffect(() => {
    setReadItems(storedItemReads());
    setDesktopApp(Boolean(getTauriBridge()));
    const refresh = () => setReadItems(storedItemReads());
    window.addEventListener('elioscope:item-read', refresh);
    return () => window.removeEventListener('elioscope:item-read', refresh);
  }, []);
  // Reader mode: the desktop app reads the game's spell box under the mouse; keep its text.
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge?.event) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    // With the reader on, have the item catalog ready before the first hover (it took seconds).
    void bridge.core.invoke<boolean>('reader_enabled').then(on => { if (on) void loadCatalogIndex().catch(() => {}); }).catch(() => {});
    bridge.event.listen<{ lines: ReadLine[]; sockets?: number[] }>('reader:read', async event => {
      const lines = event.payload.lines ?? [];
      const read = findSpellBox(lines, knownSpells);
      if (read) {
        storeSpellRead(read);
        flashRead(read.name, true, `Hechizo leído: ${read.name}`, lines);
        setMessage(`Modo lector: leído «${read.name}» del juego.`);
        return;
      }
      if (!looksLikeItemBox(lines)) return;
      // The catalog only loads with the Constructor open; the player may be on another tab
      // or only see the orb, and the read used to be dropped without a word.
      const index = equipmentIndexRef.current ?? await loadCatalogIndex().catch(() => null);
      const items = index?.items;
      const sockets = event.payload.sockets ?? [];
      const item = items && findItemBox(lines, sockets, items, shardDefinitions, shardValue, index?.sublimations ?? []);
      if (!item) {
        setReaderMisses(storeReaderMiss(lines, sockets));
        flashRead('un objeto que no reconocí', false, 'No reconocí este objeto · queda en Leído del juego', lines);
        setMessage('Modo lector: vi un recuadro de objeto pero no reconocí la pieza. Lo que leí está en Equipo › Leído del juego.');
        return;
      }
      {
        setReadItems(storeItemRead(item));
        const shards = item.sockets.filter(socket => socket.shard).length;
        flashRead(item.name, true, `Leído: ${item.name}${shards ? ` · ${shards} engarce${shards === 1 ? '' : 's'}` : ''}`, lines);
        setMessage(`Modo lector: leída «${item.name}»${shards ? ` con ${shards} engarce${shards === 1 ? '' : 's'}` : ''}. Está en Equipo › Leído del juego.`);
      }
    }).then(fn => { if (cancelled) fn(); else stop = fn; }).catch(() => {});
    return () => { cancelled = true; stop?.(); };
  }, []);
  const [forgedSets, setForgedSets] = useState<Record<number, number>[]>([]);
  const [equipConfirm, setEquipConfirm] = useState<{ buildId: string; itemId: number; slot: number; conflicts: { slot: number; item_id: number }[] } | null>(null);
  const [forgeElements, setForgeElements] = useState<number[]>([]);
  useEffect(() => setForgeElements(savedForgeElements()), []);
  const [equipmentIndex, setEquipmentIndex] = useState<CatalogIndex | null>(null);
  equipmentIndexRef.current = equipmentIndex;
  const [equipmentIndexError, setEquipmentIndexError] = useState('');
  const [equipmentIndexAttempt, setEquipmentIndexAttempt] = useState(0);
  const [purchase, setPurchase] = useState(0);
  const [purchaseSlot, setPurchaseSlot] = useState(0);
  const [price, setPrice] = useState('');
  const [recording, setRecording] = useState(false);
  const [palette, setPalette] = useState<Palette>('panel');
  // The player's installed Wakfu theme (colours only) and the walking monsters.
  const gameTheme = useGameTheme();
  const [mobsOn, setMobsOn] = useMobsEnabled();
  const shellTheme = gameTheme.chosen ? 'panel' : palette;
  const shellStyle = gameTheme.chosen ? (gameTheme.vars as CSSProperties) : undefined;
  const [desktop, setDesktop] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const sync = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  async function toggleFullscreen() {
    if (desktop) {
      const bridge = getTauriBridge();
      if (!bridge) return;
      try {
        const next = await bridge.core.invoke<boolean>('shell_toggle_fullscreen');
        setIsFullscreen(Boolean(next));
      } catch {
        /* ignore if window cannot toggle fullscreen */
      }
      return;
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* browser blocked fullscreen */
    }
  }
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
  const revision = useRef(0);
  const solvedInput = useRef<string | null>(null);
  const [savingProposal, setSavingProposal] = useState(false);

  useEffect(() => {
    // The Guía also needs piece levels (outgrown gear).
    if ((tab !== 'builder' && tab !== 'guide') || equipmentIndex) return;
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
      const stored = localStorage.getItem('elioscope-palette');
      if (stored && Object.hasOwn(palettes, stored)) setPalette(stored as Palette);
    } catch { /* The default palette is available without local storage. */ }
  }, []);

  // Desktop: leaving Elioscope with Alt+Tab (or Win+Tab) folds the panel back into the orb,
  // unless it is pinned on top. A click on Wakfu keeps it open (the owner compares side by
  // side). A short wait skips blurs that come straight back; a file picker does not count.
  useEffect(() => {
    if (!desktop || shellMode !== 'panel' || pinnedOnTop) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Alt or Win pressed while the panel has focus: the blur that follows is Alt+Tab.
    let switchKeyHeld = false;
    const onKeyDown = (event: KeyboardEvent) => { if (isSwitchKey(event.key)) switchKeyHeld = true; };
    const onKeyUp = (event: KeyboardEvent) => { if (isSwitchKey(event.key)) switchKeyHeld = false; };
    const onBlur = () => {
      clearTimeout(timer);
      const held = switchKeyHeld;
      timer = setTimeout(() => {
        const picker = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'file';
        if (blurCollapses({ switchKeyHeld: held, stillFocused: document.hasFocus(), filePicker: picker })) collapseRef.current();
      }, 350);
    };
    // The key is released in the other window: start clean when coming back.
    const onFocus = () => { clearTimeout(timer); switchKeyHeld = false; };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, [desktop, shellMode, pinnedOnTop]);

  // Native Rust combat engine subscription (push events + safe fallback sync).
  useEffect(() => {
    if (!desktop) return;
    const bridge = getTauriBridge();
    if (!bridge) return;
    let cancelled = false;
    let unlistenUpdate: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    let unlistenGuide: (() => void) | undefined;
    let unlistenAppUpdate: (() => void) | undefined;

    let lastCombatJson = '';
    const applyCombat = (next: NativeCombatState) => {
      const snap = JSON.stringify(next);
      if (snap === lastCombatJson) return;
      lastCombatJson = snap;
      setNativeCombat(next);
    };
    const refresh = async () => {
      try {
        const next = await bridge.core.invoke<NativeCombatState>('combat_get_state');
        if (!cancelled) applyCombat(next);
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
          if (!cancelled && event?.payload) applyCombat(event.payload);
        })
        .then(fn => {
          if (cancelled) fn();
          else unlistenUpdate = fn;
        })
        .catch(() => { /* fallback timer covers updates */ });

      bridge.event
        .listen('combat:open-guide', () => {
          if (!cancelled) openGuideRef.current();
        })
        .then(fn => {
          if (cancelled) fn();
          else unlistenGuide = fn;
        })
        .catch(() => {});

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
      if (unlistenGuide) unlistenGuide();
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
    void persist(current => {
      const journal = appendFights(current.journal, fights, current.journalLearning);
      // Monsters of a chest fight are learned, so later runs without a chest are still recognised.
      return { ...current, journal, journalLearning: learnRosters(journal, current.journalLearning) };
    }, true)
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
    try { localStorage.setItem('elioscope-palette', palette); } catch { /* Keep the preference for this session. */ }
  }

  function filterSlot(id: number) {
    if (forgeView === 'enchantments') {
      if (id) setSlot(id);
      return;
    }
    if (forgeView !== 'gear') setForgeView('gear');
    setSlot(slot === id ? 0 : id);
    setSearch('');
  }

  function setPoints(next: Points) {
    update(value => ({
      ...value,
      points: next,
      aptitudes: aptitudesFromPoints(clampPoints(next, value.level)),
    }));
  }

  const catalog = workspace.catalog ?? exampleCatalog;
  const activeBuildId = workspace.activeBuildId ?? legacyBuildId;
  const activeChar = activeCharacter(workspace);
  // «Tengo» in Oficios and the Guía: this character, plus its bank, server or account if chosen.
  const professionsInventory = useMemo(() => scopedInventory(workspace), [workspace]);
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

  // Pieces of any build that drop in a fight go to «Copias» by themselves, once per fight.
  useEffect(() => {
    if (!ready || !nativeCombat || names.size === 0) return;
    const storeKey = 'elioscope.loot-counted';
    let counted: string[] = [];
    try { counted = JSON.parse(localStorage.getItem(storeKey) ?? '[]') as string[]; } catch { counted = []; }
    const seen = new Set(counted);
    const wantedIds = new Set([
      ...Object.values(workspace.equipped ?? {}),
      ...Object.values(workspace.savedBuilds ?? {}).flatMap(plan => Object.values(plan.equipped ?? {})),
    ]);
    if (!wantedIds.size) return;
    const wanted = new Map([...wantedIds].map(id => [id, name(id)]));
    const gains = new Map<number, number>();
    const fresh: string[] = [];
    for (const fight of nativeCombat.fights) {
      if (!fight.loot.length || !isJournalable(fight)) continue;
      const key = fightKey(fight);
      if (seen.has(key)) continue;
      fresh.push(key);
      for (const piece of buildPiecesInLoot(fight.loot, wanted)) gains.set(piece.itemId, (gains.get(piece.itemId) ?? 0) + piece.quantity);
    }
    if (!fresh.length) return;
    localStorage.setItem(storeKey, JSON.stringify([...counted, ...fresh].slice(-500)));
    if (!gains.size) return;
    void persist(current => {
      const inventory = { ...current.inventory };
      for (const [id, quantity] of gains) inventory[id] = (inventory[id] ?? 0) + quantity;
      return { ...current, inventory };
    }, true).then(() => setMessage(`Botín: ${[...gains].map(([id, quantity]) => `${quantity > 1 ? `${quantity}× ` : ''}${name(id)}`).join(', ')} de tus builds, añadido a tus copias.`))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, nativeCombat, names, workspace.equipped, workspace.savedBuilds]);

  const visible = useMemo(() => tab === 'builder'
    ? listSetEquipment(workspace.catalog, equipmentIndex, workspace.level, slot, search) : [],
  [tab, workspace.catalog, equipmentIndex, workspace.level, slot, search]);
  const equipmentMaxLevel = useMemo(() => (equipmentIndex?.items ?? []).reduce((max, item) => Math.max(max, item.level), 0), [equipmentIndex]);
  const uniqueItems = [...new Map(catalog.candidates.map(item => [item.item_id, item])).values()];
  const equipped = workspace.equipped ?? {};
  const elementsForSet = workspace.elements ?? forgeElements;
  const savedProposal = workspace.savedProposal;
  const emptyCatalog: Catalog = { version: '', candidates: [], equipment: [] };
  // Pieces whose equip conditions a person checked (the reviewed catalog).
  // readItems changes whenever the reader saves a piece (maybe with an average price);
  // scanVersion whenever a market scan saves prices.
  const [scanVersion, setScanVersion] = useState(0);
  useEffect(() => {
    const bump = () => setScanVersion(version => version + 1);
    window.addEventListener('elioscope:market-prices', bump);
    return () => window.removeEventListener('elioscope:market-prices', bump);
  }, []);
  const forgePrices = useMemo(
    () => mergePrices(knownPrices(workspace.records, workspace.catalog, storedAveragePrices(), storedScanPrices()), workspace.craftPrices),
    [workspace.records, workspace.catalog, workspace.craftPrices, readItems, scanVersion],
  );
  // The scan's prices and offers per piece, for Equipo, the piece sheet and the Catálogo.
  // scanVersion re-reads them when a scan saves a page; falls back to manual prices (craftPrices / catalog).
  // Prices are per server: the active character's, as players of that server see them.
  const activeServer = normalizeServer(workspace.characters?.find(character => character.id === workspace.activeCharacterId)?.server);
  const [communityPrices, setCommunityPrices] = useState<Record<number, CommunityPrice>>({});
  useEffect(() => {
    setScanServer(activeServer);
    if (!activeServer) { setCommunityPrices({}); return; }
    setCommunityPrices(cachedCommunityPrices(activeServer));
    let live = true;
    void loadCommunityPrices(activeServer).then(prices => { if (live) setCommunityPrices(prices); });
    return () => { live = false; };
  }, [activeServer]);
  const marketOf = useMemo(() => {
    const prices = storedScanPrices(), offers = storedScanOffers();
    const manual = workspace.craftPrices ?? {};
    const manualDates = workspace.craftPriceDates ?? {};
    const catalogPrices = new Map<number, number>();
    for (const c of workspace.catalog?.candidates ?? []) {
      if (typeof c.option.kamas === 'number' && c.option.kamas > 0 && !catalogPrices.has(c.item_id)) {
        catalogPrices.set(c.item_id, c.option.kamas);
      }
    }
    return (id: number) => {
      const fromMarket = pickMarket(marketInfoOf(id, prices, offers), communityPrices[id]);
      const manualPrice = manual[id];
      const manualAt = manualDates[id] ?? 0;
      if (manualPrice && manualPrice > 0 && (!fromMarket || manualAt >= fromMarket.at)) {
        return { kamas: manualPrice, at: manualAt, offers: fromMarket?.offers ?? [] };
      }
      if (fromMarket) return fromMarket;
      const custom = catalogPrices.get(id);
      return custom && custom > 0 ? { kamas: custom, at: 0, offers: [] } : undefined;
    };
  }, [scanVersion, communityPrices, workspace.craftPrices, workspace.craftPriceDates, workspace.catalog]);
  // Where build pieces come from: this character's jobs and stock, the Diario, prices and who holds what.
  const originContext = useMemo(() => ({
    jobLevels: workspace.jobLevels ?? {},
    inventory: professionsInventory,
    journal: workspace.journal ?? [],
    prices: forgePrices,
    holders: (itemId: number) => whoHas(workspace, itemId),
  }), [workspace, professionsInventory, forgePrices]);

  // Job level ups the game announced ("+1 nivel") raise the saved job levels, once each.
  const jobLevelUps = nativeCombat?.session?.jobLevelUps;
  useEffect(() => {
    if (!ready || !jobLevelUps?.length) return;
    const applied = applyJobLevelUps(workspace.jobLevels ?? {}, workspace.jobLevelUpsSeen ?? [], jobLevelUps);
    if (!applied) return;
    void persist(current => {
      const next = applyJobLevelUps(current.jobLevels ?? {}, current.jobLevelUpsSeen ?? [], jobLevelUps);
      return next ? { ...current, jobLevels: next.jobLevels, jobLevelUpsSeen: next.seen } : current;
    }, true).catch(() => undefined);
    if (applied.raised.length) {
      setMessage(applied.raised.map(up => `${professionName(up.jobId)} sube a nivel ${up.level}`).join(' · ') + '. Oficios actualizado.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, jobLevelUps]);

  // «¿Qué fabrico con lo farmeado?» needs the recipes; load them once something was gathered.
  const [professionsIndex, setProfessionsIndex] = useState<ProfessionsIndex | null>(null);
  const harvested = nativeCombat?.session?.items;
  const jobsKnown = Object.values(workspace.jobLevels ?? {}).some(level => level > 0);
  useEffect(() => {
    if (professionsIndex || !harvested?.length || !jobsKnown) return;
    let active = true;
    loadProfessionsIndex().then(index => { if (active) setProfessionsIndex(index); }).catch(() => {});
    return () => { active = false; };
  }, [professionsIndex, harvested?.length, jobsKnown]);
  const harvestCrafts = useMemo<HarvestCraft[] | undefined>(() => {
    if (!professionsIndex || !harvested?.length) return undefined;
    const prices = mergePrices(forgePrices, workspace.craftPrices);
    return recipesForHarvest(professionsIndex, workspace.jobLevels ?? {}, workspace.inventory, harvested, { prices, limit: 2 })
      .map(entry => ({
        name: entry.name,
        quantity: entry.quantity,
        recipes: entry.recipes.map(found => ({
          name: found.resultName,
          batches: found.craftableBatches,
          profit: found.profit?.profit && found.profit.profit > 0 ? found.profit.profit * found.craftableBatches : undefined,
        })),
      }));
  }, [professionsIndex, harvested, forgePrices, workspace.craftPrices, workspace.jobLevels, workspace.inventory]);
  const verifiedIds = useMemo(() => new Set((workspace.catalog?.candidates ?? []).map(c => c.item_id)), [workspace.catalog]);
  const qualities = useMemo(() => new Map((equipmentIndex?.items ?? []).map(item => [item.item_id, item.quality] as const)), [equipmentIndex]);
  const characteristicsById = useMemo(() => new Map((equipmentIndex?.items ?? []).map(item => [item.item_id, item.characteristics] as const)), [equipmentIndex]);
  const slotById = useMemo(() => new Map((equipmentIndex?.items ?? []).map(item => [item.item_id, item.slot_ids[0] ?? 0] as const)), [equipmentIndex]);
  const itemsMetaById = useMemo(() => new Map<number, Pick<IndexItem, 'level' | 'rarity' | 'no_shards'>>([
    ...catalog.candidates.map(c => [c.item_id, { level: c.option.required_level, rarity: c.rarity ?? 'ordinary' }] as const),
    ...(equipmentIndex?.items ?? []).map(item => [item.item_id, { level: item.level, rarity: item.rarity, no_shards: item.no_shards }] as const),
  ]), [catalog.candidates, equipmentIndex]);
  const equippedEnchantmentChars = useMemo(
    () => setEnchantmentCharacteristics(equipped, workspace.enchantments, id => itemsMetaById.get(id)),
    [equipped, workspace.enchantments, itemsMetaById],
  );
  const enchantedSlotsCount = useMemo(() => countEnchantedSlots(equipped, workspace.enchantments), [equipped, workspace.enchantments]);
  const sheetForPlan = (pieces: Record<number, number>, enchantments: Workspace['enchantments'], level: number, points?: Points, elements?: number[]) => characterSheet([
    ...Object.entries(pieces).map(([slot, id]) => resolveRandomElements(characteristicsById.get(id), enchantments?.[Number(slot)], usualElements(enchantments))),
    ...setEnchantmentCharacteristics(pieces, enchantments, id => itemsMetaById.get(id)),
    // Passives in the deck that change the sheet for good (Sangre tatuada, Virilidad…).
    deckPassiveCharacteristics(workspace.deck?.passives, level, icon => spellOfIcon.get(icon)) as Characteristics | undefined,
  ], level, points ?? {}, elements ?? forgeElements);
  const sheetForEquipment = (pieces: Record<number, number>) => sheetForPlan(pieces,
    equipmentEnchantmentsAfterChange(equipped, pieces, workspace.enchantments), workspace.level, workspace.points, elementsForSet);
  const variant = forgeView === 'summary' && comparisonId && Object.hasOwn(workspace.savedBuilds ?? {}, comparisonId)
    ? workspace.savedBuilds?.[comparisonId] : undefined;
  const variantPieces = variant?.equipped ?? {};
  const changedSlots = variant ? Object.keys(slotNames).map(Number).filter(position => equipped[position] !== variantPieces[position]) : [];
  const indexStats = useMemo(() => {
    const stats = new Map<string, Stats>();
    for (const item of equipmentIndex?.items ?? []) for (const position of item.slot_ids) stats.set(`${item.item_id}:${position}`, item.stats);
    return stats;
  }, [equipmentIndex]);
  const pieceStats = (id: number, position: number) => workspace.catalog?.candidates
    .find(c => c.item_id === id && c.option.slot === position && !c.option.rune_level)?.option.stats ?? indexStats.get(`${id}:${position}`);
  const currentSetStats = tab === 'builder'
    ? summarizeEquippedSet(workspace, workspace.catalog ?? { version: '', candidates: [], equipment: [] }, equipmentIndex) : null;
  const canCompareProposal = Boolean((savedProposal
    && savedProposal.catalogVersion === catalog.version
    && savedProposal.sample === !workspace.catalog && savedProposal.level === workspace.level));
  const purchaseSlots = [...new Set(catalog.candidates.filter(item => item.item_id === purchase).map(item => item.option.slot))];
  const currentPurchase = catalog.candidates.find(item => item.item_id === purchase && item.option.slot === purchaseSlot);
  const recentPurchases = workspace.records.filter(record => record.kind === 'purchase').slice(-3).reverse();
  const reviewedCount = workspace.catalog ? new Set(workspace.catalog.candidates.map(c => c.item_id)).size : 0;

  const pointsSummary = totalPointsSummary(workspace.points ?? {}, workspace.level);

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

  /**
   * `quiet`: background saves (the Diario) keep the optimizer result and the message.
   * `undoable`: false for undo/redo themselves, which move the stack on their own.
   */
  function persist(change: (current: Workspace) => Workspace, quiet = false, undoable = true) {
    revision.current++;
    if (!quiet) {
      setResult(null);
      setMessage('');
    }
    const commit = pendingWrite.current.then(async () => {
      if (!ready) throw new Error('El almacenamiento local no está disponible. Recarga Elioscope para reintentar.');
      let before: Workspace | null = null;
      const next = await changeWorkspace(stored => {
        before = normalizeWorkspace(stored);
        return change(before);
      });
      // Only changes of the open build are steps; opening another build starts a new history.
      const previous = before as Workspace | null;
      if (previous && (previous.activeBuildId ?? legacyBuildId) !== (next.activeBuildId ?? legacyBuildId)) setUndo(emptyUndo);
      else if (previous && undoable) setUndo(stack => recordChange(stack, buildState(previous), buildState(next), Date.now()));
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

  // Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) undo the build while it is open. In a text field the
  // keys keep their usual meaning (undo typing).
  const stepBuildRef = useRef<(direction: 'undo' | 'redo') => void>(() => {});
  stepBuildRef.current = stepBuild;
  useEffect(() => {
    if (tab !== 'builder' || !buildOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) { event.preventDefault(); stepBuildRef.current('undo'); }
      else if (key === 'y' || (key === 'z' && event.shiftKey)) { event.preventDefault(); stepBuildRef.current('redo'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, buildOpen]);

  function stepBuild(direction: 'undo' | 'redo') {
    const step = (direction === 'undo' ? undoStep : redoStep)(undo, buildState(workspace));
    if (!step) return;
    setUndo(step.stack);
    void persist(current => applyBuildState(current, step.state), false, false)
      .then(() => setMessage(direction === 'undo' ? 'Cambio deshecho (Ctrl+Y lo rehace).' : 'Cambio rehecho.'))
      .catch(error => setMessage(errorText(error)));
  }

  async function exportBuildImage() {
    const sheet = sheetForEquipment(equipped);
    const subs = new Map((equipmentIndex?.sublimations ?? []).map(sub => [sub.id, sub.name] as const));
    const stat = (key: string) => fmt(Math.round(sheet.values[key] ?? 0));
    const result = await shareBuildImage({
      title: workspace.title,
      subtitle: [workspace.job ? BREED_NAMES[workspace.job] : null, `Nivel ${workspace.level}`, ...(workspace.roles ?? []).map(role => playRoleNames[role])].filter(Boolean).join(' · '),
      stats: [['PdV', stat('hp')], ['PA', stat('ap')], ['PM', stat('mp')], ['PW', stat('wp')],
        ['Dominio total', fmt(Math.round(totalMastery(sheet)))], ['Resistencia media', `${Math.round(sheet.resistancePercent.reduce((a, b) => a + b, 0) / Math.max(1, sheet.resistancePercent.length))} %`],
        ['Golpe crítico', `${stat('critical')} %`], ['Alcance', stat('range')]],
      pieces: buildImagePieces(equipped, id => ({ name: name(id), level: itemsMetaById.get(id)?.level, quality: qualities.get(id) }),
        slot => { const id = workspace.enchantments?.[slot]?.sublimation; return id ? subs.get(id) ?? null : null; }),
    });
    setMessage(result === 'copied' ? 'Imagen de la build copiada: pégala en Discord o donde quieras.' : 'Imagen de la build descargada.');
  }

  function update(change: (current: Workspace) => Workspace) {
    void updateAsync(change).catch(error => setMessage(`Cambios sin guardar. ${errorText(error)}`));
  }

  /**
   * Plays another character (or none): its job levels and inventory come up, and if the open build
   * is someone else's, that character's last build opens.
   */
  async function chooseCharacter(id: string | undefined) {
    setSwitchingBuild(true);
    try {
      await persist(current => {
        let next = switchCharacter(current, id);
        if (id && next.characterId !== id) {
          const own = Object.entries(next.savedBuilds ?? {}).find(([, plan]) => plan.characterId === id)?.[0];
          if (own) next = switchCharacter(openBuild(next, own), id);
        }
        return next;
      });
      const who = workspace.characters?.find(character => character.id === id);
      setMessage(who ? `Jugando con ${who.name}.` : 'Sin personaje: builds para otros o de prueba.');
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSwitchingBuild(false);
    }
  }

  function addMyCharacter(draft: CharacterDraft, takeShown: boolean) {
    void persist(current => {
      // Existing builds stay in «Otras builds» until the player says whose they are.
      return addCharacter(current, draft, crypto.randomUUID(), takeShown);
    }).then(() => setMessage(`${draft.name.trim()} añadido.`)).catch(error => setMessage(errorText(error)));
  }

  async function selectBuild(id: string, title?: string, setup?: Pick<Workspace, 'level' | 'job' | 'roles' | 'sex' | 'characterId'>) {
    setSwitchingBuild(true);
    try {
      // A new build starts from what the player told: level, class and roles.
      await persist(current => {
        const opened = setup ? { ...openBuild(current, id, title), ...setup, deck: undefined } : openBuild(current, id, title);
        // Opening a character's build means playing that character: its jobs and inventory follow.
        return opened.characterId ? switchCharacter(opened, opened.characterId) : opened;
      });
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

  function setEquipped(position: number, itemId?: number) {
    update(current => {
      const next = { ...current.equipped };
      if (itemId === undefined) delete next[position];
      else next[position] = itemId;
      return { ...current, equipped: next, enchantments: equipmentEnchantmentsAfterChange(current.equipped ?? {}, next, current.enchantments) };
    });
  }

  function equipPiece(position: number, itemId: number) {
    const { conflicts } = previewEquip(workspace, workspace.catalog ?? emptyCatalog, equipmentIndex, position, itemId);
    if (conflicts.length) setEquipConfirm({ buildId: activeBuildId, slot: position, itemId, conflicts });
    else void applyEquipment(position, itemId, []);
  }

  async function applyEquipment(position: number, itemId: number, confirmed: { slot: number; item_id: number }[]) {
    try {
      await updateAsync(current => {
        const { conflicts } = previewEquip(current, current.catalog ?? emptyCatalog, equipmentIndex, position, itemId);
        if (conflicts.length !== confirmed.length || conflicts.some((other, i) => other.slot !== confirmed[i]?.slot || other.item_id !== confirmed[i]?.item_id)) {
          throw new Error('El equipo cambió. Revisa los conflictos antes de volver a equipar.');
        }
        const equipped = equipWith(current.equipped ?? {}, position, itemId, conflicts);
        return { ...current, equipped, enchantments: equipmentEnchantmentsAfterChange(current.equipped ?? {}, equipped, current.enchantments) };
      });
      if (confirmed.length) setMessage(`${name(itemId)} equipada. Se retiró ${confirmed.map(item => name(item.item_id)).join(', ')}.`);
    } catch (error) {
      setMessage(errorText(error));
    }
  }

  /**
   * Puts on every piece read from the game at once (newest read wins a slot), with its shards.
   * Pieces that would remove another one (two-handed weapons…) are left for the single button.
   */
  async function equipAllRead() {
    const index = equipmentIndex;
    if (!index) return;
    const skipped: string[] = [];
    let placed = 0;
    try {
      await updateAsync(current => {
        skipped.length = 0;
        placed = 0;
        let equippedNow = { ...current.equipped };
        let enchantments = { ...current.enchantments };
        const taken = new Set<number>();
        for (const read of readItems) {
          const slots = index.items.find(entry => entry.item_id === read.itemId)?.slot_ids ?? [read.slot];
          const position = slots.find(slot => !taken.has(slot) && equippedNow[slot] === read.itemId)
            ?? slots.find(slot => !taken.has(slot));
          if (position === undefined) { skipped.push(read.name); continue; }
          const probe = { ...current, equipped: equippedNow };
          if (previewEquip(probe, current.catalog ?? emptyCatalog, index, position, read.itemId).conflicts.length) { skipped.push(read.name); continue; }
          const next = { ...equippedNow, [position]: read.itemId };
          enchantments = { ...equipmentEnchantmentsAfterChange(equippedNow, next, enchantments) };
          enchantments[position] = readEnchantment(enchantments[position], read);
          equippedNow = next;
          taken.add(position);
          placed++;
        }
        const nextHistory = placed > 0
          ? appendBuildSnapshot(current.history, {
            at: Date.now(),
            label: (current.history?.length ?? 0) === 0 ? `Inicio · leído de Wakfu (${placed} piezas)` : `Lectura OCR (${placed} piezas)`,
            source: 'ocr',
            level: current.level,
            equipped: equippedNow,
            enchantments,
            points: current.points,
          })
          : current.history;
        return { ...current, equipped: equippedNow, enchantments, history: nextHistory };
      });
      setMessage(`Equipadas ${placed} piezas leídas del juego${skipped.length ? `. Revisa a mano: ${skipped.join(', ')}` : ''}.`);
    } catch (error) {
      setMessage(`Cambios sin guardar. ${errorText(error)}`);
    }
  }

  /** Puts on a piece read from the game, with the shards the game showed. */
  async function equipReadItem(read: ReadItem) {
    const item = equipmentIndex?.items.find(entry => entry.item_id === read.itemId);
    const slots = item?.slot_ids ?? [read.slot];
    const position = slots.find(slot => equipped[slot] === read.itemId) ?? slots.find(slot => equipped[slot] === undefined) ?? slots[0];
    const { conflicts } = previewEquip(workspace, workspace.catalog ?? emptyCatalog, equipmentIndex, position, read.itemId);
    if (conflicts.length) {
      equipPiece(position, read.itemId);
      setMessage(`Confirma el cambio y vuelve a pulsar «Equipar» para poner los engarces de ${read.name}.`);
      return;
    }
    try {
      await updateAsync(current => {
        const next = { ...current.equipped, [position]: read.itemId };
        const enchantments = { ...equipmentEnchantmentsAfterChange(current.equipped ?? {}, next, current.enchantments) };
        enchantments[position] = readEnchantment(enchantments[position], read);
        return { ...current, equipped: next, enchantments };
      });
      setMessage(`${read.name} equipada${read.sockets.length || read.sublimation ? ' con sus engarces del juego' : ''}.`);
    } catch (error) {
      setMessage(`Cambios sin guardar. ${errorText(error)}`);
    }
  }

  function toggleForgePin(position: number, id: number) {
    update(current => {
      const pins = { ...current.pins };
      if (pins[position] === id) delete pins[position];
      else pins[position] = id;
      return { ...current, pins, excluded: current.excluded.filter(item => item !== id) };
    });
  }

  function toggleForgeExclude(id: number) {
    update(value => ({
      ...value,
      excluded: value.excluded.includes(id) ? value.excluded.filter(entry => entry !== id) : [...value.excluded, id],
      pins: Object.fromEntries(Object.entries(value.pins).filter(([, entry]) => entry !== id)),
    }));
  }

  function setBuildIdentity(job: number | undefined, roles: Workspace['roles']) {
    update(current => ({ ...current, job, roles, deck: current.job === job ? current.deck : undefined }));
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
  async function setManualItemPrice(itemId: number, kamas: number | null) {
    const clean = kamas !== null && Number.isSafeInteger(kamas) && kamas > 0 ? kamas : null;
    const now = Date.now();
    await persist(value => {
      const craftPrices = { ...(value.craftPrices ?? {}) };
      const craftPriceDates = { ...(value.craftPriceDates ?? {}) };
      if (clean === null) {
        delete craftPrices[itemId];
        delete craftPriceDates[itemId];
      } else {
        craftPrices[itemId] = clean;
        craftPriceDates[itemId] = now;
      }
      const catalog = value.catalog
        ? {
            ...value.catalog,
            candidates: value.catalog.candidates.map(c =>
              c.item_id === itemId ? { ...c, option: { ...c.option, kamas: clean } } : c,
            ),
          }
        : value.catalog;
      return { ...value, craftPrices, craftPriceDates, catalog };
    }, true);
    setMessage(clean ? `Precio guardado para ${name(itemId)}: ${currency(clean)}.` : `Precio manual borrado para ${name(itemId)}.`);
  }

  async function promoteExplorerItem(version: string, item: IndexItem, kamas: number | null) {
    try {
      await updateAsync(value => {
        const craftPrices = { ...(value.craftPrices ?? {}) };
        if (kamas !== null && kamas > 0) craftPrices[item.item_id] = kamas;
        else delete craftPrices[item.item_id];
        return { ...value, craftPrices, catalog: promoteIndexItemToCatalog(value.catalog, version, item, kamas) };
      });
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

  function exportWorkspaceBackup() {
    downloadJson('elioscope-respaldo.json', workspace);
    setMessage('Respaldo completo exportado (builds, personajes, oficios, libro y diario).');
  }

  async function importWorkspaceBackup(file: File) {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const next = normalizeWorkspace(parsed);
      await persist(() => next, true);
      setMessage('Respaldo importado correctamente.');
    } catch (error) {
      setMessage(`No se pudo importar el respaldo. ${errorText(error)}`);
    }
  }

  const shellSections: ShellSection[] = desktop
    ? [
        { id: 'guide', label: 'Guía', icon: <Lightbulb size={18} /> },
        { id: 'combat', label: 'Combate', icon: <Activity size={18} />, badge: nativeCombat?.fights.length || undefined },
        { id: 'builder', label: 'Constructor', icon: <Swords size={18} /> },
        { id: 'catalog', label: 'Catálogo', icon: <Compass size={18} />, badge: reviewedCount || undefined },
        { id: 'professions', label: 'Oficios', icon: <Hammer size={18} /> },
        { id: 'market', label: 'Libro', icon: <Receipt size={18} />, badge: workspace.records.length || undefined },
        { id: 'journal', label: 'Diario', icon: <BookOpen size={18} />, badge: workspace.journal.length || undefined },
      ]
    : [
        { id: 'builder', label: 'Constructor', icon: <Swords size={18} /> },
        { id: 'catalog', label: 'Catálogo', icon: <Compass size={18} />, badge: reviewedCount || undefined },
        { id: 'professions', label: 'Oficios', icon: <Hammer size={18} /> },
        { id: 'guide', label: 'Guía', icon: <Lightbulb size={18} /> },
      ];
  const fightLive = nativeCombat?.reader?.status === 'receiving';
  // Monsters of the fight going on (or the last one, for the walk between dungeon rooms),
  // to open its dungeon guide without searching.
  const liveFight = nativeCombat?.fights.find(fight => fight.live)
    ?? [...(nativeCombat?.fights ?? [])].sort((a, b) => (b.endedAt ?? 0) - (a.endedAt ?? 0))
      .find(fight => fight.endedAt && Date.now() - fight.endedAt < 15 * 60_000);
  const fightFoes = liveFight ? { badge: liveFight.dungeon?.name, enemies: liveFight.enemies.map(enemy => enemy.name) } : undefined;
  useGuideAutoOpen(fightFoes, Boolean(liveFight?.live));
  const dungeons = useDungeons();
  const recentDungeon = [...workspace.journal].sort((a, b) => b.occurred_at - a.occurred_at).find(entry => entry.dungeon)?.dungeon;
  // «Estás jugando con X»: one of the player's characters alone in the fight, not the active one.
  const [skippedSuggestion, setSkippedSuggestion] = useState<string | null>(null);
  const fightAllies = liveFight ? liveFight.fighters.filter(fighter => fighter.isAlly).map(fighter => fighter.name) : [];
  const playing = liveFight ? fightCharacter(workspace.characters ?? [], workspace.activeCharacterId, fightAllies) : undefined;
  const suggestion = playing && skippedSuggestion !== `${liveFight?.id}|${playing.id}` ? playing : undefined;
  const [guideRequest, setGuideRequest] = useState<{ chapter: number; at: number } | undefined>();
  // HUD's guide button: the fight's dungeon (or the Diario's last one) straight to its guide;
  // with none known, the Guía › Mazmorras chapter to pick it.
  openGuideRef.current = () => {
    const dungeon = dungeons ? (fightFoes && dungeonForFight(dungeons, fightFoes)) || (recentDungeon ? findDungeon(dungeons, recentDungeon) : undefined) : undefined;
    if (dungeon && !dungeonTactics(dungeon)) {
      void openDungeonGuide(dungeon);
      return;
    }
    setGuideRequest({ chapter: 3, at: Date.now() });
    openPanelRef.current('guide');
  };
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
    } else if (shellMode === 'panel' && mode === 'orb') {
      setShellClosing(true);
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      await new Promise(resolve => setTimeout(resolve, still ? 0 : 160));
      setShellMode(mode);
      setShellClosing(false);
      requestAnimationFrame(() => void call());
    } else {
      setShellMode(mode);
      requestAnimationFrame(() => void call());
    }
  }
  collapseRef.current = () => void goShell('orb');
  openPanelRef.current = (next: Tab) => {
    setTab(next);
    void goShell('panel');
  };

  function sendMissingToProfessions(pieces: Record<number, number>, title: string) {
    const items = missingBuildItems(pieces, workspace.inventory);
    if (!items.length) {
      setMessage('Tienes todas las piezas en el inventario de Elioscope.');
      return;
    }
    setCraftHandoff({ title, items });
    setTab('professions');
  }

  // Guard desktop-only tabs (combat, market, journal) in web mode so a saved desktop tab falls back to Constructor.
  useEffect(() => {
    if (!desktop && (tab === 'combat' || tab === 'market' || tab === 'journal')) {
      setTab('builder');
    }
  }, [desktop, tab, setTab]);

  // Detect `#build=e1....` shared build links on load and hash changes.
  useEffect(() => {
    const readHash = () => {
      const code = extractBuildCodeFromHash(window.location.hash);
      if (!code) return;
      const parsed = decodeBuild(code);
      if (parsed) setPendingSharedBuild({ code, parsed });
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  async function importBuildFromCode(rawCode: string, fromLink = false) {
    let build = decodeBuild(rawCode.trim());
    let listNote = '';
    if (!build && !fromLink) {
      // Not an Elioscope code: read it as a list of piece names (copied from Zenith or anywhere).
      const index = equipmentIndex ?? await loadCatalogIndex().catch(() => null);
      const list = index ? parsePieceList(rawCode, index.items) : null;
      if (list && Object.keys(list.pieces).length) {
        build = { roles: [], level: Math.min(245, list.level ?? workspace.level), pieces: list.pieces, points: {}, enchantments: {} };
        listNote = ` ${Object.keys(list.pieces).length} piezas reconocidas por su nombre.${list.unmatched.length ? ` Sin reconocer: ${list.unmatched.slice(0, 5).join(', ')}${list.unmatched.length > 5 ? '…' : ''}.` : ''}`;
      }
    }
    if (!build) {
      setMessage('No reconozco ni un código de Elioscope ni nombres de piezas del catálogo. Pega una pieza por línea.');
      return;
    }
    setSwitchingBuild(true);
    try {
      const id = crypto.randomUUID();
      await persist(current => importBuild(current, id, build));
      if (fromLink) {
        setPendingSharedBuild(null);
        if (typeof window !== 'undefined' && window.location.hash.includes('build=')) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
        setTab('builder');
        setBuildOpen(true);
      } else {
        setBuildCode('');
      }
      setForgeView('gear');
      const unknown = equipmentIndex && Object.values(build.pieces).filter(itemId => !equipmentIndex.items.some(item => item.item_id === itemId));
      setMessage(`Conjunto importado como copia local.${listNote}${unknown?.length ? ` ${unknown.length} piezas no figuran en tu catálogo actual.` : ''}`);
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setSwitchingBuild(false);
    }
  }

  async function copySetLink() {
    const code = encodeBuild({
      job: workspace.job, roles: workspace.roles ?? [], level: workspace.level,
      pieces: workspace.equipped ?? {}, points: workspace.points ?? {}, enchantments: workspace.enchantments ?? {},
      deck: workspace.deck, pins: workspace.pins, elements: workspace.elements,
    });
    const base = desktop || typeof window === 'undefined' ? PUBLIC_WEB_URL : window.location.href;
    const url = buildShareUrl(code, base);
    setCopiedBuildCode(url);
    try {
      await navigator.clipboard.writeText(url);
      setMessage('Enlace directo de la build copiado. Cualquiera puede abrirlo en Elioscope Web.');
    } catch {
      setMessage('Copia el enlace desde el campo «Código o enlace para compartir».');
    }
  }

  async function copySetCode() {
    const code = encodeBuild({
      job: workspace.job, roles: workspace.roles ?? [], level: workspace.level,
      pieces: workspace.equipped ?? {}, points: workspace.points ?? {}, enchantments: workspace.enchantments ?? {},
      deck: workspace.deck, pins: workspace.pins, elements: workspace.elements,
    });
    setCopiedBuildCode(code);
    try {
      await navigator.clipboard.writeText(code);
      setMessage('Código de conjunto copiado.');
    } catch {
      setMessage('Copia el código desde el campo «Código para compartir».');
    }
  }

  async function pasteSetCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await importBuildFromCode(buildCode, false);
  }

  // Build list cards: a full sheet per build, recomputed only when builds or the catalog change.
  const buildCards = useMemo(() => listBuilds(workspace).map(build => {
              const active = build.id === activeBuildId;
              const plan = active ? workspace : workspace.savedBuilds?.[build.id];
              const level = plan?.level ?? workspace.level;
              const pieces = plan?.equipped ?? {};
              const sheet = characterSheet([
                ...Object.entries(pieces).map(([slot, id]) => resolveRandomElements(characteristicsById.get(id), plan?.enchantments?.[Number(slot)], usualElements(plan?.enchantments))),
                ...setEnchantmentCharacteristics(pieces, plan?.enchantments, id => itemsMetaById.get(id)),
                deckPassiveCharacteristics(plan?.deck?.passives, level, icon => spellOfIcon.get(icon)) as Characteristics | undefined,
              ], level, plan?.points ?? {}, plan?.elements ?? []);
              const v = sheet.values;
              return {
                ...build, active, level, pieces: Object.keys(pieces).length, job: plan?.job, roles: plan?.roles, sex: plan?.sex, characterId: plan?.characterId,
                stats: {
                  ap: v.ap ?? 0, mp: v.mp ?? 0, range: v.range ?? 0, wp: v.wp ?? 0, hp: v.hp ?? 0, mastery: totalMastery(sheet),
                  heal: v.mastery_heal ?? 0, resistance: Math.min(...sheet.resistance), critical: v.critical ?? 0, block: v.block ?? 0,
                },
              };
            }), [workspace, activeBuildId, characteristicsById, itemsMetaById]); // builds derive from workspace

  const restartApp = () => {
    const bridge = getTauriBridge();
    if (bridge) void bridge.core.invoke('app_restart').catch(() => {});
  };
  const orbTask = scanTask ?? (desktop && orbQuickRestart ? {
    label: 'Elioscope',
    actions: [{ label: 'Reiniciar', icon: <RefreshCw size={12} />, onClick: restartApp }],
  } : undefined);
  // Orb and radial menu sit beside the panel instead of replacing it: the panel stays mounted
  // (only hidden), so filters, selections and half-typed text survive collapsing to the orb,
  // Alt+Tab and the tray. Unmounting it threw all of that away.
  const compact = desktop && shellMode !== 'panel';
  const compactShell = compact && (
      <div className="shell-compact" data-theme={shellTheme} style={shellStyle}>
        {shellMode === 'orb' ? (
          <div className="orb-window">
            <Orb
              live={fightLive}
              alert={updateWaiting}
              pulse={readFlash ? (readFlash.ok ? 'ok' : 'miss') : scanFlash ? (scanFlash.ok ? 'ok' : 'miss') : undefined}
              badge={scanBadge}
              draggable
              title={readFlash ? (readFlash.ok ? `Modo lector: leído «${readFlash.label}»` : `Modo lector: leí ${readFlash.label}`) : scanTitle ? scanTitle : updateWaiting ? 'Elioscope · hay una actualización' : fightLive ? 'Elioscope · combate en curso' : 'Elioscope (clic derecho: reiniciar)'}
              onActivate={() => { setOrbQuickRestart(false); void goShell('menu'); }}
              onContextMenu={() => { setOrbQuickRestart(true); void goShell('menu'); }}
            />
          </div>
        ) : (
          <RadialMenu
            sections={shellSections}
            active={tab}
            live={fightLive}
            alert={updateWaiting}
            onPick={id => { setOrbQuickRestart(false); openPanelRef.current(id as Tab); }}
            onClose={() => { setOrbQuickRestart(false); void goShell('orb'); }}
            task={orbTask}
          />
        )}
      </div>
  );

  const activeSection = shellSections.find(section => section.id === tab);

  return (
    <>
    {compactShell}
    <div className={`${desktop ? 'app-shell framed' : 'app-shell'}${shellClosing ? ' closing' : ''}`} data-theme={shellTheme} data-game-theme={gameTheme.chosen ? 'on' : undefined} style={compact ? { ...shellStyle, display: 'none' } : shellStyle} aria-hidden={compact || undefined}>
      <MobParade enabled={mobsOn} />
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
          {!compact && <Orb
            size={40}
            live={fightLive}
            alert={updateWaiting}
            title={desktop ? 'Recoger en el orbe (clic derecho: reiniciar)' : 'Secciones'}
            onActivate={() => void (desktop ? goShell('orb') : setShellMode('menu'))}
            onContextMenu={desktop ? () => { setOrbQuickRestart(true); void goShell('menu'); } : undefined}
          />}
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
                <span className="app-tab-label" aria-hidden="true">{section.label}</span>
                {section.badge ? <span className="tab-badge">{section.badge}</span> : null}
              </button>
            ))}
          </nav>
          <CharacterSwitcher characters={workspace.characters ?? []} activeId={workspace.activeCharacterId}
            disabled={!ready || recording || switchingBuild} onChoose={id => void chooseCharacter(id)}
            onManage={() => { setTab('builder'); setBuildOpen(false); }} />
          <SkinControls themes={gameTheme.themes} chosenId={gameTheme.chosen?.id ?? null} onTheme={gameTheme.choose} mobs={mobsOn} onMobs={setMobsOn} />
          <label className="theme-picker" title={gameTheme.chosen ? 'Estás usando los colores de tu tema de Wakfu' : undefined}><PaletteIcon size={17} /><span className="sr-only">Paleta</span>
            <select aria-label="Paleta" value={palette} disabled={Boolean(gameTheme.chosen)} onChange={event => changePalette(event.target.value as Palette)}>
              {Object.entries(palettes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <CloudAccount
            workspace={workspace}
            ready={ready}
            onReplaceWorkspace={async next => {
              await persist(() => next, true);
            }}
            onStatus={setMessage}
          />
          <button
            type="button"
            className="icon-button"
            aria-pressed={isFullscreen}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            onClick={() => void toggleFullscreen()}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
          {desktop && (
            <>
              <ReaderToggle compact />
              <LaunchSettings onMessage={setMessage} />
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

      {/* Behind the orb the sections keep their state but render only when the browser is idle and
          pause their effects: a fight updates many times a second while the panel is folded. */}
      <KeepState mode={compact ? 'hidden' : 'visible'}>
      <main className={`page${tab === 'builder' ? ' workbench-page' : ''}${tab === 'guide' ? ' guide-page' : ''}`}>
        {pendingSharedBuild && (
          <div className="character-suggest shared-build-banner" role="status">
            <span>
              Te compartieron una build:{' '}
              <b>
                {pendingSharedBuild.parsed.job ? BREED_NAMES[pendingSharedBuild.parsed.job] : 'Conjunto'} · Nv. {pendingSharedBuild.parsed.level} · {Object.keys(pendingSharedBuild.parsed.pieces).length} piezas
              </b>
            </span>
            <button
              type="button"
              className="button primary compact"
              disabled={!ready || switchingBuild}
              onClick={() => void importBuildFromCode(pendingSharedBuild.code, true)}
            >
              Abrir build
            </button>
            <button
              type="button"
              className="button ghost compact"
              onClick={() => {
                setPendingSharedBuild(null);
                if (typeof window !== 'undefined' && window.location.hash.includes('build=')) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
              }}
            >
              Cerrar
            </button>
          </div>
        )}
        {suggestion && (
          <div className="character-suggest" role="status">
            <span>Estás jugando con <b>{suggestion.name}</b>, pero Elioscope muestra otro personaje.</span>
            <button type="button" className="button primary compact" onClick={() => void chooseCharacter(suggestion.id)}>Cambiar a {suggestion.name}</button>
            <button type="button" className="button ghost compact" onClick={() => setSkippedSuggestion(`${liveFight?.id}|${suggestion.id}`)}>Ahora no</button>
          </div>
        )}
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
        {tab === 'market' && (
          <form className="ledger-actions" onSubmit={event => {
            event.preventDefault();
            const title = newBuild.trim();
            if (title) void selectBuild(crypto.randomUUID(), title);
          }}>
            <label className="field">
              <span>Conjunto activo</span>
              <select aria-label="Conjunto activo" value={activeBuildId} disabled={!ready || recording || switchingBuild} onChange={event => void selectBuild(event.target.value)}>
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
        {tab === 'builder' && !buildOpen && (<>
          <CharactersManager characters={workspace.characters ?? []} activeId={workspace.activeCharacterId}
            disabled={!ready || recording || switchingBuild}
            suggestions={characterSuggestions}
            hasLooseProgress={Boolean(Object.keys(workspace.jobLevels ?? {}).length || Object.keys(workspace.inventory).length)}
            onAdd={addMyCharacter}
            onEdit={(id, draft) => update(current => editCharacter(current, id, draft))}
            onRemove={id => update(current => removeCharacter(current, id))}
            onChoose={id => void chooseCharacter(id)} />
          <BuildsHome disabled={!ready || recording || switchingBuild} usual={usualTeam}
            characters={workspace.characters ?? []} activeCharacterId={workspace.activeCharacterId}
            onAssign={(id, characterId) => {
              if (id === activeBuildId) update(current => (characterId ? switchCharacter({ ...current, characterId }, characterId) : { ...current, characterId: undefined }));
              else update(current => {
                const plan = current.savedBuilds?.[id];
                return plan ? { ...current, savedBuilds: { ...current.savedBuilds, [id]: { ...plan, characterId } } } : current;
              });
            }}
            builds={buildCards}
            onSex={(id, sex) => {
              if (id === activeBuildId) update(current => ({ ...current, sex }));
              else update(current => {
                const plan = current.savedBuilds?.[id];
                return plan ? { ...current, savedBuilds: { ...current.savedBuilds, [id]: { ...plan, sex } } } : current;
              });
            }}
            onOpen={id => void selectBuild(id).then(() => { setForgeView('gear'); setBuildOpen(true); })}
            onDelete={id => {
              const title = buildCards.find(build => build.id === id)?.title ?? 'La build';
              void updateAsync(current => deleteBuild(current, id) ?? current)
                .then(() => setMessage(`${title} borrada. Las compras del Libro se conservan.`))
                .catch(error => setMessage(errorText(error)));
            }}
            onCreate={setup => void selectBuild(crypto.randomUUID(), setup.title, { level: setup.level, job: setup.job, roles: setup.roles, sex: setup.sex, characterId: setup.characterId })
              .then(() => { setForgeView('optimizer'); setBuildOpen(true); })} />
          <AcquisitionPlanner name={name} ctx={originContext}
            builds={buildCards.map(build => ({ id: build.id, title: build.title,
              equipped: (build.id === activeBuildId ? workspace.equipped : workspace.savedBuilds?.[build.id]?.equipped) ?? {} }))}
            icon={id => <span className="item-frame" style={qualityStyle(qualities.get(id))}><EquipmentIcon itemId={id} slot={slotById.get(id) ?? 0} graphic={graphics.get(id)} /></span>} />
        </>)}
        {tab === 'builder' && buildOpen && (
          <div className="forge-bar">
            <button type="button" className="button ghost compact builds-back" onClick={() => setBuildOpen(false)}
              title="Volver a la lista de builds">‹ Builds</button>
            <div className="undo-buttons" role="group" aria-label="Deshacer cambios de la build">
              <button type="button" className="icon-button" disabled={!undo.past.length || switchingBuild} onClick={() => stepBuild('undo')}
                title="Deshacer el último cambio de la build (Ctrl+Z)" aria-label="Deshacer cambio de la build"><Undo2 size={16} /></button>
              <button type="button" className="icon-button" disabled={!undo.future.length || switchingBuild} onClick={() => stepBuild('redo')}
                title="Rehacer (Ctrl+Y)" aria-label="Rehacer cambio de la build"><Redo2 size={16} /></button>
            </div>
            <div className="forge-title">
              <span className="version" title="Versión del catálogo de Wakfu">WAKFU <span /> {workspace.catalog?.version ?? equipmentIndex?.version ?? 'Catálogo local'}</span>
              <h1>Constructor</h1>
            </div>
            <label className="field compact-field set-title">
              <span>Nombre</span>
              <input maxLength={60} value={titleDraft} onFocus={() => setTitleFocused(true)}
                onChange={event => {
                  const title = event.target.value;
                  setTitleDraft(title);
                  update(value => ({ ...value, title }));
                }}
                onBlur={() => setTitleFocused(false)} />
            </label>
            <div className="compact-field level-field">
              <NumberField label="Nivel" value={workspace.level} min={1} max={999} change={nextLevel => update(value => {
                const lv = nextLevel ?? 1;
                return {
                  ...value,
                  level: lv,
                  ...(value.points && Object.keys(value.points).length
                    ? { aptitudes: aptitudesFromPoints(clampPoints(value.points, lv)) }
                    : {}),
                };
              })} />
            </div>
            <div className="forge-bar-actions">
              <label className="icon-button import" title="Importar catálogo revisado">
                <ArrowDownToLine size={16} />
                <input type="file" accept=".json,application/json" onChange={importCatalog} aria-label="Importar catálogo revisado" />
              </label>
            </div>
          </div>
        )}

        {askSharing && (
          <aside className="first-share" role="dialog" aria-label="Compartir datos con la comunidad">
            <div>
              <strong>¿Compartes datos anónimos con la comunidad?</strong>
              <p>Se envían resúmenes de tus conjuntos (piezas, nivel, clase) y de combates en grupo, con un identificador aleatorio: nunca tu nombre, tu cuenta ni tus kamas. A cambio ves qué llevan otros jugadores de tu clase y nivel. Puedes cambiarlo cuando quieras en Constructor → Comunidad.</p>
            </div>
            <div className="sheet-actions">
              <button type="button" className="button ghost compact" onClick={() => { setSharing(false); setAskSharing(false); }}>No, gracias</button>
              <button type="button" className="button primary compact" onClick={() => { setSharing(true); setAskSharing(false); }}>Sí, compartir</button>
            </div>
          </aside>
        )}

        <p className="notice" role="status">
          {message}
        </p>

        {tab === 'builder' && buildOpen && (
          <>
            {equipConfirm?.buildId === activeBuildId && (
              <aside className="workbench-confirm" role="alert" aria-label="Confirmar cambio de equipo">
                <span>Equipar <strong>{name(equipConfirm.itemId)}</strong> retira {equipConfirm.conflicts.map(item => name(item.item_id)).join(', ')}.</span>
                <button type="button" className="button ghost compact" autoFocus onClick={() => setEquipConfirm(null)}>Cancelar</button>
                <button type="button" className="button primary compact" onClick={() => {
                  const { slot, itemId, conflicts } = equipConfirm;
                  setEquipConfirm(null);
                  void applyEquipment(slot, itemId, conflicts);
                }}>Confirmar cambio</button>
              </aside>
            )}
            {equipmentIndexError && (
              <p className="callout">{equipmentIndexError} <button type="button" className="button secondary compact" onClick={() => {
                setEquipmentIndexError('');
                setEquipmentIndexAttempt(attempt => attempt + 1);
              }}>Reintentar</button></p>
            )}
            {!equipmentIndex && !equipmentIndexError && <p className="notice">Cargando catálogo de Wakfu…</p>}
            {(readItems.length > 0 || desktopApp) && <section className="reader-items" aria-label="Piezas leídas del juego">
              <header><strong>Leído del juego</strong>
                {readItems.length > 1 && <button type="button" className="button primary compact" disabled={!ready || busy || !equipmentIndex} onClick={equipAllRead}>Equipar todo ({readItems.length})</button>}
                <ReaderToggle /></header>
              {readItems.length === 0 && <small>Activa el modo lector y, en Wakfu, deja el ratón quieto sobre una pieza equipada: aparecerá aquí con sus engarces.</small>}
              {readerMisses.length > 0 && <details className="reader-miss">
                <summary>Última pieza que no reconocí · {new Date(readerMisses[0].at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })}</summary>
                <p>Esto es lo que vio el lector. Si falta el nombre o las esquirlas, acerca el ratón y déjalo quieto un poco más.</p>
                <pre>{readerMisses[0].lines.join('\n')}</pre>
              </details>}
              <ul>
                {readItems.map(read => <li key={read.itemId}>
                  <span><EquipmentIcon itemId={read.itemId} slot={read.slot} graphic={graphics.get(read.itemId)} /> <b>{read.name}</b> <small>nv. {read.level}</small>
                    {read.sockets.length > 0 && <span className="reader-sockets">{read.sockets.map((socket, index) => {
                      const shard = socket.shard ? shardDefinitions.find(entry => entry.id === socket.shard) : undefined;
                      return <span key={index} title={shard ? `${shard.label} · nivel ${socket.level}` : 'Ranura vacía'}>
                        <SocketShape color={socket.color} size={20}>{shard && <WakfuCharacteristicIcon code={shard.icon} size={11} />}</SocketShape>
                      </span>;
                    })}</span>}
                    {read.sublimation && <small className="reader-sublimation"> · {read.sublimation.name}</small>}
                    {read.averagePrice && <small title="Precio medio que muestra el juego; el armador lo usa si no tienes uno mejor del mercado"> · {fmt(read.averagePrice)} K</small>}
                  </span>
                  <button type="button" className="button secondary compact" disabled={!ready || busy} onClick={() => equipReadItem(read)}>
                    {equipped[read.slot] === read.itemId || Object.values(equipped).includes(read.itemId) ? 'Poner engarces' : 'Equipar'}
                  </button>
                  <button type="button" className="icon-button" aria-label={`Quitar ${read.name} de la lista`} onClick={() => setReadItems(forgetItemRead(read.itemId))}><X size={14} /></button>
                </li>)}
              </ul>
            </section>}
            <EquipmentForge buildId={activeBuildId} rows={visible} slot={slot} onSlot={filterSlot} search={search} onSearch={setSearch}
              marketOf={marketOf}
              blockedBy={blockedSlotsMap(equipped, equipmentIndex, workspace.catalog)}
              wantedSockets={wornSlot => workspace.enchantments?.[wornSlot]?.sockets.map(socket => socket.color) ?? (isSocketableSlot(wornSlot) ? [4, 4, 4, 4] : [])}
              wantsSublimation={wornSlot => Boolean(workspace.enchantments?.[wornSlot]?.sublimation)}
              wornExtras={(wornSlot, id) => <ElementPicker characteristics={characteristicsById.get(id)} enchantment={workspace.enchantments?.[wornSlot]}
                usual={usualElements(workspace.enchantments)} disabled={!ready || busy}
                onChange={next => update(value => ({ ...value, enchantments: { ...value.enchantments, [wornSlot]: next } }))} />}
              equipped={equipped} level={workspace.level} pins={workspace.pins} ready={ready} busy={busy}
              inventory={workspace.inventory} onPin={toggleForgePin} equipmentTypes={equipmentIndex?.equipment_types}
              originContext={originContext}
              onCraft={itemId => { setCraftHandoff({ title: name(itemId), items: [{ itemId, quantity: 1 }] }); setTab('professions'); }}
              name={name} graphics={graphics} qualityOf={id => qualities.get(id)} characteristicsOf={id => characteristicsById.get(id)} pieceStats={pieceStats}
              view={forgeView} onView={setForgeView}
              characteristicsBadge={`${pointsSummary.spent}/${pointsSummary.total}`}
              characteristicsView={<CharacteristicsPanel level={workspace.level} points={workspace.points ?? {}} ready={ready} busy={busy} onChange={setPoints} />}
              enchantmentsBadge={enchantedSlotsCount ? String(enchantedSlotsCount) : undefined}
              onOpenEnchantments={targetSlot => { setSlot(targetSlot); setForgeView('enchantments'); }}
              enchantmentsView={
                <EnchantmentsPanel
                  slot={slot}
                  onSlot={setSlot}
                  equipped={equipped}
                  enchantments={workspace.enchantments ?? {}}
                  sublimations={equipmentIndex?.sublimations ?? []}
                  job={workspace.job}
                  roles={workspace.roles}
                  ready={ready}
                  busy={busy}
                  name={name}
                  graphics={graphics}
                  itemOf={id => itemsMetaById.get(id)}
                  characteristicsOf={id => characteristicsById.get(id)}
                  onChangeSlot={(targetSlot, nextEnc) => update(value => {
                    const enchantments = { ...value.enchantments };
                    if (!nextEnc) delete enchantments[targetSlot];
                    else enchantments[targetSlot] = nextEnc;
                    return { ...value, enchantments };
                  })}
                />
              }
              sheetFor={sheetForEquipment} slotRows={position => listSetEquipment(workspace.catalog, equipmentIndex, workspace.level, position, '')} preview={(position, id) => previewEquip(workspace, workspace.catalog ?? emptyCatalog, equipmentIndex, position, id)}
              onEquip={equipPiece} onUnequip={position => setEquipped(position)}
              manualPrices={workspace.craftPrices} manualPriceDates={workspace.craftPriceDates} onSetPrice={setManualItemPrice}
              itemTools={item => {
                const id = item.id;
                const position = item.slot;
                const pinned = workspace.pins[position] === id;
                const excluded = workspace.excluded.includes(id);
                return <>
                  <OwnedInput label={`Copias de ${name(id)}`} value={workspace.inventory[id] ?? 0}
                    change={count => update(value => ({ ...value, inventory: { ...value.inventory, [id]: count } }))} />
                  {<>
                    <button type="button" className="icon-button" aria-pressed={pinned} title={pinned ? 'Desfijar' : 'Fijar ranura para el optimizador'}
                      aria-label={`${pinned ? 'Desfijar' : 'Fijar'} ${name(id)}`}
                      disabled={!ready || busy} onClick={() => toggleForgePin(position, id)}>{pinned ? <Lock size={16} /> : <LockOpen size={16} />}</button>
                    <button type="button" className="icon-button" aria-pressed={excluded} title={excluded ? 'Volver a incluir' : 'Excluir del optimizador'}
                      aria-label={`${excluded ? 'Incluir' : 'Excluir'} ${name(id)}`}
                      onClick={() => update(value => ({
                        ...value,
                        excluded: excluded ? value.excluded.filter(entry => entry !== id) : [...value.excluded, id],
                        pins: Object.fromEntries(Object.entries(value.pins).filter(([, entry]) => entry !== id)),
                      }))}><Ban size={16} /></button>
                  </>}
                  {!item.reviewed && item.publicItem && equipmentIndex && (
                    <button type="button" className="button ghost compact" disabled={!ready || busy}
                      title="Confirma que verificaste la pieza en Wakfu y que se puede usar sin condiciones adicionales."
                      aria-label={`Verificar ${item.name} para el optimizador`}
                      onClick={() => void reviewIndexedEquipment(equipmentIndex.version, item.publicItem!)}>
                      Verificar
                    </button>
                  )}
                </>;
              }}
              optimizerView={<SetForgePanel key={activeBuildId} buildId={activeBuildId} elements={workspace.elements}
            onElements={elements => update(value => ({ ...value, elements }))} index={equipmentIndex} level={workspace.level} points={workspace.points ?? {}}
            onPoints={setPoints}
            onOpenCharacteristics={() => setForgeView('characteristics')}
            extraCharacteristics={equippedEnchantmentChars}
            pins={workspace.pins} excluded={workspace.excluded} verified={verifiedIds} equipped={equipped}
            onTogglePin={toggleForgePin} onToggleExclude={toggleForgeExclude}
            name={name} graphics={graphics} enchantments={workspace.enchantments ?? {}}
            onEquipSet={(next, restore?: Record<number, PieceEnchantment>) => updateAsync(value => {
              if (!restore && Object.entries(value.pins).some(([slot, id]) => next[Number(slot)] !== id)) {
                throw new Error('El conjunto no respeta las piezas fijadas actuales. Vuelve a armarlo o desfija esas piezas.');
              }
              const nextEnchantments = restore ?? equipmentEnchantmentsAfterChange(value.equipped ?? {}, next, value.enchantments);
              let nextHistory = value.history;
              if (!restore) {
                const now = Date.now();
                if (!(nextHistory?.length) && Object.keys(value.equipped ?? {}).length > 0) {
                  nextHistory = appendBuildSnapshot(nextHistory, {
                    at: now - 1,
                    label: 'Base antes del Armador',
                    source: 'manual',
                    level: value.level,
                    equipped: value.equipped ?? {},
                    enchantments: value.enchantments,
                    points: value.points,
                  });
                }
                const changed = diffSnapshots(value.equipped ?? {}, next).length;
                if (changed > 0) {
                  nextHistory = appendBuildSnapshot(nextHistory, {
                    at: now,
                    label: `Armador · cambia ${changed} ${changed === 1 ? 'pieza' : 'piezas'}`,
                    source: 'forge',
                    level: value.level,
                    equipped: next,
                    enchantments: nextEnchantments,
                    points: value.points,
                  });
                }
              }
              return { ...value, equipped: next, enchantments: nextEnchantments, history: nextHistory };
            })}
            inventory={workspace.inventory} prices={forgePrices} onSetPrice={setManualItemPrice}
            onSendMissing={sendMissingToProfessions}
            identity={{ job: workspace.job, roles: workspace.roles }} onProposals={setForgedSets}
            onIdentity={setBuildIdentity}
            owner={activeChar ? { name: activeChar.name, bank: `Banco de ${activeChar.account} en ${activeChar.server}` } : undefined}
            onInventory={(ids, where) => {
              update(value => {
                const me = activeCharacter(value);
                const held = where === 'bank' && me ? value.banks?.[bankKey(me.account, me.server)] ?? {} : value.inventory;
                return storeStock(value, Object.fromEntries(ids.map(id => [id, Math.max(held[id] ?? 0, 1)])), where);
              });
              setMessage(where === 'bank' ? `${ids.length} piezas guardadas en el banco.` : `${ids.length} piezas guardadas como tuyas.`);
            }}
            onSaveAsSet={(pieces, title) => void (async () => {
              setSwitchingBuild(true);
              try {
                const id = crypto.randomUUID();
                await updateAsync(current => ({ ...openBuild(current, id, title), equipped: pieces,
                  enchantments: equipmentEnchantmentsAfterChange(current.equipped ?? {}, pieces, current.enchantments),
                  aptitudes: current.aptitudes, points: current.points, level: current.level, job: current.job,
                  roles: current.roles, pins: current.pins, elements: current.elements, deck: current.deck }));
                setMessage(`Conjunto «${title}» creado con la propuesta.`);
              } catch (error) {
                setMessage(errorText(error));
              } finally {
                setSwitchingBuild(false);
              }
            })()} />}
              spellsView={forgeView === 'spells' && <ForgeSpells key={activeBuildId} ready={ready} job={workspace.job} deck={workspace.deck}
                onJob={job => setBuildIdentity(job, [])} onDeck={deck => update(value => ({ ...value, deck: normalizeBuildDeck(deck, value.job) }))}
                sheet={sheetForEquipment(equipped)} level={workspace.level} fights={nativeCombat?.fights} character={activeChar?.name} />}
              communityView={<section className="panel workbench-community" aria-label="Comunidad">
                <h2>Comunidad</h2>
                <CommunityBox level={workspace.level} job={workspace.job} roles={workspace.roles} onIdentity={setBuildIdentity}
                  equipped={equipped} forged={forgedSets} journal={workspace.journal} name={name} graphics={graphics}
                  onEquipSet={next => void updateAsync(value => {
                    if (Object.entries(value.pins).some(([slot, id]) => next[Number(slot)] !== id)) {
                      throw new Error('Lo más usado no respeta tus piezas fijadas. Desfíjalas para equiparlo.');
                    }
                    return { ...value, equipped: next, enchantments: equipmentEnchantmentsAfterChange(value.equipped ?? {}, next, value.enchantments) };
                  }).then(() => setMessage('Equipado lo más usado por la comunidad.')).catch(error => setMessage(errorText(error)))} />
              </section>}
              summaryView={<div className="workbench-summary">
              <div className="workbench-summary-grid">
              <div className="workbench-summary-col">
              <section className="panel workbench-notes" aria-label="Notas">
                <h2>Notas</h2>
                <label className="field compact-field"><span className="sr-only">Notas de la build</span>
                  <textarea rows={4} maxLength={2000} value={workspace.notes ?? ''} disabled={!ready || switchingBuild}
                    placeholder="Rotación, cuándo usar esta build, qué cambiar al subir de nivel…"
                    onChange={event => { const notes = event.target.value; update(value => ({ ...value, notes: notes.trim() ? notes : undefined })); }} /></label>
              </section>
              <section className="panel workbench-share" aria-label="Compartir conjunto y planificar faltantes">
                <h2>Compartir y fabricar</h2>
                <div className="actions">
                  <button type="button" className="button primary compact" disabled={!ready || !Object.keys(equipped).length || switchingBuild} onClick={() => void copySetLink()}>Copiar enlace</button>
                  <button type="button" className="button secondary compact" disabled={!ready || !Object.keys(equipped).length || switchingBuild} onClick={() => void copySetCode()}>Copiar código del set</button>
                  <button type="button" className="button secondary compact" disabled={!ready || !Object.keys(equipped).length || switchingBuild} onClick={() => sendMissingToProfessions(equipped, workspace.title)}>Enviar faltantes a Oficios</button>
                  <button type="button" className="button secondary compact" disabled={!ready || !Object.keys(equipped).length || switchingBuild}
                    onClick={() => void exportBuildImage().catch(error => setMessage(errorText(error)))}>Exportar como imagen</button>
                </div>
                {copiedBuildCode && <label className="field compact-field"><span>Último código o enlace generado</span><input readOnly aria-label="Código para compartir" value={copiedBuildCode} onFocus={event => event.currentTarget.select()} /></label>}
                <form className="actions" onSubmit={pasteSetCode}>
                  <label className="field compact-field"><span>Pegar código o lista de piezas</span><textarea value={buildCode} onChange={event => setBuildCode(event.target.value)} maxLength={6000} rows={3}
                    placeholder={'e1.… o una pieza por línea (por ejemplo, copiada de Zenith):\nCasco del Ogrest\nAnillo de Púas'} title="Un código de Elioscope, o los nombres de las piezas copiados de otra web: se buscan en el catálogo oficial." /></label>
                  <button type="submit" className="button secondary compact" disabled={!ready || recording || switchingBuild || !buildCode.trim()}>Importar como conjunto nuevo</button>
                </form>
              </section>
              {(() => {
                const shopping = buildShoppingList(
                  equipped,
                  workspace.inventory,
                  id => marketOf(id)?.kamas ?? workspace.craftPrices?.[id] ?? null,
                  workspace.enchantments,
                  id => itemsMetaById.get(id),
                );
                return (
                  <section className="panel workbench-share shopping-list-panel" aria-label="Lista de compra de la build">
                    <div className="shopping-head">
                      <div>
                        <h2>Lista de compra</h2>
                        <p className="hint">
                          {shopping.totalEquipped === 0
                            ? 'Equipa piezas en el Constructor para calcular lo que te falta comprar.'
                            : shopping.missing.length === 0
                              ? `Ya tienes las ${shopping.totalEquipped} piezas de esta build.`
                              : `Tienes ${shopping.ownedCount} de ${shopping.totalEquipped} · Faltan ${shopping.missing.length} piezas.`}
                        </p>
                      </div>
                      {shopping.totalEquipped > 0 && (
                        <button
                          type="button"
                          className="button secondary compact"
                          onClick={async () => {
                            const text = formatShoppingListText(workspace.title, shopping, name);
                            try {
                              await navigator.clipboard.writeText(text);
                              setMessage('Lista de compra copiada al portapapeles.');
                            } catch {
                              setMessage('No se pudo copiar la lista automáticamente.');
                            }
                          }}
                        >
                          Copiar lista
                        </button>
                      )}
                    </div>
                    {shopping.missing.length > 0 && (
                      <ul className="shopping-items">
                        {shopping.missing.map(item => (
                          <li key={`${item.slot}-${item.itemId}`}>
                            <EquipmentIcon itemId={item.itemId} slot={item.slot} graphic={graphics.get(item.itemId)} />
                            <div className="shopping-item-info">
                              <strong>{name(item.itemId)}</strong>
                              <small>{slotNames[item.slot]}</small>
                            </div>
                            <span className={`shopping-price${item.kamas === null ? ' muted' : ''}`}>
                              {item.kamas !== null ? currency(item.kamas) : 'Sin precio'}
                            </span>
                            <button
                              type="button"
                              className="chip"
                              title="Marcar que ya tienes esta pieza en tu stock"
                              onClick={() => update(value => ({
                                ...value,
                                inventory: { ...value.inventory, [item.itemId]: (value.inventory[item.itemId] ?? 0) + 1 },
                              }))}
                            >
                              Ya la tengo
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {(shopping.missing.length > 0 || shopping.totalShards > 0) && (
                      <footer className="shopping-foot">
                        <span>
                          Total piezas: <b>{currency(shopping.totalKamas)}</b>
                          {shopping.unpricedCount > 0 && <small> (+ {shopping.unpricedCount} sin precio)</small>}
                        </span>
                        {shopping.totalShards > 0 && (
                          <span>Esquirlas del set: <b>{fmt(shopping.totalShards)}</b></span>
                        )}
                      </footer>
                    )}
                  </section>
                );
              })()}
              </div>
              <div className="workbench-summary-col">
              <section className="panel workbench-share" aria-label="Comparar variantes guardadas">
                <h2>Comparar variantes</h2>
                <label className="field compact-field"><span>Comparar con</span>
                  <select value={variant ? comparisonId : ''} onChange={event => setComparisonId(event.target.value)}>
                    <option value="">Elige un conjunto guardado</option>
                    {Object.entries(workspace.savedBuilds ?? {}).map(([id, plan]) => <option key={id} value={id}>{plan.title} · Nv. {plan.level}</option>)}
                  </select>
                </label>
                {variant && (() => {
                  const curSheet = sheetForEquipment(equipped);
                  const varSheet = sheetForPlan(variantPieces, variant.enchantments, variant.level, variant.points, variant.elements);
                  const curShop = buildShoppingList(equipped, workspace.inventory, id => marketOf(id)?.kamas ?? workspace.craftPrices?.[id] ?? null);
                  const varShop = buildShoppingList(variantPieces, workspace.inventory, id => marketOf(id)?.kamas ?? workspace.craftPrices?.[id] ?? null);
                  const compareRows = compareBuildSheets(curSheet, varSheet, curShop.totalKamas, varShop.totalKamas);
                  return (
                    <div className="workbench-compare-wrap">
                      <table className="build-compare-table" aria-label={`Comparativa rápida entre ${workspace.title} y ${variant.title}`}>
                        <thead>
                          <tr>
                            <th>Estadística</th>
                            <th>{workspace.title}</th>
                            <th>{variant.title}</th>
                            <th>Dif.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {compareRows.map(row => {
                            const good = row.delta !== 0 && (row.lowerIsBetter ? row.delta < 0 : row.delta > 0);
                            const bad = row.delta !== 0 && !good;
                            return (
                              <tr key={row.key}>
                                <td>
                                  <span className="bct-stat">
                                    {row.icon && <WakfuCharacteristicIcon code={row.icon} size={14} />}
                                    {row.label}
                                  </span>
                                </td>
                                <td>{fmt(row.before)}{row.unit ?? ''}</td>
                                <td>{fmt(row.after)}{row.unit ?? ''}</td>
                                <td className={good ? 'bct-up' : bad ? 'bct-down' : 'muted'}>
                                  {row.delta === 0 ? '—' : `${row.delta > 0 ? '+' : ''}${fmt(row.delta)}${row.unit ?? ''}`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <div className="workbench-compare">
                        <div>
                          <p className="hint">Diferencias de ficha respecto a {variant.title}.</p>
                          <CharacterSheetView sheet={curSheet} after={varSheet} />
                        </div>
                        <div>
                          <h3>Cambios de equipo ({changedSlots.length})</h3>
                          {changedSlots.length ? <dl>{changedSlots.map(position => (
                            <div key={position}><dt>{slotNames[position]}</dt><dd>{equipped[position] ? name(equipped[position]) : 'Vacía'} → {variantPieces[position] ? name(variantPieces[position]) : 'Vacía'}</dd></div>
                          ))}</dl> : <p className="hint">Las piezas coinciden por ranura.</p>}
                          {[...Object.values(equipped), ...Object.values(variantPieces)].some(id => !characteristicsById.get(id)) && <p className="sheet-warning">Faltan estadísticas de algunas piezas en el catálogo.</p>}
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </section>
              <BuildHistory
                history={workspace.history ?? []}
                currentEquipped={equipped}
                currentSheet={sheetForEquipment(equipped)}
                sheetOf={(eq, ench, lv, pts) => sheetForPlan(eq, ench, lv, pts, workspace.elements)}
                name={name}
                graphics={graphics}
                busy={!ready || busy || switchingBuild}
                onSaveSnapshot={label => {
                  update(value => ({
                    ...value,
                    history: appendBuildSnapshot(value.history, {
                      at: Date.now(),
                      label,
                      source: 'manual',
                      level: value.level,
                      equipped: value.equipped ?? {},
                      enchantments: value.enchantments,
                      points: value.points,
                    }),
                  }));
                  setMessage(`Foto «${label}» guardada en el historial de esta build.`);
                }}
                onRestoreSnapshot={(snap: BuildSnapshot) => {
                  update(value => ({
                    ...value,
                    equipped: { ...snap.equipped },
                    enchantments: snap.enchantments ? structuredClone(snap.enchantments) : {},
                    ...(snap.points ? { points: { ...snap.points } } : {}),
                  }));
                  setMessage(`Build restaurada a «${snap.label}».`);
                }}
                onDeleteSnapshot={id => update(value => ({ ...value, history: removeBuildSnapshot(value.history, id) }))}
              />
              </div>
              </div>
              <div className="columns builder-columns builder-lower">

            <div className="right-column">
            <div className="stats-grid">
              <Stat wide icon={<Coins size={15} />} label="Gasto confirmado" value={currency(ledger.setSpent)} detail="Compras de este conjunto" />
            </div>

            <SetComparison equipped={equipped} current={currentSetStats} proposal={savedProposal}
              compatible={canCompareProposal} name={name} onRemove={position => setEquipped(position)} />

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
              </div>}
            />
          </>
        )}

        {tab === 'catalog' && (
          <CatalogExplorer
            workspaceLevel={workspace.level}
            activeCatalog={workspace.catalog}
            onPromote={promoteExplorerItem}
            onRemove={removeExplorerItem}
            onExportCatalog={exportCatalog}
            marketOf={marketOf}
            manualPrices={workspace.craftPrices}
            onSetPrice={setManualItemPrice}
          />
        )}

        {tab === 'professions' && (
          <ProfessionsPanel
            craftHandoff={craftHandoff}
            jobLevels={workspace.jobLevels ?? {}}
            inventory={workspace.inventory}
            windowInventory={professionsInventory}
            scope={workspace.inventoryScope ?? 'character'}
            onScope={scope => update(current => ({ ...current, inventoryScope: scope }))}
            hasCharacter={Boolean(activeChar)}
            onSetJobLevel={setJobLevel}
            onSetAllJobLevels={setAllJobLevels}
            onSetInventoryItem={setInventoryItem}
            onMergeInventory={mergeInventoryResources}
            onReplaceInventory={replaceInventory}
            onStatus={setMessage}
            knownPrices={forgePrices}
            craftPrices={workspace.craftPrices}
            craftBonuses={workspace.craftBonuses}
            onSetCraftBonuses={bonuses => update(current => ({ ...current, craftBonuses: bonuses }))}
            onSetPrice={(itemId, kamas) => update(current => {
              const next = { ...current.craftPrices };
              if (kamas > 0) next[itemId] = kamas;
              else delete next[itemId];
              return { ...current, craftPrices: next };
            })}
          />
        )}

        {tab === 'market' && desktop && (
          <MarketPanel
            key={activeBuildId}
            buildTitle={workspace.title}
            catalog={catalog}
            marketItems={marketItems}
            marketServer={activeServer}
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
            onSavePrices={prices => update(current => ({
              ...current,
              craftPrices: { ...current.craftPrices, ...Object.fromEntries(prices.map(price => [price.itemId, price.unit])) },
            }))}
            onCancelShiftedLogImport={() => {
              setPendingLogImport(null);
              setMessage('Importación de avisos cancelada. Ajusta la fecha final del log antes de reintentar.');
            }}
          />
        )}

        {tab === 'combat' && desktop && <FightDungeonGuide fight={fightFoes} journal={workspace.journal} />}
        {tab === 'combat' && desktop && (
          <ComboEditor fights={nativeCombat?.fights ?? []} combos={nativeCombat?.settings.combos ?? []} onSaved={setNativeCombat} onStatus={setMessage} />
        )}
        {tab === 'combat' && desktop && (
          <CombatAnalyzer
            desktop={desktop}
            nativeState={nativeCombat}
            priceBook={combatPriceBook}
            onNativeStateChange={setNativeCombat}
            onStatus={setMessage}
            study={journalStudy}
            onExitStudy={() => setJournalStudy(null)}
            harvestCrafts={harvestCrafts}
            onOpenRecipes={() => setTab('professions')}
          />
        )}

        {tab === 'guide' && (
          <GuidePanel
            characters={workspace.characters ?? []}
            activeCharacterId={workspace.activeCharacterId}
            onChooseCharacter={id => void chooseCharacter(id)}
            equipped={workspace.equipped ?? {}}
            itemName={name}
            origin={originContext}
            foreignBuild={Boolean(workspace.activeCharacterId && workspace.characterId !== workspace.activeCharacterId)}
            onClaimBuild={workspace.activeCharacterId && !workspace.characterId
              ? () => { const owner = workspace.activeCharacterId; update(current => ({ ...current, characterId: owner })); setMessage('Build asignada a tu personaje.'); }
              : undefined}
            itemLevel={id => itemsMetaById.get(id)?.level}
            fightFoes={fightFoes}
            recentDungeon={recentDungeon}
            journal={workspace.journal}
            chapterRequest={guideRequest}
            itemIcon={(id, position) => <span className="item-frame" style={qualityStyle(qualities.get(id))}><EquipmentIcon itemId={id} slot={position} graphic={graphics.get(id)} /></span>}
            title={[workspace.characters?.find(character => character.id === workspace.activeCharacterId)?.name, workspace.title].filter(Boolean).join(' · ')}
            sex={workspace.sex}
            inventory={professionsInventory}
            knownPrices={forgePrices}
            craftPrices={workspace.craftPrices}
            input={{
              level: workspace.level,
              job: workspace.job,
              roles: workspace.roles ?? [],
              equippedLevels: Object.values(workspace.equipped ?? {})
                .map(id => itemsMetaById.get(id)?.level)
                .filter((level): level is number => typeof level === 'number'),
              equippedSlots: Object.keys(workspace.equipped ?? {}).map(Number),
              points: pointsSummary,
              deckSpells: workspace.deck?.spells.length ?? 0,
              jobLevels: workspace.jobLevels ?? {},
              fights: (nativeCombat?.fights.length ?? 0) + workspace.journal.length,
              desktop,
              readerOn: readerOn ?? undefined,
            }}
            onGo={action => {
              setTab(action.tab);
              if (action.tab === 'builder') {
                if (action.view) setForgeView(action.view);
                setBuildOpen(Boolean(action.view));
              }
            }}
          />
        )}

        {tab === 'journal' && desktop && (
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

        {!desktop && (
          <footer className="web-legal-footer">
            <p>
              <strong>Elioscope Web</strong> es un proyecto comunitario independiente sin afiliación con Ankama.
              Usa únicamente los datos JSON públicos oficiales de Wakfu (<em>Wakfu Data Use License</em>). Todo se guarda en tu navegador.
            </p>
            <div className="web-legal-actions">
              <button type="button" className="button ghost compact" onClick={exportWorkspaceBackup}>
                Exportar respaldo
              </button>
              <label className="button ghost compact import">
                <span>Importar respaldo</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={event => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) void importWorkspaceBackup(file);
                  }}
                />
              </label>
            </div>
          </footer>
        )}
      </main>
      </KeepState>
    </div>
    </>
  );
}
