/**
 * «¿Qué hago ahora?»: next steps for a new, returning or lost player, from what Elioscope
 * already knows (build, gear, points, spells, jobs, stock, journal). Pure and testable;
 * it never guesses game data it does not have.
 */
import { levelBracket } from './set-forge-logic.ts';

export type GuideTab = 'builder' | 'professions' | 'market' | 'combat' | 'journal';
export type GuideStep = {
  id: string;
  /** 1 = do it first, 2 = worth it, 3 = when you have time. */
  priority: 1 | 2 | 3;
  title: string;
  detail: string;
  /** Where the button goes; `view` opens a part of the open build (Armador, ficha, hechizos). */
  action?: { tab: GuideTab; label: string; view?: 'gear' | 'optimizer' | 'characteristics' | 'spells' };
};

export type GuideInput = {
  level: number;
  /** Class id; undefined while the build has no class. */
  job?: number;
  roles: string[];
  /** Level of every equipped piece (unknown pieces left out). */
  equippedLevels: number[];
  /** Equipment slots in use (pieces the catalog may not know included). */
  equippedSlots: number[];
  points: { spent: number; total: number };
  deckSpells: number;
  jobLevels: Record<number, number>;
  /** Recipes ready to craft with the stock, and the best known profit among them. */
  readyRecipes?: number;
  bestProfit?: { name: string; kamas: number } | null;
  fights: number;
  desktop: boolean;
  readerOn?: boolean;
};

/**
 * Slots every build fills: weapon, both rings, boots, amulet, cape, belt, helmet, chest,
 * epaulettes. Second hand (two-handed weapons), emblem, pet, mount and costume are optional.
 */
const CORE_SLOTS = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** A piece this many levels under the build's bracket has been outgrown. */
const OUTGROWN = 30;

export function nextBracket(level: number): number | null {
  if (level >= 245) return null;
  for (let next = level + 1; next <= 245; next++) {
    if (levelBracket(next) > levelBracket(level)) return next;
  }
  return null;
}

export function guideSteps(input: GuideInput): GuideStep[] {
  const steps: GuideStep[] = [];
  const level = Math.max(1, Math.min(245, Math.round(input.level || 1)));

  if (!input.job) {
    steps.push({
      id: 'build', priority: 1, title: 'Crea tu personaje en Elioscope',
      detail: 'Elige nivel, clase y rol en una build nueva. Con eso el resto de la guía sabe qué recomendarte.',
      action: { tab: 'builder', label: 'Nueva build' },
    });
    return finish(steps);
  }

  const missing = CORE_SLOTS.filter(slot => !input.equippedSlots.includes(slot)).length;
  if (missing > 0) {
    steps.push({
      id: 'gear-missing', priority: 1,
      title: missing === CORE_SLOTS.length ? 'Tu build no tiene equipo' : `Te faltan ${missing} pieza${missing === 1 ? '' : 's'} de equipo`,
      detail: 'El Armador busca el mejor conjunto para tu nivel y rol, y te dice qué comprar o fabricar.',
      action: { tab: 'builder', label: 'Abrir el Armador', view: 'optimizer' },
    });
  }

  const floor = outgrownFloor(level);
  const outgrown = level >= 50 ? input.equippedLevels.filter(pieceLevel => pieceLevel <= floor).length : 0;
  if (outgrown > 0) {
    steps.push({
      id: 'gear-old', priority: 1,
      title: `${outgrown} pieza${outgrown === 1 ? ' se quedó' : 's se quedaron'} atrás`,
      detail: `Son de nivel ${floor} o menos y tu tramo de equipo es ${levelBracket(level)}. Cambiarlas suele ser la mejora más barata.`,
      action: { tab: 'builder', label: 'Buscar recambios', view: 'optimizer' },
    });
  }

  const freePoints = Math.max(0, input.points.total - input.points.spent);
  if (freePoints > 0) {
    steps.push({
      id: 'points', priority: 1,
      title: `Tienes ${freePoints} punto${freePoints === 1 ? '' : 's'} de características sin repartir`,
      detail: 'Repártelos en la ficha (o pega el código del juego). Elioscope sugiere un reparto típico para tu rol.',
      action: { tab: 'builder', label: 'Ir a características', view: 'characteristics' },
    });
  }

  if (input.deckSpells === 0) {
    steps.push({
      id: 'deck', priority: 2, title: 'Monta tu baraja de hechizos',
      detail: 'Elige tus hechizos y pasivos: los pasivos cambian la ficha y el Armador los tiene en cuenta.',
      action: { tab: 'builder', label: 'Abrir hechizos', view: 'spells' },
    });
  }

  const next = nextBracket(level);
  if (next !== null && next - level <= 5) {
    steps.push({
      id: 'bracket', priority: 2,
      title: `A nivel ${next} se abre otro tramo de equipo`,
      detail: `Te ${next - level === 1 ? 'falta 1 nivel' : `faltan ${next - level} niveles`}. Prepara con el Armador el conjunto de nivel ${levelBracket(next)} para tenerlo listo.`,
      action: { tab: 'builder', label: 'Preparar conjunto', view: 'optimizer' },
    });
  }

  const jobsKnown = Object.values(input.jobLevels).some(jobLevel => jobLevel > 0);
  if (!jobsKnown) {
    steps.push({
      id: 'jobs', priority: 3, title: 'Apunta tus oficios',
      detail: 'Con tus niveles de oficio y tu stock, Elioscope te dice qué fabricar para subirlos y qué te deja kamas.',
      action: { tab: 'professions', label: 'Abrir Oficios' },
    });
  } else if (input.bestProfit && input.bestProfit.kamas > 0) {
    steps.push({
      id: 'profit', priority: 2, title: `Fabricar ${input.bestProfit.name} te deja kamas`,
      detail: `Unos ${input.bestProfit.kamas.toLocaleString('es-CO')} ₭ de ganancia con lo que ya tienes y tus precios.`,
      action: { tab: 'professions', label: 'Ver recetas' },
    });
  } else if ((input.readyRecipes ?? 0) > 0) {
    const count = input.readyRecipes!;
    steps.push({
      id: 'craft', priority: 2, title: `Puedes fabricar ${count} receta${count === 1 ? '' : 's'} ya`,
      detail: 'Con tu stock actual. Ordénalas por XP para subir oficio o por kamas si pones precios.',
      action: { tab: 'professions', label: 'Ver recetas' },
    });
  }

  if (input.desktop && input.fights === 0) {
    steps.push({
      id: 'fight', priority: 2, title: 'Juega un combate con Elioscope abierto',
      detail: 'Verás tu daño por turno y hechizo, y empieza tu Diario de mazmorras y botín.',
      action: { tab: 'combat', label: 'Abrir Combate' },
    });
  }

  if (input.desktop && input.readerOn === false && missing > 0) {
    steps.push({
      id: 'reader', priority: 3, title: 'Pasa tu equipo del juego sin teclear',
      detail: 'Enciende el modo lector (botón de la barra superior) y deja el ratón quieto sobre cada pieza en Wakfu.',
    });
  }

  return finish(steps);
}

function finish(steps: GuideStep[]): GuideStep[] {
  return steps.sort((a, b) => a.priority - b.priority);
}

/** Pieces at or under this level fell behind the character's gear bracket. */
export function outgrownFloor(level: number): number {
  return levelBracket(level) - OUTGROWN;
}

/** Equipped pieces that fell behind (the Guía's «Tu equipo» page lists them). */
export function outgrownPieces<T extends { level: number }>(level: number, pieces: readonly T[]): T[] {
  if (level < 50) return [];
  const floor = outgrownFloor(level);
  return pieces.filter(piece => piece.level <= floor).sort((a, b) => a.level - b.level);
}
