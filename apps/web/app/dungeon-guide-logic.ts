/**
 * Where a dungeon's guide is on wakfu.guide (an unofficial fan site by Jaivujesus and Ennano).
 * Elioscope does not copy their text: it opens their page, at the dungeon's section, inside the
 * app or in the browser. The site groups dungeons in level ranges (1-20, then 15 levels each)
 * and names each section after the French dungeon name, like GitHub headings.
 *
 * Names and levels come from the community CDN (`jsons/dungeons.json`: [fr, en, es, pt]).
 */
export type DungeonInfo = { id: number; name: string[]; level: number };

export const GUIDE_SITE = 'https://wakfu.guide';
export const GUIDE_CREDIT = 'wakfu.guide, de Jaivujesus y Ennano (sitio de fans no oficial)';

/** The level range page: 1-20, 21-35, 36-50… 216-230. */
export function guideRange(level: number): string {
  if (level <= 20) return '1-20';
  const start = 21 + Math.floor((level - 21) / 15) * 15;
  return `${start}-${start + 14}`;
}

/** Section anchor as the site makes it: lower case, accents kept, punctuation dropped, spaces to «-». */
export function guideAnchor(frenchName: string): string {
  return frenchName.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s/g, '-');
}

/** The site is only in French: Google Translate's proxy serves it in the app's language. */
export const GUIDE_TRANSLATED = 'https://wakfu-guide.translate.goog';

/**
 * The dungeon's section. With `language` (the app's, «es»), the page translated by Google; it
 * keeps the section anchor and jumps to it.
 */
export function dungeonGuideUrl(dungeon: Pick<DungeonInfo, 'name' | 'level'>, language?: string): string {
  const path = `/donjons/${guideRange(dungeon.level)}/`;
  const page = language && language !== 'fr'
    ? `${GUIDE_TRANSLATED}${path}?_x_tr_sl=fr&_x_tr_tl=${language}&_x_tr_hl=${language}`
    : `${GUIDE_SITE}${path}`;
  const french = dungeon.name[0];
  return french ? `${page}#${encodeURIComponent(guideAnchor(french))}` : page;
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/^(cofre de la |la |el )/, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Spanish label for lists («Mazmorra Kanibola»), from the CDN's lower-case name. */
export function dungeonLabel(dungeon: DungeonInfo): string {
  const name = dungeon.name[2] || dungeon.name[0] || `Mazmorra ${dungeon.id}`;
  return name.charAt(0).toLocaleUpperCase('es') + name.slice(1);
}

/** The dungeon a Diario name refers to («Mazmorra Kanibola», «mazmorra kanibola», any language). */
export function findDungeon(dungeons: readonly DungeonInfo[], name: string): DungeonInfo | undefined {
  const wanted = fold(name);
  if (!wanted) return undefined;
  return dungeons.find(dungeon => dungeon.name.some(entry => fold(entry) === wanted))
    ?? dungeons.find(dungeon => dungeon.name.some(entry => {
      const known = fold(entry);
      return known.length > 6 && (wanted.includes(known) || known.includes(wanted));
    }));
}

// Words of a dungeon name that say nothing about its monsters.
const placeWords = new Set(['mazmorra', 'antro', 'cueva', 'guarida', 'torre', 'castillo', 'palacio', 'templo', 'santuario',
  'brecha', 'dimensional', 'definitiva', 'fabrica', 'isla', 'island', 'pico', 'monte', 'jardin', 'nido', 'madriguera',
  'ciudad', 'prohibida', 'jefe', 'final', 'de', 'del', 'la', 'las', 'los', 'el', 'y']);
const stem = (word: string) => word.replace(/(es|s)$/, '');

/** Words that name the dungeon's monsters («kanibola», «jalato»…). */
function monsterWords(dungeon: DungeonInfo): string[] {
  const spanish = fold(dungeon.name[2] ?? '');
  return spanish.split(' ').map(word => word.replace(/^neo/, '')).filter(word => word.length >= 5 && !placeWords.has(word)).map(stem);
}

/**
 * The dungeon of the fight going on: the name read from the game's dungeon badge if there is
 * one, otherwise the dungeon whose name carries the monsters' family («Kaníbola lug» → Mazmorra
 * kanibola). Plain versions win over «neo» and breach variants, which share the monsters.
 */
export function dungeonForFight(dungeons: readonly DungeonInfo[], fight: { badge?: string | null; enemies: readonly string[] }): DungeonInfo | undefined {
  if (fight.badge) {
    const named = findDungeon(dungeons, fight.badge);
    if (named) return named;
  }
  const foes = fight.enemies.flatMap(name => fold(name).split(' ').map(stem));
  if (!foes.length) return undefined;
  const variant = (dungeon: DungeonInfo) => Number(/^(neo|brecha)/.test(fold(dungeon.name[2] ?? '')));
  return dungeons
    .map(dungeon => ({ dungeon, hits: monsterWords(dungeon).filter(word => foes.includes(word)).length }))
    .filter(entry => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits || variant(a.dungeon) - variant(b.dungeon) || a.dungeon.level - b.dungeon.level)[0]?.dungeon;
}

/**
 * The dungeon whose guide may open by itself: only one named by the dungeon badge read from the
 * screen. A monster family alone also roams outside (a Jalató in the fields is no reason to open
 * «Mazmorra de los Jalatós»), so a guess by monsters waits for the player's own click.
 */
export function dungeonToOpenAlone(dungeons: readonly DungeonInfo[], fight: { badge?: string | null }): DungeonInfo | undefined {
  return fight.badge ? findDungeon(dungeons, fight.badge) : undefined;
}

/** Search box of the «Mazmorras» chapter: any language, accents ignored, level as a number. */
export function searchDungeons(dungeons: readonly DungeonInfo[], query: string): DungeonInfo[] {
  const wanted = fold(query);
  if (!wanted) return [...dungeons];
  const level = /^\d{1,3}$/.test(wanted) ? Number(wanted) : null;
  return dungeons.filter(dungeon => (level !== null && Math.abs(dungeon.level - level) <= 7)
    || dungeon.name.some(name => fold(name).includes(wanted)));
}
