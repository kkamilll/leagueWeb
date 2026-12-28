import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword, verifyPassword, IS_PROD } from './auth.js';
import { initSchema, seedIfEmpty } from './schema.js';

// DB_PATH lets hosting platforms point the database at a persistent volume (e.g. /data/league.db).
export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(import.meta.dirname, 'league.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA busy_timeout = 5000;');

// Locally: well-known demo accounts. In production: an admin from ADMIN_EMAIL / ADMIN_PASSWORD,
// or one with a random password printed once to the server log.
async function firstAccounts() {
  if (!IS_PROD) {
    return [
      { email: 'admin@liga.pl', name: 'Organizator Ligi', role: 'admin', passwordHash: await hashPassword('admin123') },
      { email: 'kibic@liga.pl', name: 'Jan Kibic', role: 'fan', passwordHash: await hashPassword('kibic123') }
    ];
  }
  const email = String(process.env.ADMIN_EMAIL || 'admin@liga.pl')
    .trim()
    .toLowerCase();
  let password = process.env.ADMIN_PASSWORD || '';
  if (password && password.length < 8) {
    console.error('[SECURITY] ADMIN_PASSWORD musi mieć co najmniej 8 znaków.');
    process.exit(1);
  }
  if (!password) {
    password = crypto.randomBytes(12).toString('base64url');
    console.warn('==================================================================');
    console.warn(`[SETUP] Utworzono konto administratora: ${email}`);
    console.warn(`[SETUP] Jednorazowe hasło: ${password}`);
    console.warn('[SETUP] Zaloguj się i od razu zmień hasło (kliknij swoje imię w nagłówku).');
    console.warn('==================================================================');
  }
  return [{ email, name: 'Organizator Ligi', role: 'admin', passwordHash: await hashPassword(password) }];
}

initSchema(db);
const isNew = !db.prepare('SELECT id FROM league_settings WHERE id = 1').get();
seedIfEmpty(db, {
  accounts: isNew ? await firstAccounts() : [],
  demoData: process.env.DEMO_DATA ? process.env.DEMO_DATA === 'true' : !IS_PROD,
  requireLoginToVote: IS_PROD
});

// Refuse to run in production with the publicly known demo passwords.
if (IS_PROD) {
  for (const { email, password_hash } of db
    .prepare("SELECT email, password_hash FROM users WHERE role = 'admin'")
    .all()) {
    if (await verifyPassword('admin123', password_hash)) {
      console.error(
        `[SECURITY] Konto ${email} używa demo hasła "admin123". ` +
          'Zmień hasło lokalnie przed wdrożeniem albo zacznij od pustej bazy.'
      );
      process.exit(1);
    }
  }
}
