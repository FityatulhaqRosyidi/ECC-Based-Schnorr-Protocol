import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDatabase(path: string) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  db.exec('CREATE TABLE IF NOT EXISTS migrations (version INTEGER PRIMARY KEY) STRICT;');
  db.exec('BEGIN IMMEDIATE');
  try {
    if (!db.prepare('SELECT version FROM migrations WHERE version=1').get()) {
      db.exec(readFileSync(new URL('./migrations/001.sql', import.meta.url), 'utf8'));
      db.prepare('INSERT INTO migrations VALUES (?)').run(1);
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); db.close(); throw error; }
  return db;
}
