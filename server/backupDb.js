import fs from 'node:fs';
import path from 'node:path';

/** Writes a consistent copy of the database to `dir` (default: "backup" next to it). Returns the file path. */
export function backupDb(db, source, dir = path.join(path.dirname(source), 'backup')) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `league-${new Date().toISOString().slice(0, 23).replace(/[:T.]/g, '-')}.db`);
  db.prepare('VACUUM INTO ?').run(target);
  return target;
}
