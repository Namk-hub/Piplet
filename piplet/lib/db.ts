
import { Pool } from "pg";

// Create a connection pool
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// Reusable query helper
export function query(text: string, params?: unknown[]) {
  return pool.query(text, params);
}
