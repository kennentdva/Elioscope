import type { CatalogIndex, OcrCapture, OcrLine } from './builder-data';

/**
 * Reads the "Equipables" grid of Wakfu's equipment window (O) from a window
 * capture: the OCR finds each owner header ("Lordz Yuca 74"), the pixels give
 * the cells, and every cell is matched against the item icons by shape and
 * colour. The cell border colour tells the rarity, which picks the exact item
 * among those that share an icon.
 */

export type Pixels = { width: number; height: number; data: Uint8ClampedArray | Uint8Array };
export type Grid = { x: number; y: number; pitch: number; cell: number };
export type Section = { name: string; x: number; y: number; h: number };
export type CellRead = {
  section: string;
  row: number;
  column: number;
  rect: { x: number; y: number; size: number };
  border: [number, number, number];
  /** Best icons first, with a 0–1 likeness. */
  matches: { gfx: number; score: number }[];
};

/** Icon side used for matching. */
export const ICON = 24;

const plain = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const box = (line: OcrLine) => {
  const xs = line.words.map(w => w.x), ys = line.words.map(w => w.y);
  const right = Math.max(...line.words.map(w => w.x + w.w)), bottom = Math.max(...line.words.map(w => w.y + w.h));
  return { x: Math.min(...xs), y: Math.min(...ys), w: right - Math.min(...xs), h: bottom - Math.min(...ys) };
};

/** One header per owner under "Equipables (n)", left-aligned with the title. */
export function findSections(capture: OcrCapture): Section[] {
  // The list title carries its count, "Equipables (108)"; the tab above it doesn't.
  const titles = capture.lines.filter(line => /^equipables\b/.test(plain(line.text)));
  const title = titles.find(line => /\(\s*\d+\s*\)/.test(line.text)) ?? titles.at(-1);
  if (!title) return [];
  const t = box(title);
  return capture.lines
    .map(line => ({ line, b: box(line) }))
    .filter(({ line, b }) => b.y > t.y + t.h && Math.abs(b.x - t.x) <= Math.max(12, t.h * 0.6)
      && /\p{L}{2}/u.test(line.text) && !/buscar|ordenar/.test(plain(line.text)))
    .map(({ line, b }) => ({ name: line.text.trim(), x: b.x, y: b.y, h: b.h }))
    .sort((a, b) => a.y - b.y);
}

/** Kamas shown at the bottom of the inventory window (I), when it is open. */
export function findKamas(capture: OcrCapture): number | null {
  const title = capture.lines.find(line => /^inventario\b/.test(plain(line.text)));
  if (!title) return null;
  const t = box(title);
  const amounts = capture.lines
    .map(line => ({ text: line.text.trim(), b: box(line) }))
    .filter(({ text, b }) => b.y > t.y && Math.abs(b.x - t.x) < t.w * 6 && /^\d{1,3}([.\s ]\d{3})*\s*[+*※✱]?$/.test(text))
    .sort((a, b) => b.b.y - a.b.y);
  return amounts.length ? Number(amounts[0].text.replace(/\D/g, '')) : null;
}

const at = (p: Pixels, x: number, y: number) => {
  const i = (Math.min(p.height - 1, Math.max(0, y)) * p.width + Math.min(p.width - 1, Math.max(0, x))) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2]] as const;
};
/** How much a pixel looks like a coloured cell border rather than the dark panel. */
const ink = (p: Pixels, x: number, y: number) => {
  const [r, g, b] = at(p, x, y);
  const max = Math.max(r, g, b);
  return max - Math.min(r, g, b) + max * 0.5;
};

/** Border minus the gap around it, along the four sides of one cell. */
function cellEdge(p: Pixels, x: number, y: number, cell: number) {
  if (x < 3 || y < 3 || x + cell + 3 > p.width || y + cell + 3 > p.height) return -Infinity;
  let edge = 0, gap = 0, n = 0;
  for (let k = 4; k < cell - 4; k += 2) {
    edge += ink(p, x, y + k) + ink(p, x + cell - 1, y + k) + ink(p, x + k, y) + ink(p, x + k, y + cell - 1);
    gap += ink(p, x - 3, y + k) + ink(p, x + cell + 2, y + k) + ink(p, x + k, y - 3) + ink(p, x + k, y + cell + 2);
    n += 4;
  }
  return (edge - gap) / n;
}

/** Where the first row of cells sits under a header: searched around the header's text size. */
export function fitGrid(p: Pixels, section: Section, known?: Pick<Grid, 'x' | 'pitch' | 'cell'>): Grid | null {
  let best: Grid | null = null, bestScore = 8;
  const pitches = known ? [known.pitch] : range(Math.floor(section.h * 3.6), Math.ceil(section.h * 5.6));
  for (const pitch of pitches) {
    const cell = known?.cell ?? Math.round(pitch * 55 / 64);
    const xs = known ? [known.x] : range(Math.round(section.x - 10), Math.round(section.x + 10));
    for (const x of xs) {
      for (const y of range(Math.round(section.y + section.h * 0.8), Math.round(section.y + section.h * 3.2))) {
        let score = 0;
        for (let c = 0; c < 5; c++) score += cellEdge(p, x + c * pitch, y, cell);
        score /= 5;
        if (score > bestScore) { bestScore = score; best = { x, y, pitch, cell }; }
      }
    }
  }
  return best;
}

function range(from: number, to: number) {
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
}

/** Cells below each header, row by row, until the grid ends or the next header starts. */
export function locateCells(p: Pixels, capture: OcrCapture) {
  const sections = findSections(capture);
  const found: { section: string; row: number; column: number; x: number; y: number; size: number }[] = [];
  let shape: Grid | null = null;
  sections.forEach((section, n) => {
    const grid = fitGrid(p, section, shape ?? undefined);
    if (!grid) return;
    shape ??= grid;
    const limit = sections[n + 1]?.y ?? p.height;
    for (let row = 0; grid.y + row * grid.pitch + grid.cell <= limit; row++) {
      let any = false;
      for (let column = 0; column < 5; column++) {
        const x = grid.x + column * grid.pitch, y = grid.y + row * grid.pitch;
        if (cellEdge(p, x, y, grid.cell) > 6) {
          found.push({ section: section.name, row, column, x, y, size: grid.cell });
          any = true;
        }
      }
      if (!any) break;
    }
  });
  return found;
}

/** Area average of the cell inside its border, ICON×ICON RGB in 0–255. */
export function cellPixels(p: Pixels, x: number, y: number, size: number) {
  const inset = Math.max(1, Math.round(size * 2 / 55));
  const side = size - inset * 2;
  const out = new Float32Array(ICON * ICON * 3);
  for (let oy = 0; oy < ICON; oy++) {
    const y0 = y + inset + Math.floor(oy * side / ICON), y1 = Math.max(y0 + 1, y + inset + Math.floor((oy + 1) * side / ICON));
    for (let ox = 0; ox < ICON; ox++) {
      const x0 = x + inset + Math.floor(ox * side / ICON), x1 = Math.max(x0 + 1, x + inset + Math.floor((ox + 1) * side / ICON));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const [pr, pg, pb] = at(p, xx, yy);
        r += pr; g += pg; b += pb; n++;
      }
      const o = (oy * ICON + ox) * 3;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n;
    }
  }
  return out;
}

export function borderColor(p: Pixels, x: number, y: number, size: number): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  for (let k = Math.round(size * 0.27); k < Math.round(size * 0.73); k++) {
    for (const xx of [x, x + 1]) {
      const [pr, pg, pb] = at(p, xx, y + k);
      r += pr; g += pg; b += pb; n++;
    }
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

/**
 * Wakfu rarity codes the border colour allows: grey 0/1 (común, inusual),
 * green 2 (rara), orange 3 (mítica), yellow 4 (legendaria), blue 6 (recuerdo),
 * purple 5/7 (reliquia, épica).
 */
export function raritiesOf([r, g, b]: [number, number, number]): number[] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), spread = max - min;
  if (spread < 18) return [0, 1];
  let hue = max === r ? 60 * ((g - b) / spread) : max === g ? 60 * ((b - r) / spread) + 120 : 60 * ((r - g) / spread) + 240;
  if (hue < 0) hue += 360;
  if (hue < 47 || hue >= 345) return [3];
  if (hue < 80) return [4];
  if (hue < 175) return [2];
  if (hue < 250) return [6];
  return [5, 7];
}

/** Pixels of the icon that overlays don't cover (chain top-left, quantity bottom-right, check bottom-left). */
export const coverMask = (() => {
  const k = ICON / 32;
  const keep: number[] = [];
  for (let y = 0; y < ICON; y++) for (let x = 0; x < ICON; x++) {
    const hidden = (y < Math.floor(12 * k) && x < Math.floor(12 * k))
      || (y >= Math.floor(22 * k) && x >= Math.floor(20 * k))
      || (y >= Math.floor(21 * k) && x < Math.floor(12 * k));
    if (!hidden) keep.push(y * ICON + x);
  }
  return keep;
})();

/**
 * Icons ready to compare: per icon and kept pixel, colour × alpha (3) and
 * alpha (1), plus per-icon sums so the comparison against any background
 * colour is a couple of dot products.
 */
export type IconBank = {
  gfx: number[];
  /** gfx.length × coverMask.length × 4 */
  pixels: Float32Array;
};

/** Builds a bank from ICON×ICON RGBA icons (0–255). */
export function makeBank(icons: { gfx: number; rgba: ArrayLike<number> }[]): IconBank {
  const m = coverMask.length;
  const pixels = new Float32Array(icons.length * m * 4);
  icons.forEach((icon, n) => {
    coverMask.forEach((pixel, k) => {
      const a = icon.rgba[pixel * 4 + 3] / 255;
      const o = (n * m + k) * 4;
      pixels[o] = icon.rgba[pixel * 4] * a;
      pixels[o + 1] = icon.rgba[pixel * 4 + 1] * a;
      pixels[o + 2] = icon.rgba[pixel * 4 + 2] * a;
      pixels[o + 3] = a;
    });
  });
  return { gfx: icons.map(icon => icon.gfx), pixels };
}

/** The panel colour behind the icon, from strips near the top and bottom edges. */
function background(cell: Float32Array) {
  const samples: number[][] = [[], [], []];
  const k = ICON / 24;
  for (const [y0, y1] of [[2, 5], [ICON - 5, ICON - 2]]) {
    for (let y = Math.round(y0 * k); y < Math.round(y1 * k); y++) for (let x = Math.round(8 * k); x < Math.round(16 * k); x++) {
      for (let c = 0; c < 3; c++) samples[c].push(cell[(y * ICON + x) * 3 + c]);
    }
  }
  return samples.map(s => s.sort((a, b) => a - b)[s.length >> 1]);
}

/**
 * Likeness of the cell to every icon laid on the cell's own background:
 * normalised cross-correlation per channel over the uncovered pixels, so a
 * darker in-game rendering still matches and a thin icon can't explain a
 * full cell.
 */
export function matchCell(cell: Float32Array, bank: IconBank, top = 3) {
  const m = coverMask.length;
  const bg = background(cell);
  const v = new Float32Array(m * 3);
  const sv = [0, 0, 0], svv = [0, 0, 0];
  coverMask.forEach((pixel, k) => {
    for (let c = 0; c < 3; c++) {
      const value = cell[pixel * 3 + c];
      v[k * 3 + c] = value; sv[c] += value; svv[c] += value * value;
    }
  });
  const varV = [0, 1, 2].map(c => svv[c] - sv[c] * sv[c] / m);
  const totalVarV = varV[0] + varV[1] + varV[2];
  const scores = new Float32Array(bank.gfx.length);
  for (let n = 0; n < bank.gfx.length; n++) {
    let cross = 0, varC = 0;
    for (let c = 0; c < 3; c++) {
      let sc = 0, scc = 0, svc = 0;
      for (let k = 0; k < m; k++) {
        const o = (n * m + k) * 4;
        const comp = bank.pixels[o + c] + bg[c] * (1 - bank.pixels[o + 3]);
        sc += comp; scc += comp * comp; svc += v[k * 3 + c] * comp;
      }
      cross += svc - sv[c] * sc / m;
      varC += scc - sc * sc / m;
    }
    scores[n] = cross / (Math.sqrt(totalVarV * varC) + 1e-6);
  }
  const order = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]).slice(0, top);
  return order.map(n => ({ gfx: bank.gfx[n], score: Math.round(scores[n] * 100) / 100 }));
}

/** Reads every cell of the capture. */
export function readGrid(p: Pixels, capture: OcrCapture, bank: IconBank): CellRead[] {
  return locateCells(p, capture).map(cell => ({
    section: cell.section,
    row: cell.row,
    column: cell.column,
    rect: { x: cell.x, y: cell.y, size: cell.size },
    border: borderColor(p, cell.x, cell.y, cell.size),
    matches: matchCell(cellPixels(p, cell.x, cell.y, cell.size), bank),
  }));
}

/** Sure enough to save without asking; below, the reader shows it for review. */
export const SURE = 0.75;
/** Below this the icon is probably not in the catalog (or hidden by an overlay). */
export const UNSURE = 0.6;

/**
 * Items an icon can be: same icon, the rarity the border shows, and the
 * version closest to the character level without going over.
 */
export function itemsFor(gfx: number, border: [number, number, number], index: CatalogIndex, level: number) {
  const same = index.items.filter(item => item.gfx_id === gfx);
  const rarities = raritiesOf(border);
  const byRarity = same.filter(item => rarities.includes(item.quality ?? -1));
  const pool = byRarity.length ? byRarity : same;
  return [...pool].sort((a, b) => {
    const over = Number(a.level > level) - Number(b.level > level);
    return over || (a.level > level ? a.level - b.level : b.level - a.level);
  }).map(item => item.item_id);
}

/**
 * Joins a new read to what was read before (after scrolling the grid):
 * the longest run at the end of the old read that starts the new one is
 * counted once.
 */
export function mergeReads<T extends { key: string }>(before: T[], next: T[]): T[] {
  for (let overlap = Math.min(before.length, next.length); overlap > 0; overlap--) {
    const tail = before.slice(before.length - overlap).map(cell => cell.key).join('|');
    if (tail === next.slice(0, overlap).map(cell => cell.key).join('|')) return [...before, ...next.slice(overlap)];
  }
  return [...before, ...next];
}
