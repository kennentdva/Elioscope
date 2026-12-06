import { mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, 'apps', 'web', 'public', 'gamedata');
const dbPath = process.env.ELIOSCOPE_LEDGER_DB ?? join(root, '.elioscope', 'ledger.sqlite');
type Record = { id: string; kind: string; item_id?: number };
type Ranking = 'units' | 'revenue';
type Period = { from: number; to: number };
type Report = {
  ranking: { item_id: number }[];
  sets: { allocations: { item_id: number }[] }[];
};
type Summarize = (input: string) => string;

function scope(server: unknown, profile: unknown): [string, string] {
  if (typeof server !== 'string' || !/^[\p{L}\p{N}_-]{1,24}$/u.test(server)
    || typeof profile !== 'string' || !/^[\p{L}\p{N}_ -]{1,64}$/u.test(profile) || !profile.trim()) {
    throw new Error('Servidor o alias local inválido');
  }
  return [server.toLowerCase(), profile.trim()];
}

async function loadKernel() {
  const module = await import('../packages/core/pkg/elioscope_core.js');
  const bytes = await readFile(join(root, 'packages', 'core', 'pkg', 'elioscope_core_bg.wasm'));
  await module.default({ module_or_path: bytes });
  return module;
}

function openDatabase() {
  const database = new DatabaseSync(dbPath);
  database.exec(`PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS ledger_events (
      server TEXT NOT NULL, profile TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY (server, profile, id)
    ) STRICT;`);
  return database;
}

function existing(database: DatabaseSync, server: string, profile: string): Record[] {
  const rows = database.prepare('SELECT payload FROM ledger_events WHERE server = ? AND profile = ?').all(server, profile);
  return rows.map(row => JSON.parse(String(row.payload)));
}

function parseJson(text: string): unknown {
  return JSON.parse(text, (_key, value) => {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('Los importes y las cantidades deben ser enteros seguros');
    return value;
  });
}

function importRecords(server: string, profile: string, records: Record[], summarize: Summarize) {
  const database = openDatabase();
  try {
    database.exec('BEGIN IMMEDIATE');
    try {
      summarize(JSON.stringify({ records: [...existing(database, server, profile), ...records] }));
      const insert = database.prepare('INSERT OR IGNORE INTO ledger_events(server, profile, id, payload) VALUES (?, ?, ?, ?)');
      let added = 0;
      for (const record of records) {
        added += Number(insert.run(server, profile, record.id, JSON.stringify(record)).changes);
      }
      database.exec('COMMIT');
      return { server, profile, added };
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  } finally {
    database.close();
  }
}

function dateAnchor(date: string, offset: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(offset === 'Z' || /^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(offset))) {
    throw new Error('Indica la fecha final del log (AAAA-MM-DD) y su zona (por ejemplo, -05:00)');
  }
  const localDate = new Date(`${date}T00:00:00Z`);
  const utc = Date.parse(`${date}T00:00:00${offset}`);
  if (!Number.isFinite(localDate.getTime()) || localDate.toISOString().slice(0, 10) !== date || !Number.isSafeInteger(utc) || utc < 0) {
    throw new Error('Fecha final del log inválida');
  }
  return BigInt(utc);
}

async function itemNames() {
  let snapshots: string[];
  try {
    snapshots = await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map<number, string>();
    throw error;
  }
  const version = snapshots.filter(name => /^\d+(?:\.\d+){1,3}$/.test(name))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0];
  if (!version) return new Map<number, string>();
  const items: { id: number; name?: { es?: string; en?: string } }[] =
    JSON.parse(await readFile(join(directory, version, 'items.json'), 'utf8'));
  const names = new Map(items.flatMap(row => {
    const name = row.name?.es ?? row.name?.en;
    return name ? [[row.id, name]] : [];
  }));
  try {
    const jobItems: { definition: { id: number }; title?: { es?: string; en?: string } }[] =
      JSON.parse(await readFile(join(root, 'target', 'ankama-source', version, 'jobsItems.json'), 'utf8'));
    for (const { definition, title } of jobItems) {
      const name = title?.es ?? title?.en;
      if (name && !names.has(definition.id)) names.set(definition.id, name);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return names;
}

async function reportLedger(server: string, profile: string, ranking: Ranking, period: Period | undefined, summarize: Summarize) {
  const database = openDatabase();
  let report: Report;
  try {
    report = parseJson(summarize(JSON.stringify({ records: existing(database, server, profile), ranking, period }))) as Report;
  } finally {
    database.close();
  }
  const names = await itemNames();
  const named = <T extends { item_id: number }>(item: T) => ({ ...item, name: names.get(item.item_id) ?? null });
  return {
    server, profile, ranking_by: ranking, period: period ?? null,
    ...report, ranking: report.ranking.map(named),
    sets: report.sets.map(set => ({ ...set, allocations: set.allocations.map(named) })),
  };
}

async function run([command, ...args]: string[]) {
  if (command === 'preview-log' || command === 'import-log') {
    if (args.length !== 5) throw new Error('Uso: ledger preview-log|import-log ruta servidor perfil fecha-final zona');
    const [file, rawServer, rawProfile, date, offset] = args;
    const [server, profile] = scope(rawServer, rawProfile);
    const anchor = dateAnchor(date, offset);
    const kernel = await loadKernel();
    const records = parseJson(kernel.parseMarketSaleNotices(await readFile(file), anchor)) as Record[];
    if (command === 'preview-log') return { server, profile, records };
    if (records.length === 0) return { server, profile, added: 0 };
    await mkdir(dirname(dbPath), { recursive: true });
    return importRecords(server, profile, records, kernel.summarizeMarketLedger);
  }
  if (command === 'import' && args.length === 1) {
    const data = parseJson(await readFile(args[0], 'utf8')) as { server: unknown; profile: unknown; records: Record[] } | null;
    if (!data || !Array.isArray(data.records) || data.records.length === 0) throw new Error('Importación sin movimientos');
    const [server, profile] = scope(data.server, data.profile);
    const { summarizeMarketLedger } = await loadKernel();
    await mkdir(dirname(dbPath), { recursive: true });
    return importRecords(server, profile, data.records, summarizeMarketLedger);
  }
  if (command === 'report' && [2, 3, 5].includes(args.length)) {
    const [rawServer, rawProfile, rank = 'units', from, to] = args;
    if (rank !== 'units' && rank !== 'revenue') throw new Error('Ranking inválido');
    const [server, profile] = scope(rawServer, rawProfile);
    const period = from && to ? { from: Date.parse(from), to: Date.parse(to) } : undefined;
    if (period && (!Number.isSafeInteger(period.from) || !Number.isSafeInteger(period.to) || period.from < 0 || period.to <= period.from)) {
      throw new Error('Período inválido');
    }
    const { summarizeMarketLedger } = await loadKernel();
    await mkdir(dirname(dbPath), { recursive: true });
    return reportLedger(server, profile, rank, period, summarizeMarketLedger);
  }
  throw new Error('Uso: ledger import archivo.json | ledger report servidor perfil [units|revenue] [inicio-UTC fin-UTC] | ledger preview-log|import-log ruta servidor perfil fecha-final zona');
}

try {
  console.log(JSON.stringify(await run(process.argv.slice(2)), null, 2));
} catch (error) {
  console.error('Libro de mercado:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
