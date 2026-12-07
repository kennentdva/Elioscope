//! Embedded sleek floating transparent HUD & OBS Browser Source UI.
//! Adapted from TakTik's K1 "Énergie Wakfu" floating chamfered overlay (MIT, Copyright (c) 2026 Utruna)
//! with Elioscope upgrades:
//! - Fully coherent Turn vs Fight mode across counter, heals/armor, elemental strip, and team bars
//! - Vibrant elemental color bars with high-contrast legible numbers
//! - Passive click-through-safe spell hover tooltips driven by Rust GetCursorPos

pub const HUD_HTML: &str = r#"<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="referrer" content="no-referrer" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Elioscope HUD</title>
<style>
  :root {
    --td-rgb: 67, 209, 193;
    --td-light: 175, 245, 237;
    --heal-rgb: 255, 92, 138;
    --heal-light: 255, 184, 203;
    --armor-rgb: 52, 210, 123;
    --armor-light: 174, 242, 202;
    --hud-opacity: 0.94;
    --hud-scale: 1;
    --font-scale: 1;
    --icon-scale: 1;
    --panel-w: calc(264px * var(--font-scale));
  }
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body {
    background: transparent !important;
    color: #f4f4f6;
    font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  /* The root sits at the right edge and scales from its top-right corner,
     so a scale below or above 100% never pushes content out of the window. */
  body.ingame { display: flex; justify-content: flex-end; align-items: flex-start; }
  #root {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    padding: 4px;
    flex-shrink: 0;
    transform-origin: top right;
    transform: scale(var(--hud-scale));
  }
  /* Free size: the window size is chosen by the person and the content flows inside. */
  body.sized { width: 100vw; height: 100vh; }
  body.sized #root {
    width: calc(100vw / var(--hud-scale));
    height: calc(100vh / var(--hud-scale));
    overflow: hidden;
  }
  body.sized #root { --panel-w: 100%; }
  body.sized .spell-tip, body.sized .reader-note { max-width: 100%; }

  /* Resize grip, bottom-right corner (in-game only). */
  .grip {
    display: none;
    position: fixed;
    right: 1px;
    bottom: 1px;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    opacity: 0.55;
    background:
      linear-gradient(135deg, transparent 45%, rgba(230, 238, 242, 0.9) 45% 55%, transparent 55%),
      linear-gradient(135deg, transparent 70%, rgba(230, 238, 242, 0.9) 70% 80%, transparent 80%);
    border-radius: 0 0 4px 0;
  }
  body.ingame .grip { display: block; }
  .grip:hover { opacity: 1; }

  /* Ultra-slim translucent control pill (in-game only, invisible in OBS) */
  .bar {
    display: none;
    align-items: center;
    gap: 4px;
    padding: 2px 5px;
    border-radius: 6px;
    background: rgba(12, 16, 20, 0.78);
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-size: calc(10px * var(--font-scale));
    color: #b4c2c9;
  }
  body.ingame .bar { display: inline-flex; }
  .drag {
    cursor: grab;
    padding: 1px 4px;
    color: #e6eef2;
    font-weight: 700;
    letter-spacing: 1px;
  }
  .drag:hover { color: #43d1c1; }
  .sep { width: 1px; height: 10px; background: rgba(255, 255, 255, 0.14); }
  .pill {
    border: 0;
    background: transparent;
    color: #b4c2c9;
    font-size: calc(10px * var(--font-scale));
    font-weight: 600;
    padding: 2px 5px;
    border-radius: 4px;
    cursor: pointer;
  }
  .pill:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }
  .pill.on { color: #43d1c1; }

  /* Floating K1 lead row */
  .lead-row { display: flex; align-items: stretch; gap: 6px; width: var(--panel-w); }
  .lead-row .k1-counter { flex: 1; min-width: 0; }

  .k1-counter {
    position: relative;
    min-width: calc(122px * var(--font-scale));
    height: calc(44px * var(--font-scale));
    filter: drop-shadow(0 0 6px rgba(var(--td-rgb), 0.36));
    opacity: var(--hud-opacity);
    transition: opacity 160ms ease;
  }
  .k1-counter.stale { opacity: calc(var(--hud-opacity) * 0.78); }
  .k1-counter.hit { animation: k1-flare 0.45s ease-out; }
  @keyframes k1-flare {
    from { filter: drop-shadow(0 0 14px rgba(var(--td-rgb), 0.85)); }
    to { filter: drop-shadow(0 0 6px rgba(var(--td-rgb), 0.36)); }
  }
  .k1-frame, .k1-fill { position: absolute; pointer-events: none; }
  .k1-frame {
    inset: 0;
    clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
    background: linear-gradient(135deg, rgb(var(--td-light)), rgb(var(--td-rgb)) 52%, rgb(var(--td-light)));
  }
  .k1-fill {
    inset: 1.5px;
    clip-path: polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px);
    background: radial-gradient(120% 140% at 100% 0%, rgba(var(--td-rgb), 0.28), rgba(10, 12, 16, 0.94) 64%);
  }
  .k1-body {
    position: relative;
    height: 100%;
    padding: 0 12px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: flex-end;
    gap: 1px;
    min-width: 0;
  }
  .k1-tag {
    font: 600 calc(9px * var(--font-scale)) / 1.1 "IBM Plex Mono", Consolas, monospace;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: rgb(var(--td-light));
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }
  .k1-val {
    font: 700 calc(18px * var(--font-scale)) / 1.1 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    color: #f4f4f6;
    white-space: nowrap;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  }

  /* Compact Heal (pink) & Armor (emerald) micro-badges */
  .support-col {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    opacity: var(--hud-opacity);
  }
  .support-col[hidden] { display: none; }
  .sp {
    position: relative;
    height: calc(20px * var(--font-scale));
    min-width: calc(72px * var(--font-scale));
    filter: drop-shadow(0 0 3px rgba(var(--sp-rgb), 0.3));
  }
  .sp[hidden] { display: none; }
  .sp-heal { --sp-rgb: var(--heal-rgb); --sp-light: var(--heal-light); }
  .sp-armor { --sp-rgb: var(--armor-rgb); --sp-light: var(--armor-light); }
  .sp-frame, .sp-fill { position: absolute; pointer-events: none; }
  .sp-frame {
    inset: 0;
    clip-path: polygon(4px 0, calc(100% - 4px) 0, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 0 calc(100% - 4px), 0 4px);
    background: linear-gradient(135deg, rgb(var(--sp-light)), rgb(var(--sp-rgb)) 52%, rgb(var(--sp-light)));
  }
  .sp-fill {
    inset: 1.5px;
    clip-path: polygon(3px 0, calc(100% - 3px) 0, 100% 3px, 100% calc(100% - 3px), calc(100% - 3px) 100%, 3px 100%, 0 calc(100% - 3px), 0 3px);
    background: radial-gradient(120% 160% at 100% 0%, rgba(var(--sp-rgb), 0.28), rgba(10, 12, 16, 0.94) 64%);
  }
  .sp-body {
    position: relative;
    height: 100%;
    padding: 0 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
    font: 700 calc(11px * var(--font-scale)) / 1 "IBM Plex Sans", system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    color: #f4f4f6;
  }
  .sp-body svg { width: 10px; height: 10px; color: rgb(var(--sp-light)); flex-shrink: 0; }

  /* Class emblem square */
  .lead-icon {
    width: calc(44px * var(--icon-scale));
    height: calc(44px * var(--icon-scale));
    border-radius: 6px;
    border: 2px solid rgba(var(--td-rgb), 0.68);
    background: rgba(14, 18, 22, 0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    flex-shrink: 0;
    opacity: var(--hud-opacity);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  }
  .lead-icon img { width: calc(38px * var(--icon-scale)); height: calc(38px * var(--icon-scale)); object-fit: contain; display: block; }
  .lead-icon img.round { width: 100%; height: 100%; object-fit: cover; }
  .m-who img.round { border-radius: 50%; padding: 0; object-fit: cover; }
  .lead-icon .ph { font: 700 13px / 1 "IBM Plex Mono", monospace; color: #c8d6dc; }

  /* Direct / indirect split and previous turn */
  .split-row { display: flex; gap: 5px; width: var(--panel-w); opacity: var(--hud-opacity); }
  .split-row[hidden] { display: none; }
  .split-chip {
    display: flex; align-items: center; gap: 6px; min-width: 0;
    padding: 3px 7px; border-radius: 5px;
    background: rgba(12, 16, 20, 0.88); border: 1px solid rgba(255, 255, 255, 0.12);
    font: 600 calc(10px * var(--font-scale)) / 1.2 "IBM Plex Mono", Consolas, monospace;
    color: #c9d6dc; white-space: nowrap; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  }
  .split-chip.grow { flex: 1; justify-content: space-between; }
  .split-chip b { color: #ffffff; font-weight: 700; font-variant-numeric: tabular-nums; }
  .split-chip .ind b { color: #f2ad4e; }
  .split-chip.prev { border-color: rgba(var(--td-rgb), 0.45); }
  .split-chip.prev[hidden] { display: none; }

  /* Floating spell combo strip */
  .combo-strip {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    flex-wrap: wrap;
    width: var(--panel-w);
  }
  .combo-strip[hidden] { display: none; }
  .cast-tile {
    position: relative;
    width: calc(36px * var(--icon-scale));
    height: calc(36px * var(--icon-scale));
    padding: 2px;
    border-radius: 6px;
    background: rgba(16, 20, 24, 0.9);
    border: 1.5px solid rgba(67, 209, 193, 0.72);
    overflow: hidden;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    opacity: var(--hud-opacity);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    transition: transform 120ms ease, box-shadow 120ms ease, border-color 120ms ease;
  }
  .cast-tile.crit { border-color: #f2ad4e; box-shadow: 0 0 10px rgba(242, 173, 78, 0.48); }
  .cast-tile.older { opacity: calc(var(--hud-opacity) * 0.82); }
  .cast-tile.hovered {
    transform: translateY(-2px) scale(1.08);
    border-color: #ffffff;
    box-shadow: 0 0 14px rgba(67, 209, 193, 0.85);
    opacity: 1;
  }
  .cast-tile img { width: 100%; height: 100%; object-fit: cover; border-radius: 4px; display: block; }
  .cast-fb { font: 700 calc(10px * var(--font-scale)) / 1 "IBM Plex Mono", monospace; color: #b4c2c9; }

  /* Click-through-safe hover spell tooltip */
  .spell-tip {
    position: absolute;
    right: 4px;
    z-index: 5;
    width: min(var(--panel-w), calc(264px * var(--font-scale)));
    padding: 9px 10px;
    border-radius: 8px;
    background: rgba(12, 17, 21, 0.96);
    border: 1px solid rgba(67, 209, 193, 0.62);
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.62);
    display: flex;
    flex-direction: column;
    gap: 5px;
    pointer-events: none;
  }
  .spell-tip[hidden] { display: none; }
  .tip-head { display: flex; align-items: center; gap: 8px; }
  .tip-head img { width: calc(26px * var(--icon-scale)); height: calc(26px * var(--icon-scale)); border-radius: 5px; border: 1px solid rgba(255,255,255,0.2); flex-shrink: 0; }
  .tip-title-wrap { min-width: 0; flex: 1; }
  .tip-name { font-size: calc(12px * var(--font-scale)); font-weight: 700; color: #f4f7f8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tip-sub { font-size: calc(10px * var(--font-scale)); color: #8fa1a9; }
  .tip-crit { font-family: "IBM Plex Mono", monospace; font-size: calc(9.5px * var(--font-scale)); font-weight: 700; color: #f2ad4e; }
  .tip-stats {
    display: flex; flex-wrap: wrap; gap: 6px;
    padding: 4px 6px; border-radius: 5px;
    background: rgba(24, 33, 39, 0.9);
    font-family: "IBM Plex Mono", Consolas, monospace;
    font-size: calc(10px * var(--font-scale)); color: #d6e4ea;
  }
  .tip-desc { font-size: calc(10.5px * var(--font-scale)); line-height: 1.38; color: #c3cfd4; }

  /* Vibrant 6px elemental damage bar */
  .el-strip {
    width: var(--panel-w);
    height: 6px;
    margin-top: -2px;
    border-radius: 999px;
    background: rgba(10, 14, 18, 0.86);
    border: 1px solid rgba(255, 255, 255, 0.12);
    overflow: hidden;
    display: flex;
    opacity: var(--hud-opacity);
    box-shadow: 0 1px 6px rgba(0, 0, 0, 0.45);
  }
  .el-strip[hidden] { display: none; }
  .el-strip span { height: 100%; display: block; }

  /* Compact floating team bars with vivid elemental fill */
  .meter-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: var(--panel-w);
    opacity: var(--hud-opacity);
  }
  .meter-list[hidden] { display: none; }
  .m-row {
    position: relative;
    height: calc(23px * max(var(--font-scale), var(--icon-scale)));
    border-radius: 5px;
    background: rgba(12, 16, 20, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.12);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 7px;
    font-size: calc(11px * var(--font-scale));
  }
  .m-row.enemy { border-left: 3px solid rgba(255, 110, 96, 0.85); }
  .m-row.local .m-who span { color: rgb(var(--td-light)); }
  .m-head {
    display: flex; justify-content: space-between;
    font: 600 calc(9px * var(--font-scale)) / 1.2 "IBM Plex Mono", Consolas, monospace;
    letter-spacing: 0.1em; text-transform: uppercase; color: #9fb3bb;
    padding: 0 2px; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9);
  }
  .m-fill {
    position: absolute;
    inset: 0 auto 0 0;
    display: flex;
    opacity: 0.62;
    pointer-events: none;
    transition: width 140ms ease;
  }
  .m-fill span { height: 100%; display: block; }
  .m-who, .m-val {
    position: relative; z-index: 1;
    display: inline-flex; align-items: center; gap: 5px;
    text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
  }
  .m-who { min-width: 0; font-weight: 700; color: #ffffff; }
  .m-who { flex: 1; }
  .m-who span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .m-who img {
    width: calc(19px * var(--icon-scale)); height: calc(19px * var(--icon-scale)); object-fit: contain; flex-shrink: 0;
    border-radius: 4px; background: rgba(10, 14, 18, 0.72); padding: 1px;
  }
  .m-val { font-family: "IBM Plex Mono", Consolas, monospace; font-size: calc(10.5px * var(--font-scale)); font-variant-numeric: tabular-nums; color: #ffffff; font-weight: 700; }
  .m-pct { color: #d6e4ea; font-weight: 600; }
  .reader-note {
    width: var(--panel-w);
    padding: 5px 8px;
    border-radius: 6px;
    background: rgba(12, 18, 22, 0.88);
    border: 1px solid rgba(232, 195, 106, 0.55);
    color: #f1d88f;
    font-size: calc(11px * var(--font-scale));
    line-height: 1.35;
  }
  .reader-note[data-state="error"] { border-color: rgba(255, 122, 107, 0.7); color: #ffb0a6; }
  .reader-note[data-state="paused"] { border-color: rgba(166, 186, 196, 0.5); color: #c8d4da; }
</style>
</head>
<body>
<div id="root">
  <div id="bar" class="bar">
    <span id="drag" class="drag" title="Arrastrar HUD">⋮⋮</span>
    <span class="sep"></span>
    <button id="btn-mode" class="pill" title="Alternar Turno / Combate">Turno</button>
    <button id="btn-preset" class="pill" title="Cambiar vista: Simple / Cómoda / Completa">Cómoda</button>
    <button id="btn-side" class="pill" title="Luchadores en la lista: Aliados / Enemigos / Todos">Aliados</button>
    <button id="btn-recap" class="pill" title="Abrir Recap en Elioscope">Recap</button>
  </div>

  <div class="lead-row">
    <div id="lead-icon" class="lead-icon" title="Luchador activo">
      <span class="ph">W</span>
    </div>
    <div id="counter" class="k1-counter">
      <div class="k1-frame"></div>
      <div class="k1-fill"></div>
      <div class="k1-body">
        <span id="k1-tag" class="k1-tag">Turno</span>
        <span id="k1-val" class="k1-val">0</span>
      </div>
    </div>

    <div id="support" class="support-col" hidden>
      <div id="sp-heal" class="sp sp-heal" hidden>
        <div class="sp-frame"></div><div class="sp-fill"></div>
        <div class="sp-body">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7-4.4-9.5-8.5C.5 9 2.5 5 6.5 5c2.2 0 3.6 1.2 5.5 3.2C13.9 6.2 15.3 5 17.5 5c4 0 6 4 4 7.5C19 16.6 12 21 12 21z"/></svg>
          <span id="val-heal">0</span>
        </div>
      </div>
      <div id="sp-armor" class="sp sp-armor" hidden>
        <div class="sp-frame"></div><div class="sp-fill"></div>
        <div class="sp-body">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l8 3v6c0 5-3.5 9.5-8 11-4.5-1.5-8-6-8-11V5z"/></svg>
          <span id="val-armor">0</span>
        </div>
      </div>
    </div>

  </div>

  <div id="el-strip" class="el-strip" hidden></div>
  <div id="split" class="split-row" hidden>
    <div class="split-chip grow" title="Directo: daño de los hechizos lanzados. Indirecto: sangrados, venenos, glifos, balizas y pasivas, también los que golpean después del turno.">
      <span>Dir <b id="val-direct">0</b></span>
      <span class="ind">Ind <b id="val-indirect">0</b></span>
    </div>
    <div id="prev-chip" class="split-chip prev" title="Daño total del turno anterior, con lo que golpeó al inicio del turno enemigo">
      <span>Ant.</span><b id="val-prev">0</b>
    </div>
  </div>
  <div id="combo" class="combo-strip" hidden></div>
  <div id="meter" class="meter-list" hidden></div>
  <div id="spell-tip" class="spell-tip" hidden></div>
  <div id="reader-note" class="reader-note" role="status" hidden></div>
</div>
<div id="grip" class="grip" title="Arrastra para cambiar el tamaño. Doble clic: tamaño automático."></div>

<script>
(function() {
  const isIngame = location.search.includes('ingame');
  if (isIngame) document.body.classList.add('ingame');

  const fmt = new Intl.NumberFormat('es-CO');
  const root = document.getElementById('root');
  const bar = document.getElementById('bar');
  const counterEl = document.getElementById('counter');
  const k1Tag = document.getElementById('k1-tag');
  const k1Val = document.getElementById('k1-val');
  const supportEl = document.getElementById('support');
  const spHeal = document.getElementById('sp-heal');
  const spArmor = document.getElementById('sp-armor');
  const valHeal = document.getElementById('val-heal');
  const valArmor = document.getElementById('val-armor');
  const leadIcon = document.getElementById('lead-icon');
  const comboEl = document.getElementById('combo');
  const spellTip = document.getElementById('spell-tip');
  const elStrip = document.getElementById('el-strip');
  const splitEl = document.getElementById('split');
  const valDirect = document.getElementById('val-direct');
  const valIndirect = document.getElementById('val-indirect');
  const prevChip = document.getElementById('prev-chip');
  const valPrev = document.getElementById('val-prev');
  const meterEl = document.getElementById('meter');
  const readerNote = document.getElementById('reader-note');
  const btnMode = document.getElementById('btn-mode');
  const btnPreset = document.getElementById('btn-preset');
  const btnRecap = document.getElementById('btn-recap');
  const btnSide = document.getElementById('btn-side');
  const SIDE_NAMES = { allies: 'Aliados', enemies: 'Enemigos', all: 'Todos' };
  const sideOf = () => SIDE_NAMES[cfg.hudSide] ? cfg.hudSide : (cfg.onlyAllies === false ? 'all' : 'allies');
  const dragEl = document.getElementById('drag');
  const gripEl = document.getElementById('grip');

  const EL_COLORS = {
    fire: '#ff6438',
    water: '#2fb8ff',
    earth: '#65d654',
    air: '#b97aff',
    light: '#ffd84d',
    stasis: '#e35ee8',
    neutral: '#a6bac4',
    chromatic: '#43d1c1',
  };

  let cfg = {
    hudPreset: 'comfortable',
    counterMode: 'turn',
    showCombo: true,
    showMeter: false,
    showHeals: true,
    showArmor: true,
    onlyAllies: true,
    hudSide: null,
    hudOpacity: 0.94,
    hudScale: 1.0,
    hudFontScale: 1.0,
    hudIconScale: 1.0,
    hudWidth: null,
    hudHeight: null,
  };
  let latestSnapshot = null;
  let recentCasts = [];
  let hoveredIdx = null;
  let lastTotal = -1;

  function hudCall(path) {
    if (!isIngame) return;
    fetch(path, { headers: { 'x-elioscope-hud': '1' } }).catch(() => {});
  }

  function spellFightStats(fight, fighterName, spellName) {
    if (!fight || !Array.isArray(fight.fighters)) return null;
    const f = fight.fighters.find((x) => x.name === fighterName);
    if (!f || !Array.isArray(f.turns)) return null;
    let casts = 0, crits = 0, hits = 0, dmg = 0, heal = 0, armor = 0;
    for (const t of f.turns) {
      for (const sp of (t.spells || [])) {
        if (sp.name !== spellName) continue;
        casts++;
        if (sp.crit) crits++;
        for (const h of (sp.hits || [])) { hits++; dmg += h.amount || 0; }
        for (const h of (sp.heals || [])) { heal += h.amount || 0; }
        for (const s of (sp.shields || [])) { armor += s.amount || 0; }
      }
    }
    return { casts, crits, hits, dmg, heal, armor };
  }

  const isSized = () => Boolean(cfg.hudWidth && cfg.hudHeight);

  function reportGeometry() {
    if (!isIngame) return;
    // With a size chosen by resizing, the window keeps it and the content flows inside.
    if (!isSized()) {
      const rect = root.getBoundingClientRect();
      // The spell card floats over the content, so it may reach below the root.
      const bottom = spellTip.hidden ? rect.bottom : Math.max(rect.bottom, spellTip.getBoundingClientRect().bottom);
      const w = Math.max(160, Math.ceil(rect.width) + 8);
      const h = Math.max(60, Math.ceil(bottom - Math.min(rect.top, 0)) + 8);
      hudCall('/hud/size?w=' + w + '&h=' + h);
    }
    const gr = gripEl.getBoundingClientRect();
    hudCall(
      '/hud/grip-rect?x=' + Math.round(gr.left) + '&y=' + Math.round(gr.top) +
      '&w=' + Math.round(gr.width) + '&h=' + Math.round(gr.height)
    );
    const br = bar.getBoundingClientRect();
    if (br.width > 0 && br.height > 0) {
      hudCall(
        '/hud/controls-rect?x=' + Math.round(br.left) +
        '&y=' + Math.round(br.top) +
        '&w=' + Math.round(br.width) +
        '&h=' + Math.round(br.height)
      );
    }
    // One rectangle per spell tile, so hover works when the strip wraps into rows.
    const tiles = comboEl.hidden ? [] : Array.from(comboEl.children).map((tile) => {
      const r = tile.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map(Math.round).join(',');
    });
    hudCall('/hud/combo-rect?tiles=' + tiles.join(';'));
  }

  function render() {
    // Over the game, say why the counter is still empty instead of showing a bare zero.
    const reader = latestSnapshot && latestSnapshot.reader;
    const showNote = Boolean(isIngame && reader && reader.status !== 'receiving' && reader.message);
    readerNote.hidden = !showNote;
    if (showNote) {
      readerNote.textContent = reader.message;
      readerNote.dataset.state = reader.status;
    }
    document.documentElement.style.setProperty('--hud-opacity', String(cfg.hudOpacity ?? 0.94));
    document.documentElement.style.setProperty('--hud-scale', String(cfg.hudScale ?? 1.0));
    document.documentElement.style.setProperty('--font-scale', String(cfg.hudFontScale ?? 1.0));
    document.documentElement.style.setProperty('--icon-scale', String(cfg.hudIconScale ?? 1.0));
    document.body.classList.toggle('sized', isIngame && isSized());

    const presetNames = { simple: 'Simple', comfortable: 'Cómoda', complete: 'Completa' };
    const isTurnMode = cfg.counterMode === 'turn';
    btnPreset.textContent = presetNames[cfg.hudPreset] || 'Cómoda';
    btnMode.textContent = isTurnMode ? 'Turno' : 'Combate';
    btnMode.classList.toggle('on', isTurnMode);

    const fight = latestSnapshot && latestSnapshot.fight;
    const side = sideOf();
    btnSide.textContent = SIDE_NAMES[side];
    const allFighters = fight && Array.isArray(fight.fighters) ? fight.fighters : [];
    const allies = allFighters.filter((f) => f.isAlly);
    // The counter, emblem and support badges always follow the allies.
    const fighters = allies;
    const listed = allFighters.filter((f) => side === 'all' || (side === 'enemies' ? !f.isAlly : f.isAlly));

    const rowValue = (f) => isTurnMode ? (f.lastTurnDamage || 0) : (f.damage || 0);
    const rowElements = (f) => isTurnMode ? (f.lastTurnElements || []) : (f.elements || []);
    const sorted = [...fighters].sort((a, b) => rowValue(b) - rowValue(a));
    const listedSorted = [...listed].sort((a, b) => rowValue(b) - rowValue(a));

    const activeName = (latestSnapshot && latestSnapshot.turnOwner) || (sorted[0] && sorted[0].name) || null;
    const activeFighter = fighters.find((f) => f.name === activeName) || sorted[0] || null;
    const turnActive = Boolean(latestSnapshot && latestSnapshot.turnActive);

    // K1 counter (coherent with Turn vs Fight mode, never dropping to ugly 0 during mob turn)
    const attributed = !fight
      ? 0
      : isTurnMode
        ? (latestSnapshot.turnDamage || (activeFighter ? activeFighter.lastTurnDamage : 0) || 0)
        : (fight.totalDamage || 0);
    const useObserved = !!fight && attributed === 0 && fight.totalDamage === 0 && fight.observedDamage > 0;
    const val = useObserved ? fight.observedDamage : attributed;
    const tagBase = useObserved ? 'Daño observado' : isTurnMode ? (turnActive ? 'Turno' : 'Últ. turno') : 'Combate';
    k1Tag.textContent = isTurnMode && !useObserved && activeFighter ? tagBase + ' · ' + activeFighter.name : tagBase;
    k1Tag.title = k1Tag.textContent;
    k1Val.textContent = fight ? fmt.format(val) : '—';
    counterEl.classList.toggle('stale', isTurnMode && !turnActive && val > 0);
    if (lastTotal >= 0 && val > lastTotal) {
      counterEl.classList.remove('hit');
      void counterEl.offsetWidth;
      counterEl.classList.add('hit');
    }
    lastTotal = val;

    // Lead class emblem
    leadIcon.innerHTML = '';
    if (activeFighter && (activeFighter.portrait || activeFighter.classIcon)) {
      const img = document.createElement('img');
      img.src = activeFighter.portrait || activeFighter.classIcon;
      if (activeFighter.portrait) img.className = 'round';
      img.alt = activeFighter.name || '';
      img.referrerPolicy = 'no-referrer';
      img.onerror = () => {
        leadIcon.innerHTML = '<span class="ph">' + (activeFighter.name || 'W').slice(0, 2).toUpperCase() + '</span>';
      };
      leadIcon.appendChild(img);
      leadIcon.title = activeFighter.name;
    } else {
      const ph = document.createElement('span');
      ph.className = 'ph';
      ph.textContent = activeFighter ? activeFighter.name.slice(0, 2).toUpperCase() : 'W';
      leadIcon.appendChild(ph);
    }

    // Coherent Heal & Armor micro-badges (Turn vs Fight)
    const healAmt = !fight
      ? 0
      : isTurnMode
        ? (latestSnapshot.turnHeal || (activeFighter ? activeFighter.lastTurnHealing : 0) || 0)
        : (fight.totalHealing || 0);
    const armorAmt = !fight
      ? 0
      : isTurnMode
        ? (latestSnapshot.turnArmor || (activeFighter ? activeFighter.lastTurnArmor : 0) || 0)
        : (fight.totalArmor || 0);
    const showH = Boolean(cfg.showHeals && healAmt > 0);
    const showA = Boolean(cfg.showArmor && armorAmt > 0);
    spHeal.hidden = !showH;
    spArmor.hidden = !showA;
    supportEl.hidden = !(showH || showA);
    if (showH) valHeal.textContent = fmt.format(healAmt);
    if (showA) valArmor.textContent = fmt.format(armorAmt);

    // Floating spell combo strip
    // A wider HUD shows more spells: as many as fit in two rows.
    let castLimit = 6;
    if (isIngame && isSized()) {
      const scale = cfg.hudScale ?? 1.0;
      const pitch = (36 * (cfg.hudIconScale ?? 1.0) + 5) * scale;
      const perRow = Math.max(1, Math.floor((window.innerWidth - 8 * scale) / pitch));
      castLimit = Math.min(16, perRow * 2);
    }
    const casts = recentCasts.slice(-castLimit);
    if (cfg.showCombo && casts.length > 0) {
      comboEl.hidden = false;
      comboEl.innerHTML = '';
      casts.forEach((c, idx) => {
        const tile = document.createElement('div');
        tile.className =
          'cast-tile' +
          (c.crit ? ' crit' : '') +
          (idx < casts.length - 2 ? ' older' : '') +
          (hoveredIdx === idx ? ' hovered' : '');
        if (c.icon) {
          const img = document.createElement('img');
          img.src = c.icon;
          img.alt = c.spell || '';
          img.referrerPolicy = 'no-referrer';
          img.onerror = () => {
            img.remove();
            const fb = document.createElement('span');
            fb.className = 'cast-fb';
            fb.textContent = (c.spell || '?').slice(0, 2).toUpperCase();
            tile.appendChild(fb);
          };
          tile.appendChild(img);
        } else {
          const fb = document.createElement('span');
          fb.className = 'cast-fb';
          fb.textContent = (c.spell || '?').slice(0, 2).toUpperCase();
          tile.appendChild(fb);
        }
        comboEl.appendChild(tile);
      });
    } else {
      comboEl.hidden = true;
    }

    // Click-through-safe hover tooltip when hovering one of the floating spell tiles
    const hoveredCast = (!comboEl.hidden && hoveredIdx !== null && casts[hoveredIdx]) ? casts[hoveredIdx] : null;
    if (hoveredCast) {
      const stats = spellFightStats(fight, hoveredCast.fighter, hoveredCast.spell);
      spellTip.hidden = false;
      spellTip.innerHTML = '';

      const head = document.createElement('div');
      head.className = 'tip-head';
      if (hoveredCast.icon) {
        const img = document.createElement('img');
        img.src = hoveredCast.icon;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        head.appendChild(img);
      }
      const tw = document.createElement('div');
      tw.className = 'tip-title-wrap';
      const nm = document.createElement('div');
      nm.className = 'tip-name';
      nm.textContent = hoveredCast.spell;
      tw.appendChild(nm);
      const sub = document.createElement('div');
      sub.className = 'tip-sub';
      sub.textContent = hoveredCast.fighter;
      tw.appendChild(sub);
      head.appendChild(tw);
      if (hoveredCast.crit) {
        const cr = document.createElement('span');
        cr.className = 'tip-crit';
        cr.textContent = '★ CRIT';
        head.appendChild(cr);
      }
      spellTip.appendChild(head);

      if (stats && (stats.dmg > 0 || stats.heal > 0 || stats.armor > 0 || stats.casts > 0)) {
        const st = document.createElement('div');
        st.className = 'tip-stats';
        const parts = [];
        if (stats.dmg > 0) parts.push('Daño: ' + fmt.format(stats.dmg));
        if (stats.hits > 1 && stats.dmg > 0) parts.push('Prom: ' + fmt.format(Math.round(stats.dmg / stats.hits)));
        if (stats.heal > 0) parts.push('Cura: +' + fmt.format(stats.heal));
        if (stats.armor > 0) parts.push('Arm: +' + fmt.format(stats.armor));
        if (stats.casts > 0) parts.push(stats.casts + ' usos · ' + Math.round((stats.crits / stats.casts) * 100) + '% crit');
        st.textContent = parts.join(' · ');
        spellTip.appendChild(st);
      }

      if (hoveredCast.description) {
        const desc = document.createElement('div');
        desc.className = 'tip-desc';
        desc.textContent = hoveredCast.description;
        spellTip.appendChild(desc);
      }
      const rootTop = root.getBoundingClientRect().top;
      const comboRect = comboEl.getBoundingClientRect();
      spellTip.style.top = ((comboRect.bottom - rootTop) / (cfg.hudScale ?? 1.0) + 4) + 'px';
    } else {
      spellTip.hidden = true;
    }

    // Direct / indirect split of what the counter shows, and the previous turn.
    let direct = 0, indirect = 0, prev = 0;
    if (fight && isTurnMode && activeFighter) {
      direct = activeFighter.lastTurnDirect || 0;
      indirect = activeFighter.lastTurnIndirect || 0;
      prev = activeFighter.prevTurnDamage || 0;
    } else if (fight && !isTurnMode) {
      for (const f of fighters) {
        direct += f.damageDirect || 0;
        indirect += f.damageIndirect || 0;
      }
    }
    splitEl.hidden = cfg.hudPreset === 'simple' || (direct + indirect + prev) === 0;
    valDirect.textContent = fmt.format(direct);
    valIndirect.textContent = fmt.format(indirect);
    prevChip.hidden = !isTurnMode || prev === 0;
    valPrev.textContent = fmt.format(prev);

    // Coherent vibrant elemental bar (Turn vs Fight)
    const els = !fight
      ? []
      : isTurnMode
        ? (activeFighter ? (activeFighter.lastTurnElements || []) : [])
        : (fight.elements || []);
    const elSum = els.reduce((s, e) => s + (e.amount || 0), 0);
    if (cfg.hudPreset !== 'simple' && elSum > 0) {
      elStrip.hidden = false;
      elStrip.innerHTML = '';
      for (const e of els) {
        const seg = document.createElement('span');
        seg.style.width = ((e.amount / elSum) * 100) + '%';
        seg.style.background = EL_COLORS[e.element] || '#43d1c1';
        elStrip.appendChild(seg);
      }
    } else {
      elStrip.hidden = true;
    }

    // Coherent floating team bars (Turn damage vs Fight damage!)
    if (cfg.showMeter && listedSorted.length > 0) {
      meterEl.hidden = false;
      meterEl.innerHTML = '';
      const head = document.createElement('div');
      head.className = 'm-head';
      head.innerHTML = '<span></span><span></span>';
      head.children[0].textContent = SIDE_NAMES[side] + ' · daño';
      head.children[1].textContent = isTurnMode ? 'turno' : 'combate';
      meterEl.appendChild(head);
      const maxVal = Math.max(1, rowValue(listedSorted[0]) || 1);
      const sumVal = Math.max(1, listedSorted.reduce((s, f) => s + rowValue(f), 0));
      for (const f of listedSorted.slice(0, isIngame && isSized() ? 12 : 6)) {
        const v = rowValue(f);
        const pct = sumVal > 0 ? Math.round((v / sumVal) * 100) : 0;
        const w = v > 0 ? Math.max(4, Math.round((v / maxVal) * 100)) : 0;
        const row = document.createElement('div');
        row.className = 'm-row' + (f.isAlly ? '' : ' enemy') + (f.local ? ' local' : '');
        const fill = document.createElement('div');
        fill.className = 'm-fill';
        fill.style.width = w + '%';
        const fEls = rowElements(f);
        const fElSum = fEls.reduce((s, x) => s + (x.amount || 0), 0);
        if (fEls.length > 0 && fElSum > 0) {
          for (const seg of fEls) {
            const s = document.createElement('span');
            s.style.width = ((seg.amount / fElSum) * 100) + '%';
            s.style.background = EL_COLORS[seg.element] || '#43d1c1';
            fill.appendChild(s);
          }
        } else if (w > 0) {
          const s = document.createElement('span');
          s.style.width = '100%';
          s.style.background = '#43d1c1';
          fill.appendChild(s);
        }
        row.appendChild(fill);

        const who = document.createElement('div');
        who.className = 'm-who';
        if (f.portrait || f.classIcon) {
          const img = document.createElement('img');
          img.src = f.portrait || f.classIcon;
          if (f.portrait) img.className = 'round';
          img.onerror = () => {
            if (f.classIcon && img.src !== f.classIcon) img.src = f.classIcon; else img.remove();
          };
          img.alt = '';
          img.referrerPolicy = 'no-referrer';
          who.appendChild(img);
        }
        const nm = document.createElement('span');
        nm.textContent = f.name;
        who.appendChild(nm);
        row.appendChild(who);

        const right = document.createElement('div');
        right.className = 'm-val';
        right.innerHTML = fmt.format(v) + ' <span class="m-pct">' + pct + '%</span>';
        row.appendChild(right);
        meterEl.appendChild(row);
      }
    } else {
      meterEl.hidden = true;
    }

    requestAnimationFrame(reportGeometry);
  }

  dragEl.addEventListener('mousedown', (e) => {
    if (e.button === 0) hudCall('/hud/drag');
  });
  gripEl.addEventListener('mousedown', (e) => {
    if (e.button === 0 && e.detail === 1) hudCall('/hud/resize');
  });
  gripEl.addEventListener('dblclick', () => hudCall('/hud/resize-reset'));
  window.addEventListener('resize', () => render());
  btnMode.addEventListener('click', () => {
    hudCall('/hud/counter?mode=' + (cfg.counterMode === 'turn' ? 'fight' : 'turn'));
  });
  btnPreset.addEventListener('click', () => {
    const order = ['simple', 'comfortable', 'complete'];
    const next = order[(order.indexOf(cfg.hudPreset) + 1) % order.length];
    hudCall('/hud/preset?name=' + next);
  });
  btnRecap.addEventListener('click', () => hudCall('/hud/recap'));
  btnSide.addEventListener('click', () => {
    const order = ['allies', 'enemies', 'all'];
    hudCall('/hud/side?name=' + order[(order.indexOf(sideOf()) + 1) % order.length]);
  });

  function connect() {
    const src = new EventSource('/events' + (isIngame ? '?ingame=1' : ''));
    src.addEventListener('config', (e) => {
      try { cfg = Object.assign({}, cfg, JSON.parse(e.data)); render(); } catch {}
    });
    src.addEventListener('snapshot', (e) => {
      try {
        latestSnapshot = JSON.parse(e.data);
        if (latestSnapshot && Array.isArray(latestSnapshot.recentCasts)) {
          recentCasts = latestSnapshot.recentCasts;
        }
        render();
      } catch {}
    });
    src.addEventListener('cast', (e) => {
      try {
        recentCasts.push(JSON.parse(e.data));
        if (recentCasts.length > 16) recentCasts = recentCasts.slice(-16);
        render();
      } catch {}
    });
    src.addEventListener('hover', (e) => {
      try {
        const data = JSON.parse(e.data);
        hoveredIdx = typeof data.index === 'number' ? data.index : null;
        render();
      } catch {}
    });
    src.onerror = () => {
      src.close();
      setTimeout(connect, 2000);
    };
  }

  render();
  connect();
})();
</script>
</body>
</html>
"#;
