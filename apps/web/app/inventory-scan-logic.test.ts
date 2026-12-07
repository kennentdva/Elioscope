import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogIndex, OcrCapture } from './builder-data.ts';
import {
  ICON, findKamas, findSections, itemsFor, locateCells, makeBank, matchCell, cellPixels, mergeReads, raritiesOf, type Pixels,
} from './inventory-scan-logic.ts';

const line = (text: string, x: number, y: number, h = 14) => ({ text, words: [{ text, x, y, w: text.length * 7, h }] });
/** Text as Windows OCR returns it for the equipment window (O) and the inventory (I), 1080p. */
const capture: OcrCapture = {
  width: 400, height: 400,
  lines: [
    line('Equipables', 30, 10, 18),
    line('Equipables (108)', 20, 40, 23),
    line('p Buscar', 24, 70, 12),
    line('CI Ordenar por tipo de equipable', 25, 90, 15),
    line('Lordz Yuca', 20, 120),
    line('Inventario', 300, 10, 17),
    line('30/30', 330, 40, 17),
    line('525.000 +', 310, 380, 13),
  ],
};

test('headers under "Equipables (n)" and the kamas of the inventory window are found', () => {
  assert.deepEqual(findSections(capture).map(s => s.name), ['Lordz Yuca']);
  assert.equal(findKamas(capture), 525000);
  assert.equal(findKamas({ ...capture, lines: capture.lines.filter(l => l.text !== 'Inventario') }), null);
});

test('border colours seen in game map to Wakfu rarities', () => {
  assert.deepEqual(raritiesOf([52, 55, 25]), [4]); // legendaria (equipada, más oscura)
  assert.deepEqual(raritiesOf([88, 94, 6]), [4]);
  assert.deepEqual(raritiesOf([97, 58, 13]), [3]); // mítica
  assert.deepEqual(raritiesOf([13, 98, 57]), [2]); // rara
  assert.deepEqual(raritiesOf([48, 39, 64]), [5, 7]); // reliquia o épica
  assert.deepEqual(raritiesOf([40, 41, 42]), [0, 1]);
});

/** A dark panel with two bordered cells holding two different icons, like the game draws them. */
function scene(icons: Uint8Array[]): Pixels {
  const width = 400, height = 400, data = new Uint8Array(width * height * 4);
  const put = (x: number, y: number, [r, g, b]: number[]) => { const i = (y * width + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255; };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) put(x, y, [20, 20, 22]);
  icons.forEach((icon, n) => {
    const x0 = 19 + n * 64, y0 = 145, size = 55;
    for (let k = 0; k < size; k++) {
      for (const [x, y] of [[x0 + k, y0], [x0 + k, y0 + size - 1], [x0, y0 + k], [x0 + size - 1, y0 + k], [x0 + 1, y0 + k]]) put(x, y, [97, 58, 13]);
    }
    for (let y = 2; y < size - 2; y++) for (let x = 2; x < size - 2; x++) {
      const ix = Math.floor((x - 2) * ICON / (size - 4)), iy = Math.floor((y - 2) * ICON / (size - 4));
      const o = (iy * ICON + ix) * 4, a = icon[o + 3] / 255;
      put(x0 + x, y0 + y, [0, 1, 2].map(c => icon[o + c] * a + 30 * (1 - a)));
    }
  });
  return { width, height, data };
}

function icon(seed: number) {
  const rgba = new Uint8Array(ICON * ICON * 4);
  for (let y = 0; y < ICON; y++) for (let x = 0; x < ICON; x++) {
    const o = (y * ICON + x) * 4, inside = (x - 12) ** 2 + (y - 12) ** 2 < 80 + seed * 20;
    rgba[o] = (x * 11 * seed) % 255; rgba[o + 1] = (y * 7 + seed * 40) % 255; rgba[o + 2] = ((x + y) * 5 * seed) % 255; rgba[o + 3] = inside ? 255 : 0;
  }
  return rgba;
}

test('cells are found under their header and each matches its own icon', () => {
  const icons = [icon(1), icon(2), icon(3)];
  const pixels = scene([icons[1], icons[2]]);
  const cells = locateCells(pixels, capture);
  assert.deepEqual(cells.map(c => [c.row, c.column, c.x, c.y]), [[0, 0, 19, 145], [0, 1, 83, 145]]);
  const bank = makeBank(icons.map((rgba, n) => ({ gfx: 100 + n, rgba })));
  assert.equal(matchCell(cellPixels(pixels, 19, 145, 55), bank)[0].gfx, 101);
  assert.equal(matchCell(cellPixels(pixels, 83, 145, 55), bank)[0].gfx, 102);
});

test('the rarity and level pick the exact item among those sharing an icon', () => {
  const index = { version: 't', items: [
    { item_id: 1, gfx_id: 9, level: 208, quality: 2 }, { item_id: 2, gfx_id: 9, level: 213, quality: 3 },
    { item_id: 3, gfx_id: 9, level: 215, quality: 4 }, { item_id: 4, gfx_id: 9, level: 230, quality: 4 },
  ] } as unknown as CatalogIndex;
  assert.deepEqual(itemsFor(9, [52, 55, 25], index, 219), [3, 4]);
  assert.deepEqual(itemsFor(9, [97, 58, 13], index, 219), [2]);
});

test('a second read after scrolling counts the overlapping cells once', () => {
  const keys = (s: string) => s.split('').map(key => ({ key }));
  assert.deepEqual(mergeReads(keys('abcde'), keys('defg')).map(c => c.key).join(''), 'abcdefg');
  assert.deepEqual(mergeReads(keys('ab'), keys('xy')).map(c => c.key).join(''), 'abxy');
});
