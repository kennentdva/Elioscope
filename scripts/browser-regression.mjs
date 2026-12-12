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

test('Constructor reports the saved count and refreshes the melee shards on a level-155 helmet', { timeout: 30_000 }, () => withPage(async page => {
  const goggles = index.items.find(item => item.item_id === 22757);
  const meleeSockets = [{ color: 1, shard: 27097, level: 8 }, { color: 1, shard: 27097, level: 8 }, { color: 1, shard: 27097, level: 8 }, { color: 2 }];
  const reads = [
    { itemId: goggles.item_id, name: goggles.name, level: goggles.level, slot: 9, sockets: meleeSockets, shardLines: Array(3).fill('38 Dominio de melé') },
    { itemId: dagger.item_id, name: dagger.name, level: dagger.level, slot: 2, sockets: [], shardLines: [] },
  ];
  await page.addInitScript(fixtures => localStorage.setItem('elioscope.item-read', JSON.stringify(fixtures)), reads);
  await seedLegacy(page, { ...oldWorkspace, equipped: { 9: goggles.item_id }, enchantments: { 9: { sockets: [{ color: 1, shard: 27098, level: 8 }] } } });
  await tab(page, 'Constructor');
  await button(page, 'Equipar todo (2)').click();
  await page.getByText('Equipadas 2 piezas leídas del juego.', { exact: true }).waitFor({ timeout: 4500 });
  const saved = await storedWorkspace(page);
  assert.deepEqual(saved.equipped, { 2: dagger.item_id, 9: goggles.item_id });
  assert.deepEqual(saved.enchantments[9].sockets, meleeSockets);
  const row = page.getByRole('region', { name: 'Piezas leídas del juego' }).getByRole('listitem').filter({ hasText: goggles.name });
  assert.equal(await row.locator('[title="Dominio de melé · nivel 8"] img[src$="/MELEE_DMG.png"]').count(), 3);
  const sheet = page.getByRole('region', { name: 'Estadísticas del conjunto' });
  const melee = sheet.locator('.sheet-stats > div').filter({ has: page.getByText('Dominio de melé', { exact: true }) });
  assert.equal(await melee.locator('dd').textContent(), '150', '36 base plus 114 from shards');
  await button(row, 'Poner engarces').click();
  await page.getByText(`${goggles.name} equipada con sus engarces del juego.`, { exact: true }).waitFor();
}));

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
  const rows = page.locator('.upgrade-list > li');
  await rows.first().waitFor();
  await page.locator(`.upgrade-locks button[title^="Casco: ${helmet.name}"]`).click();
  assert.equal((await storedWorkspace(page)).pins[9], helmet.item_id);
  await button(page, 'Volver a buscar').click();
  await rows.first().waitFor();
  assert.ok((await rows.allTextContents()).every(content => !content.startsWith('Casco:')), 'the locked helmet is never changed');
  const first = await rows.first().locator('strong').textContent();
  await rows.first().getByRole('button', { name: /^Aplicar(?: cambios| conjunto)?$/ }).click();
  await button(page, 'Deshacer').waitFor();
  const slot = Object.entries({ 'Arma principal': 1, 'Segunda mano': 2 }).find(([label]) => first?.startsWith(label));
  assert.equal((await storedWorkspace(page)).equipped[9], helmet.item_id, 'the locked piece stays');
  if (slot) assert.notEqual((await storedWorkspace(page)).equipped[slot[1]], oldWorkspace.equipped[slot[1]]);
}));

test('Mejorar mi build previews an epic move and applies and undoes both pieces together', { timeout: 60_000 }, () => withPage(async page => {
  const sample = (item_id, name, slot, rarity, mastery_elemental) => ({
    ...helmet, item_id, name, level: 150, rarity, quality: rarity === 'epic' ? 7 : 4,
    slot_ids: [slot], blocked_slots: [], characteristics: { mastery_elemental },
  });
  const pieces = [sample(900001, 'Casco épico anterior', 9, 'epic', 70), sample(900002, 'Casco épico nuevo', 9, 'epic', 90),
    sample(900003, 'Casco legendario de prueba', 9, 'ordinary', 250),
    sample(900004, 'Capa anterior', 7, 'ordinary', 50), sample(900005, 'Capa épica de prueba', 7, 'epic', 100)];
  pieces[0].characteristics.res_water = 60;
  await page.route('**/engine/catalog-index.json', route => route.fulfill({ json: { ...index, items: pieces } }));
  await page.addInitScript(() => localStorage.setItem('elioscope.market-offers', JSON.stringify({
    900003: [{ kamas: 3000, sockets: [], sublimation: false, at: 1 }],
    900005: [{ kamas: 3990, sockets: [40, 30, 10], sublimation: false, at: 1 }],
  })));
  const equipped = { 7: 900004, 9: 900001 };
  await seedLegacy(page, { ...oldWorkspace, equipped });
  await tab(page, 'Constructor');
  await tab(page, 'Armador');
  const upgrades = page.getByRole('region', { name: 'Mejorar mi build' });
  await upgrades.getByRole('spinbutton', { name: 'PA mínimo', exact: true }).fill('30');
  await button(page, 'Buscar mejoras').click();
  await upgrades.getByText(/No encontré una mejora que cumpla tus mínimos/).waitFor();
  await upgrades.getByRole('spinbutton', { name: 'PA mínimo', exact: true }).fill('7');
  await upgrades.getByRole('spinbutton', { name: /Pérdida máxima por elemento/ }).fill('100');
  await button(page, 'Volver a buscar').click();
  const rows = page.locator('.upgrade-list > li');
  await rows.filter({ hasText: 'Casco épico nuevo' }).waitFor();
  const move = rows.filter({ hasText: 'Casco legendario de prueba' });
  await move.getByText(/El épico pasa a Capa con Capa épica de prueba en vez de Capa anterior/).waitFor();
  await move.locator('.upgrade-warn').filter({ hasText: /Pierdes resistencia:.*Agua/ }).waitFor();
  await move.getByText('1 pieza sin descubrir (coste de ranuras pendiente).').waitFor();
  await move.getByText('1 ranura pendiente sin valorar.').waitFor();
  await upgrades.getByRole('spinbutton', { name: 'Abrir o recolorear una ranura (K)' }).fill('1000');
  await upgrades.getByRole('spinbutton', { name: 'Presupuesto para mejoras (K)' }).fill('12000');
  await button(page, 'Volver a buscar').click();
  await upgrades.getByText(/Encontré una mejora que cumple tus mínimos y tiene el coste completo/).waitFor();
  await move.getByText(/11[.\s]?990 K/).waitFor();
  assert.equal(await move.locator('.upgrade-piece-label .gear-glyph').count(), 4);
  await move.getByText('Estadísticas de las piezas y ofertas').click();
  await move.locator('.sheet-characteristics').first().waitFor();
  const capeLock = page.locator('.upgrade-locks button[title^="Capa: Capa anterior"]');
  await capeLock.click();
  await button(move, 'Aplicar las dos').waitFor({ state: 'hidden' });
  await capeLock.click();
  await button(page, 'Volver a buscar').click();
  await button(move, 'Aplicar las dos').click();
  await button(page, 'Deshacer').waitFor();
  assert.deepEqual((await storedWorkspace(page)).equipped, { 7: 900005, 9: 900003 });
  await button(page, 'Deshacer').click();
  await button(page, 'Deshacer').waitFor({ state: 'hidden' });
  assert.deepEqual((await storedWorkspace(page)).equipped, equipped);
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
  await page.getByLabel('Pegar código o lista de piezas').fill(code);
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

test('all web sections have a usable entry point and basic flows work with a new profile', { timeout: 80_000 }, () => withPage(async page => {
  await navigate(page);
  // Elioscope Web opens directly on Constructor (no Combate / Libro / Diario tabs).
  await page.locator('.build-card, .forge-bar').first().waitFor();
  assert.equal(await page.getByRole('tab', { name: 'Combate', exact: true }).count(), 0);
  assert.equal(await page.getByRole('tab', { name: 'Libro', exact: true }).count(), 0);
  assert.equal(await page.getByRole('tab', { name: 'Diario', exact: true }).count(), 0);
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
  await tab(page, 'Guía');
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
  await page.route('https://vertylo.github.io/wakassets/jsons/dungeons.json', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' },
    json: [{ id: 104, level: 171, name: ['Donjon des Tropikes', 'tropickle dungeon', 'mazmorra de los tropikos', 'calabouco dos tropikos'] },
      { id: 905, level: 50, name: ['Donjon des Essais', 'trial dungeon', 'mazmorra de los ensayos', 'masmorra dos ensaios'] }],
  }));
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
      core: { invoke: async command => ((window.__invoked ||= []).push(command), command.startsWith('combat_') && command !== 'combat_portrait_base' ? JSON.parse(json)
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
  await page.getByRole('button', { name: /Mazmorra de los tropikos/i }).click();
  const tactics = page.getByRole('region', { name: 'Táctica de la mazmorra' });
  await tactics.getByText('Quita la protección del jefe').waitFor();
  await button(tactics, 'Ver guía completa').waitFor();
  await page.evaluate(() => window.__fire('combat:focus-tab'));
  await page.locator('.combo-editor > summary').waitFor();
  await page.locator('.combo-editor > summary').click();
  await text(page, 'Hechizos que Pruebo ha lanzado');
  // A fight just starting: no ally identified yet (no class). Combos used to crash the whole panel here.
  await page.evaluate(json => {
    const next = JSON.parse(json);
    next.fights[0].fighters = next.fights[0].fighters.map(fighter => ({ ...fighter, breedId: null, turns: [] }));
    next.fights[0].dungeon = { inDungeon: true, stasis: null, name: 'Mazmorra de los tropikos' };
    window.__fire('combat:update', next);
  }, JSON.stringify(state));
  await text(page, 'Combos');
  await tactics.getByText('Ataca antes de que vuelva a jugar').waitFor();
  // A live fight in a dungeon named by its badge, one without tactics of its own: the guide
  // window is never opened by itself (0.1.35 opened it on every such fight).
  await page.evaluate(json => {
    const next = JSON.parse(json);
    next.fights[0].dungeon = { inDungeon: true, stasis: null, name: 'Mazmorra de los ensayos' };
    window.__fire('combat:update', next);
  }, JSON.stringify(state));
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__invoked.includes('open_dungeon_window')), false);
  // Guía › Qué hago shows one of the game's tips, read from the install (here a fictitious one).
  await page.getByRole('tab', { name: 'Guía', exact: true }).click();
  // The HUD's 📖 left the book on Mazmorras: turn the pages to «Qué hago».
  await page.getByRole('button', { name: 'Página siguiente: Misiones de Wakfu' }).click();
  await page.getByRole('button', { name: 'Página siguiente: Logros' }).click();
  await page.getByRole('button', { name: 'Página siguiente: Traductor (ES/EN/FR)' }).click();
  await page.getByRole('button', { name: 'Página siguiente: Qué hago' }).click();
  await page.getByText('Consejo del juego').waitFor();
  await page.locator('.wk-game-tip b', { hasText: 'máquina de prueba' }).waitFor();
  await screenshot(page, 'escritorio-consejo');
  await screenshot(page, 'escritorio-combate');
}));

test('desktop, one screen: the market scan goes on with the panel folded, the orb counts pages, and a full list stops it', { timeout: 60_000 }, () => withPage(async page => {
  // Two public items whose name and level no other piece shares, so a page saves their price.
  const counts = new Map();
  for (const item of index.items) counts.set(`${item.name}|${item.level}`, (counts.get(`${item.name}|${item.level}`) ?? 0) + 1);
  const [one, two] = index.items.filter(item => item.level >= 100 && counts.get(`${item.name}|${item.level}`) === 1 && /^[\p{L} ]+$/u.test(item.name)).slice(0, 2);
  // A fabricated Mercadillo page, laid out as the Windows OCR reads it (one line per header word).
  const word = (text, x, y) => ({ text, words: [{ text, x, y, w: text.length * 8, h: 14 }] });
  const capture = (item, kamas, page) => ({ width: 1920, height: 1080, marks: [
    { x: 1010, y: 425, w: 21, h: 21, color: 1, full: true },
    { x: 1052, y: 425, w: 21, h: 21, color: 4, full: false },
  ], lines: [
    word('Nombre', 606, 384), word('Niv.', 948, 384), word('Encantamiento', 1019, 384), word('Cantidad', 1187, 384), word('Precio', 1351, 384),
    { text: item.name, words: item.name.split(' ').map((text, at) => ({ text, x: 673 + at * 60, y: 430, w: 55, h: 14 })) },
    word(String(item.level), 952, 430), word('1', 1226, 430), word(kamas, 1314, 429), word(`Página ${page}/2`, 1291, 966),
  ] });
  await page.addInitScript(() => {
    const listeners = {};
    window.__calls = [];
    window.__fire = (name, payload) => (listeners[name] || []).forEach(listener => listener({ payload }));
    window.__TAURI__ = {
      core: { invoke: async command => { window.__calls.push(command); return command === 'market_scan_start' ? true : command === 'launch_get' ? {} : command === 'review_market_window' ? window.__ownMarket : null; } },
      event: { listen: async (name, listener) => { (listeners[name] ||= []).push(listener); return () => {}; } },
    };
  });
  await navigate(page);
  await page.locator('.orb').click();
  await page.locator('nav.radial').getByRole('button', { name: /Libro/ }).first().click();
  await button(page, 'Empezar').click();
  await page.evaluate(payload => window.__fire('market:page', payload), capture(one, '12.000', 1));
  await page.locator('.market-scan-progress').getByText('1 de 2 páginas', { exact: false }).waitFor();
  // Back to Wakfu with one screen: the panel folds into the orb and the scan must not stop.
  await page.getByRole('button', { name: /Recoger en el orbe/ }).click();
  await page.locator('.orb-badge').getByText('1/2').waitFor();
  assert.ok(!(await page.evaluate(() => window.__calls)).includes('market_scan_stop'), 'folding the panel stopped the scan');
  // Pause and resume from the orb's menu, without opening the panel: the page count is kept.
  await page.locator('.orb').click();
  await button(page, 'Pausar escaneo').click();
  await page.waitForFunction(() => window.__calls.includes('market_scan_stop'));
  await page.locator('.radial-task').getByText('En pausa 1/2').waitFor();
  await button(page, 'Seguir escaneando').click();
  await page.waitForFunction(() => window.__calls.filter(call => call === 'market_scan_start').length === 2);
  await page.locator('.radial-task').getByText('Mercado 1/2').waitFor();
  await page.evaluate(() => { window.__calls = []; });
  await page.evaluate(payload => window.__fire('market:page', payload), capture(two, '34.000', 2));
  await page.waitForFunction(() => window.__calls.includes('market_scan_stop'));
  await page.locator('nav.radial').getByRole('button', { name: /Libro/ }).first().click();
  await page.getByText('Lista completa: 2 de 2 páginas', { exact: false }).waitFor();
  const rows = page.getByRole('list', { name: 'Objetos leídos' });
  await rows.locator('li[data-state="saved"]').nth(1).getByRole('img', { name: 'Sublimación detectada' }).waitFor();
  await page.getByText('Ver los 2 precios guardados').click();
  await page.getByRole('list', { name: 'Precios guardados' }).getByRole('img', { name: 'Sublimación detectada' }).first().waitFor();
  const history = page.getByRole('region', { name: 'Historial de precios' });
  await history.getByText('Escaneos guardados (1)').click();
  await history.getByText('2 de 2 páginas · 2 filas · 2 piezas con precio', { exact: true }).waitFor();
  const own = capture(one, '45.000', 1);
  own.lines.unshift(word('Poner en venta un objeto (1/400)', 611, 350));
  await page.evaluate(payload => { window.__ownMarket = payload; }, own);
  await button(history, 'Leer mis objetos en venta').click();
  await button(history, 'Guardar anuncios (1)').click();
  await history.getByText('Anuncios propios guardados: 1').waitFor();

  await navigate(page);
  await page.locator('.orb').click();
  await page.locator('nav.radial').getByRole('button', { name: /Libro/ }).first().click();
  await history.getByText('Escaneos guardados (1)').click();
  await history.getByText('2 de 2 páginas · 2 filas · 2 piezas con precio', { exact: true }).waitFor();
  await history.getByRole('searchbox', { name: 'Buscar objeto para ver sus precios' }).fill(String(one.name));
  await history.getByRole('button', { name: new RegExp(`#${one.item_id}$`) }).click();
  await history.getByText('Anuncio propio', { exact: true }).waitFor();
  await history.getByText('Oferta individual', { exact: true }).waitFor();
}));

test('desktop: what was typed in the panel survives folding it into the orb and opening it again', { timeout: 40_000 }, () => withPage(async page => {
  await page.addInitScript(() => {
    window.__TAURI__ = {
      core: { invoke: async command => (command === 'launch_get' ? {} : null) },
      event: { listen: async () => () => {} },
    };
  });
  await navigate(page);
  await page.locator('.orb').click();
  await page.locator('nav.radial').getByRole('button', { name: /Constructor/ }).first().click();
  const search = page.getByRole('searchbox', { name: 'Buscar build' });
  await search.fill('Gelano');
  await page.getByRole('button', { name: /Recoger en el orbe/ }).click();
  await page.locator('.orb-window .orb').waitFor();
  await page.locator('.orb').click();
  await page.locator('nav.radial').getByRole('button', { name: /Constructor/ }).first().click();
  assert.equal(await search.inputValue(), 'Gelano', 'folding into the orb threw away the search');
}));

test('views and filters survive switching sections and reopening Elioscope', { timeout: 60_000 }, () => withPage(async page => {
  await navigate(page);
  await tab(page, 'Oficios');
  await page.getByRole('tab', { name: /Stock, rutas y plan/ }).click();
  await page.getByRole('tab', { name: /Ruta más cómoda/ }).click();
  await tab(page, 'Catálogo');
  await tab(page, 'Oficios');
  assert.equal(await page.getByRole('tab', { name: /Ruta más cómoda/ }).getAttribute('aria-selected'), 'true', 'switching sections reset the Oficios view');
  await navigate(page);
  await tab(page, 'Oficios');
  assert.equal(await page.getByRole('tab', { name: /Ruta más cómoda/ }).getAttribute('aria-selected'), 'true', 'reopening Elioscope reset the Oficios view');
}));

test('a list of piece names (as copied from Zenith) becomes a new build with those pieces', { timeout: 60_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  await tab(page, 'Resumen');
  await page.getByLabel('Pegar código o lista de piezas').fill(`Casco: ${helmet.name}\n+500 Dominio\n${bow.name}\nPieza Que No Existe`);
  await button(page, 'Importar como conjunto nuevo').click();
  await text(page, '2 piezas reconocidas por su nombre');
  await text(page, 'Sin reconocer: Pieza Que No Existe');
  await page.waitForFunction(() => new Promise(resolve => {
    const open = indexedDB.open('elioscope-builder', 1);
    open.onsuccess = () => {
      const get = open.result.transaction('workspace').objectStore('workspace').get('current');
      get.onsuccess = () => { open.result.close(); resolve(Object.keys(get.result?.equipped ?? {}).length === 2); };
    };
  }));
  const equipped = (await storedWorkspace(page)).equipped;
  assert.equal(equipped[9], helmet.item_id);
  assert.equal(equipped[1], bow.item_id, 'the two-handed bow takes the main hand');
  assert.equal(equipped[2], undefined);
}));

test('the Constructor order and filters are kept per build', { timeout: 60_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  await tab(page, 'Equipo');
  const sort = () => page.getByLabel('Ordenar resultados');
  if (!(await sort().isVisible())) await page.getByRole('button', { name: /^Filtros/ }).click();
  await sort().selectOption('name');
  // A second build, made from a piece list: it starts with its own order, not the first build's.
  await tab(page, 'Resumen');
  await page.getByLabel('Pegar código o lista de piezas').fill(helmet.name);
  await button(page, 'Importar como conjunto nuevo').click();
  await text(page, '1 piezas reconocidas por su nombre');
  await tab(page, 'Equipo');
  assert.equal(await sort().inputValue(), 'level');
  await button(page, '‹ Builds').click();
  await page.locator('.build-card[data-build="current-build"]').click();
  await tab(page, 'Equipo');
  assert.equal(await sort().inputValue(), 'name', 'the first build keeps its order');
}));

// The HUD lives inside the desktop (hud_assets.rs): read its page from there and feed it a
// fictitious fight through a fake /events.
test('desktop HUD: the fight\'s challenge shows big, then as one line, and hidden boxes stay hidden', { timeout: 30_000 }, async () => {
  const source = readFileSync(new URL('../apps/desktop/src-tauri/src/combat/hud_assets.rs', import.meta.url), 'utf8');
  const hud = /<!DOCTYPE html>[\s\S]*?<\/html>/i.exec(source)?.[0];
  assert.ok(hud, 'HUD page found in hud_assets.rs');
  const context = await browser.newContext({ viewport: { width: 420, height: 420 } });
  try {
    await context.route('**/*', route => route.request().url() === `${origin}/hud?ingame=1`
      ? route.fulfill({ contentType: 'text/html', body: hud }) : route.fulfill({ status: 404, body: '' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      window.EventSource = class {
        constructor() {
          setTimeout(() => {
            const send = (type, data) => (this.listeners?.[type] ?? []).forEach(listener => listener({ data: JSON.stringify(data) }));
            send('config', { hudEnabled: true, hudLayout: 'compact', hudPreset: 'comfortable', counterMode: 'turn' });
            send('snapshot', {
              fight: { id: 7, live: true, fighters: [{ name: 'Kensra', isAlly: true, damage: 1200, lastTurnDamage: 300, elements: [], lastTurnElements: [], turns: [] }] },
              turnOwner: 'Kensra', turnActive: true, recentCasts: [], reader: { status: 'receiving' }, logStalled: false, enemyCard: null, farm: null, toast: null,
              challenge: { fightId: 7, name: 'Nómada', goal: 'Terminar el turno habiendo gastado todos los PM', at: 1 },
            });
          }, 50);
        }
        addEventListener(type, listener) { (this.listeners ??= {})[type] = [...(this.listeners[type] ?? []), listener]; }
        close() {}
      };
    });
    await page.goto(`${origin}/hud?ingame=1`);
    const box = page.locator('#challenge');
    await box.getByText('Nómada').waitFor();
    assert.equal(await box.evaluate(node => node.classList.contains('big')), true, 'big when it is read');
    await page.waitForFunction(() => !document.getElementById('challenge').classList.contains('big'), null, { timeout: 5000 });
    assert.match(await box.innerText(), /Terminar el turno habiendo gastado todos los PM/);
    const shownHidden = await page.evaluate(() => [...document.querySelectorAll('[hidden]')].filter(node => node.getBoundingClientRect().height > 0).map(node => node.id || node.className));
    assert.deepEqual(shownHidden, [], 'a hidden box must not show (the empty reader notice did)');
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('Constructor: undo and redo, notes per build, image export, piece numbers and what is missing for several builds', { timeout: 80_000 }, () => withPage(async page => {
  await seedLegacy(page);
  await tab(page, 'Constructor');
  const original = (await storedWorkspace(page)).title;
  const title = page.getByLabel('Nombre', { exact: true });
  await title.fill('Probando deshacer');
  await page.waitForFunction(async () => document.querySelector('[aria-label="Deshacer cambio de la build"]:not([disabled])') !== null);
  await page.getByRole('button', { name: 'Deshacer cambio de la build' }).click();
  await text(page, 'Cambio deshecho');
  assert.equal(await title.inputValue(), original);
  await page.getByRole('button', { name: 'Rehacer cambio de la build' }).click();
  await text(page, 'Cambio rehecho.');
  assert.equal((await storedWorkspace(page)).title, 'Probando deshacer');
  // Ctrl+Z outside a text field undoes the build too.
  await page.locator('h1', { hasText: 'Constructor' }).click();
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('[aria-label="Nombre"], input[maxlength="60"]')?.value !== 'Probando deshacer');

  await tab(page, 'Equipo');
  await page.locator('.forge-item-score').first().waitFor();

  await tab(page, 'Resumen');
  await page.getByLabel('Notas de la build').fill('Rotación de prueba');
  await page.waitForFunction(async () => (await new Promise(resolve => {
    const open = indexedDB.open('elioscope-builder', 1);
    open.onsuccess = () => { const get = open.result.transaction('workspace').objectStore('workspace').get('current'); get.onsuccess = () => { open.result.close(); resolve(get.result?.notes); }; };
  })) === 'Rotación de prueba');
  await button(page, 'Exportar como imagen').click();
  await page.getByText(/Imagen de la build (copiada|descargada)/).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await tab(page, 'Constructor');
  await tab(page, 'Resumen');
  assert.equal(await page.getByLabel('Notas de la build').inputValue(), 'Rotación de prueba');

  await button(page, '‹ Builds').click();
  await page.getByText('Qué me falta para varias builds').click();
  await page.getByRole('group', { name: 'Builds a reunir' }).getByRole('button').first().click();
  await page.getByText(/Te faltan \d+ piezas|Ya tienes todas las piezas/).waitFor();
}));
