'use client';

import { challengeMoment, formatTurnPace } from './journal-logic';
import {
  Bookmark,
  BookmarkCheck,
  Calculator,
  ChevronDown,
  ChevronRight,
  Cloud,
  Copy,
  Download,
  GitCompareArrows,
  HardDrive,
  Layers,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { loadEngine } from './builder-data';
import { currency, fmt, formatCount } from './builder-logic';
import {
  computeAttackMetrics,
  computeSurvivability,
  elementLabels,
  sampleRichFightLog,
} from './combat-logic';
import {
  aggregateFighterSpells,
  compareFights,
  estimateFightLootValue,
  fightTitle,
  formatFightDuration,
  getTauriBridge,
  type NativeCombatSettings,
  type NativeCombatState,
  READER_LABELS,
  type NativeFight,
  type NativeFighter,
} from './combat-native';
import { BREED_NAMES, LootFallbackIcon, WakfuBreedIcon, WakfuElementIcon, WakfuIcon } from './wakfu-icons';
import { shareRecapImage } from './recap-image';
import { FarmSessionCard, type HarvestCraft } from './farm-session';
import { MobBuddy } from './wakfu-skin';
import { spellTurnMatrix } from './combat-history-logic';
import { buildTurnSeries, interpretFight } from './combat-insights-logic';
import { usePersistedState } from './persisted-state';

const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

type MeterMetric = 'damage' | 'healing' | 'armor' | 'taken';
const ELEMENT_ES: Record<string, string> = { fire: 'Fuego', water: 'Agua', earth: 'Tierra', air: 'Aire' };

type FighterDetailTab = 'spells' | 'turns' | 'grid' | 'effects';

const ELEMENT_COLORS: Record<string, string> = {
  fire: 'var(--el-fire)',
  water: 'var(--el-water)',
  earth: 'var(--el-earth)',
  air: 'var(--el-air)',
  light: 'var(--el-light)',
  stasis: 'var(--el-stasis)',
  neutral: 'var(--el-neutral)',
  chromatic: 'var(--el-chromatic)',
};

function fighterMetricValue(fighter: NativeFighter, metric: MeterMetric): number {
  if (metric === 'damage') return fighter.damage;
  if (metric === 'healing') return fighter.healing;
  if (metric === 'armor') return fighter.armor;
  return fighter.taken;
}

function fightMatchesQuery(fight: NativeFight, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (fightTitle(fight).toLowerCase().includes(q)) return true;
  if (fight.enemies.some(e => e.name.toLowerCase().includes(q))) return true;
  if (fight.foes.some(f => f.toLowerCase().includes(q))) return true;
  if (fight.fighters.some(f => f.name.toLowerCase().includes(q))) return true;
  return false;
}

export function CombatAnalyzer({
  desktop,
  nativeState,
  priceBook,
  onNativeStateChange,
  onStatus,
  study = null,
  onExitStudy,
  harvestCrafts,
  onOpenRecipes,
}: {
  desktop: boolean;
  nativeState: NativeCombatState | null;
  priceBook?: Map<string, number>;
  onNativeStateChange: (next: NativeCombatState) => void;
  onStatus: (message: string) => void;
  /** Fights opened from the Diario: shown instead of the live ones. */
  study?: { label: string; fights: NativeFight[]; focus: string | null } | null;
  onExitStudy?: () => void;
  harvestCrafts?: HarvestCraft[];
  onOpenRecipes?: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string | number | null>(null);
  const [monsterQuery, setMonsterQuery] = usePersistedState('combat.query', '');
  const [metric, setMetric] = usePersistedState<MeterMetric>('combat.metric', 'damage');
  const [sideFilter, setSideFilter] = usePersistedState<'allies' | 'enemies' | 'all'>('combat.side', 'allies');
  const [expandedFighter, setExpandedFighter] = useState<string | null>(null);
  const [fighterTab, setFighterTab] = useState<FighterDetailTab>('spells');
  const [shareStatus, setShareStatus] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  useEffect(() => {
    try { setShowGuide(localStorage.getItem('elio-guide-v1') !== 'closed'); } catch { /* ignore */ }
  }, []);
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);

  const [showHudDrawer, setShowHudDrawer] = useState(false);
  const [showLogLocation, setShowLogLocation] = useState(false);
  const [logLocation, setLogLocation] = useState('');
  const [logLocationStatus, setLogLocationStatus] = useState('');
  const [diagnosticStatus, setDiagnosticStatus] = useState('');
  const [diagnosticText, setDiagnosticText] = useState('');
  const [showCompare, setShowCompare] = useState(false);
  const [compareId, setCompareId] = useState<string | number | null>(null);
  const [showCalculator, setShowCalculator] = useState(!desktop);
  const [showManualDrawer, setShowManualDrawer] = useState(false);
  const [farmBusy, setFarmBusy] = useState(false);
  async function resetFarm() {
    const bridge = getTauriBridge();
    if (!bridge) return;
    setFarmBusy(true);
    try {
      onNativeStateChange(await bridge.core.invoke<NativeCombatState>('combat_reset_farm'));
    } catch {
      // The card keeps the old numbers; nothing else depends on it.
    } finally {
      setFarmBusy(false);
    }
  }
  const [manualText, setManualText] = useState('');
  const [manualFights, setManualFights] = useState<NativeFight[] | null>(null);
  const [copiedObs, setCopiedObs] = useState(false);

  // Damage / EHP calculator state
  const [baseDamage, setBaseDamage] = useState('100');
  const [mastery, setMastery] = useState('200');
  const [finalDamage, setFinalDamage] = useState('20');
  const [position, setPosition] = useState<'front' | 'side' | 'rear'>('rear');
  const [critical, setCritical] = useState(true);
  const [targetRes, setTargetRes] = useState('40');
  const [observed, setObserved] = useState('337.5');
  const [attackOut, setAttackOut] = useState<{ expectedDamage: number | null; estimatedResistance: number | null }>({
    expectedDamage: null,
    estimatedResistance: null,
  });
  const [totalHp, setTotalHp] = useState('4500');
  const [flatRes, setFlatRes] = useState('311');
  const [blockChance, setBlockChance] = useState('30');
  const [expertBlock, setExpertBlock] = useState(false);
  const [ehpOut, setEhpOut] = useState<{
    resistancePercent: number;
    ehp: number | null;
    nextPercent: number | null;
    flatForNextPercent: number | null;
  }>({ resistancePercent: 0, ehp: null, nextPercent: null, flatForNextPercent: null });

  const allFights = manualFights ?? study?.fights ?? nativeState?.fights ?? [];
  // Opening a salida from the Diario selects the fight that was clicked.
  useEffect(() => {
    if (study) setSelectedId(study.focus ?? study.fights[0]?.id ?? null);
  }, [study]);
  const archived = Boolean(manualFights || study);
  const filteredFights = useMemo(
    () => allFights.filter(f => fightMatchesQuery(f, monsterQuery)),
    [allFights, monsterQuery],
  );

  const activeFight: NativeFight | null = useMemo(() => {
    if (allFights.length === 0) return null;
    if (selectedId !== null) {
      const found = allFights.find(f => String(f.id) === String(selectedId));
      if (found) return found;
    }
    return allFights[0];
  }, [allFights, selectedId]);

  const settings = nativeState?.settings ?? null;
  const iconStatus = nativeState?.iconStatus ?? null;
  // Whole-session numbers and the same enemy group in earlier fights.
  const sessionSummary = useMemo(() => {
    const fights = allFights.filter(f => !f.live || f.totalDamage > 0);
    if (fights.length < 2) return null;
    return {
      fights: fights.length,
      wins: fights.filter(f => f.victory).length,
      damage: fights.reduce((s, f) => s + f.totalDamage, 0),
      minutes: Math.round(fights.reduce((s, f) => s + (f.durationSec || 0), 0) / 60),
      xp: fights.reduce((s, f) => s + (f.totalXp ?? 0), 0),
      kamas: fights.reduce((s, f) => s + (f.kamas || 0), 0),
    };
  }, [allFights]);
  const groupComparison = useMemo(() => {
    if (!activeFight) return null;
    const key = (f: NativeFight) => [...new Set(f.enemies.map(e => e.name))].sort().join('|');
    const mine = key(activeFight);
    if (!mine) return null;
    const others = allFights.filter(f => f.id !== activeFight.id && !f.live && f.totalDamage > 0 && key(f) === mine);
    if (others.length === 0) return null;
    const totals = others.map(f => f.totalDamage);
    return {
      count: others.length,
      best: Math.max(...totals),
      avg: Math.round(totals.reduce((a, b) => a + b, 0) / totals.length),
    };
  }, [activeFight, allFights]);

  // Allies seen in any fight, for the portrait (male / female) picker.
  const knownCharacters = useMemo(() => {
    const byName = new Map<string, { name: string; breedId: number; portrait: string | null; female: boolean }>();
    for (const fight of nativeState?.fights ?? []) {
      for (const f of fight.fighters) {
        if (!f.isAlly || !f.breedId || byName.has(f.name)) continue;
        byName.set(f.name, { name: f.name, breedId: f.breedId, portrait: f.portrait ?? null, female: !!f.female });
      }
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [nativeState]);
  const enemyCards = nativeState?.enemyCard?.cards ?? {};
  const enemyCardsFightId = nativeState?.enemyCard?.fightId ?? null;

  // Poll icon pack download progress while downloading
  useEffect(() => {
    if (!desktop || !iconStatus?.downloading) return;
    const bridge = getTauriBridge();
    if (!bridge) return;
    const timer = window.setInterval(async () => {
      try {
        const next = await bridge.core.invoke<NativeCombatState>('combat_get_state');
        onNativeStateChange(next);
      } catch {
        /* ignore transient polling error */
      }
    }, 900);
    return () => window.clearInterval(timer);
  }, [desktop, iconStatus?.downloading, onNativeStateChange]);

  // Damage & EHP calculator (only runs while drawer is open)
  useEffect(() => {
    if (!showCalculator) return;
    let active = true;
    loadEngine()
      .then(engine => {
        if (!active) return;
        setAttackOut(
          computeAttackMetrics(engine, {
            baseDamage: Number(baseDamage),
            mastery: Number(mastery),
            finalDamagePercent: Number(finalDamage),
            position,
            critical,
            targetResistancePercent: Number(targetRes),
            observedDamage: Number(observed),
          }),
        );
        setEhpOut(
          computeSurvivability(engine, {
            totalHp: Number(totalHp),
            flatResistance: Number(flatRes),
            blockChance: Number(blockChance),
            expertBlock,
          }),
        );
      })
      .catch(() => { /* fallback silently */ });
    return () => { active = false; };
  }, [
    showCalculator,
    baseDamage,
    mastery,
    finalDamage,
    position,
    critical,
    targetRes,
    observed,
    totalHp,
    flatRes,
    blockChance,
    expertBlock,
  ]);

  async function updateSettings(patch: Partial<NativeCombatSettings>) {
    const bridge = getTauriBridge();
    if (!bridge || !settings) return;
    try {
      const next = await bridge.core.invoke<NativeCombatState>('combat_update_settings', {
        next: { ...settings, ...patch },
      });
      onNativeStateChange(next);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function setCharacterSex(name: string, female: boolean) {
    const bridge = getTauriBridge();
    if (!bridge) return;
    try {
      onNativeStateChange(await bridge.core.invoke<NativeCombatState>('combat_set_character_sex', { name, female }));
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function resetHudSize() {
    const bridge = getTauriBridge();
    if (!bridge) return;
    try {
      onNativeStateChange(await bridge.core.invoke<NativeCombatState>('combat_reset_hud_size'));
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function saveLogLocation(location: string | null) {
    const bridge = getTauriBridge();
    if (!bridge) return;
    setLogLocationStatus('');
    try {
      const next = await bridge.core.invoke<NativeCombatState>('combat_set_log_location', { location });
      onNativeStateChange(next);
      setShowLogLocation(true);
      setLogLocation(next.settings.logDirectory ?? '');
      setLogLocationStatus(next.reader?.message ?? (next.logAvailable ? 'Registro detectado. El contador seguirá los eventos nuevos.' : 'Búsqueda automática en espera de Wakfu.'));
    } catch (error) {
      setLogLocationStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function copyDiagnostics() {
    const bridge = getTauriBridge();
    if (!bridge) return;
    setDiagnosticStatus('');
    setDiagnosticText('');
    try {
      const report = await bridge.core.invoke<Record<string, unknown>>('combat_get_diagnostics');
      const text = JSON.stringify(report, null, 2);
      try {
        await navigator.clipboard.writeText(text);
        setDiagnosticStatus('Diagnóstico copiado.');
      } catch {
        setDiagnosticText(text);
        setDiagnosticStatus('Selecciona y copia el diagnóstico.');
      }
    } catch {
      setDiagnosticStatus('No se pudo generar el diagnóstico.');
    }
  }

  async function openCompactHud() {
    const bridge = getTauriBridge();
    if (!bridge || !settings) return;
    try {
      const next = await bridge.core.invoke<NativeCombatState>('combat_update_settings', {
        next: {
          ...settings, hudEnabled: true, hudPreset: 'simple', counterMode: 'fight',
          hudScale: 0.78, showCombo: false, showMeter: false, showHeals: false, showArmor: false,
        },
      });
      onNativeStateChange(next);
      await bridge.core.invoke('hide_to_tray');
    } catch (error) {
      onStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function applyPreset(preset: 'simple' | 'comfortable' | 'complete') {
    const bridge = getTauriBridge();
    if (!bridge) return;
    try {
      const next = await bridge.core.invoke<NativeCombatState>('combat_apply_hud_preset', { preset });
      onNativeStateChange(next);
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function togglePaused() {
    const bridge = getTauriBridge();
    if (!bridge || !nativeState) return;
    const next = await bridge.core.invoke<NativeCombatState>('combat_set_paused', {
      paused: !nativeState.paused,
    });
    onNativeStateChange(next);
    onStatus(next.paused ? 'Lectura de combate pausada.' : 'Lectura en vivo reanudada.');
  }

  async function resetSession() {
    const bridge = getTauriBridge();
    if (!bridge) {
      setManualFights(null);
      return;
    }
    const next = await bridge.core.invoke<NativeCombatState>('combat_reset_session');
    setManualFights(null);
    setSelectedId(null);
    onNativeStateChange(next);
    onStatus('Sesión reiniciada. Los combates guardados siguen intactos.');
  }

  async function saveFight(fight: NativeFight) {
    const bridge = getTauriBridge();
    if (!bridge || typeof fight.id !== 'number') return;
    try {
      const next = await bridge.core.invoke<NativeCombatState>('combat_save_fight', {
        fightId: fight.id,
      });
      onNativeStateChange(next);
      onStatus('Combate guardado en el disco.');
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function deleteFight(fight: NativeFight) {
    const key = String(fight.id);
    if (armedDeleteId !== key) {
      setArmedDeleteId(key);
      return;
    }
    setArmedDeleteId(null);
    const bridge = getTauriBridge();
    if (!bridge) return;
    const next = await bridge.core.invoke<NativeCombatState>('combat_delete_fight', { id: key });
    if (String(selectedId) === key) setSelectedId(null);
    onNativeStateChange(next);
  }

  async function downloadIconPack() {
    const bridge = getTauriBridge();
    if (!bridge) return;
    try {
      await bridge.core.invoke('combat_download_icon_pack');
      await updateSettings({ iconMode: 'local' });
      onStatus('Descargando pack local de iconos desde el CDN oficial de Ankama…');
    } catch (err) {
      onStatus(err instanceof Error ? err.message : String(err));
    }
  }

  async function copyObsUrl() {
    if (!nativeState?.obsUrl) return;
    try {
      await navigator.clipboard.writeText(nativeState.obsUrl);
      setCopiedObs(true);
      onStatus('URL de OBS copiada al portapapeles.');
      window.setTimeout(() => setCopiedObs(false), 1800);
    } catch {
      onStatus(`URL de OBS: ${nativeState.obsUrl}`);
    }
  }

  async function parseManualLog(text: string) {
    const bridge = getTauriBridge();
    if (bridge) {
      try {
        const res = await bridge.core.invoke<{ fights: NativeFight[] }>('combat_parse_manual_log', { text });
        setManualFights(res.fights);
        setSelectedId(res.fights[0]?.id ?? null);
        setShowManualDrawer(false);
        onStatus(`Log manual analizado (${res.fights.length} combate(s)).`);
      } catch (err) {
        onStatus(err instanceof Error ? err.message : String(err));
      }
      return;
    }
    onStatus('La vista completa de combate funciona en Elioscope Desktop junto a Wakfu.');
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const text = await file.text();
    setManualText(text.slice(0, 120_000));
    await parseManualLog(text);
  }

  const visibleFighters = useMemo(() => {
    if (!activeFight) return [];
    const list =
      sideFilter === 'allies'
        ? activeFight.fighters.filter(f => f.isAlly)
        : sideFilter === 'enemies'
          ? activeFight.fighters.filter(f => !f.isAlly)
          : activeFight.fighters;
    const filtered = list.length > 0 || sideFilter === 'enemies' ? list : activeFight.fighters;
    return [...filtered].sort((a, b) => fighterMetricValue(b, metric) - fighterMetricValue(a, metric));
  }, [activeFight, metric, sideFilter]);

  const metricTotal = visibleFighters.reduce((sum, f) => sum + fighterMetricValue(f, metric), 0);
  const metricMax = Math.max(1, ...visibleFighters.map(f => fighterMetricValue(f, metric)));
  const totalElementDmg = activeFight ? activeFight.elements.reduce((s, e) => s + e.amount, 0) : 0;

  const lootValuation = useMemo(() => {
    if (!activeFight || !priceBook || activeFight.loot.length === 0) return null;
    return estimateFightLootValue(activeFight, priceBook);
  }, [activeFight, priceBook]);

  const turnSeries = useMemo(
    () => (activeFight ? buildTurnSeries(activeFight, sideFilter) : null),
    [activeFight, sideFilter],
  );
  const fightInsights = useMemo(
    () =>
      activeFight
        ? interpretFight(
            activeFight,
            String(enemyCardsFightId) === String(activeFight.id) ? enemyCards : null,
          )
        : [],
    [activeFight, enemyCards, enemyCardsFightId],
  );

  const otherFights = useMemo(
    () => (activeFight ? allFights.filter(f => String(f.id) !== String(activeFight.id)) : []),
    [allFights, activeFight],
  );
  const compareTarget = useMemo(() => {
    if (!showCompare || otherFights.length === 0) return null;
    if (compareId !== null) {
      const found = otherFights.find(f => String(f.id) === String(compareId));
      if (found) return found;
    }
    return otherFights[0];
  }, [showCompare, otherFights, compareId]);
  const comparison = useMemo(
    () => (activeFight && compareTarget ? compareFights(activeFight, compareTarget) : null),
    [activeFight, compareTarget],
  );

  return (
    <div className={`rc-shell ${!desktop && allFights.length === 0 ? 'web-only' : ''}`}>
      {/* Left Sidebar: Session & Saved Fights (hidden in web-only calculator mode) */}
      {(desktop || allFights.length > 0) && (
      <aside className="rc-side">
        <div className="rc-side-top">
          <div
            className="rc-status"
            data-live={nativeState?.reader?.status === 'receiving'}
            data-state={nativeState?.reader?.status}
            title={nativeState?.reader?.message}
            role="status"
          >
            <span className="rc-status-dot" />
            <span>
              {!desktop
                ? 'Modo web'
                : nativeState?.reader
                  ? READER_LABELS[nativeState.reader.status]
                  : nativeState?.paused
                    ? 'Pausado'
                    : 'Buscando Wakfu'}
            </span>
          </div>
          <div className="rc-side-icons">
            {desktop && (
              <button
                type="button"
                className="rc-icon-btn"
                title={nativeState?.paused ? 'Reanudar lectura' : 'Pausar lectura'}
                onClick={togglePaused}
              >
                {nativeState?.paused ? <Play size={13} /> : <Pause size={13} />}
              </button>
            )}
            <button type="button" className="rc-icon-btn" title="Nueva sesión" onClick={resetSession}>
              <RotateCcw size={13} />
            </button>
            {desktop && <button
              type="button"
              className={`rc-icon-btn ${showManualDrawer ? 'on' : ''}`}
              title="Pegar log manual"
              onClick={() => setShowManualDrawer(v => !v)}
            >
              <Terminal size={13} />
            </button>}
          </div>
        </div>

        <label className="rc-search">
          <Search size={13} />
          <input
            type="search"
            value={monsterQuery}
            onChange={e => setMonsterQuery(e.target.value)}
            placeholder="Buscar monstruo o aliado…"
          />
        </label>

        {manualFights && (
          <div className="rc-manual-banner">
            <span>Vista manual</span>
            <button type="button" onClick={() => setManualFights(null)}>
              Volver a en vivo
            </button>
          </div>
        )}
        {!manualFights && study && (
          <div className="rc-manual-banner">
            <span>Diario · {study.label}</span>
            <button type="button" onClick={() => onExitStudy?.()}>
              Volver a en vivo
            </button>
          </div>
        )}

        <div className="rc-side-label">
          <span>Combates ({filteredFights.length})</span>
        </div>

        <ul className="rc-fights">
          {filteredFights.length === 0 ? (
            <li className="rc-side-empty">
              {allFights.length === 0
                ? desktop ? 'Entra en combate en Wakfu para verlo aquí automáticamente.' : 'Los combates se leen en Elioscope para Windows.'
                : 'Sin combates que coincidan.'}
            </li>
          ) : (
            filteredFights.map(fight => {
              const idKey = String(fight.id);
              const selected = activeFight && String(activeFight.id) === idKey;
              const armed = armedDeleteId === idKey;
              return (
                <li key={idKey} className="rc-fight-item">
                  <button
                    type="button"
                    className={`rc-fight-btn ${selected ? 'active' : ''}`}
                    onClick={() => {
                      setSelectedId(fight.id);
                      setExpandedFighter(null);
                      setArmedDeleteId(null);
                    }}
                  >
                    <div className="rc-fight-top">
                      <span className="rc-fight-foe">{fightTitle(fight)}</span>
                      {fight.live ? (
                        <span className="rc-live-badge">LIVE</span>
                      ) : fight.saved ? (
                        <BookmarkCheck size={12} className="rc-saved-ico" />
                      ) : null}
                    </div>
                    <div className="rc-fight-meta">
                      <span>{formatFightDuration(fight.durationSec)}</span>
                      <span>·</span>
                      <span className="rc-num">{fmt(fight.totalDamage)}</span>
                      {fight.waves > 1 && <span>· Ol.{fight.waves}</span>}
                    </div>
                  </button>
                  {!fight.live && desktop && !archived && (
                    <button
                      type="button"
                      className={`rc-del-btn ${armed ? 'armed' : ''}`}
                      title={armed ? 'Pulsa otra vez para borrar' : 'Borrar combate'}
                      onClick={() => deleteFight(fight)}
                    >
                      <Trash2 size={12} />
                      {armed && <span>Borrar</span>}
                    </button>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </aside>
      )}

      {/* Right Main Canvas: Minimalist Desktop Recap */}
      <div className="rc-main">
        {/* Top Action Toolbar */}
        <header className="rc-head">
          <div className="rc-head-title">
            {activeFight ? (
              <>
                <div className="rc-title-line">
                  <h1>{fightTitle(activeFight)}</h1>
                  {activeFight.isBreach && <span className="rc-breach-pill">Brecha</span>}
                  {activeFight.live && <span className="rc-live-pill">En curso</span>}
                  {activeFight.victory && !activeFight.live && <span className="rc-win-pill">Victoria</span>}
                </div>
                <div className="rc-subtitle">
                  <span>{formatFightDuration(activeFight.durationSec)}</span>
                  {activeFight.waves > 1 && <span>· {activeFight.waves} oleadas</span>}
                  {(activeFight.kills ?? 0) > 0 && <span>· {activeFight.kills} bajas</span>}
                  {activeFight.enemies.length > 0 && (
                    <span>
                      · {activeFight.enemies.map(e => (e.count > 1 ? `${e.count}× ${e.name}` : e.name)).join(', ')}
                    </span>
                  )}
                  {activeFight.challenges.map(c => (
                    <span key={c.name} className={`rc-challenge ${c.passed ? 'ok' : 'fail'}`} title={challengeMoment(c) ?? undefined}>
                      Reto {c.name} {c.passed ? '✓' : '✗'}{!c.passed && c.turnOf ? ` · turno de ${c.turnOf}` : ''}
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <>
                <h1>{desktop ? 'Combate en vivo' : 'Calculadora de combate'}</h1>
                <div className="rc-subtitle">
                  {desktop ? 'El contador empieza con los eventos nuevos del registro.' : 'Calcula daño esperado, resistencia estimada del objetivo y vida efectiva (EHP).'}
                </div>
              </>
            )}
          </div>

          <div className="rc-actions">
            {desktop && settings && (
              <>
                <button
                  type="button"
                  className={`rc-btn ${settings.hudEnabled ? 'primary' : ''}`}
                  onClick={() => updateSettings({ hudEnabled: !settings.hudEnabled })}
                  title="Ventana transparente encima de Wakfu"
                >
                  <Layers size={13} />
                  {settings.hudEnabled ? 'HUD activo' : 'Activar HUD'}
                </button>
                <button
                  type="button"
                  className={`rc-btn ${showHudDrawer ? 'on' : ''}`}
                  onClick={() => setShowHudDrawer(v => !v)}
                  title="Ajustes del HUD, OBS, registro e iconos"
                >
                  <SlidersHorizontal size={13} />
                  Ajustes
                </button>
              </>
            )}
            {activeFight && !activeFight.live && typeof activeFight.id === 'number' && desktop && !archived && (
              <button
                type="button"
                className={`rc-btn ${activeFight.saved ? 'saved' : ''}`}
                disabled={Boolean(activeFight.saved)}
                onClick={() => saveFight(activeFight)}
              >
                {activeFight.saved ? <BookmarkCheck size={13} /> : <Bookmark size={13} />}
                {activeFight.saved ? 'Guardado' : 'Guardar'}
              </button>
            )}
            {activeFight && (
              <button
                type="button"
                className="rc-btn"
                title="Copia una imagen del recap para pegarla en Discord (se crea en tu PC, no se sube a ningún sitio)"
                onClick={() => {
                  void shareRecapImage(activeFight)
                    .then(result => setShareStatus(result === 'copied' ? 'Imagen copiada: pégala en Discord.' : 'Imagen descargada.'))
                    .catch(err => setShareStatus(err instanceof Error ? err.message : String(err)));
                }}
              >
                <Download size={13} />
                Imagen
              </button>
            )}
            {otherFights.length > 0 && (
              <button
                type="button"
                className={`rc-btn ${showCompare ? 'on' : ''}`}
                onClick={() => setShowCompare(v => !v)}
                title="Comparar este combate lado a lado con otro"
              >
                <GitCompareArrows size={13} />
                Comparar
              </button>
            )}
            <button
              type="button"
              className={`rc-btn ${showCalculator ? 'on' : ''}`}
              onClick={() => setShowCalculator(v => !v)}
              title="Calculadora de Daño / EHP"
            >
              <Calculator size={13} />
              Calc.
            </button>
          </div>
        </header>

        {/* Farming is what happens between fights: during one it only pushes the fight down. */}
        {desktop && nativeState?.session && nativeState.session.lastClock !== null && !nativeState.fights.some(fight => fight.live) && (
          <FarmSessionCard session={nativeState.session} busy={farmBusy} onReset={() => void resetFarm()}
            crafts={harvestCrafts} onOpenRecipes={onOpenRecipes}
            hud={Boolean(settings?.farmHud)} onHud={settings ? on => void updateSettings(on ? { farmHud: true, hudEnabled: true } : { farmHud: false }) : undefined} />
        )}
        {desktop && nativeState && (
          showLogLocation
          || nativeState.reader?.status === 'searching'
          || nativeState.reader?.status === 'error'
          || (nativeState.reader?.warnings.length ?? 0) > 0
        ) && (
          <section className="rc-drawer single" aria-label="Ubicación del registro de Wakfu">
            <form className="ledger-actions" onSubmit={event => { event.preventDefault(); if (logLocation.trim()) void saveLogLocation(logLocation); }}>
              <label className="field">
                <span>Carpeta de Wakfu o ruta a wakfu_chat.log</span>
                <input value={logLocation} onChange={event => setLogLocation(event.target.value)} placeholder="Pega la ruta desde el Explorador" />
              </label>
              <button className="rc-btn primary" type="submit" disabled={!logLocation.trim()}>Usar esta ubicación</button>
              <button className="rc-btn" type="button" onClick={() => void saveLogLocation(null)}>Volver a detección automática</button>
            </form>
            <p className="rc-subtitle" data-state={nativeState.reader?.status}>
              {nativeState.reader?.message ?? 'Abre Wakfu. Si el registro no aparece, pega la ruta a la carpeta de registros del juego.'}
            </p>
            {nativeState.reader?.warnings.map(warning => (
              <p key={warning} className="rc-subtitle rc-reader-warning" role="alert">{warning}</p>
            ))}
            {nativeState.logPath && (
              <p className="rc-subtitle">Carpeta: {nativeState.logPath}</p>
            )}
            <p role="status">{logLocationStatus}</p>
            <button className="rc-btn" type="button" onClick={() => void copyDiagnostics()}>
              <Copy size={14} /> Copiar diagnóstico
            </button>
            <p role="status">{diagnosticStatus}</p>
            {diagnosticText && <textarea aria-label="Diagnóstico de combate" value={diagnosticText} readOnly rows={8} />}
          </section>
        )}

        {/* First-use guide: what each part of the HUD means */}
        {desktop && showGuide && (
          <section className="rc-drawer single rc-guide" aria-label="Cómo leer el HUD">
            <div className="rc-drawer-cap">Cómo leer el HUD</div>
            <ul>
              <li><b>Número grande</b>: daño de tu turno (o del combate, con el botón Turno/Combate). Debajo, <b>Dir</b> es lo que pegan tus hechizos, <b>Ind</b> lo que pega después (sangrados, venenos, glifos, balizas, pasivas) y <b>Ant.</b> el total del turno anterior.</li>
              <li><b>Tarjeta del enemigo</b>: en combate, haz <b>clic derecho</b> sobre un enemigo en Wakfu y Elioscope la lee sola. Muestra PdV, PA/PM, resistencias y a qué elemento es más débil, con tus hechizos de ese elemento.</li>
              <li><b>Chapas con icono</b>: estados activos con su nivel (Afiladura 140…). Pasa el ratón para ver el nombre. Si uno tuyo termina, sale tachado unos segundos.</li>
              <li><b>Fila de iconos</b>: últimos hechizos lanzados; pasa el ratón para ver su descripción.</li>
              <li><b>Lista</b>: daño de cada aliado o enemigo (botón Aliados/Enemigos/Todos).</li>
              <li>Botones pequeños: ◧ vista, ▣ leer tarjeta, ☰ abrir el Recap. Arrastra desde ⋮⋮ para moverlo y desde la esquina para cambiar el tamaño.</li>
            </ul>
            <p className="rc-note">Elioscope solo lee los registros de Wakfu y, para la tarjeta, una captura de la ventana. No toca el juego.</p>
            <button type="button" className="rc-btn" onClick={() => { setShowGuide(false); try { localStorage.setItem('elio-guide-v1', 'closed'); } catch { /* ignore */ } }}>
              Entendido
            </button>
          </section>
        )}

        {/* Collapsible HUD / OBS / Icon Mode Settings Drawer */}
        {showHudDrawer && settings && (
          <section className="rc-drawer">
            <div className="rc-drawer-col">
              <div className="rc-drawer-cap">HUD transparente sobre Wakfu</div>
              <div className="rc-actions">
                <button type="button" className="rc-btn primary" onClick={openCompactHud}>
                  <Layers size={13} /> HUD compacto · 1 pantalla
                </button>
                <button
                  type="button"
                  className={`rc-btn ${showLogLocation ? 'on' : ''}`}
                  aria-expanded={showLogLocation}
                  onClick={() => { setLogLocation(settings.logDirectory ?? ''); setShowLogLocation(value => !value); }}
                >
                  Ubicación del registro
                </button>
              </div>
              <small className="hint">El contador lee archivos locales de Wakfu. La tarjeta del enemigo y la insignia de mazmorra usan capturas de su ventana.</small>
              <div className="rc-seg-row">
                {(['simple', 'comfortable', 'complete'] as const).map(p => (
                  <button
                    key={p}
                    type="button"
                    className={`rc-seg ${settings.hudPreset === p ? 'on' : ''}`}
                    onClick={() => applyPreset(p)}
                  >
                    {p === 'simple' ? 'Simple' : p === 'comfortable' ? 'Cómoda' : 'Completa'}
                  </button>
                ))}
              </div>
              <div className="rc-toggles">
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.onlyOverWakfu}
                    onChange={e => updateSettings({ onlyOverWakfu: e.target.checked })}
                  />
                  <span>Mostrar solo encima de Wakfu</span>
                </label>
                <div className="rc-toggle">
                  <label className="rc-toggle">
                    <input
                      type="checkbox"
                      checked={settings.autoHideOutOfCombat ?? true}
                      onChange={e => updateSettings({ autoHideOutOfCombat: e.target.checked })}
                    />
                    <span>Ocultar sin combate</span>
                  </label>
                  <select
                    aria-label="Segundos antes de ocultar HUD"
                    className="rc-mini-select"
                    disabled={!(settings.autoHideOutOfCombat ?? true)}
                    value={settings.autoHideSeconds ?? 10}
                    onChange={e => updateSettings({ autoHideSeconds: Number(e.target.value) })}
                  >
                    <option value={5}>5 s</option>
                    <option value={10}>10 s</option>
                    <option value={15}>15 s</option>
                    <option value={20}>20 s</option>
                    <option value={30}>30 s</option>
                  </select>
                </div>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.showCombo}
                    onChange={e => updateSettings({ showCombo: e.target.checked })}
                  />
                  <span>Barra de hechizos (combo)</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.showMeter}
                    onChange={e => updateSettings({ showMeter: e.target.checked })}
                  />
                  <span>Ranking de luchadores</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.showHeals}
                    onChange={e => updateSettings({ showHeals: e.target.checked })}
                  />
                  <span>Mostrar curas en el HUD</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.showArmor}
                    onChange={e => updateSettings({ showArmor: e.target.checked })}
                  />
                  <span>Mostrar armadura en el HUD</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.showStates !== false}
                    onChange={e => updateSettings({ showStates: e.target.checked })}
                  />
                  <span>Mostrar estados y pasivas en el HUD</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.hudAnimations !== false}
                    onChange={e => updateSettings({ hudAnimations: e.target.checked })}
                  />
                  <span>Animaciones en el HUD de combate (números, críticos y hechizos)</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.autoEnemyCard !== false}
                    onChange={e => updateSettings({ autoEnemyCard: e.target.checked })}
                  />
                  <span>Leer la tarjeta del enemigo con clic derecho (en combate)</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.autoDungeonBadge !== false}
                    onChange={e => updateSettings({ autoDungeonBadge: e.target.checked })}
                  />
                  <span>Leer la insignia de mazmorra y estasis al empezar o terminar combates</span>
                </label>
                <label className="rc-toggle">
                  <input
                    type="checkbox"
                    checked={settings.hudInCaptures === true}
                    onChange={e => updateSettings({ hudInCaptures: e.target.checked })}
                  />
                  <span>Mostrar el HUD en transmisiones y capturas (Discord, OBS)</span>
                </label>
                <label className="rc-toggle">
                  <span>Diseño del HUD</span>
                  <select
                    aria-label="Diseño del HUD"
                    className="rc-mini-select"
                    value={settings.hudLayout === 'classic' ? 'classic' : 'compact'}
                    onChange={e => updateSettings({ hudLayout: e.target.value })}
                  >
                    <option value="compact">Compacto</option>
                    <option value="classic">Clásico (como antes)</option>
                  </select>
                </label>
                <label className="rc-toggle">
                  <span>Lista del HUD</span>
                  <select
                    aria-label="Luchadores en la lista del HUD"
                    className="rc-mini-select"
                    value={settings.hudSide ?? (settings.onlyAllies ? 'allies' : 'all')}
                    onChange={e => updateSettings({ hudSide: e.target.value })}
                  >
                    <option value="allies">Aliados</option>
                    <option value="enemies">Enemigos</option>
                    <option value="all">Todos</option>
                  </select>
                </label>
              </div>
              <div className="rc-sliders">
                <label>
                  <span>Opacidad ({Math.round(settings.hudOpacity * 100)}%)</span>
                  <input
                    type="range"
                    min="0.4"
                    max="1"
                    step="0.05"
                    value={settings.hudOpacity}
                    onChange={e => updateSettings({ hudOpacity: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>Escala ({Math.round(settings.hudScale * 100)}%)</span>
                  <input
                    type="range"
                    min="0.8"
                    max="1.3"
                    step="0.05"
                    value={settings.hudScale}
                    onChange={e => updateSettings({ hudScale: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>Tamaño de letra ({Math.round((settings.hudFontScale ?? 1) * 100)}%)</span>
                  <input
                    type="range"
                    min="0.8"
                    max="1.8"
                    step="0.05"
                    value={settings.hudFontScale ?? 1}
                    onChange={e => updateSettings({ hudFontScale: Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span>Tamaño de iconos ({Math.round((settings.hudIconScale ?? 1) * 100)}%)</span>
                  <input
                    type="range"
                    min="0.8"
                    max="2"
                    step="0.05"
                    value={settings.hudIconScale ?? 1}
                    onChange={e => updateSettings({ hudIconScale: Number(e.target.value) })}
                  />
                </label>
              </div>
              <p className="rc-subtitle">
                {settings.hudWidth && settings.hudHeight
                  ? `Tamaño del HUD: ${settings.hudWidth} × ${settings.hudHeight} px. Al ensancharlo caben más hechizos y luchadores.`
                  : 'Para cambiar el tamaño del HUD, arrastra su esquina inferior derecha. Con doble clic en esa esquina vuelve al tamaño automático.'}
              </p>
              {settings.hudWidth && settings.hudHeight && (
                <button className="rc-btn" type="button" onClick={() => void resetHudSize()}>
                  Tamaño automático
                </button>
              )}
            </div>

            <div className="rc-drawer-col">
              <div className="rc-drawer-cap">
                <Radio size={12} /> Overlay para OBS (Streaming)
              </div>
              <label className="rc-toggle">
                <input
                  type="checkbox"
                  checked={settings.obsEnabled}
                  onChange={e => updateSettings({ obsEnabled: e.target.checked })}
                />
                <span>Activar fuente de navegador OBS</span>
              </label>
              {nativeState?.obsUrl && (
                <div className="rc-obs-box">
                  <code>{nativeState.obsUrl}</code>
                  <button type="button" className="rc-btn" onClick={copyObsUrl}>
                    <Copy size={12} />
                    {copiedObs ? 'Copiada' : 'Copiar'}
                  </button>
                </div>
              )}
              <p className="rc-note">
                Añádela en OBS como <strong>Fuente de navegador</strong> (340×380, fondo transparente). Clientes conectados:{' '}
                <strong>{nativeState?.obsClients ?? 0}</strong>.
              </p>

              <div className="rc-drawer-cap" style={{ marginTop: 12 }}>
                Iconos (Nube vs Pack Local)
              </div>
              <div className="rc-seg-row">
                <button
                  type="button"
                  className={`rc-seg ${settings.iconMode === 'cloud' ? 'on' : ''}`}
                  onClick={() => updateSettings({ iconMode: 'cloud' })}
                >
                  <Cloud size={12} /> Nube (ligero)
                </button>
                <button
                  type="button"
                  className={`rc-seg ${settings.iconMode === 'local' ? 'on' : ''}`}
                  onClick={() => updateSettings({ iconMode: 'local' })}
                >
                  <HardDrive size={12} /> Pack local
                </button>
              </div>
              {iconStatus && (
                <div className="rc-pack-row">
                  <span className="rc-note">
                    {iconStatus.downloading
                      ? `Descargando: ${iconStatus.downloadedNow} / ${iconStatus.downloadTotal}…`
                      : `En caché local: ${iconStatus.cachedSpells} / ${iconStatus.totalSpells} hechizos` +
                        ((iconStatus.unavailableSpells ?? 0) > 0
                          ? ` · ${iconStatus.unavailableSpells} sin imagen en Ankama`
                          : '')}
                  </span>
                  {(() => {
                    const complete = !iconStatus.downloading && iconStatus.cachedSpells >= iconStatus.totalSpells;
                    return (
                      <button
                        type="button"
                        className="rc-btn"
                        disabled={iconStatus.downloading || complete}
                        onClick={downloadIconPack}
                      >
                        <Download size={12} />
                        {iconStatus.downloading ? 'Bajando…' : complete ? 'Pack completo' : 'Descargar faltantes'}
                      </button>
                    );
                  })()}
                </div>
              )}
            </div>
            {knownCharacters.length > 0 && (
              <div className="rc-drawer-col">
                <div className="rc-drawer-cap">Tus personajes · retrato</div>
                <p className="rc-note">El registro de Wakfu no dice si el personaje es hombre o mujer. Elígelo una vez y el retrato se ajusta en el HUD y en el Recap.</p>
                <ul className="rc-char-list">
                  {knownCharacters.map(ch => (
                    <li key={ch.name}>
                      {ch.portrait ? (
                        <img className="rc-portrait" src={ch.portrait} alt="" width={26} height={26} onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
                      ) : (
                        <WakfuBreedIcon breedId={ch.breedId} size={26} />
                      )}
                      <span className="rc-char-name">{ch.name}</span>
                      <div className="rc-seg-row" role="group" aria-label={`Retrato de ${ch.name}`}>
                        <button type="button" className={`rc-seg ${!ch.female ? 'on' : ''}`} aria-pressed={!ch.female} onClick={() => void setCharacterSex(ch.name, false)}>♂</button>
                        <button type="button" className={`rc-seg ${ch.female ? 'on' : ''}`} aria-pressed={ch.female} onClick={() => void setCharacterSex(ch.name, true)}>♀</button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Optional Manual Log Drawer */}
        {showManualDrawer && (
          <section className="rc-drawer single">
            <div className="rc-drawer-cap">Analizar log pegado o archivo</div>
            <textarea
              rows={4}
              value={manualText}
              onChange={e => setManualText(e.target.value)}
              placeholder="Pega líneas de wakfu.log o wakfu_chat.log…"
            />
            <div className="rc-actions">
              <button
                type="button"
                className="rc-btn primary"
                disabled={!manualText.trim()}
                onClick={() => parseManualLog(manualText)}
              >
                Analizar texto
              </button>
              <button
                type="button"
                className="rc-btn"
                onClick={() => {
                  setManualText(sampleRichFightLog);
                  parseManualLog(sampleRichFightLog);
                }}
              >
                Cargar ejemplo
              </button>
              <label className="rc-btn">
                Abrir .log
                <input type="file" accept=".log,.txt" hidden onChange={handleFileUpload} />
              </label>
            </div>
          </section>
        )}

        {/* Optional Damage / EHP Calculator Drawer */}
        {showCalculator && (
          <section className="rc-drawer">
            <div className="rc-drawer-col">
              <div className="rc-drawer-cap">Calculadora de daño</div>
              <div className="rc-calc-grid">
                <label>
                  Base <input type="number" value={baseDamage} onChange={e => setBaseDamage(e.target.value)} />
                </label>
                <label>
                  Dominio <input type="number" value={mastery} onChange={e => setMastery(e.target.value)} />
                </label>
                <label>
                  % Daños <input type="number" value={finalDamage} onChange={e => setFinalDamage(e.target.value)} />
                </label>
                <label>
                  % Res. objetivo <input type="number" value={targetRes} onChange={e => setTargetRes(e.target.value)} />
                </label>
                <label>
                  Orientación
                  <select value={position} onChange={e => setPosition(e.target.value as 'front' | 'side' | 'rear')}>
                    <option value="front">Frente</option>
                    <option value="side">Costado</option>
                    <option value="rear">Espalda</option>
                  </select>
                </label>
                <label>
                  Daño observado <input type="number" value={observed} onChange={e => setObserved(e.target.value)} />
                </label>
              </div>
              <label className="rc-toggle">
                <input type="checkbox" checked={critical} onChange={e => setCritical(e.target.checked)} />
                <span>Golpe crítico (+25%)</span>
              </label>
              <div className="rc-calc-out">
                <span>
                  Esperado: <strong>{attackOut.expectedDamage === null ? '—' : decimal.format(attackOut.expectedDamage)} PdV</strong>
                </span>
                <span>
                  Res. estimada: <strong>{attackOut.estimatedResistance === null ? '—' : `${decimal.format(attackOut.estimatedResistance)}%`}</strong>
                </span>
              </div>
            </div>
            <div className="rc-drawer-col">
              <div className="rc-drawer-cap">Vida efectiva (EHP)</div>
              <div className="rc-calc-grid">
                <label>
                  PdV totales <input type="number" value={totalHp} onChange={e => setTotalHp(e.target.value)} />
                </label>
                <label>
                  Resistencia plana <input type="number" value={flatRes} onChange={e => setFlatRes(e.target.value)} />
                </label>
                <label>
                  % Anticipación <input type="number" value={blockChance} onChange={e => setBlockChance(e.target.value)} />
                </label>
              </div>
              <label className="rc-toggle">
                <input type="checkbox" checked={expertBlock} onChange={e => setExpertBlock(e.target.checked)} />
                <span>Anticipación experta (-30%)</span>
              </label>
              <div className="rc-calc-out">
                <span>
                  Res.: <strong>{ehpOut.resistancePercent}%</strong>
                </span>
                <span>
                  EHP: <strong>{ehpOut.ehp === null ? '—' : fmt(Math.round(ehpOut.ehp))}</strong>
                </span>
                <span>
                  Siguiente %: <strong>{ehpOut.flatForNextPercent === null ? '—' : `+${ehpOut.flatForNextPercent} plana`}</strong>
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Optional Side-by-Side 2-Fight Comparator */}
        {showCompare && activeFight && compareTarget && comparison && (
          <section className="rc-drawer single">
            <div className="rc-compare-head">
              <div className="rc-drawer-cap">
                <GitCompareArrows size={13} /> Comparar combates (A vs B)
              </div>
              <label className="rc-compare-pick">
                <span>Combate B:</span>
                <select
                  value={String(compareTarget.id)}
                  onChange={e => setCompareId(e.target.value)}
                >
                  {otherFights.map(f => (
                    <option key={String(f.id)} value={String(f.id)}>
                      {fightTitle(f)} · {formatFightDuration(f.durationSec)} · {fmt(f.totalDamage)} PdV
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="rc-compare-metrics">
              {comparison.metrics.map(m => (
                <div key={m.label} className="rc-compare-card">
                  <span>{m.label}</span>
                  <div className="rc-compare-vals">
                    <strong>{fmt(m.a)}</strong>
                    <small>vs {fmt(m.b)}</small>
                  </div>
                  <span className={`rc-delta ${m.delta > 0 ? 'pos' : m.delta < 0 ? 'neg' : ''}`}>
                    {m.delta > 0 ? '+' : ''}
                    {fmt(m.delta)}
                    {m.deltaPct !== null ? ` (${m.deltaPct > 0 ? '+' : ''}${m.deltaPct}%)` : ''}
                  </span>
                </div>
              ))}
            </div>
            {comparison.spells.length > 0 && (
              <div className="rc-compare-spells">
                <div className="rc-drawer-cap">Diferencia por hechizo</div>
                {comparison.spells.map(sp => (
                  <div key={sp.name} className="rc-compare-spell-row">
                    <div className="rc-spell-left">
                      {sp.icon && (
                        <img
                          src={sp.icon}
                          alt=""
                          width={20}
                          height={20}
                          className="rc-spell-ico"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      )}
                      <span>{sp.name}</span>
                    </div>
                    <div className="rc-compare-spell-nums">
                      <span className="rc-num">{fmt(sp.damageA)}</span>
                      <small>vs {fmt(sp.damageB)}</small>
                      <span className={`rc-delta ${sp.delta > 0 ? 'pos' : sp.delta < 0 ? 'neg' : ''}`}>
                        {sp.delta > 0 ? '+' : ''}
                        {fmt(sp.delta)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Main Fight Recap Content */}
        {!activeFight ? (
          desktop || !showCalculator ? (
          <div className="rc-empty">
            <span className="empty-mobs"><MobBuddy seed={11} size={64} count={2} /></span>
            <strong>{desktop ? 'Esperando tu próximo combate' : 'Calcula daño y vida efectiva'}</strong>
            <span>
              {desktop ? 'Empieza un combate en Wakfu para comprobar la lectura.' : 'Introduce el daño base, tu dominio y la resistencia del objetivo.'}
            </span>
            {desktop && <div className="rc-actions">
              {!showManualDrawer && <button type="button" className="button secondary compact" onClick={() => setShowManualDrawer(true)}>Abrir un registro</button>}
              {settings && !showHudDrawer && <button type="button" className="button ghost compact" onClick={() => setShowHudDrawer(true)}><SlidersHorizontal size={14} /> HUD / OBS / Iconos</button>}
            </div>}
            {!desktop && !showCalculator && <button type="button" className="button secondary compact" onClick={() => setShowCalculator(true)}>Abrir calculadora</button>}
          </div>
          ) : null
        ) : (
          <>
            {/* Session summary and comparison with earlier fights against the same group */}
            {(sessionSummary || groupComparison || shareStatus) && (
              <div className="rc-insights">
                {sessionSummary && (
                  <span title="Combates leídos desde que abriste Elioscope (y los guardados)">
                    <b>Sesión</b> · {formatCount(sessionSummary.fights, 'combate', 'combates')}
                    {sessionSummary.wins > 0 && ` · ${sessionSummary.wins} victoria${sessionSummary.wins === 1 ? '' : 's'}`}
                    {` · ${fmt(sessionSummary.damage)} daño`}
                    {sessionSummary.minutes > 0 && ` · ${sessionSummary.minutes} min`}
                    {sessionSummary.xp > 0 && ` · +${fmt(sessionSummary.xp)} XP`}
                    {sessionSummary.kamas > 0 && ` · ${currency(sessionSummary.kamas)}`}
                  </span>
                )}
                {groupComparison && (
                  <span title="Otros combates contra los mismos monstruos">
                    <b>Grupo</b> · {formatCount(groupComparison.count, 'previo', 'previos')}
                    {` · máx ${fmt(groupComparison.best)} · media ${fmt(groupComparison.avg)}`}
                    {groupComparison.avg > 0 && (
                      <em className={activeFight.totalDamage >= groupComparison.avg ? 'up' : 'down'}>
                        {` · ${activeFight.totalDamage >= groupComparison.avg ? '+' : ''}${Math.round(((activeFight.totalDamage - groupComparison.avg) / groupComparison.avg) * 100)}%`}
                      </em>
                    )}
                    {activeFight.totalDamage > groupComparison.best && <em className="up"> · ¡récord!</em>}
                  </span>
                )}
                {shareStatus && <span className="rc-share-msg" role="status">{shareStatus}</span>}
              </div>
            )}

            {/* Compact Flat Summary Strip (No bloated glowing KPI cards) */}
            <div className="rc-summary-strip">
              <div className="rc-stat">
                <span><WakfuIcon icon="damage" size={14} /> {activeFight.totalDamage > 0 ? 'Daño aliado' : 'Daño observado'}</span>
                <strong>{fmt(activeFight.totalDamage > 0 ? activeFight.totalDamage : activeFight.observedDamage ?? 0)}</strong>
              </div>
              <div className="rc-stat">
                <span><WakfuIcon icon="heal" size={14} /> Curas</span>
                <strong className="heal-txt">{fmt(activeFight.totalHealing)}</strong>
              </div>
              <div className="rc-stat">
                <span><WakfuIcon icon="armor" size={14} /> Armadura</span>
                <strong className="armor-txt">{fmt(activeFight.totalArmor)}</strong>
              </div>
              <div className="rc-stat">
                <span><WakfuIcon icon={(activeFight.totalXp ?? 0) > 0 ? 'xp' : 'loot'} size={14} /> {(activeFight.totalXp ?? 0) > 0 ? 'XP y Botín' : 'Botín y Kamas'}</span>
                <strong>
                  {(activeFight.totalXp ?? 0) > 0
                    ? `+${fmt(activeFight.totalXp ?? 0)} XP`
                    : `${currency(activeFight.kamas)} · ${formatCount(activeFight.loot.reduce((s, l) => s + l.quantity, 0), 'objeto', 'objetos')}`}
                </strong>
                {(activeFight.totalXp ?? 0) > 0 && (
                  <small className="rc-stat-sub">
                    {activeFight.durationSec >= 60
                      ? `${fmt(Math.round((activeFight.totalXp ?? 0) / (activeFight.durationSec / 60)))} XP/min · `
                      : ''}
                    {formatCount(activeFight.loot.reduce((s, l) => s + l.quantity, 0), 'objeto', 'objetos')}
                    {lootValuation && lootValuation.totalEstimatedKamas > 0
                      ? ` · ~${currency(lootValuation.totalEstimatedKamas)}`
                      : ''}
                  </small>
                )}
                {(activeFight.totalXp ?? 0) === 0 && lootValuation && lootValuation.totalEstimatedKamas > 0 && (
                  <small className="rc-stat-sub">
                    Valor est. Mercado: ~{currency(lootValuation.totalEstimatedKamas)} ({lootValuation.pricedCount}/{lootValuation.totalCount})
                  </small>
                )}
              </div>
            </div>

            {/* Thin Elemental Breakdown Bar */}
            {totalElementDmg > 0 && (
              <div className="rc-el-bar-wrap">
                <div className="rc-el-track">
                  {activeFight.elements.map(seg => (
                    <span
                      key={seg.element}
                      style={{
                        width: `${(seg.amount / totalElementDmg) * 100}%`,
                        background: ELEMENT_COLORS[seg.element] ?? 'var(--accent)',
                      }}
                      title={`${elementLabels[seg.element] ?? seg.element}: ${fmt(seg.amount)}`}
                    />
                  ))}
                </div>
                <div className="rc-el-legend">
                  {activeFight.elements.map(seg => (
                    <span key={seg.element} className="rc-el-chip">
                      <WakfuElementIcon element={seg.element} size={14} />
                      <span>{elementLabels[seg.element] ?? seg.element}</span>
                      <strong>{Math.round((seg.amount / totalElementDmg) * 100)}%</strong>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Turn-by-turn damage chart + automatic tactical takeaways */}
            {((turnSeries && turnSeries.turns.length >= 2 && turnSeries.max > 0) || fightInsights.length > 0) && (
              <div className="rc-analytics-strip" key={`an-${String(activeFight.id)}-${sideFilter}`}>
                {turnSeries && turnSeries.turns.length >= 2 && turnSeries.max > 0 && (
                  <div className="rc-turn-chart" aria-label="Daño por turno">
                    <div className="rc-turn-chart-head">
                      <span>Daño por turno</span>
                      <small>
                        media <b>{fmt(turnSeries.average)}</b> · pico T{turnSeries.peakIndex} <b>{fmt(turnSeries.peakDamage)}</b>
                      </small>
                    </div>
                    <div className="rc-turn-bars">
                      <span
                        className="rc-turn-avg-line"
                        style={{ bottom: `${Math.min(100, Math.round((turnSeries.average / turnSeries.max) * 100))}%` }}
                        title={`Media por turno: ${fmt(turnSeries.average)}`}
                      />
                      {turnSeries.turns.map(pt => {
                        const totalPct = Math.max(4, Math.round((pt.total / turnSeries.max) * 100));
                        const indPct = pt.total > 0 ? Math.round((pt.indirect / pt.total) * 100) : 0;
                        const isPeak = pt.index === turnSeries.peakIndex;
                        return (
                          <div
                            key={pt.index}
                            className={`rc-turn-col ${isPeak ? 'peak' : ''}`}
                            title={`T${pt.index}: ${fmt(pt.total)} (dir. ${fmt(pt.direct)}${pt.indirect > 0 ? ` · ind. ${fmt(pt.indirect)}` : ''})`}
                          >
                            <div className="rc-turn-bar-wrap">
                              <div className="rc-turn-bar" style={{ height: `${totalPct}%` }}>
                                {indPct > 0 && <span className="rc-turn-bar-ind" style={{ height: `${indPct}%` }} />}
                              </div>
                            </div>
                            <span className="rc-turn-lbl">T{pt.index}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {fightInsights.length > 0 && (
                  <div className="rc-tactics-row" aria-label="Lectura rápida del combate">
                    {fightInsights.map(item => (
                      <div key={item.id} className={`rc-tactic-chip ${item.tone}`}>
                        <strong>{item.label}</strong>
                        <span>{item.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Two-column body: fighters on the left, targets & loot on the right */}
            <div className={`rc-body-grid ${activeFight.foeTotals.length > 0 || activeFight.loot.length > 0 ? 'has-aside' : ''}`}>
              <div className="rc-body-main">
                {/* Metric Switch + Ally Filter */}
                <div className="rc-bar">
                  <div className="rc-seg-row">
                    {([
                      ['damage', 'Daño', 'damage'],
                      ['healing', 'Curas', 'heal'],
                      ['armor', 'Armadura', 'armor'],
                      ['taken', 'Recibido', 'hp'],
                    ] as const).map(([key, label, icon]) => (
                      <button
                        key={key}
                        type="button"
                        className={`rc-seg ${metric === key ? 'on' : ''}`}
                        onClick={() => setMetric(key)}
                      >
                        <WakfuIcon icon={icon} size={13} />
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="rc-seg-row">
                    {([
                      ['allies', 'Aliados', 'ally'],
                      ['enemies', 'Enemigos', 'enemy'],
                      ['all', 'Todos', 'fighter'],
                    ] as const).map(([key, label, icon]) => (
                      <button
                        key={key}
                        type="button"
                        className={`rc-seg ${sideFilter === key ? 'on' : ''}`}
                        onClick={() => setSideFilter(key)}
                      >
                        <WakfuIcon icon={icon} size={13} />
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Fighter List */}
                <div className="rc-fighters">
              {visibleFighters.map((fighter, idx) => {
                const value = fighterMetricValue(fighter, metric);
                const share = metricTotal > 0 ? Math.round((value / metricTotal) * 100) : 0;
                const barWidth = value > 0 ? Math.max(2, (value / metricMax) * 100) : 0;
                const isOpen = expandedFighter === fighter.name;
                const critRate = fighter.casts > 0 ? Math.round((fighter.crits / fighter.casts) * 100) : 0;
                const perTurn = fighter.turns.length > 0 ? Math.round(value / fighter.turns.length) : value;
                const breedLabel = fighter.breedId ? BREED_NAMES[fighter.breedId] : fighter.classKey;
                const spells = isOpen ? aggregateFighterSpells(fighter) : [];

                return (
                  <div key={fighter.name} className={`rc-fighter ${isOpen ? 'open' : ''}`}>
                    <button
                      type="button"
                      className="rc-fighter-head"
                      onClick={() => setExpandedFighter(isOpen ? null : fighter.name)}
                    >
                      <div className="rc-fighter-left">
                        <span className="rc-rank">{idx + 1}</span>
                        {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {fighter.portrait ? (
                          <img
                            className="rc-portrait"
                            src={fighter.portrait}
                            alt=""
                            width={24}
                            height={24}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={e => { e.currentTarget.style.visibility = 'hidden'; }}
                          />
                        ) : fighter.breedId ? (
                          <WakfuBreedIcon breedId={fighter.breedId} size={24} />
                        ) : (
                          <WakfuIcon icon={fighter.isAlly ? 'ally' : 'enemy'} size={18} />
                        )}
                        <div className="rc-fighter-name">
                          <strong>{fighter.name}</strong>
                          {breedLabel && <small>{breedLabel}</small>}
                        </div>
                      </div>
                      <div className="rc-fighter-right">
                        <strong className="rc-num">{fmt(value)}</strong>
                        <span className="rc-pct">{share}%</span>
                        <small>{fmt(perTurn)}/t</small>
                        {metric === 'damage' && fighter.casts > 0 && <small>{critRate}% crit</small>}
                        <small title="Media de segundos devueltos en los turnos que el registro pudo atribuir a este personaje.">{formatTurnPace(fighter.turnPace)}</small>
                        {metric === 'damage' && (fighter.damageIndirect ?? 0) > 0 && (
                          <small title="Directo: hechizos lanzados. Indirecto: sangrados, venenos, glifos, balizas y pasivas.">
                            dir {fmt(fighter.damageDirect ?? 0)} · ind {fmt(fighter.damageIndirect ?? 0)}
                          </small>
                        )}
                        {(fighter.kills ?? 0) > 0 && <small className="rc-kill-tag">{fighter.kills} KO</small>}
                        {(fighter.levelsGained ?? 0) > 0 && <small className="rc-lvl-tag">+{fighter.levelsGained} niv.</small>}
                      </div>
                    </button>

                    <div className="rc-bar-track">
                      {metric === 'damage' && fighter.elements.length > 0 && fighter.damage > 0 ? (
                        <div className="rc-bar-stacked" style={{ width: `${barWidth}%` }}>
                          {fighter.elements.map(seg => (
                            <span
                              key={seg.element}
                              style={{
                                width: `${(seg.amount / fighter.damage) * 100}%`,
                                background: ELEMENT_COLORS[seg.element] ?? 'var(--accent)',
                              }}
                            />
                          ))}
                        </div>
                      ) : (
                        <div
                          className="rc-bar-fill"
                          style={{
                            width: `${barWidth}%`,
                            background:
                              metric === 'healing'
                                ? 'var(--el-heal)'
                                : metric === 'armor'
                                  ? 'var(--el-armor)'
                                  : 'var(--el-fire)',
                          }}
                        />
                      )}
                    </div>

                    {isOpen && (
                      <div className="rc-fighter-detail">
                        {fighter.isAlly && fighter.breedId ? (
                          <div className="rc-sex-pick" role="group" aria-label="Retrato del personaje">
                            <small>Retrato</small>
                            <button
                              type="button"
                              className={`rc-seg ${!fighter.female ? 'on' : ''}`}
                              aria-pressed={!fighter.female}
                              onClick={() => void setCharacterSex(fighter.name, false)}
                            >
                              ♂ Hombre
                            </button>
                            <button
                              type="button"
                              className={`rc-seg ${fighter.female ? 'on' : ''}`}
                              aria-pressed={!!fighter.female}
                              onClick={() => void setCharacterSex(fighter.name, true)}
                            >
                              ♀ Mujer
                            </button>
                          </div>
                        ) : null}
                        <div className="rc-detail-tabs">
                          <button
                            type="button"
                            className={`rc-seg ${fighterTab === 'spells' ? 'on' : ''}`}
                            onClick={() => setFighterTab('spells')}
                          >
                            Hechizos ({spells.length})
                          </button>
                          <button
                            type="button"
                            className={`rc-seg ${fighterTab === 'turns' ? 'on' : ''}`}
                            onClick={() => setFighterTab('turns')}
                          >
                            Turnos ({fighter.turns.length})
                          </button>
                          <button
                            type="button"
                            className={`rc-seg ${fighterTab === 'grid' ? 'on' : ''}`}
                            onClick={() => setFighterTab('grid')}
                          >
                            Hechizo × turno
                          </button>
                          <button
                            type="button"
                            className={`rc-seg ${fighterTab === 'effects' ? 'on' : ''}`}
                            onClick={() => setFighterTab('effects')}
                          >
                            Pasivas y efectos ({(fighter.effects ?? []).length})
                          </button>
                        </div>

                        {fighterTab === 'spells' ? (
                          <div className="rc-spell-list">
                            {spells.map(sp => {
                              const spCrit = sp.casts > 0 ? Math.round((sp.crits / sp.casts) * 100) : 0;
                              return (
                                <div key={`${sp.isDot ? 'd' : 's'}-${sp.name}`} className="rc-spell-row">
                                  <div className="rc-spell-left">
                                    {sp.icon ? (
                                      <img
                                        src={sp.icon}
                                        alt=""
                                        width={26}
                                        height={26}
                                        className="rc-spell-ico"
                                        referrerPolicy="no-referrer"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <WakfuElementIcon element={sp.element} size={20} />
                                    )}
                                    <div className="rc-spell-info">
                                      <span className="rc-spell-name">{sp.name}</span>
                                      <small className="rc-spell-sub">
                                        {sp.isDot
                                          ? `Efecto / DoT · ${sp.hits} impacto(s)`
                                          : `${sp.casts} uso(s)${sp.crits > 0 ? ` · ${spCrit}% crit` : ''}${sp.maxHit > 0 ? ` · máx. ${fmt(sp.maxHit)}` : ''}`}
                                      </small>
                                      {!sp.isDot && sp.casts > 0 && ((sp.linkedIndirect ?? 0) > 0 || (sp.byCastIndex?.length ?? 0) > 1) && (
                                        <small className="rc-spell-sub rc-spell-value" title="Valor por uso: su daño directo más el daño indirecto que el registro marca con su nombre (balizas, glifos, efectos), dividido entre los usos. La progresión muestra el daño medio de la 1.ª, 2.ª y 3.ª vez que se lanza en un turno.">
                                          Valor/uso {fmt(Math.round((sp.damage + (sp.linkedIndirect ?? 0)) / sp.casts))}
                                          {(sp.linkedIndirect ?? 0) > 0 && ` · +${fmt(sp.linkedIndirect ?? 0)} ind.`}
                                          {(sp.byCastIndex?.length ?? 0) > 1 && ` · ${sp.byCastIndex!.map((o, i) => `${i < 2 ? `${i + 1}.ª` : '3.ª+'} ${fmt(o.avg)}`).join(' → ')}`}
                                        </small>
                                      )}
                                    </div>
                                  </div>
                                  <div className="rc-spell-right">
                                    {sp.damage > 0 && (
                                      <span className="rc-num">
                                        {fmt(sp.damage)}
                                        {sp.hits > 1 && <small> ({fmt(Math.round(sp.damage / sp.hits))})</small>}
                                      </span>
                                    )}
                                    {sp.healing > 0 && <span className="heal-txt">+{fmt(sp.healing)}</span>}
                                    {sp.armor > 0 && <span className="armor-txt">+{fmt(sp.armor)} arm.</span>}
                                  </div>
                                  {sp.description && (
                                    <div className="rc-spell-tooltip" role="tooltip">
                                      <strong>{sp.name}</strong>
                                      <p>{sp.description}</p>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : fighterTab === 'grid' ? (
                          <SpellTurnGrid fighter={fighter} />
                        ) : fighterTab === 'turns' ? (
                          <div className="rc-turn-list">
                            {fighter.turns.map((turn, tIdx) => {
                              const turnDmg =
                                turn.spells.reduce((s, sp) => s + sp.hits.reduce((hs, h) => hs + h.amount, 0), 0) +
                                turn.others.reduce((s, o) => s + o.amount, 0);
                              return (
                                <div key={turn.turnId} className="rc-turn-row">
                                  <span className="rc-turn-num">T{tIdx + 1}</span>
                                  <div className="rc-turn-icons">
                                    {turn.spells.map((sp, sIdx) => (
                                      <span
                                        key={`${sp.name}-${sIdx}`}
                                        className={`rc-turn-spell ${sp.crit ? 'crit' : ''}`}
                                        title={`${sp.name}${sp.crit ? ' (Crítico)' : ''}${sp.description ? `: ${sp.description}` : ''}`}
                                      >
                                        {sp.icon ? (
                                          <img src={sp.icon} alt={sp.name} width={22} height={22} referrerPolicy="no-referrer" loading="lazy" />
                                        ) : (
                                          <span>{sp.name}</span>
                                        )}
                                      </span>
                                    ))}
                                  </div>
                                  <strong className="rc-num">{fmt(turnDmg)}</strong>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="rc-effect-list">
                            {(fighter.effects ?? []).length === 0 ? (
                              <p className="rc-note">Sin pasivas ni efectos registrados en este combate.</p>
                            ) : (
                              <ul className="rc-mini-list">
                                {(fighter.effects ?? []).map(effect => (
                                  <li key={effect.name} className="rc-spell-row rc-effect-row" tabIndex={0}>
                                    <div className="rc-spell-tooltip" role="tooltip">
                                      <strong>{effect.name}</strong>
                                      <p>{effect.description || 'Wakfu no publica el texto de este efecto; solo se sabe lo que dice el registro.'}</p>
                                      {(effect.count > 0 || effect.damage > 0) && (
                                        <p className="rc-tip-facts">
                                          {effect.count > 0 && `Se activó ${effect.count} ${effect.count === 1 ? 'vez' : 'veces'}`}
                                          {effect.count > 0 && effect.damage > 0 && ' · '}
                                          {effect.damage > 0 && `${fmt(effect.damage)} de daño`}
                                        </p>
                                      )}
                                    </div>
                                    <span className="rc-loot-item">
                                      {effect.icon ? (
                                        <img src={effect.icon} alt="" width={20} height={20} referrerPolicy="no-referrer" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} />
                                      ) : (
                                        <span className="rc-effect-ini" aria-hidden="true">{effect.name.charAt(0)}</span>
                                      )}
                                      <span>{effect.name}</span>
                                    </span>
                                    <span className="rc-loot-right">
                                      {effect.count > 0 && <small>×{effect.count}</small>}
                                      {effect.damage > 0 && <strong className="rc-num">{fmt(effect.damage)}</strong>}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
                </div>
              </div>

              {/* Right Side Column: Enemies Hit + Loot */}
              {(activeFight.foeTotals.length > 0 || activeFight.loot.length > 0) && (
                <aside className="rc-body-aside">
                  {activeFight.foeTotals.length > 0 && (
                    <div className="rc-foot-card">
                      <div className="rc-drawer-cap">Objetivos golpeados</div>
                      <ul className="rc-mini-list">
                        {activeFight.foeTotals.map(foe => {
                          // Card read with a right click on this enemy during this fight.
                          const card = String(enemyCardsFightId) === String(activeFight.id) ? enemyCards[foe.name] : undefined;
                          const weak = card?.weakest?.map(e => ELEMENT_ES[e] ?? e).join(', ');
                          return (
                            <li key={foe.name}>
                              <span className="rc-loot-item">
                                {foe.icon && <img src={foe.icon} alt="" width={18} height={18} referrerPolicy="no-referrer" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} />}
                                <span>
                                  {foe.name}
                                  {card && (
                                    <small className="rc-card-line">
                                      {card.level ? `Niv. ${card.level}` : ''}
                                      {card.resistances.map(r => (
                                        <span key={r.element}> · <WakfuElementIcon element={r.element} size={12} /> {r.percent}%</span>
                                      ))}
                                      {weak && ` · débil a ${weak}`}
                                    </small>
                                  )}
                                </span>
                              </span>
                              <strong className="rc-num">-{fmt(foe.damage)}</strong>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {activeFight.loot.length > 0 && (
                    <div className="rc-foot-card">
                      <div className="rc-drawer-cap">
                        Botín recogido
                        {lootValuation && lootValuation.totalEstimatedKamas > 0 && (
                          <span className="rc-loot-est">· ~{currency(lootValuation.totalEstimatedKamas)}</span>
                        )}
                      </div>
                      <ul className="rc-mini-list">
                        {activeFight.loot.map(item => {
                          const val = lootValuation?.byName[item.name];
                          return (
                            <li key={item.name}>
                              <span className="rc-loot-item">
                                {item.icon ? <img src={item.icon} alt="" width={18} height={18} referrerPolicy="no-referrer" loading="lazy" /> : <LootFallbackIcon name={item.name} size={18} />}
                                <span>{item.name}</span>
                              </span>
                              <span className="rc-loot-right">
                                {val?.totalPrice ? <small className="rc-loot-est">~{currency(val.totalPrice)}</small> : null}
                                <strong className="rc-num">×{item.quantity}</strong>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </aside>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Damage of each spell in each turn: rows are spells (most damage first), columns are turns.
 * One hue, darker = more damage; the turn where each spell hit hardest is outlined.
 */
function SpellTurnGrid({ fighter }: { fighter: NativeFighter }) {
  const matrix = useMemo(() => spellTurnMatrix(fighter), [fighter]);
  if (!matrix.rows.length) return <p className="rc-note">Sin daño por hechizo en este combate.</p>;
  const shade = (value: number) => value > 0 ? `color-mix(in srgb, var(--value, var(--accent)) ${Math.round(12 + 70 * value / matrix.max)}%, transparent)` : undefined;
  return (
    <div className="rc-grid-wrap">
      <table className="rc-spell-grid">
        <caption>Daño de cada hechizo por turno. Recuadro: el turno en que más pegó.</caption>
        <thead>
          <tr><th scope="col">Hechizo</th>{matrix.perTurnTotal.map((_, index) => <th key={index} scope="col">T{index + 1}</th>)}<th scope="col">Total</th></tr>
        </thead>
        <tbody>
          {matrix.rows.map(row => (
            <tr key={row.name}>
              <th scope="row">
                {row.icon && <img src={row.icon} alt="" width={18} height={18} referrerPolicy="no-referrer" loading="lazy" />}
                <span>{row.name}</span>
              </th>
              {row.perTurn.map((value, index) => (
                <td key={index} data-best={index === row.bestTurn || undefined} style={{ background: shade(value) }}
                  title={value > 0 ? `${row.name} · turno ${index + 1}: ${fmt(value)}` : `${row.name} · turno ${index + 1}: sin daño`}>
                  {value > 0 ? fmt(value) : ''}
                </td>
              ))}
              <td className="rc-grid-total">{fmt(row.total)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th scope="row">Turno</th>{matrix.perTurnTotal.map((value, index) => <td key={index}>{fmt(value)}</td>)}
            <td className="rc-grid-total">{fmt(matrix.perTurnTotal.reduce((sum, value) => sum + value, 0))}</td></tr>
        </tfoot>
      </table>
    </div>
  );
}
