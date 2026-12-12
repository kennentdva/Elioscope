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
  /* A box's own `display: flex/grid` would beat the hidden attribute and leave it empty on screen. */
  [hidden] { display: none !important; }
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
    padding: 2px 10px;
    font-size: 1.25em;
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
  .pill.ico { font-size: calc(12px * var(--font-scale)); padding: 0 4px; line-height: 1; }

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
  .k1-sub {
    display: flex; gap: 6px; justify-content: space-between; width: var(--panel-w); box-sizing: border-box;
    padding: 0 4px; overflow: hidden; opacity: var(--hud-opacity); text-shadow: 0 1px 2px rgba(0, 0, 0, 0.95);
    font: 600 calc(9.5px * var(--font-scale)) / 1.2 "IBM Plex Mono", Consolas, monospace;
    color: #9fb3bb; white-space: nowrap;
  }
  .k1-sub[hidden] { display: none; }
  body.classic .k1-sub { gap: 5px; padding: 0; font-size: calc(10px * var(--font-scale)); }
  body.classic .k1-sub > span {
    padding: 3px 7px; border-radius: 5px; background: rgba(12, 16, 20, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.12); color: #c9d6dc;
  }
  body.classic .k1-sub > span:first-child { flex: 1; }
  body.classic .k1-sub .prev { border-color: rgba(var(--td-rgb), 0.45); }
  .k1-sub b { color: #fff; font-variant-numeric: tabular-nums; }
  .k1-sub .ind b { color: #f2ad4e; }
  .k1-sub .prev { color: rgb(var(--td-light)); }
  .k1-sub .prev[hidden] { display: none; }
  .k1-counter.stale { opacity: calc(var(--hud-opacity) * 0.78); }
  .k1-counter.hit { animation: k1-flare 0.42s ease-out; }
  .k1-counter.hit .k1-val { animation: k1-val-pop 0.24s cubic-bezier(.2, .9, .3, 1.35); }
  .k1-counter.crit-hit { animation: k1-crit-shake 0.36s ease-out; }
  .k1-counter.crit-hit .k1-val { color: #ffe7a3; text-shadow: 0 0 10px rgba(242, 173, 78, 0.85), 0 1px 2px rgba(0, 0, 0, 0.95); }
  .crit-pop {
    position: absolute;
    right: 10px;
    top: -4px;
    z-index: 6;
    pointer-events: none;
    font: 800 calc(11px * var(--font-scale)) / 1 "IBM Plex Mono", Consolas, monospace;
    letter-spacing: 0.04em;
    color: #ffe28a;
    text-shadow: 0 1px 3px #000, 0 0 8px rgba(242, 173, 78, 0.9);
    white-space: nowrap;
    animation: crit-float 0.68s cubic-bezier(.16, .84, .32, 1) forwards;
  }
  @keyframes k1-flare {
    0% { filter: drop-shadow(0 0 14px var(--hit-glow, rgba(var(--td-rgb), 0.9))); }
    100% { filter: drop-shadow(0 0 6px rgba(var(--td-rgb), 0.36)); }
  }
  @keyframes k1-val-pop {
    0% { transform: scale(1); }
    40% { transform: scale(1.09); }
    100% { transform: scale(1); }
  }
  @keyframes k1-crit-shake {
    0% { transform: translateX(0) scale(1.03); filter: drop-shadow(0 0 16px rgba(242, 173, 78, 0.95)); }
    20% { transform: translateX(-2px); }
    45% { transform: translateX(2px); }
    70% { transform: translateX(-1px); }
    100% { transform: translateX(0); filter: drop-shadow(0 0 6px rgba(var(--td-rgb), 0.36)); }
  }
  @keyframes crit-float {
    0% { opacity: 0; transform: translateY(6px) scale(0.84); }
    18% { opacity: 1; transform: translateY(-2px) scale(1.08); }
    100% { opacity: 0; transform: translateY(-24px) scale(0.96); }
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
  .sp.pulse { animation: sp-pulse 0.36s ease-out; }
  @keyframes sp-pulse {
    0% { transform: scale(1); filter: drop-shadow(0 0 10px rgba(var(--sp-rgb), 0.92)); }
    45% { transform: scale(1.07); }
    100% { transform: scale(1); filter: drop-shadow(0 0 3px rgba(var(--sp-rgb), 0.3)); }
  }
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

  /* Enemy card read from the screen */
  .card {
    width: var(--panel-w); opacity: var(--hud-opacity); box-sizing: border-box;
    padding: 4px 7px; border-radius: 7px; background: rgba(12, 16, 20, 0.9);
    border: 1px solid rgba(255, 110, 96, 0.5); display: flex; flex-direction: column; gap: 3px;
    font: 600 calc(10px * var(--font-scale)) / 1.3 "IBM Plex Sans", system-ui, sans-serif; color: #e6eef2;
  }
  .card[hidden] { display: none; }
  .card .cd-head { display: flex; align-items: baseline; gap: 6px; }
  .card .cd-name { font-weight: 700; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .card .cd-stats { color: #b9c8ce; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .card .cd-x { cursor: pointer; color: #9fb3bb; padding: 0 2px; }
  .card .cd-hp { position: relative; height: calc(9px * var(--font-scale)); border-radius: 3px; background: rgba(255,255,255,0.1); overflow: hidden; }
  .card .cd-hp > i { position: absolute; inset: 0 auto 0 0; background: linear-gradient(90deg, #b8322b, #e2554a); }
  .card .cd-hp > span { position: absolute; right: 4px; top: 50%; transform: translateY(-50%); font-size: calc(8px * var(--font-scale)); color: #fff; text-shadow: 0 1px 2px #000; }
  .card .cd-res { display: flex; gap: 4px; flex-wrap: wrap; }
  .card .cd-el { padding: 0 5px; border-radius: 4px; border: 1px solid color-mix(in srgb, var(--el) 55%, transparent); color: var(--el); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .card .cd-el.weak { background: color-mix(in srgb, var(--el) 22%, transparent); color: #fff; }
  .card .cd-el.changed { border-style: dashed; }
  .card .cd-weak { color: #8ef0a4; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .card .cd-msg { color: #ffb0a6; font-weight: 500; }
  .card .st-line { margin-top: 1px; }

  /* Active states (log): the ally in turn and the foes */
  /* Wakfu stopped writing wakfu.log (failed rotation): the numbers below are incomplete. */
  .stall { width: var(--panel-w); padding: 4px 8px; border-radius: 6px; background: rgba(150, 30, 20, .88); color: #ffe2dc; font-size: 11px; line-height: 1.3; }
  .stall[hidden] { display: none; }
  /* The fight's challenge: big for a few seconds when it is read, then one line under the bar. */
  .challenge { width: var(--panel-w); padding: 4px 8px; border-radius: 6px; background: rgba(12, 18, 22, .9); border: 1px solid #f1d88f; color: #f6efd8; font-size: calc(11px * var(--font-scale)); line-height: 1.3; }
  .challenge[hidden] { display: none; }
  .challenge b { color: #f1d88f; }
  .challenge .ch-goal { display: block; color: #e8f1f4; }
  .challenge .ch-rules { display: none; }
  .challenge.big { padding: 12px 14px; border-width: 2px; text-align: center; box-shadow: 0 0 24px rgba(241, 216, 143, .45); animation: challenge-in .35s cubic-bezier(.2, .9, .3, 1.3); }
  .challenge.big .ch-kicker { display: block; font-size: calc(11px * var(--font-scale)); letter-spacing: .12em; text-transform: uppercase; color: #c9b98a; }
  .challenge.big b { display: block; font-size: calc(26px * var(--font-scale)); line-height: 1.1; margin: 2px 0 6px; }
  .challenge.big .ch-goal { font-size: calc(15px * var(--font-scale)); font-weight: 700; }
  .challenge.big .ch-rules { display: block; margin-top: 4px; color: #a9bcc4; font-size: calc(11px * var(--font-scale)); }
  .challenge:not(.big) .ch-kicker::after { content: ': '; }
  @keyframes challenge-in { from { opacity: 0; transform: scale(.9); } to { opacity: 1; transform: none; } }
  .states { display: flex; flex-direction: column; gap: 3px; width: var(--panel-w); opacity: var(--hud-opacity); }
  .states[hidden] { display: none; }
  .st-line { display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
  .st-who {
    font: 600 calc(9px * var(--font-scale)) / 1.2 "IBM Plex Mono", Consolas, monospace;
    color: #9fb3bb; text-transform: uppercase; letter-spacing: 0.06em; margin-right: 2px;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.9); max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .st-chip {
    padding: 1px 6px; border-radius: 999px; white-space: nowrap;
    background: rgba(12, 16, 20, 0.88); border: 1px solid rgba(var(--td-rgb), 0.45);
    font: 600 calc(10px * var(--font-scale)) / 1.4 "IBM Plex Sans", system-ui, sans-serif; color: #e6eef2;
  }
  .st-chip { display: inline-flex; align-items: center; gap: 2px; padding: 1px 4px 1px 1px; }
  .st-chip img { width: calc(15px * var(--icon-scale, 1)); height: calc(15px * var(--icon-scale, 1)); border-radius: 50%; object-fit: cover; }
  .st-ini {
    width: calc(15px * var(--icon-scale, 1)); height: calc(15px * var(--icon-scale, 1)); border-radius: 50%;
    display: inline-grid; place-items: center; font-style: normal; font-size: 0.8em;
    background: rgba(var(--td-rgb), 0.35); color: #fff;
  }
  .st-chip b { color: rgb(var(--td-light)); margin-left: 1px; font-variant-numeric: tabular-nums; }
  .st-chip.ended { border-color: rgba(255, 110, 96, 0.8); color: #ffb0a6; padding: 1px 6px; animation: st-ended 6s ease-out forwards; }
  @keyframes st-ended { 0%, 70% { opacity: 1; } 100% { opacity: 0; } }
  .st-line.foe .st-chip { border-color: rgba(255, 110, 96, 0.6); }
  .st-line.foe .st-chip b { color: #ffb0a6; }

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
  .cast-tile.fresh { animation: cast-pop 0.24s cubic-bezier(.2, .9, .3, 1.3); }
  .cast-tile.fresh.crit::after {
    content: "";
    position: absolute;
    inset: -2px;
    border-radius: 7px;
    border: 2px solid #ffe28a;
    pointer-events: none;
    animation: crit-ring 0.42s ease-out forwards;
  }
  @keyframes cast-pop {
    0% { opacity: 0; transform: scale(0.72) translateY(3px); }
    65% { opacity: 1; transform: scale(1.07) translateY(-1px); }
    100% { opacity: var(--hud-opacity); transform: scale(1) translateY(0); }
  }
  @keyframes crit-ring {
    0% { opacity: 0.95; transform: scale(0.88); }
    100% { opacity: 0; transform: scale(1.26); }
  }
  .cast-tile.older { opacity: calc(var(--hud-opacity) * 0.82); }
  .cast-tile.hovered {
    transform: translateY(-2px) scale(1.08);
    border-color: #ffffff;
    box-shadow: 0 0 14px rgba(67, 209, 193, 0.85);
    opacity: 1;
  }
  .cast-tile img { width: 100%; height: 100%; object-fit: cover; border-radius: 4px; display: block; }
  .cast-fb { font: 700 calc(10px * var(--font-scale)) / 1 "IBM Plex Mono", monospace; color: #b4c2c9; }

  /* Planned combo: the steps of this turn, done ones dimmed, the next one lit in gold. */
  .plan-strip { display: flex; align-items: center; justify-content: flex-end; gap: 4px; flex-wrap: wrap; width: var(--panel-w); }
  .plan-strip[hidden] { display: none; }
  .plan-strip .plan-label { margin-right: auto; font: 700 calc(10px * var(--font-scale)) / 1.1 "IBM Plex Sans", sans-serif;
    color: #f2d48e; text-shadow: 0 1px 2px #000; letter-spacing: .03em; text-transform: uppercase; }
  .plan-strip .plan-label b { display: block; font-size: calc(11px * var(--font-scale)); color: #fff3cf; text-transform: none; letter-spacing: 0; }
  .plan-strip .cast-tile { width: calc(30px * var(--icon-scale)); height: calc(30px * var(--icon-scale)); border-color: rgba(180, 194, 201, 0.45); }
  .plan-strip .cast-tile.done { opacity: calc(var(--hud-opacity) * 0.38); filter: grayscale(0.85); }
  .plan-strip .cast-tile.done::after { content: "✓"; position: absolute; inset: 0; display: grid; place-items: center;
    font: 800 calc(16px * var(--font-scale)) / 1 sans-serif; color: #7be3a0; text-shadow: 0 1px 3px #000;
    animation: plan-done-pop 0.22s cubic-bezier(.2, .9, .3, 1.35); }
  .plan-strip .cast-tile.next { width: calc(38px * var(--icon-scale)); height: calc(38px * var(--icon-scale)); opacity: 1;
    border: 2px solid #f2d48e; box-shadow: 0 0 0 2px rgba(242, 212, 142, 0.35), 0 0 14px rgba(242, 190, 90, 0.85);
    animation: plan-next-pulse 1.8s ease-in-out infinite; }
  @keyframes plan-done-pop {
    0% { opacity: 0; transform: scale(0.5); }
    100% { opacity: 1; transform: scale(1); }
  }
  @keyframes plan-next-pulse {
    0%, 100% { box-shadow: 0 0 0 2px rgba(242, 212, 142, 0.32), 0 0 12px rgba(242, 190, 90, 0.72); }
    50% { box-shadow: 0 0 0 3px rgba(242, 212, 142, 0.55), 0 0 18px rgba(242, 190, 90, 1); }
  }
  .plan-strip .plan-step { position: absolute; left: 2px; top: 1px; font: 800 calc(9px * var(--font-scale)) / 1 sans-serif;
    color: #fff; text-shadow: 0 1px 2px #000, 0 0 2px #000; }
  .plan-strip .plan-alt { display: block; margin-top: 1px; font-weight: 500; font-size: calc(9px * var(--font-scale)); color: #c9b88e; text-transform: none; letter-spacing: 0; }
  .plan-strip .plan-done { font: 700 calc(11px * var(--font-scale)) / 1 "IBM Plex Sans", sans-serif; color: #7be3a0; }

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
  .m-row.hit { animation: meter-hit 0.34s ease-out; }
  @keyframes meter-hit {
    0% { border-color: rgba(242, 212, 142, 0.85); background: rgba(34, 46, 56, 0.94); }
    100% { border-color: rgba(255, 255, 255, 0.12); background: rgba(12, 16, 20, 0.88); }
  }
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
  /* Reader-mode notice: what was just read under the mouse. Alone outside a fight. */
  body.toast-only #root > :not(#toast) { display: none !important; }
  .toast {
    width: var(--panel-w);
    padding: 7px 10px;
    border-radius: 8px;
    background: rgba(12, 18, 22, 0.94);
    border: 2px solid #7fd18b;
    color: #ffffff;
    font-size: calc(13px * var(--font-scale));
    font-weight: 700;
    display: flex; gap: 8px; align-items: center;
    animation: toast-in .25s cubic-bezier(.2, .9, .3, 1.3);
  }
  .toast[data-ok="false"] { border-color: #f0a040; }
  .toast .t-mark { display: inline-grid; place-items: center; width: 22px; height: 22px; border-radius: 50%; background: #7fd18b; color: #0b1114; font-size: 14px; flex: none; }
  .toast[data-ok="false"] .t-mark { background: #f0a040; }
  @keyframes toast-in { from { opacity: 0; transform: translateY(-6px) scale(.96); } to { opacity: 1; transform: none; } }
  body.no-anim *, body.no-anim *::after { animation: none !important; transition: none !important; }
  body.no-anim .crit-pop { display: none !important; }
  @media (prefers-reduced-motion: reduce) {
    .challenge.big, .toast, .k1-counter.hit, .k1-counter.hit .k1-val, .k1-counter.crit-hit,
    .sp.pulse, .cast-tile.fresh, .cast-tile.fresh.crit::after,
    .plan-strip .cast-tile.done::after, .plan-strip .cast-tile.next, .m-row.hit { animation: none !important; }
    .m-fill, .cast-tile { transition: none !important; }
    .crit-pop { display: none !important; }
  }
  /* Farming view: outside fights, only the bar and the session numbers. */
  body.farm-mode #root > :not(#bar):not(#farm):not(#reader-note) { display: none !important; }
  body.farm-mode #bar .pill:not(#btn-recap):not(#btn-guide), body.farm-mode #bar .sep + .sep { display: none !important; }
  .farm {
    width: var(--panel-w);
    padding: 5px 8px;
    border-radius: 6px;
    background: rgba(12, 18, 22, 0.88);
    border: 1px solid rgba(127, 209, 139, 0.45);
    color: #e8f1f4;
    font-size: calc(11px * var(--font-scale));
    display: grid;
    gap: 3px;
  }
  .farm-top { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
  .farm-top b, .farm-line b { font-family: "IBM Plex Mono", Consolas, monospace; font-variant-numeric: tabular-nums; color: #ffffff; }
  .farm-top .farm-k b { color: #f1d88f; }
  .farm-top small, .farm-line small { color: #a9bcc4; }
  .farm-line { display: flex; gap: 6px; align-items: baseline; }
  .farm-line .farm-name { display: inline-flex; align-items: center; gap: 4px; }
  .farm-line .farm-name img { width: 16px; height: 16px; align-self: center; }
  .farm-line span:first-child { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
</head>
<body>
<div id="root">
  <div id="toast" class="toast" role="status" hidden></div>
  <div id="challenge" class="challenge" role="status" aria-live="assertive" hidden></div>
  <div id="bar" class="bar">
    <span id="drag" class="drag" title="Arrastrar HUD">⋮⋮</span>
    <span class="sep"></span>
    <button id="btn-mode" class="pill" title="Alternar Turno / Combate">Turno</button>
    <button id="btn-side" class="pill" title="Luchadores en la lista: Aliados / Enemigos / Todos">Aliados</button>
    <span class="sep"></span>
    <button id="btn-preset" class="pill" title="Qué se ve: Simple / Cómoda / Completa (la Completa incluye las barras de daño)">Cómoda</button>
    <button id="btn-layout" class="pill" title="Diseño: Compacto o Clásico (como antes: chips, nombres de estados y dos filas de hechizos)">Compacto</button>
    <button id="btn-card" class="pill ico" title="Leer ahora la tarjeta del enemigo abierta en Wakfu" aria-label="Leer tarjeta">▣</button>
    <button id="btn-auto-card" class="pill" title="Lector de tarjetas: con «Auto», la tarjeta se lee sola al hacer clic derecho sobre un luchador en combate" aria-pressed="true">Auto</button>
    <button id="btn-guide" class="pill ico" title="Guía de la mazmorra en la que estás (wakfu.guide)" aria-label="Guía de la mazmorra">📖</button>
    <button id="btn-recap" class="pill ico" title="Abrir el Recap en Elioscope" aria-label="Abrir Recap">☰</button>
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
  <span id="split" class="k1-sub" hidden title="Dir (directo): daño de los hechizos lanzados. Ind (indirecto): sangrados, venenos, glifos, balizas y pasivas, también los que golpean después del turno. Ant.: total del turno anterior.">
        <span>Dir <b id="val-direct">0</b></span>
        <span class="ind">Ind <b id="val-indirect">0</b></span>
        <span id="prev-chip" class="prev">Ant. <b id="val-prev">0</b></span>
      </span>
  <div id="card" class="card" hidden></div>
  <div id="stall" class="stall" hidden>Wakfu dejó de escribir su registro: sin turnos ni aliados. Reinicia Wakfu fuera de combate.</div>
  <div id="states" class="states" hidden></div>
  <div id="plan" class="plan-strip" hidden aria-live="polite"></div>
  <div id="combo" class="combo-strip" hidden></div>
  <div id="meter" class="meter-list" hidden></div>
  <div id="spell-tip" class="spell-tip" hidden></div>
  <div id="reader-note" class="reader-note" role="status" hidden></div>
  <div id="farm" class="farm" aria-label="Sesión de farmeo" hidden></div>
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
  const planEl = document.getElementById('plan');
  const spellTip = document.getElementById('spell-tip');
  const elStrip = document.getElementById('el-strip');
  const splitEl = document.getElementById('split');
  const statesEl = document.getElementById('states');
  const valDirect = document.getElementById('val-direct');
  const valIndirect = document.getElementById('val-indirect');
  const prevChip = document.getElementById('prev-chip');
  const valPrev = document.getElementById('val-prev');
  const meterEl = document.getElementById('meter');
  const readerNote = document.getElementById('reader-note');
  const farmEl = document.getElementById('farm');
  const toastEl = document.getElementById('toast');
  let lastToastText = null;
  // Challenge already announced big (its `at`), and when the big title ends.
  let challengeAt = null;
  let challengeBigUntil = 0;
  const CHALLENGE_BIG_MS = 3000;
  const btnMode = document.getElementById('btn-mode');
  const btnPreset = document.getElementById('btn-preset');
  const btnRecap = document.getElementById('btn-recap');
  const btnLayout = document.getElementById('btn-layout');
  const btnAutoCard = document.getElementById('btn-auto-card');
  const btnCard = document.getElementById('btn-card');
  const cardEl = document.getElementById('card');
  let cardClosedAt = 0;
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
    showStates: true,
    onlyAllies: true,
    hudSide: null,
    hudOpacity: 0.94,
    hudScale: 1.0,
    hudFontScale: 1.0,
    hudIconScale: 1.0,
    hudWidth: null,
    hudHeight: null,
    hudAnimations: true,
  };
  let latestSnapshot = null;
  let recentCasts = [];
  let hoveredIdx = null;
  let lastTotal = -1;
  let lastHeal = -1;
  let lastArmor = -1;
  let castSeq = 0;
  const animatedCastSeqs = new Set();
  const lastMeterVals = new Map();
  const numAnimState = {};

  const animEnabled = () =>
    cfg.hudAnimations !== false && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function setAnimatedNumber(el, key, target, emptyText) {
    const prev = numAnimState[key];
    if (prev && prev.raf) { cancelAnimationFrame(prev.raf); prev.raf = 0; }
    if (emptyText !== null && emptyText !== undefined) {
      numAnimState[key] = { value: 0, raf: 0 };
      el.textContent = emptyText;
      return;
    }
    const from = prev ? prev.value : target;
    if (!animEnabled() || !prev || target <= from) {
      numAnimState[key] = { value: target, raf: 0 };
      el.textContent = fmt.format(target);
      return;
    }
    const start = performance.now();
    const dur = 180;
    const state = { value: from, raf: 0 };
    numAnimState[key] = state;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(from + (target - from) * eased);
      state.value = cur;
      el.textContent = fmt.format(cur);
      if (p < 1) {
        state.raf = requestAnimationFrame(tick);
      } else {
        state.value = target;
        state.raf = 0;
      }
    };
    state.raf = requestAnimationFrame(tick);
  }

  function triggerCritPop(amount) {
    if (!animEnabled()) return;
    counterEl.classList.remove('crit-hit');
    void counterEl.offsetWidth;
    counterEl.classList.add('crit-hit');
    const pop = document.createElement('span');
    pop.className = 'crit-pop';
    pop.textContent = amount > 0 ? '+' + fmt.format(amount) + ' ★' : '★ ¡CRÍT!';
    const cleanup = () => { if (pop.isConnected) pop.remove(); };
    pop.addEventListener('animationend', cleanup, { once: true });
    setTimeout(cleanup, 800);
    counterEl.appendChild(pop);
  }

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
    if (isSized()) {
      // The spell card may need more height than the chosen size: grow while it shows.
      const need = spellTip.hidden ? 0 : Math.ceil(spellTip.getBoundingClientRect().bottom) + 6;
      hudCall('/hud/size?grow=1&w=160&h=' + Math.max(60, need));
    } else {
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
    const dr = dragEl.getBoundingClientRect();
    if (dr.width > 0 && dr.height > 0) {
      hudCall(
        '/hud/drag-rect?x=' + Math.round(dr.left) + '&y=' + Math.round(dr.top) +
        '&w=' + Math.round(dr.width) + '&h=' + Math.round(dr.height)
      );
    }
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

  // Builds a small element with text only (names come from the game log: never innerHTML).
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  const farmNum = (n) => Number(n || 0).toLocaleString('es-CO');
  function farmTime(min) {
    if (min < 60) return min + ' min';
    const h = Math.floor(min / 60);
    return h >= 48 ? Math.round(h / 24) + ' días' : h + ' h ' + String(min % 60).padStart(2, '0');
  }
  // Job badges from the same public icon CDN the app uses (log names, ES/EN/FR).
  const JOB_IDS = { campesino: 64, farmer: 64, paysan: 64, 'leñador': 71, lumberjack: 71, 'bûcheron': 71,
    herbolario: 72, herbalist: 72, herboriste: 72, minero: 73, miner: 73, mineur: 73,
    peletero: 74, trapper: 74, trappeur: 74, pescador: 75, fisherman: 75, 'pêcheur': 75,
    panadero: 40, baker: 40, boulanger: 40, cocinero: 76, chef: 76, cuisinier: 76,
    armero: 77, armorer: 77, armurier: 77, joyero: 78, jeweler: 78, bijoutier: 78,
    sastre: 79, tailor: 79, tailleur: 79, marroquinero: 80, maroquinier: 80,
    ebanista: 81, handyman: 81, 'ébéniste': 81, 'maestro de armas': 83, "maître d'armes": 83 };

  function renderFarm(farm) {
    const top = el('div', 'farm-top');
    const add = (parent, cls, label, value) => {
      const span = el('span', cls);
      span.append(el('small', '', label + ' '), el('b', '', value));
      parent.append(span);
    };
    add(top, 'farm-k', 'Kamas', (farm.kamasNet < 0 ? '−' : '') + farmNum(Math.abs(farm.kamasNet)));
    add(top, '', '/h', farm.kamasPerHour == null ? '—' : farmNum(farm.kamasPerHour));
    add(top, '', 'Combates', farmNum(farm.fights));
    add(top, '', 'Sesión', farmTime(farm.minutes || 0));
    const rows = [top];
    for (const line of farm.lines || []) {
      const row = el('div', 'farm-line');
      const jobId = line.job ? JOB_IDS[String(line.name).trim().toLowerCase()] : undefined;
      const name = el('span', 'farm-name', line.name + (line.levels ? ' (+' + line.levels + ' niv.)' : ''));
      if (jobId) {
        const img = document.createElement('img');
        img.src = 'https://vertylo.github.io/wakassets/jobs/' + jobId + '.png';
        img.alt = '';
        img.width = 16; img.height = 16;
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.remove();
        name.prepend(img);
      }
      row.append(name);
      const rate = el('span');
      rate.append(el('b', '', line.xpPerHour == null ? '—' : farmNum(line.xpPerHour)), el('small', '', ' XP/h'));
      row.append(rate);
      if (line.ttlMin != null) row.append(el('small', '', '· sube en ' + farmTime(line.ttlMin)));
      rows.push(row);
    }
    farmEl.replaceChildren(...rows);
  }

  // Names and goals come from the game's texts: always textContent.
  function renderChallenge(fight) {
    const box = document.getElementById('challenge');
    const ch = latestSnapshot && latestSnapshot.challenge;
    const live = Boolean(ch && ch.name && fight && fight.live && fight.id === ch.fightId);
    box.hidden = !live;
    if (!live) return;
    if (ch.at !== challengeAt) {
      challengeAt = ch.at;
      challengeBigUntil = Date.now() + CHALLENGE_BIG_MS;
      box.replaceChildren(el('span', 'ch-kicker', 'Reto'), el('b', '', ch.name), el('span', 'ch-goal', ch.goal || ''));
      if (ch.rules) box.append(el('span', 'ch-rules', ch.rules));
      box.classList.add('big');
      // Back to one line when the big title has been seen, even if nothing else changes.
      setTimeout(() => { if (Date.now() >= challengeBigUntil) { box.classList.remove('big'); } }, CHALLENGE_BIG_MS + 50);
    } else if (Date.now() >= challengeBigUntil) {
      box.classList.remove('big');
    }
  }

  function render() {
    const farm = latestSnapshot && latestSnapshot.farm;
    const liveFight = latestSnapshot && latestSnapshot.fight && latestSnapshot.fight.live;
    const toast = isIngame && latestSnapshot && latestSnapshot.toast;
    toastEl.hidden = !toast;
    document.body.classList.toggle('toast-only', Boolean(toast && !liveFight));
    if (toast) {
      const key = (toast.ok ? '1' : '0') + toast.text;
      if (key !== lastToastText) {
        lastToastText = key;
        toastEl.dataset.ok = String(Boolean(toast.ok));
        toastEl.replaceChildren(el('span', 't-mark', toast.ok ? '✓' : '?'), el('span', '', toast.text));
        // Restart the entrance animation for each new read.
        toastEl.style.animation = 'none'; void toastEl.offsetWidth; toastEl.style.animation = '';
      }
    } else {
      lastToastText = null;
    }
    // A turn going on is a fight even before the fight record says live (Elioscope opened mid-fight).
    const farmMode = Boolean(isIngame && farm && !liveFight && !(latestSnapshot && latestSnapshot.turnActive));
    document.body.classList.toggle('farm-mode', farmMode);
    farmEl.hidden = !farmMode;
    if (farmMode) renderFarm(farm);
    const classic = cfg.hudLayout === 'classic';
    document.body.classList.toggle('classic', classic);
    document.body.classList.toggle('no-anim', cfg.hudAnimations === false);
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
    btnLayout.textContent = classic ? 'Clásico' : 'Compacto';
    const autoCard = cfg.autoEnemyCard !== false;
    btnAutoCard.textContent = autoCard ? 'Auto' : 'Manual';
    btnAutoCard.classList.toggle('on', autoCard);
    btnAutoCard.setAttribute('aria-pressed', String(autoCard));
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
    document.getElementById('stall').hidden = !(latestSnapshot && latestSnapshot.logStalled);
    renderChallenge(fight);

    // K1 counter (coherent with Turn vs Fight mode, never dropping to ugly 0 during mob turn)
    const attributed = !fight
      ? 0
      : isTurnMode
        // The fighter's last turn includes what ticked after it (bleeds at the start
        // of the enemy turn), so the counter always equals Dir + Ind.
        ? ((activeFighter && activeFighter.name === latestSnapshot.turnOwner
              ? activeFighter.lastTurnDamage
              : latestSnapshot.turnDamage) || 0)
        : (fight.totalDamage || 0);
    // "Observed" (every hit, also on allies) is only a fallback when the app opened
    // mid-fight and doesn't know who the allies are; otherwise enemy hits on allies
    // would show as our damage.
    const useObserved = !!fight && !(fight.allyCount > 0) && attributed === 0 && fight.totalDamage === 0 && fight.observedDamage > 0;
    const val = useObserved ? fight.observedDamage : attributed;
    const tagBase = useObserved ? 'Daño observado' : isTurnMode ? (turnActive ? 'Turno' : 'Últ. turno') : 'Combate';
    k1Tag.textContent = isTurnMode && !useObserved && activeFighter ? tagBase + ' · ' + activeFighter.name : tagBase;
    k1Tag.title = k1Tag.textContent;
    setAnimatedNumber(k1Val, 'dmg', val, fight ? null : '—');
    counterEl.classList.toggle('stale', isTurnMode && !turnActive && val > 0);
    if (lastTotal >= 0 && val > lastTotal && animEnabled()) {
      const domEl = isTurnMode
        ? (activeFighter && activeFighter.lastTurnElements && activeFighter.lastTurnElements[0] && activeFighter.lastTurnElements[0].element)
        : (fight && fight.elements && fight.elements[0] && fight.elements[0].element);
      const glow = (domEl && EL_COLORS[domEl]) || 'rgba(var(--td-rgb), 0.9)';
      counterEl.style.setProperty('--hit-glow', glow);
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
        // Names come from the game log: text only, never HTML.
        const ph = document.createElement('span');
        ph.className = 'ph';
        ph.textContent = (activeFighter.name || 'W').slice(0, 2).toUpperCase();
        leadIcon.replaceChildren(ph);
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
    if (showH) {
      setAnimatedNumber(valHeal, 'heal', healAmt, null);
      if (lastHeal >= 0 && healAmt > lastHeal && animEnabled()) {
        spHeal.classList.remove('pulse'); void spHeal.offsetWidth; spHeal.classList.add('pulse');
      }
    }
    lastHeal = healAmt;
    if (showA) {
      setAnimatedNumber(valArmor, 'armor', armorAmt, null);
      if (lastArmor >= 0 && armorAmt > lastArmor && animEnabled()) {
        spArmor.classList.remove('pulse'); void spArmor.offsetWidth; spArmor.classList.add('pulse');
      }
    }
    lastArmor = armorAmt;

    // Planned combo of the character whose turn it is (Combate › Combos in Elioscope).
    // Same rules as `comboProgress` and `pickCombo` in apps/web/app/combo-logic.ts: change both together.
    const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const owner = latestSnapshot && latestSnapshot.turnOwner;
    const plans = fight && fight.live !== false && latestSnapshot.turnActive
      ? (cfg.combos || []).filter((c) => c.fighter === owner && Array.isArray(c.steps) && c.steps.length)
      : [];
    // The combo the turn follows: most steps done so far; on a tie the first (the main one).
    const turnCasts = recentCasts.filter((c) => c.fighter === owner && c.turnId === latestSnapshot.turnId).map((c) => c.spell);
    let plan = null;
    let done = 0;
    for (const candidate of plans) {
      let n = 0;
      for (const spell of turnCasts) {
        if (n < candidate.steps.length && fold(spell) === fold(candidate.steps[n])) n += 1;
      }
      if (!plan || n > done) { plan = candidate; done = n; }
    }
    const comboName = (c) => (c.name || '').trim() || 'Principal';
    if (plan) {
      const others = plans.filter((c) => c !== plan).map(comboName);
      const signature = owner + '|' + latestSnapshot.turnId + '|' + done + '|' + comboName(plan) + '|' + plan.steps.join('|') + '|' + others.join('|');
      if (planEl.dataset.sig !== signature) {
        planEl.dataset.sig = signature;
        planEl.replaceChildren();
        const label = document.createElement('span');
        label.className = 'plan-label';
        label.textContent = plans.length > 1 ? 'Combo · ' + comboName(plan) + ' ' : 'Combo ';
        const who = document.createElement('b');
        who.textContent = done < plan.steps.length ? (plan.steps[done] || '') : owner;
        label.appendChild(who);
        if (others.length) {
          const alt = document.createElement('small');
          alt.className = 'plan-alt';
          alt.textContent = 'o: ' + others.join(', ');
          label.appendChild(alt);
        }
        planEl.appendChild(label);
        plan.steps.forEach((step, idx) => {
          const tile = document.createElement('div');
          tile.className = 'cast-tile' + (idx < done ? ' done' : idx === done ? ' next' : '');
          tile.title = (idx + 1) + '. ' + step;
          const icon = (plan.icons || [])[idx];
          const initials = () => {
            const fb = document.createElement('span');
            fb.className = 'cast-fb';
            fb.textContent = step.slice(0, 2).toUpperCase();
            tile.appendChild(fb);
          };
          if (icon) {
            const img = document.createElement('img');
            img.src = icon;
            img.alt = step;
            img.referrerPolicy = 'no-referrer';
            img.onerror = () => { img.remove(); initials(); };
            tile.appendChild(img);
          } else initials();
          const n = document.createElement('span');
          n.className = 'plan-step';
          n.textContent = String(idx + 1);
          tile.appendChild(n);
          planEl.appendChild(tile);
        });
        if (done >= plan.steps.length) {
          const ok = document.createElement('span');
          ok.className = 'plan-done';
          ok.textContent = '✓ Combo hecho';
          planEl.appendChild(ok);
        }
      }
      planEl.hidden = false;
    } else {
      planEl.hidden = true;
      planEl.dataset.sig = '';
    }

    // Floating spell combo strip
    // A wider HUD shows more spells: as many as fit in two rows.
    let castLimit = classic ? 6 : 7;
    if (isIngame && isSized()) {
      const scale = cfg.hudScale ?? 1.0;
      const pitch = (36 * (cfg.hudIconScale ?? 1.0) + 5) * scale;
      const perRow = Math.max(1, Math.floor((window.innerWidth - 8 * scale) / pitch));
      castLimit = classic ? Math.min(16, perRow * 2) : Math.min(12, perRow);
    }
    const casts = recentCasts.slice(-castLimit);
    if (cfg.showCombo && casts.length > 0) {
      comboEl.hidden = false;
      comboEl.innerHTML = '';
      casts.forEach((c, idx) => {
        const isFresh = Boolean(c._seq && !animatedCastSeqs.has(c._seq) && animEnabled());
        if (c._seq) animatedCastSeqs.add(c._seq);
        const tile = document.createElement('div');
        tile.className =
          'cast-tile' +
          (c.crit ? ' crit' : '') +
          (isFresh ? ' fresh' : '') +
          (idx < casts.length - 2 ? ' older' : '') +
          (hoveredIdx === idx ? ' hovered' : '');
        if (c.icon) {
          const img = document.createElement('img');
          img.src = c.icon;
          img.alt = c.spell || '';
          img.referrerPolicy = 'no-referrer';
          const fallback = () => {
            if (!img.isConnected) return;
            img.remove();
            const fb = document.createElement('span');
            fb.className = 'cast-fb';
            fb.textContent = (c.spell || '?').slice(0, 2).toUpperCase();
            tile.appendChild(fb);
          };
          img.onerror = fallback;
          // Some icons load as an empty picture: show the initials instead of a blank tile.
          img.onload = () => { if (img.naturalWidth < 4) fallback(); };
          tile.title = c.spell || '';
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

    // States as icons with their level; the name is in the tooltip.
    const allStates = fight && Array.isArray(fight.states) ? fight.states : [];
    const showStates = cfg.hudPreset !== 'simple' && cfg.showStates !== false;
    const stateChip = (st) => {
      const chip = document.createElement('span');
      chip.className = 'st-chip';
      // The game's own explanation of the state, when the install has one (title is plain text).
      chip.title = st.name + ' · nivel ' + st.level + (st.source ? ' · ' + st.source : '') + (st.description ? '\n' + st.description : '');
      if (st.icon) {
        const img = document.createElement('img');
        img.src = st.icon;
        img.alt = '';
        img.onerror = () => { img.replaceWith(Object.assign(document.createElement('i'), { className: 'st-ini', textContent: st.name.charAt(0) })); };
        chip.appendChild(img);
      } else {
        const ini = document.createElement('i');
        ini.className = 'st-ini';
        ini.textContent = st.name.charAt(0);
        chip.appendChild(ini);
      }
      if (classic) {
        const label = document.createElement('span');
        label.className = 'st-name';
        label.textContent = st.name;
        chip.appendChild(label);
      }
      if (st.level > 0) {
        const b = document.createElement('b');
        b.textContent = st.level >= 1000 ? Math.round(st.level / 1000) + 'k' : String(st.level);
        chip.appendChild(b);
      }
      return chip;
    };
    const stateLine = (who, list, foe) => {
      const line = document.createElement('div');
      line.className = 'st-line' + (foe ? ' foe' : '');
      if (who) {
        const label = document.createElement('span');
        label.className = 'st-who';
        label.textContent = who;
        label.title = who;
        line.appendChild(label);
      }
      for (const st of list.slice(0, 10)) line.appendChild(stateChip(st));
      return line;
    };

    // Enemy card (right click in a fight, or the button), compact.
    const ec = latestSnapshot && latestSnapshot.enemyCard;
    const c = ec && ec.card;
    const cardName = c && ec.status !== 'reading' ? c.name : null;
    cardEl.innerHTML = '';
    if (ec && ec.status && (ec.status === 'reading' || !cardClosedAt || (ec.readAt || 0) > cardClosedAt)) {
      const names = { fire: 'Fuego', water: 'Agua', earth: 'Tierra', air: 'Aire' };
      const head = document.createElement('div');
      head.className = 'cd-head';
      const nm = document.createElement('span');
      nm.className = 'cd-name';
      nm.textContent = ec.status === 'reading' ? 'Leyendo tarjeta…' : (c ? c.name + (c.level ? ' · ' + c.level : '') : 'Tarjeta');
      nm.title = 'Se lee sola al hacer clic derecho sobre un luchador en combate';
      head.appendChild(nm);
      if (c && ec.status !== 'reading') {
        const st = document.createElement('span');
        st.className = 'cd-stats';
        st.textContent = [c.ap ? c.ap[0] + ' PA' : null, c.mp ? c.mp[0] + ' PM' : null].filter(Boolean).join(' · ');
        head.appendChild(st);
      }
      const x = document.createElement('span');
      x.className = 'cd-x';
      x.textContent = '×';
      x.title = 'Ocultar';
      x.addEventListener('click', () => { cardClosedAt = Date.now(); render(); });
      head.appendChild(x);
      cardEl.appendChild(head);
      if (ec.status === 'error' && ec.message) {
        const m = document.createElement('div');
        m.className = 'cd-msg';
        m.textContent = ec.message;
        cardEl.appendChild(m);
      }
      if (c && ec.status !== 'reading') {
        // Live values: the card is a picture at reading time; the log says what came after.
        const sameFight = fight && String(fight.id) === String(ec.fightId);
        const foeTotal = sameFight ? (fight.foeTotals || []).find((f) => f.name === c.name) : null;
        const dmgSince = foeTotal && typeof c.damageAtRead === 'number' ? Math.max(0, foeTotal.damage - c.damageAtRead) : 0;
        const changes = sameFight ? (fight.resistChanges || []).slice(c.resistChangesAtRead || 0).filter((ch) => ch.target === c.name) : [];
        if (c.hpMax) {
          const hpNow = Math.max(0, (c.hp || 0) - dmgSince);
          const bar = document.createElement('div');
          bar.className = 'cd-hp';
          bar.title = 'PdV ' + fmt.format(hpNow) + ' / ' + fmt.format(c.hpMax)
            + (dmgSince ? ' · leído ' + fmt.format(c.hp || 0) + ', menos ' + fmt.format(dmgSince) + ' de daño desde entonces (no cuenta curas ni robos de vida)' : '');
          const fill = document.createElement('i');
          fill.style.width = Math.max(0, Math.min(100, hpNow * 100 / c.hpMax)) + '%';
          bar.appendChild(fill);
          const t = document.createElement('span');
          t.textContent = (dmgSince ? '≈ ' : '') + fmt.format(hpNow);
          bar.appendChild(t);
          cardEl.appendChild(bar);
        }
        const res = (c.resistances || []).map((r) => {
          let flat = r.flat;
          for (const ch of changes) if (ch.element === 'all' || ch.element === r.element) flat += ch.amount;
          return { element: r.element, flat, base: r.flat, percent: Math.round((1 - Math.pow(0.8, flat / 100)) * 100) };
        });
        const low = res.length === 4 ? Math.min(...res.map((r) => r.percent)) : null;
        const weak = new Set(low !== null && res.some((r) => r.percent !== low) ? res.filter((r) => r.percent === low).map((r) => r.element) : []);
        const row = document.createElement('div');
        row.className = 'cd-res';
        for (const r of res) {
          const changed = r.flat !== r.base;
          const span = document.createElement('span');
          span.className = 'cd-el' + (weak.has(r.element) ? ' weak' : '') + (changed ? ' changed' : '');
          span.style.setProperty('--el', EL_COLORS[r.element] || '#a6bac4');
          span.title = (names[r.element] || r.element) + ': ' + r.percent + '% de resistencia (' + r.flat + ')'
            + (changed ? ' · en la tarjeta ' + r.base + ', cambios del registro ' + (r.flat - r.base > 0 ? '+' : '') + (r.flat - r.base) + '. El registro no avisa cuando un debuff termina.' : '');
          span.textContent = (changed ? '≈' : '') + (names[r.element] || r.element).slice(0, 3) + ' ' + r.percent + '%';
          row.appendChild(span);
        }
        if (row.childElementCount) cardEl.appendChild(row);
        // Element advice: your spells of the element it resists least.
        if (weak.size) {
          const me = fighters.find((f) => f.local && f.isAlly) || (activeFighter && activeFighter.isAlly ? activeFighter : null);
          const byElement = {};
          for (const t of (me && me.turns) || []) {
            for (const sp of t.spells || []) {
              let best = null, bestAmt = 0;
              const perEl = {};
              for (const h of sp.hits || []) perEl[h.element] = (perEl[h.element] || 0) + (h.amount || 0);
              for (const [el, amt] of Object.entries(perEl)) if (amt > bestAmt) { best = el; bestAmt = amt; }
              if (best && weak.has(best)) byElement[sp.name] = (byElement[sp.name] || 0) + bestAmt;
            }
          }
          const tips = Object.entries(byElement).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => n);
          const w = document.createElement('div');
          w.className = 'cd-weak';
          w.textContent = 'Débil a ' + [...weak].map((e) => names[e] || e).join(', ') + (tips.length ? ' → ' + tips.join(', ') : '');
          cardEl.appendChild(w);
        }
        // Its states, inside the card.
        const its = showStates ? allStates.filter((st) => st.fighter === c.name) : [];
        if (its.length) cardEl.appendChild(stateLine(null, its, true));
      }
    }
    cardEl.hidden = cardEl.childElementCount === 0;

    // States of the ally in turn, and of one foe that has no card open.
    statesEl.innerHTML = '';
    if (showStates) {
      if (activeFighter) {
        const mine = allStates.filter((st) => st.fighter === activeFighter.name);
        // A state of an ally that just ended shows for a few seconds, crossed out.
        const ended = (fight.endedStates || []).filter((st) => st.isAlly && Date.now() - st.at < 6000
          && (st.fighter === activeFighter.name || fighters.some((f) => f.local && f.name === st.fighter)));
        if (mine.length || ended.length) {
          const line = stateLine(null, mine, !activeFighter.isAlly);
          for (const st of ended) {
            const chip = document.createElement('span');
            chip.className = 'st-chip ended';
            chip.title = st.name + ' terminó (' + st.fighter + ')';
            chip.textContent = '✕ ' + st.name;
            line.appendChild(chip);
          }
          statesEl.appendChild(line);
          if (ended.length) setTimeout(render, 6100);
        }
      }
      const foe = [...new Set(allStates.filter((st) => !st.isAlly && st.fighter !== cardName).map((st) => st.fighter))][0];
      if (foe) statesEl.appendChild(stateLine(foe, allStates.filter((st) => st.fighter === foe), true));
    }
    statesEl.hidden = statesEl.childElementCount === 0;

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
    if (cfg.showMeter && (classic ? listedSorted.length > 0 : listedSorted.some((x) => rowValue(x) > 0))) {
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
      for (const f of listedSorted.filter((x) => classic || rowValue(x) > 0).slice(0, isIngame && isSized() ? 12 : 6)) {
        const v = rowValue(f);
        const prevMeter = lastMeterVals.get(f.name);
        const rowHit = prevMeter !== undefined && v > prevMeter && animEnabled();
        lastMeterVals.set(f.name, v);
        const pct = sumVal > 0 ? Math.round((v / sumVal) * 100) : 0;
        const w = v > 0 ? Math.max(4, Math.round((v / maxVal) * 100)) : 0;
        const row = document.createElement('div');
        row.className = 'm-row' + (f.isAlly ? '' : ' enemy') + (f.local ? ' local' : '') + (rowHit ? ' hit' : '');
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
  document.getElementById('btn-guide').addEventListener('click', () => hudCall('/hud/guide'));
  btnLayout.addEventListener('click', () => {
    hudCall('/hud/layout?name=' + (cfg.hudLayout === 'classic' ? 'compact' : 'classic'));
  });
  btnCard.addEventListener('click', () => { cardClosedAt = 0; hudCall('/hud/card'); });
  btnAutoCard.addEventListener('click', () => {
    hudCall('/hud/auto-card?on=' + (cfg.autoEnemyCard === false ? '1' : '0'));
  });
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
        const c = JSON.parse(e.data);
        c._seq = ++castSeq;
        recentCasts.push(c);
        if (recentCasts.length > 16) recentCasts = recentCasts.slice(-16);
        if (animatedCastSeqs.size > 64) {
          const oldest = animatedCastSeqs.values().next().value;
          animatedCastSeqs.delete(oldest);
        }
        if (c.crit) triggerCritPop(c.amount || 0);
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
