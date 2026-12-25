
// Purpose: Reads and executes db/schema.sql against DATABASE_URL to create tables and indexes.

import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { query, pool } from "../lib/db";

async function migrate() {
  try {
    // Read the SQL schema file
    const schemaPath = resolve(process.cwd(), "db/schema.sql");

    const schema = await readFile(schemaPath, "utf-8");

    // Execute the SQL commands
    await query(schema);

    console.log("Database migration successful!");
  } catch (error) {
    console.error("Migration failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

migrate();
