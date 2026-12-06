//! Embedded transparent HUD & OBS Browser Source UI.
//! Minimalist flat-slate design inspired by TakTik (MIT) with Elioscope's
//! 3 customizable presets (Simple / Cómoda / Completa) and individual toggles.

pub const HUD_HTML: &str = r#"<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Elioscope HUD</title>
<style>
  :root {
    --bg: #0f1518;
    --surface: #182127;
    --border: rgba(47, 61, 69, 0.88);
    --text: #e8eef0;
    --muted: #8fa1a9;
    --accent: #43d1c1;
    --gold: #f2ad4e;
    --heal: #4ade80;
    --armor: #60a5fa;
    --hud-opacity: 0.92;
    --hud-scale: 1;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
  html, body {
    background: transparent !important;
    color: var(--text);
    font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif;
    overflow: hidden;
    -webkit-font-smoothing: antialiased;
  }
  #root {
    display: inline-flex;
    flex-direction: column;
    gap: 6px;
    padding: 4px;
    width: 316px;
    transform-origin: top right;
    transform: scale(var(--hud-scale));
  }
  .bar {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 8px;
    background: rgba(15, 21, 24, 0.94);
    border: 1px solid var(--border);
    font-size: 11px;
    color: var(--muted);
  }
  body.ingame .bar { display: flex; }
  .bar-left { display: flex; align-items: center; gap: 6px; }
  .drag {
    cursor: grab;
    padding: 2px 5px;
    border-radius: 5px;
    color: var(--text);
    font-weight: 700;
    letter-spacing: 1px;
  }
  .drag:hover { background: rgba(255,255,255,0.08); }
  .bar-actions { display: flex; align-items: center; gap: 4px; }
  .chip {
    border: 1px solid rgba(255,255,255,0.1);
    background: rgba(24, 33, 39, 0.9);
    color: var(--text);
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 5px;
    cursor: pointer;
  }
  .chip:hover { border-color: var(--accent); color: var(--accent); }
  .chip.on { background: rgba(67, 209, 193, 0.16); border-color: var(--accent); color: var(--accent); }

  .card {
    background: rgba(15, 21, 24, var(--hud-opacity));
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 9px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.38);
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .title-wrap { min-width: 0; display: flex; align-items: center; gap: 6px; }
  .dot {
    width: 7px; height: 7px; border-radius: 50%;
    background: #6f8089; flex-shrink: 0;
  }
  .dot.live { background: #ff5c5c; box-shadow: 0 0 8px rgba(255, 92, 92, 0.7); }
  .title {
    font-size: 12.5px; font-weight: 600; color: var(--text);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .meta {
    font-family: "IBM Plex Mono", Consolas, monospace;
    font-size: 11px; color: var(--muted); white-space: nowrap;
  }
  .total-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 8px;
    border-radius: 7px;
    background: rgba(24, 33, 39, 0.72);
    border: 1px solid rgba(47, 61, 69, 0.55);
  }
  .total-label {
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
  }
  .total-num {
    font-family: "IBM Plex Mono", Consolas, monospace;
    font-size: 17px;
    font-weight: 700;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  .combo-strip {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: nowrap;
    overflow: hidden;
  }
  .spell-tile {
    position: relative;
    width: 32px;
    height: 32px;
    border-radius: 7px;
    background: #182127;
    border: 1px solid rgba(255,255,255,0.12);
    overflow: hidden;
    flex-shrink: 0;
    display: grid;
    place-items: center;
  }
  .spell-tile.crit { border-color: var(--gold); box-shadow: 0 0 0 1px rgba(242, 173, 78, 0.35); }
  .spell-tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .spell-fallback { font-size: 10px; font-weight: 700; color: var(--muted); }
  .crit-dot {
    position: absolute; top: 1px; right: 2px;
    font-size: 9px; font-weight: 800; color: var(--gold);
    text-shadow: 0 1px 2px #000;
  }
  .rows { display: flex; flex-direction: column; gap: 5px; }
  .row {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-size: 12px;
  }
  .who {
    display: flex; align-items: center; gap: 6px; min-width: 0;
  }
  .who img {
    width: 18px; height: 18px; border-radius: 4px;
    background: #10171a; flex-shrink: 0;
  }
  .who-name {
    font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .nums {
    display: flex; align-items: baseline; gap: 6px;
    font-family: "IBM Plex Mono", Consolas, monospace;
    font-size: 11.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .dmg { font-weight: 700; color: var(--text); }
  .sub-heal { color: var(--heal); font-size: 10.5px; }
  .sub-armor { color: var(--armor); font-size: 10.5px; }
  .pct { color: var(--muted); font-size: 10.5px; }
  .track {
    height: 5px;
    border-radius: 999px;
    background: rgba(255,255,255,0.07);
    overflow: hidden;
    display: flex;
  }
  .fill { height: 100%; background: var(--accent); transition: width 140ms ease; }
  .empty {
    font-size: 11.5px;
    color: var(--muted);
    padding: 4px 2px;
  }
</style>
</head>
<body>
<div id="root">
  <div id="bar" class="bar">
    <div class="bar-left">
      <span id="drag" class="drag" title="Arrastrar HUD">⋮⋮</span>
      <span id="preset-label">Cómoda</span>
    </div>
    <div class="bar-actions">
      <button id="btn-mode" class="chip" title="Alternar daño de turno o combate">Combate</button>
      <button id="btn-preset" class="chip" title="Cambiar vista">Vista</button>
      <button id="btn-recap" class="chip" title="Abrir recap completo">Recap</button>
    </div>
  </div>
  <div id="card" class="card">
    <div class="head">
      <div class="title-wrap">
        <span id="dot" class="dot"></span>
        <span id="title" class="title">Esperando combate…</span>
      </div>
      <span id="meta" class="meta">0:00</span>
    </div>
    <div class="total-row">
      <span id="total-label" class="total-label">Daño combate</span>
      <span id="total-num" class="total-num">0</span>
    </div>
    <div id="combo" class="combo-strip"></div>
    <div id="rows" class="rows">
      <div class="empty">En cuanto entres en combate en Wakfu aparecerá aquí automáticamente.</div>
    </div>
  </div>
</div>
<script>
(function() {
  const isIngame = location.search.includes('ingame');
  if (isIngame) document.body.classList.add('ingame');

  const fmt = new Intl.NumberFormat('es-CO');
  const root = document.getElementById('root');
  const bar = document.getElementById('bar');
  const dot = document.getElementById('dot');
  const titleEl = document.getElementById('title');
  const metaEl = document.getElementById('meta');
  const totalLabel = document.getElementById('total-label');
  const totalNum = document.getElementById('total-num');
  const comboEl = document.getElementById('combo');
  const rowsEl = document.getElementById('rows');
  const presetLabel = document.getElementById('preset-label');
  const btnMode = document.getElementById('btn-mode');
  const btnPreset = document.getElementById('btn-preset');
  const btnRecap = document.getElementById('btn-recap');
  const dragEl = document.getElementById('drag');

  let cfg = {
    hudPreset: 'comfortable',
    counterMode: 'fight',
    showCombo: true,
    showMeter: true,
    showHeals: true,
    showArmor: false,
    onlyAllies: true,
    hudOpacity: 0.92,
    hudScale: 1.0,
  };
  let latestSnapshot = null;
  let recentCasts = [];

  function hudCall(path) {
    if (!isIngame) return;
    fetch(path, { headers: { 'x-elioscope-hud': '1' } }).catch(() => {});
  }

  function formatDur(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    return m + ':' + String(s % 60).padStart(2, '0');
  }

  function reportGeometry() {
    if (!isIngame) return;
    const rect = root.getBoundingClientRect();
    const w = Math.max(240, Math.ceil(rect.width) + 6);
    const h = Math.max(80, Math.ceil(rect.height) + 6);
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
    presetLabel.textContent = presetNames[cfg.hudPreset] || 'Cómoda';
    btnMode.textContent = cfg.counterMode === 'turn' ? 'Turno' : 'Combate';
    btnMode.classList.toggle('on', cfg.counterMode === 'turn');

    const fight = latestSnapshot && latestSnapshot.fight;
    if (!fight) {
      dot.classList.remove('live');
      titleEl.textContent = 'Esperando combate…';
      metaEl.textContent = '—';
      totalLabel.textContent = cfg.counterMode === 'turn' ? 'Daño turno' : 'Daño combate';
      totalNum.textContent = '0';
      comboEl.style.display = 'none';
      rowsEl.innerHTML = '<div class="empty">Escuchando wakfu.log en vivo.</div>';
      requestAnimationFrame(reportGeometry);
      return;
    }

    dot.classList.toggle('live', Boolean(fight.live));
    const foeTitle = (fight.foes && fight.foes.length > 0)
      ? fight.foes[0] + (fight.mobCount > 1 ? ' (' + fight.mobCount + ')' : '')
      : 'Combate #' + fight.id;
    titleEl.textContent = foeTitle;
    metaEl.textContent = formatDur(fight.durationSec) + (fight.waves > 1 ? ' · Ol.' + fight.waves : '');

    if (cfg.counterMode === 'turn') {
      const turnOwner = latestSnapshot.turnOwner;
      totalLabel.textContent = turnOwner ? ('Turno · ' + turnOwner) : 'Daño turno';
      totalNum.textContent = fmt.format(latestSnapshot.turnDamage || 0);
    } else {
      totalLabel.textContent = 'Daño combate';
      totalNum.textContent = fmt.format(fight.totalDamage || 0);
    }

    // Combo strip
    if (cfg.showCombo && recentCasts.length > 0) {
      comboEl.style.display = 'flex';
      comboEl.innerHTML = '';
      for (const c of recentCasts.slice(-8)) {
        const tile = document.createElement('div');
        tile.className = 'spell-tile' + (c.crit ? ' crit' : '');
        tile.title = c.fighter + ' · ' + c.spell + (c.crit ? ' (Crítico)' : '');
        if (c.icon) {
          const img = document.createElement('img');
          img.src = c.icon;
          img.alt = c.spell;
          img.onerror = () => { img.remove(); };
          tile.appendChild(img);
        } else {
          const fb = document.createElement('span');
          fb.className = 'spell-fallback';
          fb.textContent = (c.spell || '?').slice(0, 2).toUpperCase();
          tile.appendChild(fb);
        }
        if (c.crit) {
          const star = document.createElement('span');
          star.className = 'crit-dot';
          star.textContent = '★';
          tile.appendChild(star);
        }
        comboEl.appendChild(tile);
      }
    } else {
      comboEl.style.display = 'none';
    }

    // Fighter meter
    if (cfg.showMeter) {
      rowsEl.style.display = 'flex';
      const fighters = (fight.fighters || [])
        .filter((f) => !cfg.onlyAllies || f.isAlly)
        .sort((a, b) => (b.damage || 0) - (a.damage || 0))
        .slice(0, cfg.hudPreset === 'simple' ? 3 : 6);
      const maxDmg = Math.max(1, ...fighters.map((f) => f.damage || 0));
      const sumDmg = Math.max(1, fighters.reduce((s, f) => s + (f.damage || 0), 0));
      rowsEl.innerHTML = '';
      if (fighters.length === 0) {
        rowsEl.innerHTML = '<div class="empty">Sin golpes registrados aún.</div>';
      } else {
        for (const f of fighters) {
          const pct = Math.round(((f.damage || 0) / sumDmg) * 100);
          const barW = Math.max(3, Math.round(((f.damage || 0) / maxDmg) * 100));
          const row = document.createElement('div');
          row.className = 'row';
          const healTag = (cfg.showHeals && f.healing > 0)
            ? '<span class="sub-heal">+' + fmt.format(f.healing) + '</span>'
            : '';
          const armorTag = (cfg.showArmor && f.armor > 0)
            ? '<span class="sub-armor">🛡' + fmt.format(f.armor) + '</span>'
            : '';
          const iconHtml = f.classIcon ? '<img src="' + f.classIcon + '" alt="" />' : '';
          row.innerHTML =
            '<div class="row-top">' +
              '<div class="who">' + iconHtml + '<span class="who-name"></span></div>' +
              '<div class="nums">' + healTag + armorTag + '<span class="dmg">' + fmt.format(f.damage || 0) + '</span><span class="pct">' + pct + '%</span></div>' +
            '</div>' +
            '<div class="track"><div class="fill" style="width:' + barW + '%"></div></div>';
          row.querySelector('.who-name').textContent = f.name;
          rowsEl.appendChild(row);
        }
      }
    } else {
      rowsEl.style.display = 'none';
    }

    requestAnimationFrame(reportGeometry);
  }

  dragEl.addEventListener('mousedown', (e) => {
    if (e.button === 0) hudCall('/hud/drag');
  });
  btnMode.addEventListener('click', () => {
    const next = cfg.counterMode === 'turn' ? 'fight' : 'turn';
    hudCall('/hud/counter?mode=' + next);
  });
  btnPreset.addEventListener('click', () => {
    const order = ['simple', 'comfortable', 'complete'];
    const idx = order.indexOf(cfg.hudPreset);
    const next = order[(idx + 1) % order.length];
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
