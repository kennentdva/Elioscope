// Guía › Logros: the game's achievements from the Wakfu Wiki (wakfu.wiki.gg, CC BY-SA 4.0),
// read from its public Cargo table `Achievements` when used. Names come in English, as the wiki has them;
// with an install, its Spanish texts replace them (achievements share `content.62` with quests).

import { localizeReward, type QuestTexts } from './quests-logic.ts';

export type Achievement = {
  /** Wiki page of the achievement. */
  page: string;
  name: string;
  /** Wiki group («Dungeons II») and subgroup («Astrub»). */
  group: string;
  subgroup: string;
  objectives: string[];
  rewards: string[];
  xp: number;
  kamas: number;
  /** Name in the app's language, from the player's install. */
  local?: string;
  /** The game's own description, from the install. */
  description?: string;
  localRewards?: string[];
};

const own = <T>(dict: Record<string, T>, key: string): T | undefined => (Object.hasOwn(dict, key) ? dict[key] : undefined);

/** Adds the install's Spanish texts; unknown achievements stay in English. */
export function localizeAchievements(achievements: Achievement[], texts: QuestTexts | null | undefined): Achievement[] {
  if (!texts || !Object.keys(texts.quests).length) return achievements;
  const descriptions = texts.descriptions ?? {};
  return achievements.map(achievement => {
    const key = achievement.name.toLowerCase();
    const local = own(texts.quests, key);
    const description = own(descriptions, key);
    const localRewards = achievement.rewards.map(reward => localizeReward(reward, texts));
    return {
      ...achievement,
      ...(local && local !== achievement.name ? { local } : {}),
      ...(description ? { description } : {}),
      ...(localRewards.some((reward, i) => reward !== achievement.rewards[i]) ? { localRewards } : {}),
    };
  });
}

/** The name to show: Spanish when the install has it. */
export const shownName = (achievement: Achievement) => achievement.local ?? achievement.name;

export const achievementGroupLabels: Record<string, string> = {
  Discovery: 'Descubrimiento', 'Dungeons I': 'Mazmorras I', 'Dungeons II': 'Mazmorras II', 'Dungeons III': 'Mazmorras III',
  Ecosystem: 'Ecosistema', Events: 'Eventos', 'Legacy of the Dofus': 'Legado de los Dofus', 'Neo Adventure': 'Neo Aventura',
  Professions: 'Oficios', Relics: 'Reliquias', Treasures: 'Tesoros', 'Ultimate Bosses': 'Jefes finales',
};
export const groupLabel = (group: string) => achievementGroupLabels[group] ?? group;
export const achievementKey = (achievement: Pick<Achievement, 'page' | 'name'>) => `${achievement.page}|${achievement.name}`;

const text = (value: unknown) => (typeof value === 'string' ? value : '').trim();
const number = (value: unknown) => {
  const parsed = Number(text(value).replace(/[^\d]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};
// Wiki markup that may be stored in the table: [[Page|label]], [[Page]], ''italic'', '''bold''', tags.
const plain = (value: string) => value.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]*>/g, '').trim();
const list = (value: unknown) => text(value).split('\n').map(plain).filter(Boolean);

/** Rows of the wiki's `Achievements` table → achievements; rows without a name are dropped. */
export function normalizeAchievements(rows: unknown): Achievement[] {
  if (!Array.isArray(rows)) return [];
  const achievements: Achievement[] = [];
  for (const row of rows) {
    const title = (row as { title?: Record<string, unknown> })?.title;
    if (!title) continue;
    const name = plain(text(title.name));
    if (!name) continue;
    achievements.push({
      page: text(title.page) || name,
      name,
      group: plain(text(title.achievementGroup)) || 'Other',
      subgroup: plain(text(title.achievementSubgroup)) || plain(text(title.achievementGroup)) || 'Other',
      objectives: list(title.objectives),
      rewards: list(title.rewards),
      xp: number(title.xp),
      kamas: number(title.kamas),
    });
  }
  return achievements;
}

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export type AchievementSubgroup = { subgroup: string; achievements: Achievement[]; done: number };
export type AchievementView = { subgroups: AchievementSubgroup[]; count: number; done: number; total: number };

/**
 * The achievements to show: those of the chosen groups (all with none chosen), or with a search
 * any that matches name, objective, reward or subgroup. By subgroup, A→Z. `done` and `total`
 * count the chosen groups, so the player sees how far they are.
 */
export function achievementView(achievements: Achievement[], options: {
  query?: string; groups?: readonly string[]; done?: ReadonlySet<string>; showDone?: boolean;
} = {}): AchievementView {
  const query = fold(options.query?.trim() ?? '');
  const groups = new Set(options.groups ?? []);
  const done = options.done ?? new Set<string>();
  const inGroups = achievements.filter(achievement => !groups.size || groups.has(achievement.group));
  const shown = (query ? achievements : inGroups).filter(achievement => {
    if (!options.showDone && done.has(achievementKey(achievement))) return false;
    if (!query) return true;
    return [achievement.name, achievement.local ?? '', achievement.description ?? '', achievement.subgroup, ...achievement.objectives, ...achievement.rewards, ...(achievement.localRewards ?? [])].some(value => fold(value).includes(query));
  });
  const bySubgroup = new Map<string, Achievement[]>();
  for (const achievement of shown) {
    const key = query ? `${groupLabel(achievement.group)} · ${achievement.subgroup}` : achievement.subgroup;
    bySubgroup.set(key, [...(bySubgroup.get(key) ?? []), achievement]);
  }
  const subgroups = [...bySubgroup.entries()]
    .map(([subgroup, items]) => ({
      subgroup,
      achievements: [...items].sort((a, b) => shownName(a).localeCompare(shownName(b), 'es')),
      done: items.filter(achievement => done.has(achievementKey(achievement))).length,
    }))
    .sort((a, b) => a.subgroup.localeCompare(b.subgroup));
  return {
    subgroups,
    count: shown.length,
    done: inGroups.filter(achievement => done.has(achievementKey(achievement))).length,
    total: inGroups.length,
  };
}
