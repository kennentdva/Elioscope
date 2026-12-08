// Builds apps/web/app/spell-deck-ids.json: for each class, the game spell ids used by Wakfu's
// «Código de baraja» with the icon id Elioscope already shows and the Spanish name.
// Input: texts_es.properties extracted from the game's contents/i18n/i18n_es.jar
// (content.3.<spellId> = name, content.4.<spellId> = description) and WakForge's
// spell_data.json (MIT, github.com/Tmktahu/WakForge), whose `category` marks passives and
// non-elemental actives by the same spell id. Usage:
//   node scripts/build-spell-deck-ids.mjs <texts_es.properties> <spell_data.json>
// Rows: [spellId, iconId, name, kind, element]; kind e = elemental, n = neutral, p = passive;
// element 0–3 (fuego, agua, tierra, aire) read from the description, -1 when it names none.
// Descriptions go to public/engine/spell-deck-text.json.
import fs from 'node:fs';

const [props, wakforgePath] = process.argv.slice(2);
if (!props || !wakforgePath) throw new Error('Pass texts_es.properties and WakForge spell_data.json');
const category = new Map();
for (const job of JSON.parse(fs.readFileSync(wakforgePath, 'utf8'))) for (const spell of job.spells) category.set(Number(spell.id), spell.category);
const norm = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[‘’`]/g, "'").replace(/\s+/g, ' ').trim();

const names = new Map();
const spanish = new Map();
const about = new Map();
for (const line of fs.readFileSync(props, 'utf8').split(/\r?\n/)) {
  const text = /^content\.4\.(\d+)=(.+)$/.exec(line);
  if (text) about.set(Number(text[1]), norm(text[2]));
  const match = /^content\.3\.(\d+)=(.+)$/.exec(line);
  if (!match) continue;
  const id = Number(match[1]);
  spanish.set(id, match[2].trim());
  const key = norm(match[2]);
  if (!names.has(key)) names.set(key, []);
  names.get(key).push(id);
}

// How the Spanish descriptions name each class («El ocra puede…»).
const classWord = { feca: 'feca', osamodas: 'osamodas', enutrof: 'anutrof', sram: 'sram', xelor: 'xelor', ecaflip: 'zurcarak',
  eniripsa: 'aniripsa', iop: 'yopuka', cra: 'ocra', sadida: 'sadida', sacrieur: 'sacrogrito', pandawa: 'pandawa',
  roublard: 'tymador', zobal: 'zobal', ouginak: 'ouginak', steamer: 'steamer', eliotrope: 'selotrop', huppermage: 'hipermago',
  bellaphone: 'beliade' };
const elementWords = [/\bdanos? de fuego\b/, /\bdanos? de agua\b/, /\bdanos? de tierra\b/, /\bdanos? de aire\b/];
function classify(cls, id) {
  if (cls === 'commun') return 'p';
  // Belíade is newer than WakForge's data; its library in the game shows 8644–8655 elemental,
  // 8656–8661 neutral and the passives from 8662.
  if (cls === 'bellaphone') return id <= 8655 ? 'e' : id <= 8661 ? 'n' : 'p';
  const known = category.get(id);
  if (known) return known === 'passive' ? 'p' : 'n';
  // WakForge lists every neutral active and passive; the rest of a class's spells are elemental
  // (their descriptions often name only a side effect, e.g. Flecha Ardiente «Roba 1 PM»).
  return 'e';
}
const elementOf = id => elementWords.findIndex(pattern => pattern.test(about.get(id) ?? ''));
const catalog = JSON.parse(fs.readFileSync('apps/desktop/src-tauri/data/spell-icons-catalog.json', 'utf8'));
const out = {};
let unresolved = 0;
for (const [cls, table] of Object.entries(catalog.classes)) {
  const candidates = new Map();
  for (const [alias, icon] of Object.entries(table)) {
    for (const id of names.get(alias) ?? []) {
      if (!candidates.has(icon)) candidates.set(icon, new Set());
      candidates.get(icon).add(id);
    }
  }
  // Several spells share a name (old versions, monster copies). The game numbers a class's
  // current spells next to each other, so the id closest to an unambiguous spell of the class wins.
  const sure = [...candidates.values()].filter(set => set.size === 1).map(set => [...set][0]);
  const gap = id => sure.reduce((best, other) => other === id ? best : Math.min(best, Math.abs(other - id)), Infinity);
  const rows = [];
  for (const [icon, set] of candidates) {
    const word = classWord[cls];
    const named = id => Number(Boolean(word && about.get(id)?.includes(word)));
    // Nearest neighbour first; naming the class («el ocra») only breaks ties.
    const listed = id => Number(category.has(id));
    const id = [...set].sort((a, b) => listed(b) - listed(a) || gap(a) - gap(b) || named(b) - named(a) || b - a)[0];
    rows.push([id, Number(icon), spanish.get(id), classify(cls, id), elementOf(id)]);
  }
  unresolved += Object.values(table).filter(icon => !candidates.has(icon)).length;
  // A class's elemental spells are numbered together; far-off ids are mechanics or retired spells.
  const elemental = rows.filter(row => row[3] === 'e').map(row => row[0]).sort((a, b) => a - b);
  const centre = elemental[Math.floor(elemental.length / 2)];
  for (const row of rows) if (row[3] === 'e' && Math.abs(row[0] - centre) > 1200) row[3] = 'n';
  out[cls] = rows.sort((a, b) => a[0] - b[0]);
}
fs.writeFileSync('apps/web/app/spell-deck-ids.json', `${JSON.stringify(out)}\n`);
const raw = new Map();
for (const line of fs.readFileSync(props, 'utf8').split(/\r?\n/)) {
  const text = /^content\.4\.(\d+)=(.+)$/.exec(line);
  if (text) raw.set(Number(text[1]), text[2].trim());
}
const texts = Object.fromEntries(Object.values(out).flat().map(([id]) => [id, raw.get(id)]).filter(([, text]) => text));
fs.writeFileSync('apps/web/public/engine/spell-deck-text.json', `${JSON.stringify(texts)}\n`);
console.log(`spell-deck-ids.json: ${Object.values(out).reduce((n, rows) => n + rows.length, 0)} spells, ${unresolved} catalog aliases without a game id`);
