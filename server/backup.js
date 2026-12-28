// npm run backup [directory]: a consistent copy of the database, safe while the server is running.
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import './auth.js'; // loads .env
import { backupDb } from './backupDb.js';

const source = path.resolve(process.env.DB_PATH || path.join(import.meta.dirname, 'league.db'));
if (!fs.existsSync(source)) {
  console.error(`Nie znaleziono bazy: ${source}`);
  process.exit(1);
}
const db = new DatabaseSync(source);
const target = backupDb(db, source, process.argv[2] && path.resolve(process.argv[2]));
db.close();
console.log(`Kopia zapisana: ${target}`);
