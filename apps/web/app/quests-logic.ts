// Guía › Misiones de Wakfu: the game's quests from the Wakfu Wiki (wakfu.wiki.gg, CC BY-SA 4.0),
// read from its public Cargo table when used. Names come in English, as the wiki has them.

export type Quest = {
  /** Wiki page with the quest (or its whole questline). */
  page: string;
  /** English, as the wiki has it: links, search and the «done» marks use it. */
  name: string;
  /** Name in the app's language, from the player's Wakfu install when there is one. */
  local?: string;
  /** Official description in the app's language, read from the player's install when available. */
  description?: string;
  /** Questline («arco»): quests of one story, done in order. */
  group: string;
  type: QuestType;
  level: number;
  xp: number;
  kamas: number;
  rewards: string[];
  /** Rewards in the app's language, where the install knows them (same order as `rewards`). */
  localRewards?: string[];
};

/** Names from the player's install (desktop `game_quest_texts`): English lowercase → Spanish. */
export type QuestTexts = {
  quests: Record<string, string>;
  descriptions?: Record<string, string>;
  rewards: Record<string, string>;
  emotes: Record<string, string>;
};

export type QuestType = 'Primary' | 'Secondary' | 'Saga' | 'Repeatable' | 'Events' | 'Miscellaneous' | 'Other';
export const questTypeLabels: Record<QuestType, string> = {
  Primary: 'Principal', Secondary: 'Secundaria', Saga: 'Saga', Repeatable: 'Repetible', Events: 'Evento', Miscellaneous: 'Varias', Other: 'Otra',
};
/** Shown unless the player asks: one-off quests that give a story and XP. */
export const defaultQuestTypes: QuestType[] = ['Primary', 'Secondary', 'Saga', 'Miscellaneous', 'Other'];

export const WIKI_SITE = 'https://wakfu.wiki.gg';
export const WIKI_CREDIT = 'Wakfu Wiki (wakfu.wiki.gg), licencia CC BY-SA 4.0';
export const wikiUrl = (page: string) => `${WIKI_SITE}/wiki/${encodeURIComponent(page.replace(/ /g, '_'))}`;
export const questKey = (quest: Pick<Quest, 'page' | 'name'>) => `${quest.page}|${quest.name}`;

const text = (value: unknown) => (typeof value === 'string' ? value : '').trim();
const number = (value: unknown) => {
  const parsed = Number(text(value).replace(/[^\d]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};
// Wiki markup that may be stored in the table: [[Page|label]], [[Page]], ''italic'', '''bold'''.
const plain = (value: string) => value.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]*>/g, '').trim();

/** Rows of the wiki's `Quests` table → quests; rows without a name or level are dropped. */
export function normalizeQuests(rows: unknown): Quest[] {
  if (!Array.isArray(rows)) return [];
  const quests: Quest[] = [];
  for (const row of rows) {
    const title = (row as { title?: Record<string, unknown> })?.title;
    if (!title) continue;
    const name = plain(text(title.name));
    const level = number(title.level);
    if (!name || !level) continue;
    const type = text(title.type) as QuestType;
    quests.push({
      page: text(title.page) || name,
      name,
      group: plain(text(title.questGroup)) || name,
      type: Object.hasOwn(questTypeLabels, type) ? type : 'Other',
      level,
      xp: number(title.xp),
      kamas: number(title.kamas),
      rewards: text(title.rewards).split('\n').map(plain).filter(Boolean),
    });
  }
  return quests;
}

/**
 * One wiki reward in Spanish: «Emote Bow» → «Gesto: Saludar», «Title unlocked: X» → «Título: …»,
 * «Young Drheller (pet)» → «Bebé perforatroz (mascota)», an item name → its name. Unknown, as is.
 */
const own = <T>(dict: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(dict, key) ? dict[key] : undefined;

export function localizeReward(reward: string, texts: QuestTexts): string {
  const emote = /^emote\s+(.+)$/i.exec(reward);
  if (emote) {
    const local = own(texts.emotes, emote[1].toLowerCase());
    return local ? `Gesto: ${local}` : reward;
  }
  const title = /^title unlocked:\s*(.+)$/i.exec(reward);
  if (title) return `Título: ${own(texts.rewards, title[1].toLowerCase()) ?? title[1]}`;
  const tagged = /^(.+?)\s*\((pet|item|mount)\)$/i.exec(reward);
  if (tagged) {
    const local = own(texts.rewards, tagged[1].toLowerCase());
    const tag = { pet: 'mascota', item: 'objeto', mount: 'montura' }[tagged[2].toLowerCase() as 'pet' | 'item' | 'mount'];
    return local ? `${local} (${tag})` : reward;
  }
  return own(texts.rewards, reward.toLowerCase()) ?? reward;
}

/** Adds the install's names; unknown quests and rewards stay in English. */
export function localizeQuests(quests: Quest[], texts: QuestTexts | null | undefined): Quest[] {
  if (!texts || !Object.keys(texts.quests).length) return quests;
  const descriptions = texts.descriptions ?? {};
  return quests.map(quest => {
    const key = quest.name.toLowerCase();
    const local = own(texts.quests, key);
    const description = own(descriptions, key);
    const localRewards = quest.rewards.map(reward => localizeReward(reward, texts));
    return {
      ...quest,
      ...(local && local !== quest.name ? { local } : {}),
      ...(description ? { description } : {}),
      ...(localRewards.some((reward, i) => reward !== quest.rewards[i]) ? { localRewards } : {}),
    };
  });
}

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export type QuestGroup = { group: string; level: number; quests: Quest[]; xp: number };
export type QuestView = { groups: QuestGroup[]; count: number; xpLeft: number; from: number; to: number };

/**
 * The quests to show. Without a search: those of the player's level band (10 below to 5 above),
 * by questline in level order. With a search: any level, matching name, questline or reward.
 * Done quests are left out unless asked; `xpLeft` counts only the ones not done.
 */
export function questView(quests: Quest[], level: number, options: {
  query?: string; types?: readonly QuestType[]; done?: ReadonlySet<string>; showDone?: boolean;
} = {}): QuestView {
  const query = fold(options.query?.trim() ?? '');
  const types = new Set(options.types ?? defaultQuestTypes);
  const done = options.done ?? new Set<string>();
  const from = Math.max(1, level - 10);
  const to = level + 5;
  const shown = quests.filter(quest => {
    if (!types.has(quest.type)) return false;
    if (!options.showDone && done.has(questKey(quest))) return false;
    if (query) return [quest.name, quest.local ?? '', quest.group, ...quest.rewards, ...(quest.localRewards ?? [])].some(value => fold(value).includes(query));
    return quest.level >= from && quest.level <= to;
  });
  const byGroup = new Map<string, Quest[]>();
  for (const quest of shown) byGroup.set(quest.group, [...(byGroup.get(quest.group) ?? []), quest]);
  const groups = [...byGroup.entries()].map(([group, list]) => {
    const ordered = [...list].sort((a, b) => a.level - b.level);
    return { group, level: ordered[0].level, quests: ordered, xp: ordered.filter(quest => !done.has(questKey(quest))).reduce((sum, quest) => sum + quest.xp, 0) };
  }).sort((a, b) => a.level - b.level || a.group.localeCompare(b.group));
  return {
    groups,
    count: shown.length,
    xpLeft: shown.filter(quest => !done.has(questKey(quest))).reduce((sum, quest) => sum + quest.xp, 0),
    from,
    to,
  };
}
