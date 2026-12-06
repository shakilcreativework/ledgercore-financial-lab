import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { initializeSchema } from './schema';
import { seedAccounts } from './seed';

export function getDefaultDbPath(): string {
  return process.env.LEDGERCORE_DB_PATH || path.join(process.cwd(), 'data', 'ledgercore.db');
}

export function openDatabase(dbPath: string): Database.Database {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new Database(dbPath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 5000');

  initializeSchema(db);
  seedAccounts(db);

  return db;
}

const globalForDb = globalThis as unknown as {
  __ledgercoreDb?: Database.Database;
};

export function getAppDatabase(): Database.Database {
  if (!globalForDb.__ledgercoreDb) {
    globalForDb.__ledgercoreDb = openDatabase(getDefaultDbPath());
  }
  return globalForDb.__ledgercoreDb;
}
