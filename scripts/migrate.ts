import { existsSync } from 'node:fs';
import { openDatabase } from '../server/db.ts';
if (existsSync('.env')) process.loadEnvFile('.env');
const db = openDatabase(process.env.DATABASE_PATH ?? '.local/app.sqlite');
console.log('SQLite schema version:', db.prepare('SELECT max(version) AS version FROM migrations').get()?.version);
db.close();
