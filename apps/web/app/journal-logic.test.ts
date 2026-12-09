import assert from 'node:assert/strict';
import test from 'node:test';
import type { NativeFight } from './combat-native.ts';
import {
  appendBreaks,
  appendDevotion,
  appendFights,
  learnRosters,
  lootKind,
  matchRoster,
  breakSessions,
  clearHistory,
  knownLevels,
  levelProgress,
  levelSizes,
  tellLevel,
  challengeMoment,
  levelForecast,
  deleteSalida,
  dungeonStats,
  fightKey,
  groupSalidas,
  estimateSalidaNetKamas,
  nameSalida,
  DUNGEON_GAP_MS,
  SALIDA_GAP_MS,
} from './journal-logic.ts';

const T0 = Date.UTC(2026, 11, 6, 22, 0, 0);
const MIN = 60_000;

test('Given devotion inside and outside fights, the Diario sums fight points and deduplicates separate notices', () => {
  const original = fight(1, 0, 4, ['Jalató']);
  const saved = appendFights([], [original], undefined);
  const journal = appendFights(saved, [{ ...original, devotionPoints: 5 }], undefined);
  assert.equal(journal[0].id, saved[0].id);
  assert.equal(groupSalidas(journal)[0].devotionPoints, 5);
  const notices = [{ key: 'sample-1', at: T0, points: 10 }, { key: 'sample-2', at: T0, points: 10 }];
  const tracked = appendDevotion([], notices);
  assert.equal(tracked.reduce((sum, notice) => sum + notice.points, 0), 20);
  assert.equal(appendDevotion(tracked, notices), tracked);
  const cleared = clearHistory(journal, undefined, undefined, { from: T0, to: T0 }, { salidas: false, breaks: false, devotion: true }, tracked);
  assert.equal(cleared.removedDevotion, 2);
  assert.equal(cleared.journal, journal);
  assert.deepEqual(appendDevotion(cleared.devotion, notices, cleared.learning.ignored), []);
});

test('Given different numbers of measured turns per fight, the Diario weights the average by turn', () => {
  const first = fight(1, 0, 2, ['Jalató']);
  const second = fight(2, 3, 2, ['Jalató']);
  first.fighters[0].turnPace = { seconds: 22, turns: 2 };
  second.fighters[0].turnPace = { seconds: 8, turns: 1 };
  const [salida] = groupSalidas(appendFights([], [first, second], undefined));
  assert.deepEqual(salida.allies[0].turnPace, { seconds: 30, turns: 3 });
  assert.equal(salida.allies[1].turnPace, undefined);
});

test('Given party members who never hit, the Diario keeps their names once per salida', () => {
  const first = fight(1, 0, 2, ['Jalató'], { party: ['Persona A', 'Persona B'] });
  const second = fight(2, 3, 2, ['Jalató'], { party: ['Persona B', 'Persona C'] });
  const [salida] = groupSalidas(appendFights([], [first, second], undefined));
  assert.deepEqual(salida.party, ['Persona A', 'Persona B', 'Persona C']);
  assert.ok(!salida.allies.some(ally => salida.party.includes(ally.name)));
});

test('Given a late inventory loss, the Diario updates the same fight and values only fully priced salidas', () => {
  const original = fight(1, 0, 4, ['Jalató'], { consumed: [] });
  const saved = appendFights([], [original], undefined);
  const updated = { ...original, consumed: [{ name: 'Semilla de plantala', quantity: 2, uses: 1 }] };
  const journal = appendFights(saved, [updated], undefined);
  assert.equal(journal[0].id, saved[0].id);
  assert.equal(appendFights(journal, [updated], undefined), journal);
  const [salida] = groupSalidas(journal);
  assert.deepEqual(salida.consumed[0], { name: 'Semilla de plantala', quantity: 2, uses: 1, icon: null });
  const prices = new Map([['semilla de plantala', 20], ['piel de jalato', 5]]);
  assert.equal(estimateSalidaNetKamas(salida, prices), 120);
  const lateLoot = { ...updated, kamas: 200, loot: [{ ...updated.loot[0], quantity: 3 }] };
  const [withLateLoot] = groupSalidas(appendFights(journal, [lateLoot], undefined));
  assert.equal(estimateSalidaNetKamas(withLateLoot, prices), 175);
  assert.equal(estimateSalidaNetKamas(salida, new Map([['semilla de plantala', 20]])), null);
  assert.equal(estimateSalidaNetKamas({ ...salida, consumed: [{ name: 'Bibliotransporte', quantity: 0, uses: 1 }] }, prices), null);
});

function fight(id: number, startMin: number, durationMin: number, enemies: string[], extra: Partial<NativeFight> = {}): NativeFight {
  return {
    id,
    wakfuFightId: String(1_600_000_000 + id),
    live: false,
    startedAt: T0 + startMin * MIN,
    endedAt: T0 + (startMin + durationMin) * MIN,
    durationSec: durationMin * 60,
    victory: true,
    isNew: false,
    totalDamage: 10_000,
    totalHealing: 0,
    totalArmor: 0,
    totalXp: 1_000,
    kills: enemies.length,
    foes: enemies,
    foeTotals: [],
    enemies: enemies.map(name => ({ name, breedId: 0, count: 1 })),
    mobCount: enemies.length,
    waves: 1,
    challenges: [{ name: 'Reto', passed: true }],
    elements: [],
    fighters: [
      { name: 'Lordz Yuca', isAlly: true, local: true, breedId: 9, classKey: null, classIcon: null, damage: 7_000, healing: 0 } as unknown as NativeFight['fighters'][number],
      { name: 'Kensra', isAlly: true, local: false, breedId: 4, classKey: null, classIcon: null, damage: 3_000, healing: 500 } as unknown as NativeFight['fighters'][number],
    ],
    loot: [{ name: 'Piel de jalató', quantity: 2, gfxId: null, icon: null }],
    kamas: 150,
    ...extra,
  };
}

test('Given a dungeon run of three rooms, when the fights end, then the Diario saves one salida with three fights', () => {
  const fights = [
    fight(1, 0, 4, ['Jalatín blanco', 'Jalatín negro']),
    fight(2, 6, 5, ['Jalalínea', 'Jalató']),
    fight(3, 13, 7, ['Jefe de guerra jalató']),
  ];
  const journal = appendFights([], fights, undefined);
  assert.equal(journal.length, 3);
  const salidas = groupSalidas(journal);
  assert.equal(salidas.length, 1);
  assert.equal(salidas[0].fights, 3);
  assert.equal(salidas[0].durationMin, 20);
  assert.equal(salidas[0].xp, 3_000);
  assert.equal(salidas[0].kamas, 450);
  assert.equal(salidas[0].loot[0].quantity, 6);
  assert.deepEqual(salidas[0].allies.map(ally => ally.damage), [21_000, 9_000]);
  assert.equal(salidas[0].name, '', 'unknown dungeon until the player names it');
});

test('Given the same fights arrive again, when appending, then nothing is duplicated', () => {
  const fights = [fight(1, 0, 4, ['Jalató'])];
  const once = appendFights([], fights, undefined);
  const twice = appendFights(once, fights, undefined);
  assert.equal(twice.length, 1);
  assert.equal(twice, once, 'no change returns the same journal');
});

test('Given a live or empty fight, when appending, then it is not saved', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['Jalató'], { live: true, endedAt: null }),
    fight(2, 10, 0, ['Jalató'], { totalDamage: 0, durationSec: 5, loot: [] }),
  ], undefined);
  assert.equal(journal.length, 0);
});

test('Given a long pause between fights, when grouping, then they are two salidas', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['Jalató']),
    fight(2, 4 + SALIDA_GAP_MS / MIN + 1, 4, ['Jalató']),
  ], undefined);
  assert.equal(groupSalidas(journal).length, 2);
});

test('Given the player names a salida, when the same monsters come back, then the new salida takes that name and stasis', () => {
  let journal = appendFights([], [fight(1, 0, 4, ['Jalatín blanco']), fight(2, 6, 5, ['Jefe de guerra jalató'])], undefined);
  const first = groupSalidas(journal)[0];
  const named = nameSalida(journal, undefined, first.entries.map(entry => entry.id), 'Jalatós', 5);
  journal = named.journal;
  assert.equal(groupSalidas(journal)[0].name, 'Jalatós');
  assert.equal(named.learning.enemies['Jefe de guerra jalató'], 'Jalatós');
  assert.equal(named.learning.stasis['Jalatós'], 5);

  journal = appendFights(journal, [fight(3, 120, 6, ['Jefe de guerra jalató', 'Jalató'])], named.learning);
  const latest = groupSalidas(journal)[0];
  assert.equal(latest.name, 'Jalatós');
  assert.equal(latest.stasis, 5);
});

test('Given a named salida, when the next room starts within the gap, then it continues with the same name', () => {
  let journal = appendFights([], [fight(1, 0, 4, ['Jalatín blanco'])], undefined);
  const named = nameSalida(journal, undefined, [journal[0].id], 'Jalatós', 3);
  journal = appendFights(named.journal, [fight(2, 6, 4, ['Monstruo nuevo'])], named.learning);
  const salidas = groupSalidas(journal);
  assert.equal(salidas.length, 1);
  assert.equal(salidas[0].name, 'Jalatós');
  assert.equal(salidas[0].fights, 2);
});

test('Given a deleted salida, when its fights are still in the combat list, then they are not saved again', () => {
  const fights = [fight(1, 0, 4, ['Saco de Papas'])];
  const journal = appendFights([], fights, undefined);
  const removed = deleteSalida(journal, undefined, [journal[0].id]);
  assert.equal(removed.journal.length, 0);
  assert.deepEqual(removed.learning.ignored, [fightKey(fights[0])]);
  assert.equal(appendFights(removed.journal, fights, removed.learning).length, 0);
});

test('Given manual entries, when grouping, then each stays its own salida', () => {
  const manual = [
    { id: 'm1', occurred_at: T0, dungeon: 'Lapso +39', stasis: 1, duration_min: 25, outcome: 'defeat' as const, kamas_loot: 0, notes: 'x' },
    { id: 'm2', occurred_at: T0 + MIN, dungeon: 'Lapso +39', stasis: 1, duration_min: 25, outcome: 'defeat' as const, kamas_loot: 0, notes: 'y' },
  ];
  const salidas = groupSalidas(manual);
  assert.equal(salidas.length, 2);
  assert.ok(salidas.every(salida => salida.manual && salida.durationMin === 25));
});

test('Given several runs of a dungeon, when computing stats, then best time counts only wins', () => {
  let journal = appendFights([], [
    fight(1, 0, 10, ['Jalató']),
    fight(2, 60, 20, ['Jalató'], { victory: false }),
    fight(3, 120, 15, ['Jalató']),
  ], undefined);
  const ids = journal.map(entry => entry.id);
  journal = nameSalida(journal, undefined, ids, 'Jalatós', 4).journal;
  const [stats] = dungeonStats(groupSalidas(journal));
  assert.equal(stats.name, 'Jalatós');
  assert.equal(stats.runs, 3);
  assert.equal(stats.wins, 2);
  assert.equal(stats.bestMin, 10);
  assert.equal(stats.avgMin, 15);
  assert.equal(stats.xpPerHour, 4_000);
});

const inside = (stasis: number | null = 5) => ({ dungeon: { inDungeon: true, stasis } });
const outside = { dungeon: { inDungeon: false, stasis: null } };

test('Given the dungeon badge on screen, when rooms are 10 minutes apart, then they are still one salida with the stasis read', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['Jalatín blanco'], inside()),
    fight(2, 14, 5, ['Jalalínea'], inside()),
    fight(3, 29, 7, ['Jefe de guerra jalató'], inside(null)),
  ], undefined);
  const salidas = groupSalidas(journal);
  assert.equal(salidas.length, 1);
  assert.equal(salidas[0].fights, 3);
  assert.equal(salidas[0].inDungeon, true);
  assert.equal(salidas[0].stasis, 5);
  assert.equal(salidas[0].stasisSeen, true);
});

test('Given fights outside a dungeon, when grouping, then each stays a loose world fight even if close in time', () => {
  const journal = appendFights([], [
    fight(1, 0, 2, ['Jalató'], outside),
    fight(2, 3, 2, ['Jalató'], outside),
  ], undefined);
  const salidas = groupSalidas(journal);
  assert.equal(salidas.length, 2);
  assert.ok(salidas.every(salida => salida.inDungeon === false));
});

test('Given a dungeon run, when the first room monsters come back, then a new run starts', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['Jalatín blanco', 'Jalatín negro'], inside()),
    fight(2, 5, 5, ['Jefe de guerra jalató'], inside()),
    fight(3, 12, 4, ['Jalatín blanco', 'Jalatín negro'], inside()),
  ], undefined);
  assert.deepEqual(groupSalidas(journal).map(salida => salida.fights), [1, 2]);
});

test('Given a lost room or another stasis or a long pause, when grouping, then the run is split', () => {
  const lost = appendFights([], [fight(1, 0, 4, ['A'], { victory: false, ...inside() }), fight(2, 6, 4, ['B'], inside())], undefined);
  assert.equal(groupSalidas(lost).length, 2);
  const otherStasis = appendFights([], [fight(1, 0, 4, ['A'], inside(5)), fight(2, 6, 4, ['B'], inside(7))], undefined);
  assert.equal(groupSalidas(otherStasis).length, 2);
  const pause = appendFights([], [fight(1, 0, 4, ['A'], inside()), fight(2, 4 + DUNGEON_GAP_MS / MIN + 1, 4, ['B'], inside())], undefined);
  assert.equal(groupSalidas(pause).length, 2);
});

test('Given a fight saved before its badge was read, when the badge arrives, then the saved fight is marked', () => {
  const saved = appendFights([], [fight(1, 0, 4, ['Jalató'])], undefined);
  assert.equal(saved[0].in_dungeon, undefined);
  const marked = appendFights(saved, [fight(1, 0, 4, ['Jalató'], inside(6))], undefined);
  assert.notEqual(marked, saved);
  assert.equal(marked.length, 1);
  assert.equal(marked[0].in_dungeon, true);
  assert.equal(marked[0].stasis, 6);
  assert.equal(appendFights(marked, [fight(1, 0, 4, ['Jalató'], outside)], undefined), marked, 'a missed read never unmarks');
});

test('Given the player corrects a stasis read on screen, when naming, then the correction wins', () => {
  const journal = appendFights([], [fight(1, 0, 4, ['Jalató'], inside(8))], undefined);
  const named = nameSalida(journal, undefined, [journal[0].id], 'Jalatós', 3);
  assert.equal(groupSalidas(named.journal)[0].stasis, 3);
});

const withXp = (name: string, xp: number, extra: Record<string, unknown> = {}) =>
  ({ name, isAlly: true, local: true, breedId: 20, classKey: null, classIcon: null, damage: 1_000, healing: 0, xp, kills: 0, ...extra }) as unknown as NativeFight['fighters'][number];

test('Given a level-up in a salida, when summarizing, then the level reached and the XP left are shown with a kill forecast', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['A', 'B'], { kills: 2, fighters: [withXp('Belicron', 20_000_000, { levelsGained: 1, level: 131, xpToNext: 80_000_000 })], ...inside() }),
    fight(2, 6, 4, ['C', 'D'], { kills: 2, fighters: [withXp('Belicron', 20_000_000, { xpToNext: 60_000_000 })], ...inside() }),
  ], undefined);
  const [salida] = groupSalidas(journal);
  const belicron = salida.allies[0];
  assert.equal(belicron.xp, 40_000_000);
  assert.equal(belicron.levelsGained, 1);
  assert.equal(belicron.level, 131);
  assert.equal(belicron.xpToNext, 60_000_000);
  assert.equal(salida.kills, 4);
  assert.deepEqual(levelForecast(belicron, salida.kills), { enemies: 6, salidas: 2 });
});

test('Given a known level, when later fights gain levels without saying the total, then the level keeps counting', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['A'], { fighters: [withXp('Belicron', 1, { levelsGained: 1, level: 131 })] }),
    fight(2, 60, 4, ['B'], { fighters: [withXp('Belicron', 1, { levelsGained: 2 })] }),
  ], undefined);
  assert.equal(knownLevels(journal).get('Belicron'), 133);
  assert.equal(knownLevels(journal, T0 + 30 * MIN).get('Belicron'), 131);
});

test('Given breaking items, when the same breaks arrive again, then they are saved once and grouped into a session', () => {
  const live = [
    { at: T0 + 60_000, objects: 2, resources: 6, items: [{ name: 'Esquirlas', quantity: 6, icon: null }] },
    { at: T0, objects: 5, resources: 8, items: [{ name: 'Polvo', quantity: 2, icon: null }, { name: 'Esquirlas', quantity: 6, icon: null }] },
  ];
  const once = appendBreaks(undefined, live);
  assert.equal(once?.length, 2);
  assert.equal(appendBreaks(once, live), once);
  const [session] = breakSessions(once);
  assert.equal(session.objects, 7);
  assert.deepEqual(session.items.map(item => [item.name, item.quantity]), [['Esquirlas', 12], ['Polvo', 2]]);
  assert.equal(breakSessions(once, T0 + 30_000).length, 1, 'a time window keeps only its breaks');
});

test('Given a period chosen like a browser history, when clearing, then only that period goes and its fights are not saved again', () => {
  const fights = [fight(1, 0, 4, ['A']), fight(2, 600, 4, ['B'])];
  const journal = [
    ...appendFights([], fights, undefined),
    { id: 'm1', occurred_at: T0 + MIN, dungeon: 'Lapso', stasis: 1, duration_min: 5, outcome: 'victory' as const, kamas_loot: 0, notes: '' },
  ];
  const breaks = [{ key: 'b1', at: T0 + 2 * MIN, objects: 3, items: [] }, { key: 'b2', at: T0 + 700 * MIN, objects: 1, items: [] }];
  const range = { from: T0 - MIN, to: T0 + 60 * MIN };
  const result = clearHistory(journal, undefined, breaks, range, { salidas: true, breaks: true });
  assert.equal(result.removedFights, 1);
  assert.equal(result.removedBreaks, 1);
  assert.deepEqual(result.journal.map(entry => entry.fight_key ?? entry.id).sort(), [fightKey(fights[1]), 'm1'].sort(), 'the later fight and manual entries stay');
  assert.equal(appendFights(result.journal, fights, result.learning), result.journal, 'cleared fights are not saved again');
  const onlyBreaks = clearHistory(journal, undefined, breaks, range, { salidas: false, breaks: true });
  assert.equal(onlyBreaks.journal, journal);
});

test('Given a clean level-up, when learning level sizes, then overflow plus the XP left is the new level size', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['A'], { fighters: [withXp('Belicron', 10_000_000, { level: 199, xpToNext: 3_000_000 })] }),
    fight(2, 60, 4, ['B'], { fighters: [withXp('Belicron', 5_000_000, { levelsGained: 1, level: 200, xpToNext: 98_000_000 })] }),
  ], undefined);
  const sizes = levelSizes(journal);
  assert.equal(sizes.get(200), 100_000_000);
  assert.equal(sizes.get(131), 88_189_185, 'measured table is included');
  assert.deepEqual(levelProgress(131, 22_047_296, sizes), { size: 88_189_185, done: (88_189_185 - 22_047_296) / 88_189_185 });
  assert.equal(levelProgress(240, 1_000, sizes), null, 'level beyond the table: no guess');
  assert.equal(sizes.get(219), 7_350_232_105, 'community table covers up to 230');
});

test('Given the player tells a level once, when later salidas gain levels, then the level keeps counting from there', () => {
  const journal = appendFights([], [
    fight(1, 0, 4, ['A'], { fighters: [withXp('Lordz Yuca', 1, { xpToNext: 744_914_232 })] }),
    fight(2, 60, 4, ['B'], { fighters: [withXp('Lordz Yuca', 1, { levelsGained: 1 })] }),
  ], undefined);
  const told = tellLevel(undefined, 'Lordz Yuca', 219, T0 + 4 * MIN);
  assert.equal(knownLevels(journal, T0 + 4 * MIN, told.levels).get('Lordz Yuca'), 219);
  assert.equal(knownLevels(journal, Infinity, told.levels).get('Lordz Yuca'), 220);
  assert.equal(knownLevels(journal, T0, told.levels).get('Lordz Yuca'), undefined, 'not before it was told');
  const named = nameSalida(journal, told, [journal[0].id], 'Jalatós', 4);
  assert.deepEqual(named.learning.levels, told.levels, 'naming a dungeon preserves told levels');
  const deleted = deleteSalida(named.journal, named.learning, [journal[0].id]);
  assert.deepEqual(deleted.learning.levels, told.levels, 'deleting a salida preserves told levels');
});

test('Given a failed reto with the turn recorded, then the Diario says whose turn it was without claiming a culprit', () => {
  assert.match(challengeMoment({ name: 'Nómada', passed: false, turnOf: 'Belicron', spell: 'Aquilón', allyTurn: true }) ?? '', /turno de Belicron, tras lanzar Aquilón/);
  assert.equal(challengeMoment({ name: 'Arquero', passed: true }), null);
  assert.equal(challengeMoment({ name: 'Viejo', passed: false }), null, 'older fights without the turn');
});

test('Given the badge missed the dungeon, when the boss chest arrives after the fight, then the salida is that dungeon by name', () => {
  // Real case (Riktus de Élite): the entry exists before the chest shows up in the loot.
  const before = appendFights([], [fight(1, 0, 4, ['Elitespada'], outside), fight(2, 6, 30, ['Riktus Enmascarado'], outside)], undefined);
  assert.equal(groupSalidas(before)[0].inDungeon, false);
  const boss = fight(2, 6, 30, ['Riktus Enmascarado'], { dungeon: { inDungeon: true, stasis: null, name: 'Riktus de Élite' } });
  const after = appendFights(before, [fight(1, 0, 4, ['Elitespada'], outside), boss], undefined);
  const salidas = groupSalidas(after);
  assert.equal(salidas.length, 1);
  assert.equal(salidas[0].inDungeon, true);
  assert.equal(salidas[0].name, 'Riktus de Élite');
});

test('Given a boss chest, then only close victories before it are claimed, and only once', () => {
  const chest = { dungeon: { inDungeon: true, stasis: null, name: 'Riktus de Élite' } };
  const fights = [
    fight(1, 0, 4, ['Jalató'], outside), // farming 40 minutes earlier: stays outside
    fight(2, 44, 4, ['Elitiro'], { ...outside, victory: false }), // a defeat ends the claim
    fight(3, 52, 4, ['Elitespada'], outside),
    fight(4, 62, 30, ['Riktus Enmascarado'], chest),
  ];
  const journal = appendFights([], fights, undefined);
  const byEnemy = (name: string) => journal.find(entry => entry.enemies?.some(enemy => enemy.name === name));
  assert.equal(byEnemy('Elitespada')?.in_dungeon, true);
  assert.equal(byEnemy('Elitespada')?.dungeon, 'Riktus de Élite');
  assert.equal(byEnemy('Elitiro')?.in_dungeon, false);
  assert.equal(byEnemy('Jalató')?.in_dungeon, false);
  // Nothing left to change: the Diario must not save in a loop.
  assert.equal(appendFights(journal, fights, undefined), journal);
});

test('Given a dungeon learned from its chest, when a later run brings no chest (account limit), then its monsters still name it', () => {
  const chest = { dungeon: { inDungeon: true, stasis: null, name: 'Riktus de Élite' } };
  const first = appendFights([], [fight(1, 0, 30, ['Riktus Enmascarado', 'Elitespada', 'Elitiro'], chest)], undefined);
  const learning = learnRosters(first, undefined);
  assert.deepEqual(learning?.rosters?.['Riktus de Élite']?.sort(), ['Elitespada', 'Elitiro', 'Riktus Enmascarado']);
  assert.equal(learnRosters(first, learning), learning, 'nothing new, same object');
  // Next week: no chest and the badge read "outside" again.
  const later = appendFights(first, [fight(1, 0, 30, ['Riktus Enmascarado', 'Elitespada', 'Elitiro'], chest),
    fight(2, 2000, 6, ['Elitespada', 'Elitiro'], outside), fight(3, 2008, 30, ['Riktus Enmascarado', 'Elitespada'], outside)], learning);
  const runs = groupSalidas(later).filter(salida => salida.start >= T0 + 2000 * MIN);
  assert.equal(runs.length, 1);
  assert.equal(runs[0].inDungeon, true);
  assert.equal(runs[0].name, 'Riktus de Élite');
  // A field fight with one shared monster among others is not the dungeon.
  assert.equal(matchRoster(['Elitiro', 'Jalató', 'Pío'], learning?.rosters), null);
});

test('loot without a published icon gets a kind for its generic icon', () => {
  assert.equal(lootKind('Ficha exquisita'), 'token');
  assert.equal(lootKind('Cofre de la Mazmorra Riktus de Élite'), 'chest');
  assert.equal(lootKind('Esquirlas'), 'shard');
  assert.equal(lootKind('Esquirla de sílex'), null, 'a named resource has its own icon');
  assert.equal(lootKind('Aliento de bandolero'), null);
});
