'use client';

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
