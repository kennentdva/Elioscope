/**
 * Passives that change the character sheet all the time (no "when…", "at start of turn…" or
 * state conditions). Values from WakForge's copy of Ankama's encyclopedia (MIT, see
 * THIRD_PARTY_NOTICES.md); `perLevel` values are multiplied by the build level, as the game
 * writes them («800 % de su nivel» = 8 × nivel). Conditional effects stay out on purpose.
 */
type PassiveEffect = { flat?: Record<string, number>; perLevel?: Record<string, number> };

export const passiveEffects: Record<number, PassiveEffect> = {
  // Feca
  7005: { perLevel: { hp: 3 }, flat: { damage_final: -20 } }, // Protector del rebaño
  6997: { flat: { block: 30 } }, // Piel rocosa
  // Osamodas
  7340: { flat: { wp: 3 } },
  7344: { flat: { res_elemental: -100 } },
  7336: { flat: { damage_final: -20 } },
  7331: { flat: { damage_final: 20 } },
  7330: { flat: { range: 2 } },
  7342: { flat: { damage_final: -25, heals_final: -25 } },
  // Anutrof
  5059: { flat: { willpower: 20 } },
  6326: { flat: { damage_final: 10 } },
  // Sram
  5122: { flat: { mastery_distance: 320 } },
  5126: { flat: { willpower: 20 } },
  // Xelor
  7196: { flat: { wp: -6 } },
  756: { flat: { wp: 6, mp: -2 } },
  // Iop
  4795: { perLevel: { hp: 3.5 } }, // Virilidad
  5104: { flat: { dodge: 200 } },
  // Ocra
  6956: { flat: { willpower: 30 } },
  // Sadida
  5055: { flat: { heals_final: 20, damage_final: -10 } },
  5234: { flat: { willpower: 20, damage_indirect: 50 } },
  // Sacrógrito
  5051: { perLevel: { hp: 8 } }, // Sangre tatuada
  7217: { perLevel: { hp: 4 } }, // Pacto de Wakfu
  5053: { flat: { hp_percent: -30 } }, // Pacto de sangre
  // Pandawa
  4722: { flat: { heals_final: 20, damage_final: -10 } },
  5151: { flat: { damage_final: -10 } },
  5149: { flat: { damage_final: 15, res_elemental: -50 } },
  // Zobal
  7101: { flat: { damage_final: 25, armor_given: -40 } },
  7104: { flat: { damage_final: -25 } },
  7093: { perLevel: { dodge: 2 }, flat: { res_elemental: -50 } },
  7112: { flat: { mp: 1 } },
  7113: { flat: { willpower: 10 } },
  7100: { flat: { mp: -1 } },
  // Ouginak
  6275: { flat: { mp: -1 } },
  6272: { flat: { damage_indirect: -20 } },
  7556: { flat: { wp: 3 } },
  6278: { flat: { block: 20 } },
  7555: { flat: { damage_indirect: -20 } },
  6276: { flat: { damage_indirect: 50, range: -2 } },
  7557: { flat: { wp: -1 } },
  7596: { perLevel: { tackle: 3 } },
  6277: { perLevel: { hp: 4 }, flat: { damage_final: -10 } },
  7553: { flat: { willpower: 20, damage_final: -10 } },
  6281: { flat: { mp: 1 } },
  // Steamer
  6936: { perLevel: { hp: 6 } },
  6934: { flat: { mp: -1 } },
  // Eliotropo
  7208: { flat: { range: -1 } },
  // Hipermago
  5587: { flat: { willpower: 20 } },
  // Eniripsa
  5453: { perLevel: { hp: 8 } }, // Todo para mí
  1536: { flat: { heals_received: 30 } },
};

const statNames: Record<string, string> = {
  hp: 'PdV', hp_percent: '% PdV', mp: 'PM', wp: 'PW', range: 'alcance', block: '% anticipación', dodge: 'esquiva',
  tackle: 'placaje', willpower: 'voluntad', res_elemental: 'resistencia elemental', damage_final: '% daños infligidos',
  heals_final: '% curas realizadas', heals_received: '% curas recibidas', armor_given: '% armadura dada',
  damage_indirect: '% daños indirectos', mastery_distance: 'dominio distancia',
};

/** What one passive adds to the sheet at `level`, or null when it only has conditional effects. */
export function passiveStats(spellId: number, level: number): Record<string, number> | null {
  const effect = passiveEffects[spellId];
  if (!effect) return null;
  const out: Record<string, number> = { ...effect.flat };
  for (const [key, per] of Object.entries(effect.perLevel ?? {})) out[key] = (out[key] ?? 0) + Math.floor(per * level);
  return out;
}

export function describePassiveStats(stats: Record<string, number>): string {
  return Object.entries(stats).map(([key, value]) => `${value > 0 ? '+' : ''}${value} ${statNames[key] ?? key}`).join(' · ');
}

/** The deck's passives (stored by icon) as one more "piece" for the character sheet. */
export function deckPassiveCharacteristics(
  passiveIcons: readonly number[] | undefined, level: number, spellOfIcon: (icon: number) => number | undefined = () => undefined,
): Record<string, number> | undefined {
  const total: Record<string, number> = {};
  for (const icon of passiveIcons ?? []) {
    const stats = passiveStats(spellOfIcon(icon) ?? icon, level);
    for (const [key, value] of Object.entries(stats ?? {})) total[key] = (total[key] ?? 0) + value;
  }
  return Object.keys(total).length ? total : undefined;
}
