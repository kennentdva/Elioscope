import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const bundledTool = fileURLToPath(new URL('../.elioscope/browser-tools/node_modules/playwright-core', import.meta.url));
const { chromium } = require(process.env.ELIOSCOPE_PLAYWRIGHT_MODULE || bundledTool);
const exportedSite = fileURLToPath(new URL('../apps/web/out/', import.meta.url));
const origin = 'https://elioscope.test';
const capture = process.env.ELIOSCOPE_CAPTURE_DIR ? resolve(process.env.ELIOSCOPE_CAPTURE_DIR) : undefined;
const mediaTypes = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.mjs': 'application/javascript',
  '.wasm': 'application/wasm', '.json': 'application/json', '.svg': 'image/svg+xml', '.ttf': 'font/ttf' };
const index = JSON.parse(readFileSync(join(exportedSite, 'engine/catalog-index.json'), 'utf8'));
const helmet = index.items.find(item => item.item_id === 25946);
const dagger = index.items.find(item => item.item_id === 25185) ?? index.items.find(item => item.slot_ids.includes(2) && item.level >= 120 && item.level <= 170);
const bow = index.items.find(item => item.item_id === 26054);
assert.ok(helmet?.slot_ids.includes(9) && dagger?.slot_ids.includes(2) && bow?.blocked_slots.includes(2));

// Public item IDs and fabricated records in the shape stored before deck and element fields.
const oldWorkspace = {
  title: 'Conjunto anterior de prueba', level: 170, ap: 8, mp: 3, critical: 0, resistance: 3,
  aptitudes: { ap: 1, mp: 0, critical: 0, resistance: 0 }, inventory: { [dagger.item_id]: 2 }, pins: {}, excluded: [],
  equipped: { 9: helmet.item_id, 2: dagger.item_id }, catalog: null,
  records: [
    { kind: 'purchase', id: 'compra-prueba', occurred_at: 1735689600000, item_id: dagger.item_id, quantity: 2, kamas: 5432 },
    { kind: 'set_purchase', id: 'asignacion-prueba', purchase_id: 'compra-prueba', set_id: 'current-build', slot: '2', quantity: 2 },
  ],
  journal: [{ id: 'salida-prueba', occurred_at: 1735689600000, dungeon: 'Mazmorra ficticia de migración', stasis: 2,
    duration_min: 5, outcome: 'victory', kamas_loot: 24, notes: 'Registro ficticio' }],
};

let browser;
before(async () => {
  if (capture) await mkdir(capture, { recursive: true });
  browser = await chromium.launch({ executablePath: process.env.ELIOSCOPE_CHROMIUM || undefined, args: ['--disable-logging'] });
});
after(async () => { await browser?.close(); });

async function withPage(run, viewport = { width: 960, height: 660 }) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', permissions: ['clipboard-read', 'clipboard-write'] });
  try {
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === '/__fixture') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Fixture</title>' });
      const file = resolve(exportedSite, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
      const segment = relative(exportedSite, file);
      if (segment === '..' || segment.startsWith(`..${sep}`) || isAbsolute(segment) || !statSync(file, { throwIfNoEntry: false })?.isFile()) {
        return route.fulfill({ status: 404 });
      }
      return route.fulfill({ path: file, contentType: mediaTypes[extname(file)] });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await run(page);
    assert.deepEqual(errors, [], 'unexpected browser exceptions');
  } finally {
    await context.close();
  }
}

async function tab(page, name) {
  await page.getByRole('tab', { name, exact: true }).click();
  if (name !== 'Constructor') return;
  // The Constructor opens on the list of builds: open the last one used, as a player would.
  await page.locator('.build-card, .forge-bar').first().waitFor();
  const card = page.locator('.build-card[data-active="true"]');
  if (await card.count()) await card.click();
  await page.locator('.forge-bar').waitFor();
}
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page, value) => page.getByText(value, { exact: false }).first().waitFor();
const navigate = page => page.goto(origin, { waitUntil: 'domcontentloaded' });
const screenshot = (page, name) => capture && page.screenshot({ path: join(capture, `${name}.png`), animations: 'disabled' });

async function seedLegacy(page, seed = oldWorkspace) {
  await page.goto(`${origin}/__fixture`);
  await page.evaluate(fixture => new Promise((done, reject) => {
    const request = indexedDB.open('elioscope-builder', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('workspace', 'readwrite');
      tx.oncomplete = () => { db.close(); done(); };
      tx.onabort = () => reject(tx.error);
      tx.objectStore('workspace').put(fixture, 'current');
    };
  }), seed);
  await navigate(page);
}

function storedWorkspace(page) {
  return page.evaluate(() => new Promise((done, reject) => {
    const request = indexedDB.open('elioscope-builder', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('workspace').objectStore('workspace').get('current');
      read.onsuccess = () => { db.close(); done(read.result); };
      read.onerror = () => reject(read.error);
    };
  }));
}

test('one-screen Constructor cancels and confirms a two-hand replacement, then optimizes around a fixed piece', { timeout: 90_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  await button(page, `Fijar ${helmet.name} en Casco`).waitFor();
  await page.getByRole('searchbox', { name: 'Buscar equipo por nombre o ID' }).fill(String(bow.item_id));
  await button(page, `Ver ficha de ${bow.name}`).click();
  await button(page, 'Equipar y quitar').click();
  await button(page, 'Cancelar').click();
  assert.equal((await storedWorkspace(page)).equipped[2], dagger.item_id);
  await button(page, 'Equipar y quitar').click();
  await button(page, 'Confirmar cambio').click();
  await text(page, 'Se retiró');
  assert.equal((await storedWorkspace(page)).equipped[2], undefined);
  await button(page, `Fijar ${helmet.name} en Casco`).click();
  await button(page, `Desfijar ${helmet.name} en Casco`).waitFor();
  await screenshot(page, 'constructor');
  await tab(page, 'Armador');
  await button(page, 'Armar set').click();
  const proposals = page.locator('.forge-proposal');
  await proposals.first().waitFor({ timeout: 45_000 });
  assert.ok(await proposals.count() >= 2, 'at least two different proposals');
  assert.ok((await proposals.allTextContents()).every(content => content.includes(helmet.name)));
  await button(proposals.first(), 'Equipar este set').click();
  await button(page, 'Deshacer').waitFor();
  assert.equal((await storedWorkspace(page)).equipped[9], helmet.item_id);
  await button(page, 'Deshacer').click();
  await button(page, 'Deshacer').waitFor({ state: 'hidden' });
  assert.deepEqual((await storedWorkspace(page)).equipped, { 1: bow.item_id, 9: helmet.item_id });
}));

test('Mejorar mi build proposes single changes, never on a locked piece, and applies one with undo', { timeout: 60_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  await tab(page, 'Armador');
  await button(page, 'Buscar mejoras').click();
  const rows = page.locator('.upgrade-list li');
  await rows.first().waitFor();
  await page.locator(`.upgrade-locks button[title^="Casco: ${helmet.name}"]`).click();
  assert.equal((await storedWorkspace(page)).pins[9], helmet.item_id);
  await button(page, 'Volver a buscar').click();
  await rows.first().waitFor();
  assert.ok((await rows.allTextContents()).every(content => !content.startsWith('Casco:')), 'the locked helmet is never changed');
  const first = await rows.first().locator('strong').textContent();
  await button(rows.first(), 'Aplicar').click();
  await button(page, 'Deshacer').waitFor();
  const slot = Object.entries({ 'Arma principal': 1, 'Segunda mano': 2 }).find(([label]) => first?.startsWith(label));
  assert.equal((await storedWorkspace(page)).equipped[9], helmet.item_id, 'the locked piece stays');
  if (slot) assert.notEqual((await storedWorkspace(page)).equipped[slot[1]], oldWorkspace.equipped[slot[1]]);
}));

test('a prior IndexedDB workspace survives sharing, reload, selecting the original and planning in Oficios', { timeout: 80_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  await tab(page, 'Resumen');
  await button(page, 'Copiar código del set').click();
  const code = await page.getByLabel('Código para compartir').inputValue();
  assert.match(code, /^e1\./);
  await text(page, 'Código de conjunto copiado');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);
  await page.getByLabel('Pegar código de conjunto').fill(code);
  await button(page, 'Importar como conjunto nuevo').click();
  await text(page, 'Conjunto importado como copia local');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await tab(page, 'Constructor');
  await button(page, `Fijar ${helmet.name} en Casco`).waitFor();
  const copied = await storedWorkspace(page);
  assert.notEqual(copied.activeBuildId, 'current-build');
  assert.deepEqual(copied.equipped, oldWorkspace.equipped);
  assert.deepEqual(copied.savedBuilds['current-build'].equipped, oldWorkspace.equipped);
  assert.equal(copied.savedBuilds['current-build'].points.major_ap, 1);
  await tab(page, 'Resumen');
  await button(page, 'Enviar faltantes a Oficios').click();
  const missing = page.getByRole('region', { name: 'Faltantes del conjunto' });
  await text(missing, helmet.name);
  assert.equal(await missing.getByText(dagger.name, { exact: false }).count(), 0);
  await button(missing, 'Planificar').click();
  await page.getByRole('heading', { name: /Orden de fabricación \([1-9]/ }).waitFor();
  await page.getByRole('heading', { name: /Faltantes por recolectar o comprar/ }).waitFor();
  await screenshot(page, 'oficios');
  await tab(page, 'Constructor');
  await button(page, '‹ Builds').click();
  await page.locator('.build-card[data-build="current-build"]').click();
  await text(page, 'Conjunto activo guardado.');
  const after = await storedWorkspace(page);
  assert.equal(after.activeBuildId, 'current-build');
  assert.deepEqual(after.inventory, oldWorkspace.inventory);
  assert.deepEqual(after.records, oldWorkspace.records);
  assert.equal(after.journal[0].dungeon, oldWorkspace.journal[0].dungeon);
}));

test('all six sections have a usable entry point and basic flows work with a new profile', { timeout: 80_000 }, () => withPage(async page => {
  await navigate(page);
  await text(page, 'Modo web');
  await screenshot(page, 'combate-inicio');
  await button(page, 'Abrir calculadora').click();
  await text(page, 'Calculadora de daño');
  await page.getByLabel('Base', { exact: true }).fill('110');
  await page.getByLabel('Dominio', { exact: true }).fill('0');
  await page.getByLabel('% Daños', { exact: true }).fill('0');
  await page.getByLabel('% Res. objetivo', { exact: true }).fill('0');
  await page.locator('.rc-calc-grid select').first().selectOption('front');
  await page.getByLabel('Golpe crítico (+25%)').uncheck();
  await text(page, '110 PdV');
  await tab(page, 'Constructor');
  await page.getByRole('searchbox', { name: 'Buscar equipo por nombre o ID' }).waitFor();
  await tab(page, 'Catálogo');
  await page.getByLabel('Buscar en catálogo real').fill(String(helmet.item_id));
  await text(page, helmet.name);
  await button(page, 'Mi nivel').click();
  await page.getByText(helmet.name, { exact: true }).waitFor({ state: 'hidden' });
  await page.getByLabel('Nivel máximo en explorador').fill('');
  await text(page, helmet.name);
  await screenshot(page, 'catalogo');
  await tab(page, 'Oficios');
  // Oficios opens on the game-like window; the older tools stay one tab away.
  await page.getByRole('heading', { name: 'Oficios', exact: true }).waitFor();
  await page.getByRole('tab', { name: 'Recetas', exact: true }).waitFor();
  await text(page, 'resultados');
  await page.getByRole('tab', { name: /Stock, rutas y plan/ }).click();
  await page.getByRole('tab', { name: /Plan paso a paso/ }).waitFor();
  await tab(page, 'Libro');
  await page.getByRole('heading', { name: /Historial confirmado/ }).waitFor();
  await screenshot(page, 'libro');
  const market = JSON.parse(readFileSync(join(exportedSite, 'engine/market-items.json'), 'utf8'));
  const sellable = market.items.find(item => item.id === helmet.item_id) ?? market.items.find(item => item.id > 0);
  await page.getByLabel('Buscar objeto comerciable por nombre o ID').fill(String(sellable.id));
  await page.getByLabel('Seleccionar objeto comerciable').selectOption(String(sellable.id));
  await page.getByLabel('Unidades del lote').fill('2');
  await page.getByLabel('Fecha y hora local').fill('2025-01-02T12:00');
  await page.getByLabel('Total del lote en kamas').fill('750');
  await button(page, 'Confirmar compra').click();
  await text(page, 'Movimiento confirmado en el libro local.');
  const purchased = await storedWorkspace(page);
  assert.equal(purchased.inventory[sellable.id], 2);
  assert.equal(purchased.records.find(record => record.kind === 'purchase')?.kamas, 750);
  await tab(page, 'Diario');
  await button(page, 'Añadir a mano').click();
  await page.getByLabel('Mazmorra', { exact: true }).fill('Mazmorra ficticia de la prueba');
  await button(page, 'Añadir').click();
  await text(page, 'Mazmorra ficticia de la prueba');
  await screenshot(page, 'diario');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await tab(page, 'Diario');
  await text(page, 'Mazmorra ficticia de la prueba');
  await page.setViewportSize({ width: 390, height: 844 });
  await tab(page, 'Constructor');
  await page.getByRole('searchbox', { name: 'Buscar equipo por nombre o ID' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Constructor overflows horizontally at 390px');
}));

test('Community previews a set before opt-in and cancelling leaves outbound sharing disabled', { timeout: 35_000 }, () => withPage(async page => {
  const pieces = {};
  for (const slot of [1, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
    const item = index.items.find(entry => entry.slot_ids.includes(slot) && entry.level <= 170 && !Object.values(pieces).includes(entry.item_id));
    assert.ok(item);
    pieces[slot] = item.item_id;
  }
  const posts = [];
  page.on('request', request => { if (request.method() === 'POST' && request.url().includes('/shared_lines')) posts.push(request.url()); });
  await seedLegacy(page, { ...oldWorkspace, equipped: pieces, job: 11, roles: ['tank'] });
  await tab(page, 'Constructor');
  await tab(page, 'Comunidad');
  const community = page.locator('.community-share');
  await community.getByText('Compartir mis datos', { exact: true }).click();
  await text(community, 'Envío de datos desactivado.');
  await community.getByText('Ver datos antes de compartir (1)', { exact: true }).click();
  await community.getByText(/^s1\|/).waitFor();
  await button(community, 'Activar envío automático').click();
  await button(community, 'Confirmar envío automático').waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem('elioscope-share')), null);
  await button(community, 'Cancelar').click();
  await text(community, 'Envío de datos desactivado.');
  assert.deepEqual(posts, []);
  await button(community, 'Activar envío automático').click();
  await button(community, 'Confirmar envío automático').click();
  await text(community, 'Envío automático activado.');
  await button(community, 'Desactivar envío automático').click();
  assert.equal(await page.evaluate(() => localStorage.getItem('elioscope-share')), '0');
  assert.deepEqual(posts, []);
}));

// The desktop-only parts (Combate › Combos, the dungeon guide, the HUD's guide button) only
// render with the Tauri bridge: a fictitious one, with a fictitious fight in progress.
test('desktop: the HUD guide button and the Combate tab with a fight in progress render without errors', { timeout: 40_000 }, () => withPage(async page => {
  const fighter = (name, isAlly, spells) => ({
    name, isAlly, local: isAlly, breedId: isAlly ? 9 : 2000, classKey: null, classIcon: null, damage: 100, healing: 0, armor: 0, taken: 0,
    casts: spells.length, crits: 0, blocks: 0, elements: [], damageOutside: [], healOutside: [], shieldOutside: [],
    turns: [{ turnId: 1, spells: spells.map(spell => ({ name: spell, crit: false, summon: false, caster: name, icon: null, hits: [], heals: [], shields: [] })), others: [], healOthers: [], shieldOthers: [] }],
  });
  const state = {
    fights: [{
      id: 1, wakfuFightId: '1', live: true, startedAt: 1735689600000, endedAt: null, durationSec: 60, victory: false, isNew: true,
      totalDamage: 100, totalHealing: 0, totalArmor: 0, foes: ['Monstruo de prueba'], foeTotals: [], enemies: [{ name: 'Monstruo de prueba', breedId: 2000, count: 1 }],
      mobCount: 1, waves: 1, challenges: [], elements: [], loot: [], kamas: 0,
      fighters: [fighter('Pruebo', true, ['Flecha de prueba', 'Lluvia de prueba']), fighter('Monstruo de prueba', false, [])],
    }],
    breaks: [], devotion: [], session: null, paused: false, logAvailable: true, logSource: 'wakfu.log', logPath: null,
    reader: { status: 'receiving', message: '', warnings: [] }, turnOwner: 'Pruebo', turnDamage: 0,
    settings: { hudEnabled: true, onlyOverWakfu: true, autoHideOutOfCombat: true, showCombo: true, combos: [], femaleCharacters: [] },
  };
  await page.addInitScript(json => {
    const listeners = {};
    window.__fire = (name, payload) => (listeners[name] || []).forEach(listener => listener({ payload }));
    window.__listening = name => (listeners[name] || []).length;
    window.__TAURI__ = {
      core: { invoke: async command => (command.startsWith('combat_') && command !== 'combat_portrait_base' ? JSON.parse(json)
        : command === 'launch_get' ? {}
        : command === 'game_tips' ? [[1, 'Cada oficio tiene una <text color="importantTextColor">máquina de prueba</text>.\\nEstán marcadas en el mapa con un martillo de prueba.']]
        : null) },
      event: { listen: async (name, listener) => { (listeners[name] ||= []).push(listener); return () => {}; } },
    };
  }, JSON.stringify(state));
  await navigate(page);
  await page.waitForFunction(() => window.__listening?.('combat:open-guide') && window.__listening('combat:focus-tab'));
  // No dungeon known: the HUD's guide button opens Guía › Mazmorras to pick one.
  await page.evaluate(() => window.__fire('combat:open-guide'));
  await page.getByPlaceholder('Buscar mazmorra o nivel…').waitFor();
  await page.evaluate(() => window.__fire('combat:focus-tab'));
  await page.locator('.combo-editor > summary').waitFor();
  await page.locator('.combo-editor > summary').click();
  await text(page, 'Hechizos que Pruebo ha lanzado');
  // A fight just starting: no ally identified yet (no class). Combos used to crash the whole panel here.
  await page.evaluate(json => {
    const next = JSON.parse(json);
    next.fights[0].fighters = next.fights[0].fighters.map(fighter => ({ ...fighter, breedId: null, turns: [] }));
    window.__fire('combat:update', next);
  }, JSON.stringify(state));
  await text(page, 'Combos');
  // Guía › Qué hago shows one of the game's tips, read from the install (here a fictitious one).
  await page.getByRole('tab', { name: 'Guía', exact: true }).click();
  // The HUD's 📖 left the book on Mazmorras: turn the pages to «Qué hago».
  await page.getByRole('button', { name: 'Página siguiente: Misiones de Wakfu' }).click();
  await page.getByRole('button', { name: 'Página siguiente: Qué hago' }).click();
  await page.getByText('Consejo del juego').waitFor();
  await page.locator('.wk-game-tip b', { hasText: 'máquina de prueba' }).waitFor();
  await screenshot(page, 'escritorio-consejo');
  await screenshot(page, 'escritorio-combate');
}));
