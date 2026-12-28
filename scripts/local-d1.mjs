// Local verification only. The production dashboard receives env.DB from Sites.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
export function localD1(path = ':memory:') {
  const db = new DatabaseSync(path);
  if (!db.prepare("SELECT name FROM sqlite_master WHERE name='snapshots'").get()) db.exec(readFileSync(new URL('../drizzle/0000_snapshot.sql', import.meta.url), 'utf8'));
  if(!db.prepare('PRAGMA table_info(snapshots)').all().some(c=>c.name==='lifecycle_payload'))db.exec(readFileSync(new URL('../drizzle/0001_lifecycle.sql',import.meta.url),'utf8'));
  if(!db.prepare('PRAGMA table_info(snapshots)').all().some(c=>c.name==='requests_payload'))db.exec(readFileSync(new URL('../drizzle/0002_requests.sql',import.meta.url),'utf8'));
  return { db, env: { DB: { prepare(sql) {
    const statement = db.prepare(sql);
    const wrap = (args = []) => ({ bind(...next) { return wrap(next); }, first() { return statement.get(...args); }, run() { return {meta: {changes: Number(statement.run(...args).changes)}}; } });
    return wrap();
  } } } };
}