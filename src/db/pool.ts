import { neon } from "@neondatabase/serverless";
import { env } from "../config/env";

/**
 * Tagged-template SQL client for Neon.
 * Example: await sql`SELECT NOW()`
 */
export const sql = neon(env.databaseUrl);

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
) {
  const rows = (await sql.query(text, params)) as T[];
  return { rows, rowCount: rows.length };
}

export async function pingDatabase() {
  const rows = await sql`
    SELECT NOW() AS now, version() AS version
  `;
  return rows[0] as { now: string; version: string };
}
