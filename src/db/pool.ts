import { neon } from "@neondatabase/serverless";
import { requireDatabaseUrl } from "../config/env";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _sql: any = null;

function getSql() {
  if (!_sql) {
    _sql = neon(requireDatabaseUrl());
  }
  return _sql;
}

/**
 * Tagged-template SQL client for Neon (lazy — safe for Vercel cold start).
 * Example: await sql`SELECT NOW()`
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;
type SqlTag = ((strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>) &
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Record<string, any>;

export const sql: SqlTag = new Proxy(function () {} as any, {
  apply(_target, _thisArg, argArray) {
    return getSql()(...argArray);
  },
  get(_target, prop) {
    const client = getSql();
    const value = client[prop];
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
) {
  const rows = (await getSql().query(text, params)) as T[];
  return { rows, rowCount: rows.length };
}

export async function pingDatabase() {
  const rows = await getSql()`
    SELECT NOW() AS now, version() AS version
  `;
  return rows[0] as { now: string; version: string };
}
