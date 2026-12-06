//! Embedded sleek floating transparent HUD & OBS Browser Source UI.
//! Adapted from TakTik's K1 "Énergie Wakfu" floating chamfered overlay (MIT, Copyright (c) 2026 Utruna):
//! - Zero bulky opaque box: every element floats transparently over Wakfu.
//! - Simple: chamfered Turn/Fight damage counter + class emblem.
//! - Cómoda (default): adds compact Heal/Armor micro-badges (hidden at 0) + floating spell combo strip.
//! - Completa: adds sleek floating compact team bars below.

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
    --hud-opacity: 0.92;
    --hud-scale: 1;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body {
    background: transparent !important;
    color: #f4f4f6;
    font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  #root {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    padding: 4px;
    transform-origin: top right;
    transform: scale(var(--hud-scale));
  }

  /* Ultra-slim translucent control pill (in-game only, invisible in OBS) */
  .bar {
    display: none;
    align-items: center;
    gap: 4px;
    padding: 2px 5px;
    border-radius: 6px;
    background: rgba(12, 16, 20, 0.74);
    border: 1px solid rgba(255, 255, 255, 0.12);
    font-size: 10px;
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
    font-size: 10px;
    font-weight: 600;
    padding: 2px 5px;
    border-radius: 4px;
    cursor: pointer;
  }
  .pill:hover { color: #fff; background: rgba(255, 255, 255, 0.08); }
  .pill.on { color: #43d1c1; }

  /* Floating K1 lead row: chamfered damage counter + heal/armor micro-badges + class emblem */
  .lead-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  /* Chamfered Wakfu K1 counter frame */
  .k1-counter {
    position: relative;
    min-width: 118px;
    height: 44px;
    filter: drop-shadow(0 0 6px rgba(var(--td-rgb), 0.36));
    opacity: var(--hud-opacity);
  }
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
  }
  .k1-tag {
    font: 600 9px / 1.1 "IBM Plex Mono", Consolas, monospace;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: rgb(var(--td-light));
    white-space: nowrap;
  }
  .k1-val {
    font: 700 18px / 1.1 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    color: #f4f4f6;
    white-space: nowrap;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  }

  /* Compact Heal (pink) & Armor (emerald) micro-badges — hidden when 0 */
  .support-col {
    display: flex;
    flex-direction: column;
    gap: 4px;
    opacity: var(--hud-opacity);
  }
  .support-col[hidden] { display: none; }
  .sp {
    position: relative;
    height: 20px;
    min-width: 70px;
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
    font: 700 11px / 1 "IBM Plex Sans", system-ui, sans-serif;
    font-variant-numeric: tabular-nums;
    color: #f4f4f6;
  }
  .sp-body svg { width: 10px; height: 10px; color: rgb(var(--sp-light)); flex-shrink: 0; }

  /* Class emblem square (right side of lead row, like TakTik) */
  .lead-icon {
    width: 44px;
    height: 44px;
    border-radius: 6px;
    border: 2px solid rgba(var(--td-rgb), 0.65);
    background: rgba(14, 18, 22, 0.88);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    flex-shrink: 0;
    opacity: var(--hud-opacity);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.45);
  }
  .lead-icon img { width: 34px; height: 34px; object-fit: contain; display: block; }
  .lead-icon .ph { font: 700 13px / 1 "IBM Plex Mono", monospace; color: #c8d6dc; }

  /* Floating spell combo strip — zero outer box */
  .combo-strip {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 5px;
    flex-wrap: nowrap;
  }
  .combo-strip[hidden] { display: none; }
  .cast-tile {
    position: relative;
    width: 36px;
    height: 36px;
    padding: 2px;
    border-radius: 6px;
    background: rgba(16, 20, 24, 0.88);
    border: 1.5px solid rgba(67, 209, 193, 0.72);
    overflow: hidden;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    opacity: var(--hud-opacity);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
    animation: cast-pop 0.24s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .cast-tile.crit {
    border-color: #f2ad4e;
    box-shadow: 0 0 10px rgba(242, 173, 78, 0.45);
  }
  .cast-tile.older { opacity: calc(var(--hud-opacity) * 0.78); }
  .cast-tile img { width: 100%; height: 100%; object-fit: cover; border-radius: 4px; display: block; }
  .cast-fb { font: 700 10px / 1 "IBM Plex Mono", monospace; color: #b4c2c9; }
  @keyframes cast-pop {
    from { transform: translateX(8px) scale(0.88); opacity: 0; }
    to { transform: none; }
  }

  /* Optional floating compact team bars (Completa view only — no bulky outer box!) */
  .meter-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    width: 238px;
    opacity: var(--hud-opacity);
  }
  .meter-list[hidden] { display: none; }
  .m-row {
    position: relative;
    height: 22px;
    border-radius: 5px;
    background: rgba(12, 16, 20, 0.82);
    border: 1px solid rgba(255, 255, 255, 0.08);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 7px;
    font-size: 11px;
  }
  .m-fill {
    position: absolute;
    inset: 0 auto 0 0;
    display: flex;
    opacity: 0.34;
    pointer-events: none;
    transition: width 140ms ease;
  }
  .m-fill span { height: 100%; display: block; }
  .el-strip {
    width: 238px;
    height: 4px;
    border-radius: 999px;
    background: rgba(12, 16, 20, 0.78);
    overflow: hidden;
    display: flex;
    opacity: var(--hud-opacity);
  }
  .el-strip[hidden] { display: none; }
  .el-strip span { height: 100%; display: block; }
  .m-who, .m-val { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 5px; }
  .m-who { min-width: 0; font-weight: 600; color: #eef4f6; }
  .m-who span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 115px; }
  .m-who img { width: 15px; height: 15px; object-fit: contain; flex-shrink: 0; }
  .m-val { font-family: "IBM Plex Mono", Consolas, monospace; font-size: 10.5px; font-variant-numeric: tabular-nums; color: #f4f4f6; font-weight: 700; }
  .m-pct { color: #8fa1a9; font-weight: 500; }
</style>
</head>
<body>
<div id="root">
  <div id="bar" class="bar">
    <span id="drag" class="drag" title="Arrastrar HUD">⋮⋮</span>
    <span class="sep"></span>
    <button id="btn-mode" class="pill" title="Alternar Turno / Combate">Turno</button>
    <button id="btn-preset" class="pill" title="Cambiar vista: Simple / Cómoda / Completa">Cómoda</button>
    <button id="btn-recap" class="pill" title="Abrir Recap en Elioscope">Recap</button>
  </div>

  <div class="lead-row">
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

    <div id="counter" class="k1-counter">
      <div class="k1-frame"></div>
      <div class="k1-fill"></div>
      <div class="k1-body">
        <span id="k1-tag" class="k1-tag">Turno</span>
        <span id="k1-val" class="k1-val">0</span>
      </div>
    </div>

    <div id="lead-icon" class="lead-icon" title="Luchador activo">
      <span class="ph">W</span>
    </div>
  </div>

  <div id="combo" class="combo-strip" hidden></div>
  <div id="el-strip" class="el-strip" hidden></div>
  <div id="meter" class="meter-list" hidden></div>
</div>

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
  const elStrip = document.getElementById('el-strip');
  const meterEl = document.getElementById('meter');
  const EL_COLORS = {
    fire: '#f0714d',
    water: '#4cb6f0',
    earth: '#7ec46b',
    air: '#b78ef5',
    light: '#f4d36a',
    stasis: '#d66bd8',
    neutral: '#9fb0ba',
    chromatic: '#43d1c1',
  };
  const btnMode = document.getElementById('btn-mode');
  const btnPreset = document.getElementById('btn-preset');
  const btnRecap = document.getElementById('btn-recap');
  const dragEl = document.getElementById('drag');

  let cfg = {
    hudPreset: 'comfortable',
    counterMode: 'turn',
    showCombo: true,
    showMeter: false,
    showHeals: true,
    showArmor: true,
    onlyAllies: true,
    hudOpacity: 0.92,
    hudScale: 1.0,
  };
  let latestSnapshot = null;
  let recentCasts = [];
  let lastTotal = -1;

  function hudCall(path) {
    if (!isIngame) return;
    fetch(path, { headers: { 'x-elioscope-hud': '1' } }).catch(() => {});
  }

  function reportGeometry() {
    if (!isIngame) return;
    const rect = root.getBoundingClientRect();
    const w = Math.max(220, Math.ceil(rect.width) + 8);
    const h = Math.max(76, Math.ceil(rect.height) + 8);
    hudCall('/hud/size?w=' + w + '&h=' + h);
    const br = bar.getBoundingClientRect();
    if (br.width > 0 && br.height > 0) {
      hudCall(
        '/hud/controls-rect?x=' + Math.round(br.left) +
        '&y=' + Math.round(br.top) +
        '&w=' + Math.round(br.width) +
        '&h=' + Math.round(br.height)
      );
    }
  }

  function render() {
    document.documentElement.style.setProperty('--hud-opacity', String(cfg.hudOpacity ?? 0.92));
    document.documentElement.style.setProperty('--hud-scale', String(cfg.hudScale ?? 1.0));

    const presetNames = { simple: 'Simple', comfortable: 'Cómoda', complete: 'Completa' };
    btnPreset.textContent = presetNames[cfg.hudPreset] || 'Cómoda';
    btnMode.textContent = cfg.counterMode === 'turn' ? 'Turno' : 'Combate';
    btnMode.classList.toggle('on', cfg.counterMode === 'turn');

    const fight = latestSnapshot && latestSnapshot.fight;
    const fighters = fight && Array.isArray(fight.fighters)
      ? fight.fighters.filter((f) => !cfg.onlyAllies || f.isAlly)
      : [];
    const sorted = [...fighters].sort((a, b) => (b.damage || 0) - (a.damage || 0));

    const activeName = (latestSnapshot && latestSnapshot.turnOwner) || (sorted[0] && sorted[0].name) || null;
    const activeFighter = fighters.find((f) => f.name === activeName) || sorted[0] || null;

    // Damage counter value
    const val = !fight
      ? 0
      : cfg.counterMode === 'turn'
        ? (latestSnapshot.turnDamage || 0)
        : (fight.totalDamage || 0);
    k1Tag.textContent = cfg.counterMode === 'turn' ? 'Turno' : 'Combate';
    k1Val.textContent = fmt.format(val);
    if (lastTotal >= 0 && val > lastTotal) {
      counterEl.classList.remove('hit');
      void counterEl.offsetWidth;
      counterEl.classList.add('hit');
    }
    lastTotal = val;

    // Lead class icon
    leadIcon.innerHTML = '';
    if (activeFighter && activeFighter.classIcon) {
      const img = document.createElement('img');
      img.src = activeFighter.classIcon;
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
      leadIcon.title = activeFighter ? activeFighter.name : 'Elioscope';
    }

    // Support micro-badges (hidden when 0 or disabled)
    const healAmt = fight ? (cfg.counterMode === 'turn' && activeFighter ? activeFighter.healing : fight.totalHealing) : 0;
    const armorAmt = fight ? (cfg.counterMode === 'turn' && activeFighter ? activeFighter.armor : fight.totalArmor) : 0;
    const showH = Boolean(cfg.showHeals && healAmt > 0);
    const showA = Boolean(cfg.showArmor && armorAmt > 0);
    spHeal.hidden = !showH;
    spArmor.hidden = !showA;
    supportEl.hidden = !(showH || showA);
    if (showH) valHeal.textContent = fmt.format(healAmt);
    if (showA) valArmor.textContent = fmt.format(armorAmt);

    // Floating spell combo icons
    const casts = recentCasts.slice(-6);
    if (cfg.showCombo && casts.length > 0) {
      comboEl.hidden = false;
      comboEl.innerHTML = '';
      casts.forEach((c, idx) => {
        const tile = document.createElement('div');
        tile.className = 'cast-tile' + (c.crit ? ' crit' : '') + (idx < casts.length - 2 ? ' older' : '');
        tile.title = c.fighter + ' · ' + c.spell + (c.crit ? ' (Crítico)' : '');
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

    // Thin elemental damage-type bar (Cómoda / Completa)
    const els = (fight && Array.isArray(fight.elements)) ? fight.elements : [];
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

    // Optional compact floating team meter (Completa preset or manual toggle)
    if (cfg.showMeter && sorted.length > 0) {
      meterEl.hidden = false;
      meterEl.innerHTML = '';
      const maxDmg = Math.max(1, sorted[0].damage || 1);
      const sumDmg = Math.max(1, sorted.reduce((s, f) => s + (f.damage || 0), 0));
      for (const f of sorted.slice(0, 6)) {
        const pct = Math.round(((f.damage || 0) / sumDmg) * 100);
        const w = Math.max(3, Math.round(((f.damage || 0) / maxDmg) * 100));
        const row = document.createElement('div');
        row.className = 'm-row';
        const fill = document.createElement('div');
        fill.className = 'm-fill';
        fill.style.width = w + '%';
        if (Array.isArray(f.elements) && f.elements.length > 0 && f.damage > 0) {
          for (const seg of f.elements) {
            const s = document.createElement('span');
            s.style.width = ((seg.amount / f.damage) * 100) + '%';
            s.style.background = EL_COLORS[seg.element] || '#43d1c1';
            fill.appendChild(s);
          }
        } else {
          const s = document.createElement('span');
          s.style.width = '100%';
          s.style.background = '#43d1c1';
          fill.appendChild(s);
        }
        row.appendChild(fill);

        const who = document.createElement('div');
        who.className = 'm-who';
        if (f.classIcon) {
          const img = document.createElement('img');
          img.src = f.classIcon;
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
        right.innerHTML = fmt.format(f.damage || 0) + ' <span class="m-pct">' + pct + '%</span>';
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
  btnMode.addEventListener('click', () => {
    hudCall('/hud/counter?mode=' + (cfg.counterMode === 'turn' ? 'fight' : 'turn'));
  });
  btnPreset.addEventListener('click', () => {
    const order = ['simple', 'comfortable', 'complete'];
    const next = order[(order.indexOf(cfg.hudPreset) + 1) % order.length];
    hudCall('/hud/preset?name=' + next);
  });
  btnRecap.addEventListener('click', () => hudCall('/hud/recap'));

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
