import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

/**
 * Lazy database initialisation.
 *
 * Nothing here touches DATABASE_URL or opens a connection at import time, so
 * `next build` (which imports every route to collect page data) succeeds even
 * when the database is unreachable or DATABASE_URL is not set. The pool and
 * drizzle instance are created on first actual use at runtime; if
 * DATABASE_URL is still missing at that point, the query throws a clear error
 * that the API routes' existing try/catch blocks handle.
 */

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaNextJsDrizzleDb?: NodePgDatabase;
};

function getPool(): Pool {
  if (globalForDb.__arenaNextJsPostgresqlPool) {
    return globalForDb.__arenaNextJsPostgresqlPool;
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required");
  }

  const newPool = new Pool({ connectionString: databaseUrl });

  // Prevent an unreachable/dropped database from crashing the process
  // with an unhandled 'error' event on idle clients.
  newPool.on("error", (err) => {
    console.error("[db] Unexpected idle client error:", err.message);
  });

  globalForDb.__arenaNextJsPostgresqlPool = newPool;
  return newPool;
}

function getDb(): NodePgDatabase {
  if (globalForDb.__arenaNextJsDrizzleDb) {
    return globalForDb.__arenaNextJsDrizzleDb;
  }
  const instance = drizzle(getPool());
  globalForDb.__arenaNextJsDrizzleDb = instance;
  return instance;
}

function lazyProxy<T extends object>(getTarget: () => T): T {
  return new Proxy({} as T, {
    get(_target, prop) {
      const target = getTarget();
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

export const pool: Pool = lazyProxy(getPool);
export const db: NodePgDatabase = lazyProxy(getDb);
