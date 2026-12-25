// Purpose: Live smoke test verifying Postgres connectivity, pgvector, and table row counts.

import "dotenv/config";
import { pool, query } from "../../lib/db";

async function main() {
  try {
    const ext = await query<{ extversion: string }>(
      `SELECT extversion FROM pg_extension WHERE extname = 'vector'`
    );
    if (ext.rows.length === 0) {
      throw new Error("pgvector extension is NOT installed (run npm run db:migrate)");
    }
    console.log(`[smoke:db] Connected. pgvector version: ${ext.rows[0].extversion}`);

    const counts = await query<{
      sources: number;
      topics: number;
      articles: number;
      sightings: number;
      summaries: number;
      article_topics: number;
      embedded: number;
    }>(`
      SELECT
        (SELECT COUNT(*)::int FROM sources) AS sources,
        (SELECT COUNT(*)::int FROM topics) AS topics,
        (SELECT COUNT(*)::int FROM articles) AS articles,
        (SELECT COUNT(*)::int FROM sightings) AS sightings,
        (SELECT COUNT(*)::int FROM summaries) AS summaries,
        (SELECT COUNT(*)::int FROM article_topics) AS article_topics,
        (SELECT COUNT(*)::int FROM articles WHERE embedding IS NOT NULL) AS embedded
    `);

    const c = counts.rows[0];
    console.log("[smoke:db] Row counts:", c);

    if (c.sources === 0 || c.topics === 0) {
      console.warn("[smoke:db] Warning: sources or topics empty — run npm run db:seed");
    }

    const latest = await query<{
      id: string;
      title: string;
      has_summary: boolean;
      has_embedding: boolean;
    }>(`
      SELECT
        a.id,
        a.title,
        (s.article_id IS NOT NULL) AS has_summary,
        (a.embedding IS NOT NULL) AS has_embedding
      FROM articles a
      LEFT JOIN summaries s ON s.article_id = a.id
      ORDER BY a.first_seen_at DESC, a.id DESC
      LIMIT 3
    `);

    if (latest.rows.length > 0) {
      console.log("[smoke:db] Latest articles:");
      for (const row of latest.rows) {
        console.log(
          `  #${row.id} [summary=${row.has_summary} embed=${row.has_embedding}] ${row.title}`
        );
      }
    }

    console.log("[smoke:db] PASS");
  } catch (err) {
    console.error("[smoke:db] FAIL:", err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
