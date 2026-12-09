/**
 * The Wakfu look: colours from the player's installed game theme and the little monsters that
 * walk around the app. Pure and testable; the images load from the community icon CDN at run time
 * (never bundled), like every other game icon in Elioscope.
 */

export type InstalledTheme = { id: string; name: string; colors: Record<string, string> };

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

function rgb(hex: string): [number, number, number] | null {
  const match = HEX.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const toHex = ([r, g, b]: [number, number, number]) =>
  `#${[r, g, b].map(channel => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, '0')).join('')}`;

/** Moves a colour towards black (amount < 0) or white (amount > 0), amount in −1…1. */
export function shade(hex: string, amount: number): string | null {
  const color = rgb(hex);
  if (!color) return null;
  const target = amount < 0 ? 0 : 255;
  const t = Math.min(1, Math.abs(amount));
  return toHex(color.map(channel => channel + (target - channel) * t) as [number, number, number]);
}

/** Plain #rrggbb (themes sometimes add an alpha byte the app does not need). */
const solid = (hex: string | undefined) => (hex && rgb(hex) ? toHex(rgb(hex)!) : null);

/**
 * CSS variables for the app from a game theme's named colours. Only colours the theme defines
 * change; the rest of the palette stays as it is.
 */
export function themeVariables(colors: Record<string, string>): Record<string, string> {
  const vars: Record<string, string> = {};
  const window = solid(colors.windowBackgroundColor);
  if (window) {
    vars['--surface'] = window;
    vars['--deep'] = shade(window, -0.3)!;
    vars['--bg'] = shade(window, -0.42)!;
    vars['--ink'] = shade(window, -0.2)!;
  }
  const even = solid(colors.evenCellColor);
  const odd = solid(colors.oddCellColor);
  const alt = odd && odd !== window ? odd : even && even !== window ? even : window ? shade(window, 0.05) : null;
  if (alt) vars['--row-alt'] = alt;
  const raised = window ? shade(window, 0.08) : null;
  if (raised) vars['--raised'] = raised;
  const hover = solid(colors.mouseOverCellColor);
  if (hover) vars['--line'] = hover;
  const wakfu = solid(colors.wakfuColor);
  if (wakfu) vars['--wakfu'] = wakfu;
  const quest = solid(colors.questObjectiveColor);
  if (quest) vars['--quest'] = quest;
  const gold = solid(colors.yellowScoreColor);
  if (gold) vars['--gold'] = gold;
  const hp = solid(colors.HPColor);
  if (hp) vars['--hp'] = hp;
  return vars;
}

/**
 * Which installed theme to follow: the saved choice if it still exists, 'none' to keep
 * Elioscope's own palette, and by default the only theme installed (with several, the player picks).
 */
export function chooseTheme(themes: readonly InstalledTheme[], saved: string | null): InstalledTheme | null {
  if (saved === 'none') return null;
  if (saved) return themes.find(theme => theme.id === saved) ?? (themes.length === 1 ? themes[0] : null);
  return themes.length === 1 ? themes[0] : null;
}

/** Monsters that read well small and whole (picture ids of the community icon CDN). */
export const MOBS: readonly { id: number; name: string }[] = [
  { id: 100100004, name: 'Tofu' },
  { id: 100100005, name: 'Tofu' },
  { id: 100100006, name: 'Tofu' },
  { id: 100100704, name: 'Tofu' },
  { id: 100101527, name: 'Tofu' },
  { id: 100200001, name: 'Jalató' },
  { id: 100200002, name: 'Jalató' },
  { id: 100200039, name: 'Jalató' },
  { id: 100200041, name: 'Jalató' },
  { id: 101500087, name: 'Pío' },
  { id: 101500088, name: 'Pío' },
  { id: 101500090, name: 'Pío' },
  { id: 101500272, name: 'Pío' },
  { id: 101400124, name: 'Larva' },
  { id: 101400125, name: 'Larva' },
  { id: 100601070, name: 'Booskito' },
  { id: 101600135, name: 'Planta' },
  { id: 101600401, name: 'Planta' },
  { id: 102800927, name: 'Chafer' },
];

export const mobImage = (id: number) => `https://vertylo.github.io/wakassets/monsters/${id}.png`;

/** A different, repeatable pick of `count` monsters for each seed (day, screen…). */
export function pickMobs(seed: number, count: number): { id: number; name: string }[] {
  const pool = [...MOBS];
  let state = (Math.abs(Math.trunc(seed)) % 2147483646) + 1;
  const next = () => (state = (state * 48271) % 2147483647);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = next() % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, Math.min(count, pool.length)));
}
