// Combos: the spell order a player plans for one turn of a character, lit step by step in the
// HUD as the log shows the casts. The HUD (`hud_assets.rs`) repeats `comboProgress` and
// `pickCombo` in plain JS: change both together.
import type { NativeFight } from './combat-native';

export type ComboPlan = { fighter: string; name: string; steps: string[]; icons: string[] };
/** `description`: what the spell does, from the game's texts (sent with each cast by the desktop). */
export type SeenSpell = { name: string; icon: string | null; casts: number; description: string | null };

/** The longest combo Elioscope keeps (same limit as `COMBO_MAX_STEPS` in Rust). */
export const COMBO_MAX_STEPS = 12;
/** Combos per character (`COMBO_MAX_PER_FIGHTER` in Rust). */
export const COMBO_MAX_PER_FIGHTER = 4;

/** A combo's name as shown: old combos saved before names existed are the main one. */
export const comboName = (plan: Pick<ComboPlan, 'name'>) => plan.name?.trim() || 'Principal';

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/**
 * How many steps are done, from this turn's casts in order. A cast off the plan (a heal in
 * between, a missed target) doesn't undo the steps already done; the plan waits for its next one.
 */
export function comboProgress(steps: string[], castsThisTurn: string[]): number {
  let done = 0;
  for (const cast of castsThisTurn) {
    if (done < steps.length && fold(cast) === fold(steps[done])) done += 1;
  }
  return done;
}

/** Characters on the player's side in the recorded fights: the player's own first, then by fights. */
export function comboFighters(fights: NativeFight[]): string[] {
  const seen = new Map<string, { local: boolean; fights: number }>();
  for (const fight of fights) {
    for (const fighter of fight.fighters) {
      if (!fighter.isAlly || !fighter.breedId) continue;
      const entry = seen.get(fighter.name) ?? { local: false, fights: 0 };
      entry.local ||= fighter.local;
      entry.fights += 1;
      seen.set(fighter.name, entry);
    }
  }
  return [...seen.entries()]
    .sort(([a, x], [b, y]) => Number(y.local) - Number(x.local) || y.fights - x.fights || a.localeCompare(b, 'es'))
    .map(([name]) => name);
}

/** Spells a character has cast in the recorded fights, with the log's names: the most used first. */
export function seenSpells(fights: NativeFight[], fighter: string): SeenSpell[] {
  const spells = new Map<string, SeenSpell>();
  for (const fight of fights) {
    for (const turn of fight.fighters.find(entry => entry.name === fighter)?.turns ?? []) {
      for (const cast of turn.spells) {
        if (cast.summon || !cast.name) continue;
        const spell = spells.get(cast.name) ?? { name: cast.name, icon: null, casts: 0, description: null };
        spell.casts += 1;
        spell.icon ??= cast.icon;
        spell.description ||= cast.description || null;
        spells.set(cast.name, spell);
      }
    }
  }
  return [...spells.values()].sort((a, b) => b.casts - a.casts || a.name.localeCompare(b.name, 'es'));
}

/** The plan from a character's turns: the order of their most repeated turn, as a starting point. */
export function usualTurn(fights: NativeFight[], fighter: string): string[] {
  const counts = new Map<string, { steps: string[]; times: number }>();
  for (const fight of fights) {
    for (const turn of fight.fighters.find(entry => entry.name === fighter)?.turns ?? []) {
      const steps = turn.spells.filter(cast => !cast.summon && cast.name).map(cast => cast.name).slice(0, COMBO_MAX_STEPS);
      if (steps.length < 2) continue;
      const key = steps.join('\u0001');
      const entry = counts.get(key) ?? { steps, times: 0 };
      entry.times += 1;
      counts.set(key, entry);
    }
  }
  const best = [...counts.values()].sort((a, b) => b.times - a.times || b.steps.length - a.steps.length)[0];
  return best && best.times >= 2 ? best.steps : [];
}

/**
 * Which of a character's combos the turn is following: the one with the most steps done by the
 * casts so far; on a tie (no cast yet, or the same start) the first one, the player's main.
 */
export function pickCombo(plans: ComboPlan[], castsThisTurn: string[]): { plan: ComboPlan; done: number } | null {
  let best: { plan: ComboPlan; done: number } | null = null;
  for (const plan of plans) {
    if (!plan.steps.length) continue;
    const done = comboProgress(plan.steps, castsThisTurn);
    if (!best || done > best.done) best = { plan, done };
  }
  return best;
}
