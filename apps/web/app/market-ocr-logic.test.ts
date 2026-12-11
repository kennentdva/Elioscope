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
      { text: 'Vendido', words: [w('Vendido', 700, 286, 65)] },
      {
        text: '10 50 12 500',
        words: [w('10', 828, 285, 20), w('50', 1118, 285, 22), w('12', 1245, 286, 20), w('500', 1270, 286, 30)],
      },
      { text: 'No vendido', words: [w('No', 700, 365, 18), w('vendido', 720, 365, 65)] },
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
  assert.equal(parsed.rows[0].saleStatus, 'sold');
  assert.equal(parsed.rows[2].saleStatus, 'unsold');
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

test('the Mercadillo «Buscar» list: long names, level column, footer and stray arrows', async () => {
  const { parseMarketOcrCapture, listingUnitPrices } = await import('./market-ocr-logic.ts');
  const w = (text: string, x: number, y: number, width = text.length * 9) => ({ text, x, y, w: width, h: 14 });
  const line = (...words: ReturnType<typeof w>[]) => ({ text: words.map(word => word.text).join(' '), words });
  // Word positions copied from a real 1920×1080 read (2026-12-09).
  const capture = {
    width: 1921, height: 1081,
    lines: [
      line(w('Nombre', 382, 422), w('Niv.', 724, 422, 30), w('Encantamiento', 801, 422), w('Cantidad', 957, 422), w('Precio', 1127, 422)),
      line(w('˅', 322, 470, 8)),
      line(w('Amuleto', 448, 828), w('de', 524, 828), w('mago', 549, 832), w('imperial', 598, 828), w('95', 734, 828, 18), w('1', 1002, 828, 8), w('2.500.000', 1090, 827, 80)),
      line(w('Corona', 449, 528), w('susurrona', 515, 532), w('110', 728, 528, 24), w('1', 1002, 528, 8), w('10.000', 1117, 527, 56)),
      line(w('Corona', 449, 588), w('susurrona', 515, 592), w('110', 728, 588, 24), w('2', 1002, 588, 8), w('8.000', 1117, 587, 48)),
      line(w('2.105', 389, 1006), w('Página', 1040, 1004), w('1/1.645', 1103, 1005)),
    ],
  };
  const items = [
    { id: 1, name: 'Amuleto de mago imperial', level: 95 },
    { id: 2, name: 'Corona susurrona', level: 200 },
    { id: 3, name: 'Corona susurrona', level: 110 },
  ];
  const parsed = parseMarketOcrCapture(capture, items);
  assert.equal(parsed.rows.length, 3, 'no arrow row and no footer row');
  const amulet = parsed.rows.find(row => row.matchedItem?.id === 1)!;
  assert.equal(amulet.rawName, 'Amuleto de mago imperial');
  assert.equal(amulet.matchConfidence, 'exact');
  assert.ok(parsed.rows.filter(row => row.matchedItem?.id === 3).every(row => row.matchConfidence === 'exact'), 'level 110 picks the 110 crown');
  // Cheapest unit price per item: 8.000 for 2 beats 10.000 for 1.
  assert.deepEqual(listingUnitPrices(parsed.rows).sort((a, b) => a.itemId - b.itemId).map(p => [p.itemId, p.unit]), [[1, 2500000], [3, 4000]]);
});

test('the Mercadillo «Buscar» list: a name on two lines is one row, and a name the OCR cut short still matches', async () => {
  const { parseMarketOcrCapture } = await import('./market-ocr-logic.ts');
  const w = (text: string, x: number, y: number, width = text.length * 9) => ({ text, x, y, w: width, h: 14 });
  const line = (...words: ReturnType<typeof w>[]) => ({ text: words.map(word => word.text).join(' '), words });
  // Layout of the 2026-12-09 captures: the name's second line sits ~21 px under the first,
  // and the level, quantity and price between both.
  const capture = {
    width: 1921, height: 1081,
    lines: [
      line(w('Nombre', 606, 384), w('Niv.', 948, 384, 30), w('Encantamiento', 1025, 384), w('Cantidad', 1187, 384), w('Precio', 1351, 384)),
      line(w('Hombreras', 673, 420), w('de', 760, 420), w('Prueba', 785, 420)),
      line(w('170', 952, 430, 24), w('1', 1226, 430, 8), w('500.000', 1314, 429, 70)),
      line(w('enmascarado', 673, 441)),
      line(w('Cintolgaz', 673, 490), w('170', 952, 490, 24), w('1', 1226, 490, 8), w('50.000', 1314, 489, 60)),
      line(w('Archiemblema', 672, 540), w('-', 790, 540, 6), w('Ficticio', 800, 540), w('el', 880, 540, 14), w('170', 952, 549, 24), w('1', 1226, 549, 8), w('1.250.000', 1314, 549, 80)),
      line(w('Caballero', 673, 561)),
    ],
  };
  const items = [
    { id: 1, name: 'Hombreras de Prueba enmascarado', level: 170 },
    { id: 2, name: 'Hombreras de Prueba enmascarado', level: 200 },
    { id: 3, name: 'Cintolgazán', level: 170 },
    { id: 4, name: 'Cintolgazán', level: 167 },
    { id: 5, name: 'Archiemblema - Ficticio el Caballero', level: 170 },
  ];
  const parsed = parseMarketOcrCapture(capture, items);
  assert.deepEqual(parsed.rows.map(row => [row.rawName, row.matchedItem?.id ?? null, row.price]), [
    ['Hombreras de Prueba enmascarado', 1, 500000],
    ['Cintolgaz', 3, 50000],
    ['Archiemblema - Ficticio el Caballero', 5, 1250000],
  ]);
  assert.equal(parsed.rows[1].matchConfidence, 'fuzzy', 'a cut name is a guess, flagged as such');
});

test('2-line Mercadillo names with en-dash vs hyphen (Archiemblema – Patkilla el Caballero) match exactly', async () => {
  const { parseMarketOcrCapture } = await import('./market-ocr-logic.ts');
  const w = (text: string, x: number, y: number, width = text.length * 9) => ({ text, x, y, w: width, h: 14 });
  const line = (...words: ReturnType<typeof w>[]) => ({ text: words.map(word => word.text).join(' '), words });
  const capture = {
    width: 1921, height: 1081,
    lines: [
      line(w('Nombre', 606, 384), w('Niv.', 948, 384, 30), w('Encantamiento', 1025, 384), w('Cantidad', 1187, 384), w('Precio', 1351, 384)),
      line(w('Archiemblema', 672, 420), w('–', 790, 420, 8), w('Patkilla', 804, 420)),
      line(w('170', 952, 434, 24), w('1', 1226, 434, 8), w('950.000', 1314, 434, 70)),
      line(w('el', 672, 446, 14), w('Caballero', 692, 446)),
    ],
  };
  const items = [{ id: 99, name: 'Archiemblema - Patkilla el Caballero', level: 170 }];
  const parsed = parseMarketOcrCapture(capture, items);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].matchedItem?.id, 99);
  assert.equal(parsed.rows[0].matchConfidence, 'exact');
  assert.equal(parsed.rows[0].price, 950000);
});
