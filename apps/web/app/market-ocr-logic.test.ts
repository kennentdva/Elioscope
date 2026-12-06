import assert from 'node:assert/strict';
import test from 'node:test';
import type { MarketItem, OcrCapture, OcrWord } from './builder-data.ts';
import {
  parseColumnDate,
  parseColumnPrice,
  parseColumnQuantity,
  parseMarketOcrCapture,
} from './market-ocr-logic.ts';

const sampleItems: MarketItem[] = [
  { id: 9257, name: 'Amuleto de Jalató Real', level: 15 },
  { id: 1846, name: 'Lana de Jalató', level: 10 },
  { id: 1718, name: 'Madera de ñiamzamo', level: 21 },
];

function w(text: string, x: number, y: number, width = 45, height = 16): OcrWord {
  return { text, x, y, w: width, h: height };
}

test('column parsers read price without kamas icon, reject corrupt dates and accept clean quantities', () => {
  assert.equal(parseColumnPrice('12 500'), 12500);
  assert.equal(parseColumnPrice('12.500'), 12500);
  assert.equal(parseColumnPrice('12\u202f500'), 12500);
  assert.equal(parseColumnPrice('8500 §'), 8500);
  assert.equal(parseColumnPrice('12.50'), null);
  assert.equal(parseColumnPrice('12O00'), null);

  assert.equal(parseColumnQuantity('50'), 50);
  assert.equal(parseColumnQuantity('x10'), 10);
  assert.equal(parseColumnQuantity('0'), null);

  assert.equal(parseColumnDate('06/12/2026'), '2026-12-06');
  assert.equal(parseColumnDate('l2/12/2026'), null);
  assert.equal(parseColumnDate('31/02/2026'), null);
});

test('parseMarketOcrCapture groups Wakfu 1.94 History rows by coordinates, flags corrupt dates and keeps identical sales distinct', () => {
  const capture: OcrCapture = {
    width: 1920,
    height: 1080,
    lines: [
      { text: 'Vendidos', words: [w('Vendidos', 380, 180, 65, 16)] },
      // Wakfu 1.94 History headers: Fecha, Nombre, Nivel, Encantamiento, Cantidad, Precio
      {
        text: 'Fecha Nombre Nivel Encantamiento Cantidad Precio',
        words: [
          w('Fecha', 360, 240, 48),
          w('Nombre', 520, 241, 60),
          w('Nivel', 820, 240, 40),
          w('Encantamiento', 920, 240, 105),
          w('Cantidad', 1100, 240, 68),
          w('Precio', 1240, 241, 52),
        ],
      },
      // Row 1: exact sale (no kamas symbol in OCR)
      {
        text: '06/12/2026',
        words: [w('06/12/2026', 355, 285, 82)],
      },
      {
        text: 'Lana de Jalató',
        words: [w('Lana', 520, 286, 36), w('de', 560, 286, 18), w('Jalató', 582, 286, 48)],
      },
      {
        text: '10 50 12 500',
        words: [w('10', 828, 285, 20), w('50', 1118, 285, 22), w('12', 1245, 286, 20), w('500', 1270, 286, 30)],
      },
      // Row 2: second distinct identical sale on the same day -> must preserve multiplicity!
      {
        text: '06/12/2026 Lana de Jalató 10 50 12 500',
        words: [
          w('06/12/2026', 355, 325, 82),
          w('Lana', 520, 325, 36),
          w('de', 560, 325, 18),
          w('Jalató', 582, 325, 48),
          w('10', 828, 325, 20),
          w('50', 1118, 325, 22),
          w('12', 1245, 325, 20),
          w('500', 1270, 325, 30),
        ],
      },
      // Row 3: OCR misread date digit as letter ("l6/12/2026") and slight typo in item name ("Madera de niamzam0")
      {
        text: 'l6/12/2026 Madera de niamzam0 21 25 4.200',
        words: [
          w('l6/12/2026', 355, 365, 82),
          w('Madera', 520, 365, 52),
          w('de', 576, 365, 18),
          w('niamzam0', 598, 365, 72),
          w('21', 828, 365, 20),
          w('25', 1118, 365, 22),
          w('4.200', 1248, 365, 44),
        ],
      },
    ],
  };

  const parsed = parseMarketOcrCapture(capture, sampleItems);
  assert.equal(parsed.headerDetected, true);
  assert.equal(parsed.detectedFilter, 'sold');
  assert.equal(parsed.rows.length, 3);

  // Rows 1 and 2 remain two distinct rows with exact matches
  assert.equal(parsed.rows[0].matchedItem?.id, 1846);
  assert.equal(parsed.rows[0].quantity, 50);
  assert.equal(parsed.rows[0].price, 12500);
  assert.equal(parsed.rows[0].dateIso, '2026-12-06');
  assert.deepEqual(parsed.rows[0].warnings, ['no_time_in_history']);

  assert.equal(parsed.rows[1].rowIndex, 2);
  assert.equal(parsed.rows[1].matchedItem?.id, 1846);
  assert.equal(parsed.rows[1].price, 12500);

  // Row 3 leaves corrupt date null (never guesses) and flags fuzzy item match
  assert.equal(parsed.rows[2].dateIso, null);
  assert.equal(parsed.rows[2].matchedItem?.id, 1718);
  assert.equal(parsed.rows[2].matchConfidence, 'fuzzy');
  assert.equal(parsed.rows[2].price, 4200);
  assert.equal(parsed.rows[2].warnings.includes('date_needs_review'), true);
  assert.equal(parsed.rows[2].warnings.includes('item_fuzzy_match'), true);
});

test('parseMarketOcrCapture falls back to raw lines when no History headers are present', () => {
  const capture: OcrCapture = {
    width: 1280,
    height: 720,
    lines: [
      { text: 'Amuleto de Jalató Real · 12 500 kamas', words: [w('Amuleto', 100, 100)] },
    ],
  };
  const parsed = parseMarketOcrCapture(capture, sampleItems);
  assert.equal(parsed.headerDetected, false);
  assert.equal(parsed.rows.length, 0);
  assert.deepEqual(parsed.fallbackLines, ['Amuleto de Jalató Real · 12 500 kamas']);
});
