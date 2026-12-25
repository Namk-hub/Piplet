
// Purpose: Shared PostgreSQL connection pool and typed query() helper.

import { Pool, type QueryResult, type QueryResultRow } from "pg";

// Create a connection pool
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Reusable query helper
export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return pool.query<T>(text, params);
}
