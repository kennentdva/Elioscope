'use client';

import {
  Activity,
  ArrowDownToLine,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronRight,
  Coins,
  Crosshair,
  Flame,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Terminal,
  Trophy,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { loadEngine, type DungeonEntry } from './builder-data';
import { createDungeonEntry, currency, fmt, formatCount } from './builder-logic';
import {
  analyzeCombatSession,
  buildFightJournalInput,
  computeAttackMetrics,
  computeSurvivability,
  elementLabels,
  sampleRichFightLog,
  truncateLogPreview,
  type CombatSessionRecap,
  type FightRecap,
  type FighterRecap,
} from './combat-logic';

const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

type MeterMetric = 'damage' | 'healing' | 'armor' | 'taken';
type CombatView = 'hud' | 'calculator';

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

function formatDuration(seconds: number): string {
  if (seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function metricValue(fighter: FighterRecap, metric: MeterMetric): number {
  if (metric === 'damage') return fighter.damageDealt;
  if (metric === 'healing') return fighter.healingGiven;
  if (metric === 'armor') return fighter.armorGiven;
  return fighter.damageTaken;
}

export function CombatAnalyzer({
  onStatus,
  onSaveToJournal,
}: {
  onStatus: (message: string) => void;
  onSaveToJournal?: (entry: DungeonEntry) => Promise<void>;
}) {
  const [view, setView] = useState<CombatView>('hud');
  const [compactHud, setCompactHud] = useState(false);
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [metric, setMetric] = useState<MeterMetric>('damage');
  const [selectedFightId, setSelectedFightId] = useState<number | 'latest' | 'all'>('latest');
  const [expandedFighter, setExpandedFighter] = useState<string | null>(null);

  const [rawLog, setRawLog] = useState('');
  const [truncatedPreview, setTruncatedPreview] = useState(false);
  const [session, setSession] = useState<CombatSessionRecap | null>(null);
  const [parsing, setParsing] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [sessionLabel, setSessionLabel] = useState('Sesión de combate');
  const [savingJournal, setSavingJournal] = useState(false);
  const liveOffset = useRef<number | null>(null);
  const liveBuffer = useRef('');

  // Attack / inverse resistance calculator state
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

  // Survivability / EHP state
  const [totalHp, setTotalHp] = useState('4500');
  const [flatRes, setFlatRes] = useState('311');
  const [blockChance, setBlockChance] = useState('30');
  const [expertBlock, setExpertBlock] = useState(false);
  const [ehpOut, setEhpOut] = useState<{
    resistancePercent: number;
    ehp: number | null;
    nextPercent: number | null;
    flatForNextPercent: number | null;
  } | null>(null);

  useEffect(() => setDesktop(Boolean(window.__TAURI__?.core)), []);

  useEffect(() => {
    if (!liveActive) return;
    let cancelled = false;
    const poll = async () => {
      const bridge = window.__TAURI__;
      if (!bridge || cancelled) return;
      try {
        const delta = await bridge.core.invoke('read_combat_log_delta', { offset: liveOffset.current });
        if (cancelled) return;
        liveOffset.current = delta.next_offset;
        if (delta.rotated) {
          onStatus('Rotación de wakfu_chat.log detectada: continuando la sesión desde el nuevo archivo.');
        }
        if (delta.text) {
          liveBuffer.current += delta.text;
          const { preview, truncated } = truncateLogPreview(liveBuffer.current);
          setRawLog(preview);
          setTruncatedPreview(truncated);
          const engine = await loadEngine();
          if (!cancelled) setSession(analyzeCombatSession(engine, liveBuffer.current));
        }
      } catch (error) {
        if (!cancelled) {
          setLiveActive(false);
          onStatus(`Sesión en vivo pausada. ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    };
    const timer = window.setInterval(() => { void poll(); }, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveActive, onStatus]);

  useEffect(() => {
    let active = true;
    loadEngine()
      .then(engine => {
        if (!active) return;
        const b = Number(baseDamage);
        const m = Number(mastery);
        const f = Number(finalDamage);
        const r = Number(targetRes);
        const o = observed.trim() ? Number(observed) : null;
        if ([b, m, f, r].every(Number.isFinite)) {
          setAttackOut(computeAttackMetrics(engine, {
            baseDamage: b,
            mastery: Math.trunc(m),
            finalDamagePercent: Math.trunc(f),
            position,
            critical,
            targetResistancePercent: Math.trunc(r),
            observedDamage: o !== null && Number.isFinite(o) ? o : null,
          }));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [baseDamage, mastery, finalDamage, position, critical, targetRes, observed]);

  useEffect(() => {
    let active = true;
    loadEngine()
      .then(engine => {
        if (!active) return;
        const hp = Number(totalHp);
        const res = Number(flatRes);
        const blk = Number(blockChance);
        if ([hp, res, blk].every(Number.isFinite) && hp > 0 && blk >= 0 && blk <= 100) {
          setEhpOut(computeSurvivability(engine, {
            totalHp: hp,
            flatResistance: Math.trunc(res),
            blockChance: Math.trunc(blk),
            expertBlock,
          }));
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [totalHp, flatRes, blockChance, expertBlock]);

  async function runParser(text: string) {
    if (!text.trim()) {
      onStatus('Conecta con Wakfu en vivo o carga un archivo wakfu_chat.log.');
      return;
    }
    setParsing(true);
    try {
      const engine = await loadEngine();
      const next = analyzeCombatSession(engine, text);
      setSession(next);
      setSelectedFightId('latest');
      onStatus(
        next.fights.length > 0
          ? `${formatCount(next.fights.length, 'combate analizado', 'combates analizados')} · ${fmt(next.combined.totalDamage)} PdV · ${formatCount(next.combined.totalCasts, 'hechizo', 'hechizos')}.`
          : 'No se reconocieron eventos de combate válidos en el texto.',
      );
    } catch (error) {
      onStatus(`No se pudo analizar el log. ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setParsing(false);
    }
  }

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 25_000_000) {
      onStatus('El archivo de log supera 25 MB.');
      return;
    }
    const text = await file.text();
    const { preview, truncated } = truncateLogPreview(text);
    setRawLog(preview);
    setTruncatedPreview(truncated);
    await runParser(text);
  }

  async function readActiveLog() {
    const bridge = window.__TAURI__;
    if (!bridge) return;
    setParsing(true);
    try {
      const text = await bridge.core.invoke('read_active_combat_log');
      if (!text) {
        setSession(null);
        setTruncatedPreview(false);
        onStatus('El registro activo aún no contiene líneas de combate reconocibles.');
        return;
      }
      const { preview, truncated } = truncateLogPreview(text);
      setRawLog(preview);
      setTruncatedPreview(truncated);
      await runParser(text);
    } catch (error) {
      onStatus(`No se pudo leer el registro activo. ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setParsing(false);
    }
  }

  async function toggleLiveSession() {
    const bridge = window.__TAURI__;
    if (!bridge) return;
    if (liveActive) {
      setLiveActive(false);
      onStatus('Sesión en vivo pausada.');
      return;
    }
    try {
      if (liveOffset.current === null) {
        const anchor = await bridge.core.invoke('read_combat_log_delta', { offset: null });
        liveOffset.current = anchor.next_offset;
        liveBuffer.current = '';
      }
      setLiveActive(true);
      setSelectedFightId('latest');
      onStatus('Sesión en vivo conectada a wakfu_chat.log (actualización cada 2,5 s).');
    } catch (error) {
      onStatus(`No se pudo iniciar la sesión en vivo. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function resetLiveSession() {
    const bridge = window.__TAURI__;
    liveBuffer.current = '';
    setRawLog('');
    setTruncatedPreview(false);
    setSession(null);
    setExpandedFighter(null);
    if (bridge && liveActive) {
      try {
        const anchor = await bridge.core.invoke('read_combat_log_delta', { offset: null });
        liveOffset.current = anchor.next_offset;
      } catch { /* keep current offset */ }
    } else {
      liveOffset.current = null;
    }
    onStatus('Sesión de combate reiniciada.');
  }

  const activeFight: FightRecap | null = !session || session.fights.length === 0
    ? null
    : selectedFightId === 'all'
      ? session.combined
      : selectedFightId === 'latest'
        ? session.fights[session.fights.length - 1]
        : (session.fights.find(f => f.id === selectedFightId) ?? session.fights[session.fights.length - 1]);

  async function saveActiveFightToJournal() {
    if (!activeFight || !onSaveToJournal || savingJournal) return;
    setSavingJournal(true);
    try {
      const label = sessionLabel.trim() || (activeFight.id > 0 ? `Combate #${activeFight.id}` : 'Sesión de combate');
      const entry = createDungeonEntry(buildFightJournalInput(activeFight, label));
      await onSaveToJournal(entry);
    } catch (error) {
      onStatus(`No se pudo guardar en el diario. ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setSavingJournal(false);
    }
  }

  const rankedFighters = activeFight
    ? activeFight.fighters
      .filter(f => metricValue(f, metric) > 0)
      .slice()
      .sort((a, b) => metricValue(b, metric) - metricValue(a, metric) || a.name.localeCompare(b.name, 'es'))
    : [];
  const metricTotal = rankedFighters.reduce((sum, f) => sum + metricValue(f, metric), 0);
  const topValue = rankedFighters[0] ? metricValue(rankedFighters[0], metric) : 1;

  const critPercent = activeFight && activeFight.totalCasts > 0
    ? Math.round((activeFight.totalCastCrits / activeFight.totalCasts) * 100)
    : 0;
  const totalXp = activeFight
    ? activeFight.xp.reduce((sum, row) => sum + row.amount, BigInt(0))
    : BigInt(0);

  if (compactHud) {
    return (
      <section className="panel wakfu-mini-hud" aria-label="Mini HUD de combate">
        <div className="mini-hud-head">
          <div className="live-indicator" data-live={liveActive}>
            <span className="live-dot" />
            <strong>
              {activeFight
                ? (activeFight.id === 0 ? `Sesión (${session?.fights.length ?? 0})` : `Combate #${activeFight.id}`)
                : 'Combate HUD'}
            </strong>
            {activeFight && <small>{formatDuration(activeFight.durationSec)}</small>}
          </div>
          <div className="inline-actions">
            {desktop && (
              <button type="button" className={liveActive ? 'button primary compact' : 'button secondary compact'} onClick={() => void toggleLiveSession()}>
                {liveActive ? <Pause size={13} /> : <Radio size={13} />}
              </button>
            )}
            <button type="button" className="button ghost compact" onClick={() => setCompactHud(false)} title="Expandir vista completa">
              <Maximize2 size={13} />
            </button>
          </div>
        </div>
        <div className="hud-metric-tabs compact">
          {([
            ['damage', 'Daño'],
            ['healing', 'Curas'],
            ['armor', 'Arm.'],
            ['taken', 'Recib.'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={metric === key ? 'hud-pill active' : 'hud-pill'}
              onClick={() => setMetric(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {rankedFighters.length > 0 ? (
          <div className="mini-hud-bars">
            {rankedFighters.slice(0, 6).map((fighter, idx) => {
              const val = metricValue(fighter, metric);
              const pct = metricTotal > 0 ? Math.round((val / metricTotal) * 100) : 0;
              const width = Math.max(4, Math.round((val / topValue) * 100));
              const fillColor = metric === 'healing'
                ? 'var(--el-heal)'
                : metric === 'armor'
                  ? 'var(--el-armor)'
                  : metric === 'taken'
                    ? 'var(--el-fire)'
                    : 'var(--accent)';
              return (
                <div className="mini-bar-row" key={fighter.name}>
                  <div className="mini-bar-meta">
                    <span><b>#{idx + 1}</b> {fighter.name}</span>
                    <strong>{fmt(val)} <small>({pct}%)</small></strong>
                  </div>
                  <div className="hud-track">
                    <div className="hud-fill" style={{ width: `${width}%`, background: fillColor }} />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="empty">En espera de eventos de combate…</p>
        )}
      </section>
    );
  }

  return (
    <div className="section-stack">
      <section className="panel combat-command-bar">
        <div className="combat-command-left">
          <div className="live-indicator" data-live={liveActive}>
            <span className="live-dot" />
            <span>{liveActive ? 'Conectado a Wakfu (en vivo)' : desktop ? 'Listo para conectar' : 'Modo archivo local'}</span>
          </div>
          <div className="hud-view-switch" role="tablist" aria-label="Modo de combate">
            <button
              type="button"
              role="tab"
              aria-selected={view === 'hud'}
              className={view === 'hud' ? 'hud-pill active' : 'hud-pill'}
              onClick={() => setView('hud')}
            >
              <Swords size={14} /> Medidor de combate
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'calculator'}
              className={view === 'calculator' ? 'hud-pill active' : 'hud-pill'}
              onClick={() => setView('calculator')}
            >
              <Calculator size={14} /> Calculadora Daño / EHP
            </button>
          </div>
        </div>

        <div className="ledger-actions">
          {desktop && (
            <>
              <button type="button" className={liveActive ? 'button primary compact' : 'button primary compact'} onClick={() => void toggleLiveSession()}>
                {liveActive ? <Pause size={14} /> : <Radio size={14} />}
                {liveActive ? 'Pausar en vivo' : 'Conectar en vivo'}
              </button>
              <button type="button" className="button secondary compact" disabled={parsing || liveActive} onClick={readActiveLog}>
                <Activity size={14} /> Leer historial
              </button>
            </>
          )}
          <label className="button secondary compact import">
            <ArrowDownToLine size={14} /> <span>Cargar log</span>
            <input type="file" accept=".log,.txt,text/plain" onChange={loadFile} aria-label="Cargar wakfu_chat.log" />
          </label>
          <button
            type="button"
            className="button ghost compact"
            disabled={parsing}
            onClick={() => {
              setRawLog(sampleRichFightLog);
              setTruncatedPreview(false);
              void runParser(sampleRichFightLog);
            }}
          >
            <Sparkles size={14} /> Ejemplo
          </button>
          <button
            type="button"
            className="button ghost compact"
            aria-pressed={showPasteBox}
            onClick={() => setShowPasteBox(prev => !prev)}
          >
            <Terminal size={14} /> Pegar log
          </button>
          <button
            type="button"
            className="button ghost compact"
            onClick={() => setCompactHud(true)}
            title="Cambiar a barra flotante compacta para overlay"
          >
            <Minimize2 size={14} /> Mini HUD
          </button>
          {(liveActive || session !== null) && (
            <button type="button" className="button ghost compact" onClick={() => void resetLiveSession()} title="Reiniciar sesión">
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </section>

      {showPasteBox && (
        <section className="panel paste-drawer">
          <div className="combat-body">
            <label className="field">
              <span>Pegar líneas de wakfu_chat.log (ES / EN / FR / PT)</span>
              <textarea
                rows={5}
                className="log-textarea"
                aria-label="Líneas de combate de wakfu_chat.log"
                placeholder="Pega aquí líneas de [Información (combate)]…"
                value={rawLog}
                onChange={event => {
                  setRawLog(event.target.value);
                  setTruncatedPreview(false);
                }}
              />
            </label>
            {truncatedPreview && (
              <p className="callout" role="note">
                El medidor analizó el archivo completo; el cuadro muestra solo el tramo final (50.000 caracteres).
              </p>
            )}
            <div className="ledger-actions">
              <button type="button" className="button primary compact" disabled={parsing} onClick={() => void runParser(rawLog)}>
                <Play size={14} /> {parsing ? 'Analizando…' : 'Analizar texto'}
              </button>
              <button type="button" className="button ghost compact" onClick={() => setShowPasteBox(false)}>
                Ocultar
              </button>
            </div>
          </div>
        </section>
      )}

      {view === 'hud' && (
        <>
          {session && session.fights.length > 0 && (
            <div className="fight-strip" role="tablist" aria-label="Combates de la sesión">
              <button
                type="button"
                role="tab"
                aria-selected={selectedFightId === 'all'}
                className={selectedFightId === 'all' ? 'fight-chip active' : 'fight-chip'}
                onClick={() => setSelectedFightId('all')}
              >
                <strong>Todos ({session.fights.length})</strong>
                <small>{fmt(session.combined.totalDamage)} PdV</small>
              </button>
              {session.fights.slice(-12).reverse().map(fight => {
                const isSelected = selectedFightId === fight.id
                  || (selectedFightId === 'latest' && fight.id === session.fights[session.fights.length - 1].id);
                return (
                  <button
                    key={fight.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={isSelected ? 'fight-chip active' : 'fight-chip'}
                    onClick={() => setSelectedFightId(fight.id)}
                  >
                    <strong>
                      Combate #{fight.id}
                      {fight.victory ? ' · Victoria' : fight.ended ? ' · Fin' : ' · En curso'}
                    </strong>
                    <small>{formatDuration(fight.durationSec)} · {fmt(fight.totalDamage)} PdV</small>
                  </button>
                );
              })}
            </div>
          )}

          {activeFight ? (
            <>
              <div className="hud-kpi-strip">
                <div className="hud-kpi">
                  <span><Flame size={14} /> Daño total</span>
                  <strong>{fmt(activeFight.totalDamage)}</strong>
                  <small>{formatCount(activeFight.totalHits, 'golpe', 'golpes')} · {formatDuration(activeFight.durationSec)}</small>
                </div>
                <div className="hud-kpi">
                  <span><Zap size={14} /> Hechizos y críticos</span>
                  <strong>{fmt(activeFight.totalCasts)}</strong>
                  <small>{critPercent}% críticos · {formatCount(activeFight.totalBlocks, 'anticipación', 'anticipaciones')}</small>
                </div>
                <div className="hud-kpi">
                  <span><Heart size={14} /> Curación y armadura</span>
                  <strong>{fmt(activeFight.totalHealing)}</strong>
                  <small>+{fmt(activeFight.totalArmor)} armadura</small>
                </div>
                <div className="hud-kpi">
                  <span><Trophy size={14} /> Recompensa</span>
                  <strong>{totalXp > BigInt(0) ? `${totalXp.toLocaleString('es-CO')} XP` : currency(activeFight.kamas)}</strong>
                  <small>
                    {activeFight.kamas > 0 ? `${currency(activeFight.kamas)} · ` : ''}
                    {formatCount(activeFight.loot.length, 'objeto recogido', 'objetos recogidos')}
                  </small>
                </div>
              </div>

              <div className="columns combat-hud-columns">
                <section className="panel wakfu-meter-panel">
                  <div className="section-heading">
                    <div>
                      <h2><Swords size={18} /> Medidor táctico por luchador</h2>
                      <p>Pulsa cualquier personaje para inspeccionar daño por hechizo y línea de turnos.</p>
                    </div>
                    <div className="hud-metric-tabs">
                      {([
                        ['damage', 'Daño'],
                        ['healing', 'Curas'],
                        ['armor', 'Armadura'],
                        ['taken', 'Recibido'],
                      ] as const).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className={metric === key ? 'hud-pill active' : 'hud-pill'}
                          onClick={() => setMetric(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {rankedFighters.length > 0 ? (
                    <div className="fighter-meter-list">
                      {rankedFighters.map((fighter, idx) => {
                        const val = metricValue(fighter, metric);
                        const pct = metricTotal > 0 ? Math.round((val / metricTotal) * 100) : 0;
                        const barWidth = Math.max(3, Math.round((val / topValue) * 100));
                        const isOpen = expandedFighter === fighter.name;
                        const fighterCritPct = fighter.casts > 0 ? Math.round((fighter.castCrits / fighter.casts) * 100) : 0;
                        const elementEntries = Object.entries(fighter.byElement).sort((a, b) => b[1] - a[1]);
                        const elementSum = elementEntries.reduce((s, [, d]) => s + d, 0);

                        return (
                          <div className={isOpen ? 'fighter-card open' : 'fighter-card'} key={fighter.name}>
                            <button
                              type="button"
                              className="fighter-card-head"
                              aria-expanded={isOpen}
                              onClick={() => setExpandedFighter(isOpen ? null : fighter.name)}
                            >
                              <div className="fighter-title">
                                <span className="fighter-rank">#{idx + 1}</span>
                                {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                <strong>{fighter.name}</strong>
                                {fighter.summons.length > 0 && (
                                  <span className="hud-micro-tag">+{fighter.summons.join(', ')}</span>
                                )}
                              </div>
                              <div className="fighter-numbers">
                                <strong>{fmt(val)}</strong>
                                <span className="fighter-pct">{pct}%</span>
                                {metric === 'damage' && fighter.turnsPlayed > 0 && (
                                  <small>{fmt(fighter.avgDamagePerTurn)}/t · {fighterCritPct}% crit</small>
                                )}
                              </div>
                            </button>

                            <div className="hud-track">
                              {metric === 'damage' && elementSum > 0 ? (
                                <div className="hud-stacked-fill" style={{ width: `${barWidth}%` }}>
                                  {elementEntries.map(([el, dmg]) => (
                                    <span
                                      key={el}
                                      style={{
                                        width: `${(dmg / elementSum) * 100}%`,
                                        background: ELEMENT_COLORS[el] ?? 'var(--accent)',
                                      }}
                                      title={`${elementLabels[el] ?? el}: ${fmt(dmg)} PdV`}
                                    />
                                  ))}
                                </div>
                              ) : (
                                <div
                                  className="hud-fill"
                                  style={{
                                    width: `${barWidth}%`,
                                    background: metric === 'healing'
                                      ? 'var(--el-heal)'
                                      : metric === 'armor'
                                        ? 'var(--el-armor)'
                                        : metric === 'taken'
                                          ? 'var(--el-fire)'
                                          : 'var(--accent)',
                                  }}
                                />
                              )}
                            </div>

                            {isOpen && (
                              <div className="fighter-detail">
                                {fighter.spells.length > 0 && (
                                  <div>
                                    <h4>Desglose por hechizo</h4>
                                    <div className="spell-table">
                                      {fighter.spells.map(sp => {
                                        const avgHit = sp.hits > 0 ? Math.round(sp.damage / sp.hits) : 0;
                                        const spCrit = sp.casts > 0 ? Math.round((sp.castCrits / sp.casts) * 100) : 0;
                                        const topEl = Object.entries(sp.elements).sort((a, b) => b[1] - a[1])[0]?.[0];
                                        return (
                                          <div className="spell-row" key={sp.spell}>
                                            <div className="spell-name">
                                              <span
                                                className="el-dot"
                                                style={{ background: topEl ? (ELEMENT_COLORS[topEl] ?? 'var(--accent)') : 'var(--muted)' }}
                                              />
                                              <strong>{sp.spell}</strong>
                                              <small>{formatCount(sp.casts, 'uso', 'usos')}{spCrit > 0 ? ` · ${spCrit}% crit` : ''}</small>
                                            </div>
                                            <div className="spell-stats">
                                              {sp.damage > 0 && <strong>{fmt(sp.damage)} PdV <small>({fmt(avgHit)}/golpe)</small></strong>}
                                              {sp.healing > 0 && <span className="heal-txt">+{fmt(sp.healing)} cura</span>}
                                              {sp.armor > 0 && <span className="armor-txt">+{fmt(sp.armor)} arm.</span>}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                {fighter.turns.length > 0 && (
                                  <div>
                                    <h4>Rotación por turno ({fighter.turns.length})</h4>
                                    <div className="turn-timeline">
                                      {fighter.turns.slice(-10).map(turn => (
                                        <div className="turn-card" key={turn.turnNumber}>
                                          <span className="turn-badge">T{turn.round ?? turn.turnNumber}</span>
                                          <div className="turn-spells">{turn.spells.join(' → ') || 'Sin hechizos'}</div>
                                          <strong>{fmt(turn.damage)} PdV</strong>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="empty">No hay registros en esta métrica para el combate seleccionado.</p>
                  )}

                  {activeFight.recentHits.length > 0 && (
                    <div className="combat-subsection">
                      <h3>Registro reciente de impactos</h3>
                      <div className="hit-feed">
                        {activeFight.recentHits.slice(-14).reverse().map(hit => (
                          <div className="hit-feed-row" key={hit.index}>
                            <span
                              className="el-dot"
                              style={{ background: hit.element ? (ELEMENT_COLORS[hit.element] ?? 'var(--accent)') : 'var(--muted)' }}
                            />
                            <div className="hit-feed-main">
                              <strong>{hit.caster}</strong>
                              <span> → {hit.target}</span>
                              {hit.spell && <small> · {hit.spell}</small>}
                              {hit.blocked && <span className="hud-micro-tag">Anticipación</span>}
                            </div>
                            <strong className="hit-amount">-{fmt(hit.amount)}</strong>
                            <button
                              type="button"
                              className="button ghost compact"
                              onClick={() => {
                                setObserved(String(hit.amount));
                                setView('calculator');
                                onStatus(`Daño observado (${fmt(hit.amount)} PdV) cargado en la calculadora de resistencia.`);
                              }}
                            >
                              Res.
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <div className="right-column">
                  {activeFight.elements.length > 0 && (
                    <section className="panel">
                      <div className="section-heading">
                        <h2><Flame size={17} /> Distribución elemental</h2>
                      </div>
                      <div className="combat-body">
                        <div className="hud-track tall">
                          <div className="hud-stacked-fill" style={{ width: '100%' }}>
                            {activeFight.elements.map(el => (
                              <span
                                key={el.element}
                                style={{
                                  width: `${(el.damage / Math.max(1, activeFight.totalDamage)) * 100}%`,
                                  background: ELEMENT_COLORS[el.element] ?? 'var(--accent)',
                                }}
                                title={`${elementLabels[el.element] ?? el.element}: ${fmt(el.damage)} PdV`}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="element-legend">
                          {activeFight.elements.map(el => {
                            const pct = Math.round((el.damage / Math.max(1, activeFight.totalDamage)) * 100);
                            return (
                              <div className="element-legend-item" key={el.element}>
                                <span className="el-dot" style={{ background: ELEMENT_COLORS[el.element] ?? 'var(--accent)' }} />
                                <span>{elementLabels[el.element] ?? el.element}</span>
                                <strong>{pct}%</strong>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </section>
                  )}

                  <section className="panel">
                    <div className="section-heading">
                      <h2><Crosshair size={17} /> Objetivos golpeados</h2>
                    </div>
                    {activeFight.targets.length > 0 ? (
                      <div className="item-list">
                        {activeFight.targets.slice(0, 8).map(target => (
                          <div className="result-item" key={target.name}>
                            <div>
                              <strong>{target.name}</strong>
                              <small>
                                -{fmt(target.damage)} PdV · {formatCount(target.hits, 'golpe', 'golpes')} · máx. {fmt(target.maxHit)}
                                {target.blocks > 0 ? ` · ${target.blocks} ant.` : ''}
                              </small>
                            </div>
                            <button
                              type="button"
                              className="button ghost compact"
                              onClick={() => {
                                setObserved(String(target.lastHit));
                                setView('calculator');
                                onStatus(`Último golpe a ${target.name} (${fmt(target.lastHit)} PdV) cargado en la calculadora.`);
                              }}
                            >
                              Estimar Res.
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="empty">Sin objetivos registrados todavía.</p>
                    )}
                  </section>

                  <section className="panel">
                    <div className="section-heading">
                      <h2><Trophy size={17} /> Recompensas y Diario</h2>
                    </div>
                    <div className="combat-body">
                      {activeFight.xp.length > 0 && (
                        <div className="reward-list">
                          {activeFight.xp.map(row => (
                            <div className="totals" key={row.target}>
                              <span>XP · {row.target}</span>
                              <strong>+{row.amount.toLocaleString('es-CO')}</strong>
                            </div>
                          ))}
                        </div>
                      )}
                      {activeFight.kamas > 0 && (
                        <div className="totals">
                          <span><Coins size={13} className="inline-icon" /> Kamas ganados</span>
                          <strong>{currency(activeFight.kamas)}</strong>
                        </div>
                      )}
                      {activeFight.loot.length > 0 && (
                        <div className="round-chips">
                          {activeFight.loot.map(item => (
                            <span className="tag" key={item.item}>{fmt(item.quantity)}× {item.item}</span>
                          ))}
                        </div>
                      )}
                      {onSaveToJournal && (
                        <div className="journal-handoff">
                          <label className="field">
                            <span>Nombre de mazmorra o zona</span>
                            <input
                              type="text"
                              maxLength={80}
                              value={sessionLabel}
                              onChange={event => setSessionLabel(event.target.value)}
                              placeholder="Ej. Brecha Moon 171, Jalató Real…"
                            />
                          </label>
                          <button
                            type="button"
                            className="button primary compact"
                            disabled={savingJournal}
                            onClick={() => void saveActiveFightToJournal()}
                          >
                            <BookOpen size={14} /> {savingJournal ? 'Guardando…' : 'Guardar combate en Diario'}
                          </button>
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </>
          ) : (
            <section className="panel combat-empty-hero">
              <div className="combat-empty-emblem">
                <Swords size={34} />
              </div>
              <h2>Centro táctico de combate Wakfu 1.94</h2>
              <p>
                {desktop
                  ? 'Pulsa «Conectar en vivo» para seguir tus combates, daño por hechizo, invocaciones, curas, armadura y botín en tiempo real desde wakfu_chat.log.'
                  : 'Carga tu archivo wakfu_chat.log o prueba un combate de ejemplo para ver el medidor de DPS por hechizo, elementos y línea de turnos.'}
              </p>
              <div className="ledger-actions">
                {desktop ? (
                  <>
                    <button type="button" className="button primary" onClick={() => void toggleLiveSession()}>
                      <Radio size={15} /> Conectar en vivo con Wakfu
                    </button>
                    <button type="button" className="button secondary" onClick={readActiveLog}>
                      <Activity size={15} /> Analizar log actual completo
                    </button>
                  </>
                ) : (
                  <label className="button primary import">
                    <ArrowDownToLine size={15} /> <span>Cargar wakfu_chat.log</span>
                    <input type="file" accept=".log,.txt,text/plain" onChange={loadFile} />
                  </label>
                )}
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => {
                    setRawLog(sampleRichFightLog);
                    void runParser(sampleRichFightLog);
                  }}
                >
                  <Sparkles size={15} /> Ver combate de ejemplo
                </button>
              </div>
            </section>
          )}
        </>
      )}

      {view === 'calculator' && (
        <div className="columns">
          <section className="panel purchase">
            <div className="section-heading">
              <div>
                <h2><Calculator size={19} /> Daño y resistencia inversa</h2>
                <p>Calcula daño exacto o estima la resistencia del objetivo desde un golpe observado.</p>
              </div>
            </div>
            <div className="formula-form">
              <div className="log-controls">
                <label className="field"><span>Daño base</span><input type="number" step="any" value={baseDamage} onChange={e => setBaseDamage(e.target.value)} /></label>
                <label className="field"><span>Dominio total</span><input type="number" step="1" value={mastery} onChange={e => setMastery(e.target.value)} /></label>
                <label className="field"><span>Daños finales (%)</span><input type="number" step="1" value={finalDamage} onChange={e => setFinalDamage(e.target.value)} /></label>
                <label className="field">
                  <span>Posición</span>
                  <select value={position} onChange={e => setPosition(e.target.value as 'front' | 'side' | 'rear')}>
                    <option value="front">Frente (×1.0)</option>
                    <option value="side">Lado (×1.1)</option>
                    <option value="rear">Espalda (×1.25)</option>
                  </select>
                </label>
                <label className="field"><span>Res. objetivo (%)</span><input type="number" min={-100} max={90} value={targetRes} onChange={e => setTargetRes(e.target.value)} /></label>
                <label className="field"><span>Daño observado</span><input type="number" step="any" value={observed} onChange={e => setObserved(e.target.value)} placeholder="PdV del log" /></label>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={critical} onChange={e => setCritical(e.target.checked)} />
                <span>Golpe crítico (×1.25)</span>
              </label>
            </div>
            <div className="totals">
              <span>Daño esperado (sin redondeo)</span>
              <strong>{attackOut.expectedDamage !== null ? `${decimal.format(attackOut.expectedDamage)} PdV` : '—'}</strong>
            </div>
            <div className="totals">
              <span>Resistencia estimada</span>
              <strong>{attackOut.estimatedResistance !== null ? `${decimal.format(attackOut.estimatedResistance)}%` : '—'}</strong>
            </div>
          </section>

          <section className="panel purchase">
            <div className="section-heading">
              <div>
                <h2><Shield size={19} /> Supervivencia y EHP</h2>
                <p>Convierte resistencia plana a % real y calcula puntos de vida efectivos.</p>
              </div>
            </div>
            <div className="formula-form">
              <div className="journal-row">
                <label className="field"><span>PdV totales</span><input type="number" min={1} value={totalHp} onChange={e => setTotalHp(e.target.value)} /></label>
                <label className="field"><span>Res. plana</span><input type="number" value={flatRes} onChange={e => setFlatRes(e.target.value)} /></label>
                <label className="field"><span>Parada (%)</span><input type="number" min={0} max={100} value={blockChance} onChange={e => setBlockChance(e.target.value)} /></label>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={expertBlock} onChange={e => setExpertBlock(e.target.checked)} />
                <span>Parada experta (−32% daño al parar)</span>
              </label>
            </div>
            <div className="totals">
              <span>Resistencia real</span>
              <strong>{ehpOut ? `${ehpOut.resistancePercent}%` : '—'}</strong>
            </div>
            <div className="totals">
              <span>EHP estimado</span>
              <strong>{ehpOut?.ehp ? `${fmt(Math.round(ehpOut.ehp))} PdV` : '—'}</strong>
            </div>
            {ehpOut?.nextPercent && ehpOut.flatForNextPercent !== null && (
              <div className="totals">
                <span>Para llegar a {ehpOut.nextPercent}%</span>
                <strong>{fmt(ehpOut.flatForNextPercent)} plana (+{fmt(Math.max(0, ehpOut.flatForNextPercent - Number(flatRes || 0)))})</strong>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
