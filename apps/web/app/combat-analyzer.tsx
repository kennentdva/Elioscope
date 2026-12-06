'use client';

import { Activity, ArrowDownToLine, BookOpen, Calculator, Crosshair, Flame, Heart, Pause, Play, Radio, RotateCcw, Shield, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Stat } from './builder-controls';
import { loadEngine, type DungeonEntry } from './builder-data';
import { createDungeonEntry, fmt, formatCount } from './builder-logic';
import {
  analyzeCombatText,
  buildSessionJournalInput,
  computeAttackMetrics,
  computeSurvivability,
  elementLabels,
  sampleCombatLog,
  truncateLogPreview,
  type CombatReport,
} from './combat-logic';

const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 });

export function CombatAnalyzer({
  onStatus,
  onSaveToJournal,
}: {
  onStatus: (message: string) => void;
  onSaveToJournal?: (entry: DungeonEntry) => Promise<void>;
}) {
  const [rawLog, setRawLog] = useState('');
  const [truncatedPreview, setTruncatedPreview] = useState(false);
  const [report, setReport] = useState<CombatReport | null>(null);
  const [parsing, setParsing] = useState(false);
  const [desktop, setDesktop] = useState(false);
  const [liveActive, setLiveActive] = useState(false);
  const [sessionLabel, setSessionLabel] = useState('Sesión en vivo');
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [savingJournal, setSavingJournal] = useState(false);
  const liveOffset = useRef<number | null>(null);
  const liveBuffer = useRef('');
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
          if (!cancelled) setReport(analyzeCombatText(engine, liveBuffer.current));
        }
      } catch (error) {
        if (!cancelled) {
          setLiveActive(false);
          onStatus(`Sesión en vivo pausada. ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    };
    const timer = window.setInterval(() => { void poll(); }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [liveActive, onStatus]);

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
        setSessionStartedAt(Date.now());
      }
      setLiveActive(true);
      onStatus('Sesión en vivo activa: leyendo nuevas líneas de combate cada 3 s.');
    } catch (error) {
      onStatus(`No se pudo iniciar la sesión en vivo. ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async function resetLiveSession() {
    const bridge = window.__TAURI__;
    liveBuffer.current = '';
    setRawLog('');
    setTruncatedPreview(false);
    setReport(null);
    setSessionStartedAt(liveActive ? Date.now() : null);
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

  async function saveReportToJournal() {
    if (!report || !onSaveToJournal || savingJournal) return;
    setSavingJournal(true);
    try {
      const elapsedMin = sessionStartedAt ? Math.max(1, Math.round((Date.now() - sessionStartedAt) / 60_000)) : 0;
      const entry = createDungeonEntry(buildSessionJournalInput(report, elapsedMin, sessionLabel));
      await onSaveToJournal(entry);
    } catch (error) {
      onStatus(`No se pudo guardar en el diario. ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setSavingJournal(false);
    }
  }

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
      onStatus('Pega líneas de combate o selecciona tu archivo wakfu_chat.log.');
      return;
    }
    setParsing(true);
    try {
      const engine = await loadEngine();
      const next = analyzeCombatText(engine, text);
      setReport(next);
      onStatus(
        next.hitCount > 0 || next.castCount > 0
          ? `Combate analizado · ${formatCount(next.hitCount, 'golpe', 'golpes')} (${fmt(next.totalDamage)} PdV) · ${formatCount(next.castCount, 'lanzamiento', 'lanzamientos')}.`
          : next.eventCount > 0
            ? formatCount(next.eventCount, 'evento de combate reconocido', 'eventos de combate reconocidos')
            : 'No se reconocieron líneas válidas de combate en el texto proporcionado.',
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
        setReport(null);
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

  return (
    <div className="section-stack">
      <div className="stats-grid market-stats">
        <Stat icon={<Flame size={15} />} label="Daño analizado" value={report ? `${fmt(report.totalDamage)} PdV` : '—'} detail={report ? formatCount(report.hitCount, 'golpe', 'golpes') : 'Sin analizar'} />
        <Stat icon={<Activity size={15} />} label="Turnos detectados" value={report ? fmt(report.rounds.filter(round => round.round !== null).length) : '—'} detail={report ? formatCount(report.eventCount, 'evento válido', 'eventos válidos') : 'ES / EN / FR / PT'} />
        <Stat icon={<Crosshair size={15} />} label="Resistencia estimada" value={attackOut.estimatedResistance !== null ? `${decimal.format(attackOut.estimatedResistance)}%` : '—'} detail="Desde daño observado" />
        <Stat icon={<Heart size={15} />} label="EHP efectivo" value={ehpOut?.ehp ? fmt(Math.round(ehpOut.ehp)) : '—'} detail={ehpOut ? `${ehpOut.resistancePercent}% resistencia` : 'FormulasEngine'} />
      </div>

      <div className="columns">
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2><Activity size={19} /> Analizador de combate (WASM)</h2>
              <p>Parseo pasivo local de <code>wakfu_chat.log</code> (ES, EN, FR, PT). Daños sin origen probado quedan sin atribuir.</p>
            </div>
          </div>
          <div className="combat-body">
            <label className="field">
              <span>Líneas de combate</span>
              <textarea
                rows={6}
                className="log-textarea"
                aria-label="Líneas de combate de wakfu_chat.log"
                placeholder="Pega aquí fragmentos de [Información (combate)] o carga tu archivo wakfu_chat.log…"
                value={rawLog}
                onChange={event => {
                  setRawLog(event.target.value);
                  setTruncatedPreview(false);
                }}
              />
            </label>
            {truncatedPreview && (
              <p className="callout" role="note">
                El informe actual analizó el archivo completo; el cuadro muestra solo el tramo final (hasta 50.000 caracteres). Si pulsas «Analizar combate», se analizará únicamente este fragmento.
              </p>
            )}
            <div className="ledger-actions">
              <button type="button" className="button primary" disabled={parsing} onClick={() => runParser(rawLog)}>
                <Play size={15} /> {parsing ? 'Analizando…' : 'Analizar combate'}
              </button>
              {desktop && (
                <>
                  <button type="button" className={liveActive ? 'button primary' : 'button secondary'} onClick={() => void toggleLiveSession()}>
                    {liveActive ? <Pause size={15} /> : <Radio size={15} />}
                    {liveActive ? 'Pausar sesión en vivo' : 'Iniciar sesión en vivo'}
                  </button>
                  <button type="button" className="button secondary" disabled={parsing || liveActive} onClick={readActiveLog}>
                    <Activity size={15} /> Leer registro completo
                  </button>
                  {(liveActive || sessionStartedAt !== null) && (
                    <button type="button" className="button ghost" onClick={() => void resetLiveSession()}>
                      <RotateCcw size={15} /> Reiniciar sesión
                    </button>
                  )}
                </>
              )}
              <label className="button secondary import">
                <ArrowDownToLine size={15} /> <span>Cargar wakfu_chat.log</span>
                <input type="file" accept=".log,.txt,text/plain" onChange={loadFile} aria-label="Cargar archivo de combate wakfu_chat.log" />
              </label>
              <button
                type="button"
                className="button ghost"
                disabled={parsing}
                onClick={() => {
                  setRawLog(sampleCombatLog);
                  setTruncatedPreview(false);
                  void runParser(sampleCombatLog);
                }}
              >
                <Sparkles size={15} /> Cargar ejemplo
              </button>
            </div>
            {report && onSaveToJournal && (
              <div className="ledger-actions">
                <label className="field">
                  <span>Etiqueta para el diario</span>
                  <input
                    type="text"
                    maxLength={80}
                    value={sessionLabel}
                    onChange={event => setSessionLabel(event.target.value)}
                    placeholder="Ej. Brecha Moon 171"
                  />
                </label>
                <button
                  type="button"
                  className="button secondary"
                  disabled={savingJournal}
                  onClick={() => void saveReportToJournal()}
                >
                  <BookOpen size={15} /> {savingJournal ? 'Guardando…' : 'Guardar resumen en Diario'}
                </button>
              </div>
            )}
          </div>

          {report && report.support.length > 0 && (
            <div className="combat-subsection">
              <h3>Curación, armadura y XP por receptor</h3>
              <div className="item-list">
                {report.support.map(row => (
                  <div className="result-item" key={row.target}>
                    <strong>{row.target}</strong>
                    <span>{fmt(row.healing)} PdV curados · {fmt(row.armor)} armadura · {row.experience.toLocaleString('es-CO')} XP</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {report && (report.turnSignals.carried > 0 || report.turnSignals.skipped > 0) && (
            <div className="combat-subsection">
              <h3>Señales de turno del registro</h3>
              <p>{formatCount(report.turnSignals.carried, 'aviso de tiempo devuelto', 'avisos de tiempo devuelto')} · {formatCount(report.turnSignals.skipped, 'turno pasado', 'turnos pasados')}</p>
            </div>
          )}

          {report && report.castCount > 0 && (
            <div className="combat-subsection">
              <h3>Hechizos lanzados</h3>
              <p>{formatCount(report.castCount, 'lanzamiento reconocido', 'lanzamientos reconocidos')}{report.casts.length > 20 ? ' · 20 combinaciones más frecuentes' : ''}</p>
              <div className="item-list">
                {report.casts.slice(0, 20).map(cast => (
                  <div className="result-item" key={JSON.stringify([cast.caster, cast.spell])}>
                    <div><strong>{cast.spell}</strong><small>{cast.caster}</small></div>
                    <span>{formatCount(cast.count, 'lanzamiento', 'lanzamientos')} · {formatCount(cast.critical, 'crítico', 'críticos')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {report && report.hitCount > 0 && (
            <>
              <div className="combat-subsection">
                <h3>Daño por origen</h3>
                {report.bySource.map(entry => {
                  const pct = report.totalDamage > 0 ? Math.round((entry.damage / report.totalDamage) * 100) : 0;
                  return (
                    <div className="meter-row" key={entry.name}>
                      <div className="meter-head">
                        <strong>{entry.name}</strong>
                        <span>{fmt(entry.damage)} PdV · {pct}% ({formatCount(entry.hits, 'golpe', 'golpes')})</span>
                      </div>
                      <div className="meter-track"><div className="meter-fill" style={{ width: `${pct}%` }} /></div>
                    </div>
                  );
                })}
              </div>

              <div className="combat-subsection">
                <h3>Daño por turno</h3>
                <div className="round-chips">
                  {report.rounds.map(r => (
                    <span className="tag" key={`${r.combat}:${r.round}`}>
                      Combate {r.combat} · {r.round === null ? 'Turno sin detectar' : `Turno ${r.round}`} · {fmt(r.damage)} PdV
                    </span>
                  ))}
                </div>
              </div>

              <div className="combat-subsection">
                <h3>Últimos golpes</h3>
              </div>
              <div className="item-list">
                {report.hits.slice(-12).reverse().map(hit => (
                  <div className="result-item" key={hit.index}>
                    <div>
                      <strong>{hit.target} · -{fmt(hit.amount)} PdV</strong>
                      <small>
                        Combate {hit.combat} · {hit.round === null ? 'Turno sin detectar' : `T${hit.round}`} · {hit.source}
                        {hit.element ? ` · ${elementLabels[hit.element] ?? hit.element}` : ''}
                        {hit.effect ? ` · ${hit.effect}` : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="button ghost compact"
                      onClick={() => {
                        setObserved(String(hit.amount));
                        onStatus(`Daño observado (${fmt(hit.amount)} PdV) cargado en el estimador de resistencia.`);
                      }}
                    >
                      Estimar res.
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>

        <div className="right-column">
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
      </div>
    </div>
  );
}
