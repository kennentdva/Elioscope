'use client';

import { useEffect, useState } from 'react';
import { getTauriBridge } from './combat-native';
import { Coins, Gem, Package } from 'lucide-react';
import { lootKind } from './journal-logic';
import { JOB_PICTURE_GFX } from './professions-logic';

/** Generic icon for loot whose original icon Ankama does not publish (tokens, shards, chests). */
export function LootFallbackIcon({ name, size = 16 }: { name: string; size?: number }) {
  const kind = lootKind(name);
  if (!kind) return null;
  const Icon = kind === 'token' ? Coins : kind === 'chest' ? Package : Gem;
  return <Icon size={Math.round(size * 0.7)} className={`loot-fallback loot-${kind}`} aria-hidden="true" />;
}

const WAKASSETS = 'https://vertylo.github.io/wakassets';

export const BREED_NAMES: Record<number, string> = {
  1: 'Feca',
  2: 'Osamodas',
  3: 'Anutrof',
  4: 'Sram',
  5: 'Xelor',
  6: 'Zurcarák',
  7: 'Aniripsa',
  8: 'Yopuka',
  9: 'Ocra',
  10: 'Sadida',
  11: 'Sacrógrito',
  12: 'Pandawa',
  13: 'Tymador',
  14: 'Zobal',
  15: 'Uginak',
  16: 'Steamer',
  18: 'Selotrop',
  19: 'Hipermago',
  20: 'Belíade',
};

const ANKAMA_BREED_CDN = 'https://static.ankama.com/wakfu/ng/modules/mmorpg/encyclopedia/breeds/assets';

const BREED_CLASS_KEYS: Record<number, string> = {
  1: 'feca',
  2: 'osamodas',
  3: 'enutrof',
  4: 'sram',
  5: 'xelor',
  6: 'ecaflip',
  7: 'eniripsa',
  8: 'iop',
  9: 'cra',
  10: 'sadida',
  11: 'sacrieur',
  12: 'pandawa',
  13: 'roublard',
  14: 'zobal',
  15: 'ouginak',
  16: 'steamer',
  18: 'eliotrope',
  19: 'huppermage',
  20: 'bellaphone',
};

export const wakfuClassKey = (id?: number) => id === undefined ? undefined : BREED_CLASS_KEYS[id];
const BREED_OF_KEY = new Map(Object.entries(BREED_CLASS_KEYS).map(([id, key]) => [key, Number(id)]));
/** Breed id of an Ankama class key (`sacrier` → 11). */
export const breedOfClassKey = (key: string) => BREED_OF_KEY.get(key);

const ELEMENT_ICON_FILE: Record<string, string> = {
  fire: 'elements/FIRE.png',
  water: 'elements/WATER.png',
  earth: 'elements/EARTH.png',
  air: 'elements/AIR.png',
  light: 'elements/LIGHT.png',
  stasis: 'elements/STASIS.png',
  neutral: 'elements/PHYSICAL.png',
  chromatic: 'elements/chromatic.png',
};

export type WakfuStatIconKey =
  | 'hp'
  | 'ap'
  | 'mp'
  | 'wp'
  | 'damage'
  | 'crit'
  | 'block'
  | 'armor'
  | 'armor_given'
  | 'heal'
  | 'res'
  | 'xp'
  | 'loot'
  | 'ally'
  | 'enemy'
  | 'backstab'
  | 'sidestab'
  | 'fighter';

const STAT_ICON_FILE: Record<WakfuStatIconKey, string> = {
  hp: 'characteristics/HP.png',
  ap: 'characteristics/AP.png',
  mp: 'characteristics/MP.png',
  wp: 'characteristics/WP.png',
  damage: 'characteristics/FINAL_DMG_IN_PERCENT.png',
  crit: 'characteristics/FEROCITY.png',
  block: 'characteristics/BLOCK.png',
  armor: 'elements/shield.png',
  armor_given: 'characteristics/ARMOR_GIVEN.png',
  heal: 'characteristics/HEAL_IN_PERCENT.png',
  res: 'characteristics/RES_IN_PERCENT.png',
  xp: 'characteristics/WISDOM.png',
  loot: 'characteristics/PROSPECTION.png',
  ally: 'elements/ally.png',
  enemy: 'elements/enemy.png',
  backstab: 'elements/backstab.png',
  sidestab: 'elements/sidestab.png',
  fighter: 'elements/fighter.png',
};

export function WakfuCharacteristicIcon({
  code,
  size = 16,
  alt = '',
  title,
  className = '',
}: {
  code: string;
  size?: number;
  alt?: string;
  title?: string;
  className?: string;
}) {
  return (
    <img
      src={`${WAKASSETS}/characteristics/${code}.png`}
      alt={alt}
      title={title}
      width={size}
      height={size}
      className={`wakfu-icon ${className}`.trim()}
      loading="lazy"
      decoding="async"
      onError={event => { event.currentTarget.style.display = 'none'; }}
    />
  );
}

export function WakfuIcon({
  icon,
  size = 18,
  alt = '',
  className = '',
}: {
  icon: WakfuStatIconKey;
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    <img
      src={`${WAKASSETS}/${STAT_ICON_FILE[icon]}`}
      alt={alt}
      width={size}
      height={size}
      className={`wakfu-icon ${className}`.trim()}
      loading="lazy"
      decoding="async"
      onError={event => { event.currentTarget.style.display = 'none'; }}
    />
  );
}

export function WakfuElementIcon({
  element,
  size = 16,
  title,
}: {
  element: string | null | undefined;
  size?: number;
  title?: string;
}) {
  const file = element ? ELEMENT_ICON_FILE[element] : undefined;
  if (!file) return null;
  return (
    <img
      src={`${WAKASSETS}/${file}`}
      alt={title ?? element ?? ''}
      title={title}
      width={size}
      height={size}
      className="wakfu-icon"
      loading="lazy"
      decoding="async"
      onError={event => { event.currentTarget.style.display = 'none'; }}
    />
  );
}

export function WakfuBreedIcon({
  breedId,
  isAi,
  size = 24,
}: {
  breedId?: number;
  isAi?: boolean;
  size?: number;
}) {
  const classKey = breedId !== undefined ? BREED_CLASS_KEYS[breedId] : undefined;
  const src = classKey
    ? `${ANKAMA_BREED_CDN}/logo-${classKey}.png`
    : `${WAKASSETS}/${isAi ? 'elements/enemy.png' : 'elements/ally.png'}`;
  const title = classKey
    ? BREED_NAMES[breedId!] ?? `Clase ${breedId}`
    : isAi ? 'Enemigo / IA' : 'Luchador';
  return (
    <img
      src={src}
      alt={title}
      title={title}
      width={size}
      height={size}
      className="wakfu-breed-icon"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={event => { event.currentTarget.style.display = 'none'; }}
    />
  );
}

/**
 * Round class face from the player's own Wakfu install (male or female), served by the desktop
 * app; never bundled. On the web, the face of the class illustration from the community CDN;
 * the grey class emblem only if both fail.
 */
export function WakfuClassPortrait({ breedId, sex = 0, base, size = 44 }: {
  breedId: number;
  sex?: 0 | 1;
  base?: string | null;
  size?: number;
}) {
  // 0: the player's install (desktop), 1: the class illustration's face (CDN), 2: the emblem.
  const [stage, setStage] = useState(base ? 0 : 1);
  const now = base ? stage : Math.max(stage, 1);
  if (now >= 2) return <WakfuBreedIcon breedId={breedId} size={size} />;
  const name = BREED_NAMES[breedId] ?? `Clase ${breedId}`;
  const code = breedId * 10 + sex;
  if (now === 1) {
    // The illustration is a 542×594 full figure: show its top middle, the face, in a circle.
    return (
      <span className="wakfu-class-portrait wakfu-class-face" title={name} style={{ width: size, height: size }}>
        <img src={`${WAKASSETS}/breedsIllusrations/${code}.png`} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer"
          style={{ width: size * 2, marginLeft: -size / 2, marginTop: -size * 0.044 }}
          onError={() => setStage(2)} />
      </span>
    );
  }
  return (
    <img
      src={`${base}/icons/portrait/${code}.png`}
      alt={name}
      title={name}
      width={size}
      height={size}
      className="wakfu-class-portrait"
      loading="lazy"
      decoding="async"
      onError={() => setStage(1)}
    />
  );
}

// One lookup for every job icon on screen: where the desktop app serves pictures from the
// player's own Wakfu install (null on the web or without an install).
let localBase: Promise<string | null> | null = null;
export function useLocalIconBase(): string | null | undefined {
  const [base, setBase] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const bridge = getTauriBridge();
    if (!bridge) { setBase(null); return; }
    localBase ??= bridge.core.invoke<string | null>('combat_portrait_base').catch(() => null);
    let alive = true;
    void localBase.then(value => { if (alive) setBase(value); });
    return () => { alive = false; };
  }, []);
  return base;
}

/**
 * The job's coloured picture as in the game's Oficios list (Peletero's fleece, Minero's rock…),
 * cut from the player's own Wakfu install by the desktop app; never bundled. Without it (the
 * web), the official picture of what the job gathers or makes (`JOB_PICTURE_GFX`), then the
 * job's bronze medal. Hidden if all fail.
 */
export function WakfuJobIcon({ jobId, size = 20, title }: { jobId: number; size?: number; title?: string }) {
  const base = useLocalIconBase();
  const [stage, setStage] = useState(0);
  if (base === undefined) return <span className="wakfu-icon job-icon" style={{ display: 'inline-block', width: size, height: size }} aria-hidden="true" />;
  const gfx = JOB_PICTURE_GFX[jobId];
  // The game's own picture (desktop), then what the job gathers or makes, then the bronze medal.
  const sources = [
    base ? `${base}/icons/job/${jobId}.png` : null,
    gfx ? `${WAKASSETS}/items/${gfx}.png` : null,
    gfx ? `https://static.ankama.com/wakfu/portal/game/item/115/${gfx}.png` : null,
    `${WAKASSETS}/jobs/${jobId}.png`,
  ].filter((src): src is string => Boolean(src));
  if (stage >= sources.length) return null;
  return (
    <img
      key={sources[stage]}
      src={sources[stage]}
      alt={title ?? ''}
      title={title}
      width={size}
      height={size}
      className="wakfu-icon job-icon"
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setStage(stage + 1)}
    />
  );
}
