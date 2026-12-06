import fs from 'node:fs';
import path from 'node:path';

function norm(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\u2018\u2019`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

const i18n = readJson('target/wakfu-spells-i18n.tmp.json');
const taktik = readJson('target/upstream-taktik/data/spellIcons.json');

const frToIds = new Map();
for (const [id, frName] of Object.entries(i18n.fr)) {
  const key = norm(frName);
  if (!frToIds.has(key)) frToIds.set(key, []);
  frToIds.get(key).push(id);
}

const classes = {};
const global = {};
let frCount = 0;
let esMatched = 0;
let enMatched = 0;

for (const [cls, spells] of Object.entries(taktik)) {
  classes[cls] = {};
  for (const [frSpell, meta] of Object.entries(spells)) {
    const iconId = String(meta?.iconId || '').trim();
    if (!iconId) continue;
    const frNorm = norm(frSpell);
    classes[cls][frNorm] = iconId;
    if (!global[frNorm]) global[frNorm] = iconId;
    frCount++;

    const ids = frToIds.get(frNorm) || [];
    for (const id of ids) {
      const es = i18n.es[id];
      const en = i18n.en[id];
      if (es) {
        const esNorm = norm(es);
        classes[cls][esNorm] = iconId;
        if (!global[esNorm]) global[esNorm] = iconId;
        esMatched++;
      }
      if (en) {
        const enNorm = norm(en);
        classes[cls][enNorm] = iconId;
        if (!global[enNorm]) global[enNorm] = iconId;
        enMatched++;
      }
    }
  }
}

// Also build item name (ES/EN/FR) -> gfxId catalog from official 1.94.3.65 jobsItems.json + market-items.json
const itemIcons = {};
const jobsItemsPath = 'target/ankama-source/1.94.3.65/jobsItems.json';
if (fs.existsSync(jobsItemsPath)) {
  const jobsItems = readJson(jobsItemsPath);
  for (const entry of jobsItems) {
    const gfx = entry?.definition?.graphicParameters?.gfxId;
    if (!gfx) continue;
    const title = entry?.title || {};
    for (const lang of ['es', 'en', 'fr']) {
      if (title[lang]) {
        const k = norm(title[lang]);
        if (k && !itemIcons[k]) itemIcons[k] = Number(gfx);
      }
    }
  }
}
const marketItemsPath = 'apps/web/public/gamedata/1.94.3.65/market-items.json';
if (fs.existsSync(marketItemsPath)) {
  const market = readJson(marketItemsPath);
  for (const item of market.items || []) {
    if (!item?.gfxId) continue;
    const k = norm(item.name);
    if (k && !itemIcons[k]) itemIcons[k] = Number(item.gfxId);
  }
}

fs.mkdirSync('apps/desktop/src-tauri/data', { recursive: true });
const outSpells = path.join('apps/desktop/src-tauri/data', 'spell-icons-catalog.json');
fs.writeFileSync(outSpells, JSON.stringify({ classes, global }));

const outItems = path.join('apps/desktop/src-tauri/data', 'item-icons-catalog.json');
fs.writeFileSync(outItems, JSON.stringify(itemIcons));

// Also emit official Spanish spell descriptions (content.4.*) keyed by normalized spell name
const spellDescs = {};
const descTmpPath = 'target/wakfu-spell-descs-es.tmp.json';
if (fs.existsSync(descTmpPath)) {
  const rawDescs = readJson(descTmpPath);
  const esNames = rawDescs.names || {};
  const esDescs = rawDescs.descs || {};
  for (const [id, rawDesc] of Object.entries(esDescs)) {
    const rawName = esNames[id];
    if (!rawName || !rawDesc) continue;
    const clean = String(rawDesc)
      .replace(/\\n/g, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) continue;
    const key = norm(rawName);
    if (key && (!spellDescs[key] || clean.length > spellDescs[key].length)) {
      spellDescs[key] = clean;
    }
    // Also map FR and EN names of the same spell ID so tooltips work across languages
    for (const langMap of [i18n.fr, i18n.en]) {
      if (langMap?.[id]) {
        const lk = norm(langMap[id]);
        if (lk && !spellDescs[lk]) spellDescs[lk] = clean;
      }
    }
  }
}
const outDescs = path.join('apps/desktop/src-tauri/data', 'spell-descriptions-es.json');
fs.writeFileSync(outDescs, JSON.stringify(spellDescs));

console.log(
  `spell-icons-catalog.json: ${fs.statSync(outSpells).size} bytes (fr=${frCount}, es=${esMatched}, en=${enMatched}, global=${Object.keys(global).length})`,
);
console.log(
  `item-icons-catalog.json: ${fs.statSync(outItems).size} bytes (items=${Object.keys(itemIcons).length})`,
);
console.log(
  `spell-descriptions-es.json: ${fs.statSync(outDescs).size} bytes (descs=${Object.keys(spellDescs).length})`,
);
console.log('Sample Sram ES lookups:', {
  'Primer Sangrado': classes.sram?.[norm('Primer Sangrado')],
  'Ataque Letal': classes.sram?.[norm('Ataque Letal')],
  Cleptosram: classes.sram?.[norm('Cleptosram')],
  'Sangría Mortal': classes.sram?.[norm('Sangría Mortal')],
  Estafa: classes.sram?.[norm('Estafa')],
  Estratagema: classes.sram?.[norm('Estratagema')],
  'Ataque Pérfido': classes.sram?.[norm('Ataque Pérfido')],
  Hemofilia: classes.sram?.[norm('Hemofilia')],
});
