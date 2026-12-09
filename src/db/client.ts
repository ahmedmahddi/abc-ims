import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as tables from "./tables";

export type DB = BetterSQLite3Database<typeof tables>;

const MIGRATION = fs.readFileSync(path.join(process.cwd(), "src/db/migrate.sql"), "utf8");

/** Open (and create if needed) a database. Use ":memory:" in tests. */
export function openDb(file: string): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.exec(MIGRATION);
  return drizzle(sqlite, { schema: tables });
}

const globalForDb = globalThis as unknown as { __db?: DB };

/** App-wide database (path from DATABASE_FILE, default data/app.db). */
export function db(): DB {
  if (!globalForDb.__db) {
    globalForDb.__db = openDb(process.env.DATABASE_FILE ?? path.join(process.cwd(), "data/app.db"));
  }
  return globalForDb.__db;
}
