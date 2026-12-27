// Purpose: Orchestrates the full ingestion run: collect HN/RSS, deduplicate and upsert to Postgres, and enrich pending articles.

import "dotenv/config";
import { pool, query } from "../lib/db";
import {
  enrichArticle,
  loadTopicMap,
  type ArticleToEnrich,
} from "../lib/enrich";
import { sleep } from "../lib/http";
import { normalizeUrl } from "../lib/url";
import { RSS_FEEDS } from "./collectors/feeds";
import { collectHn } from "./collectors/hn";
import { collectRss } from "./collectors/rss";
import type { RawItem } from "./collectors/types";

const DEFAULT_ENRICH_LIMIT = 30;
const DEFAULT_ENRICH_DELAY_MS = 500;
const DEFAULT_RETENTION_DAYS = 30;

function getPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getNonNegativeIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

async function loadSourceMap(): Promise<Map<string, number>> {
  const result = await query("SELECT id, name FROM sources");
  const map = new Map<string, number>();
  for (const row of result.rows) {
    map.set(String(row.name), Number(row.id));
  }
  return map;
}

async function collectAll(): Promise<{ items: RawItem[]; failedSources: string[] }> {
  const failedSources: string[] = [];
  const [hnResult, rssResult] = await Promise.allSettled([
    collectHn(),
    collectRss(RSS_FEEDS, {
      onFeedError: (feed) => {
        failedSources.push(feed.sourceName);
      },
    }),
  ]);

  const items: RawItem[] = [];

  if (hnResult.status === "fulfilled") {
    items.push(...hnResult.value);
  } else {
    failedSources.push("hackernews");
    console.error("[pipeline] Hacker News collector failed:", hnResult.reason);
  }

  if (rssResult.status === "fulfilled") {
    items.push(...rssResult.value);
  } else {
    failedSources.push("rss");
    console.error("[pipeline] RSS collector failed:", rssResult.reason);
  }

  return { items, failedSources };
}

async function upsertItem(
  item: RawItem,
  sourceId: number
): Promise<{ articleId: number; isNew: boolean } | null> {
  const canonicalUrl = normalizeUrl(item.url);
  if (!canonicalUrl) return null;

  const insertArticle = await query(
    `INSERT INTO articles (canonical_url, title, content, primary_source_id, published_at)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (canonical_url) DO NOTHING
     RETURNING id`,
    [
      canonicalUrl,
      item.title,
      item.snippet ?? null,
      sourceId,
      item.publishedAt,
    ]
  );

  let articleId: number;
  let isNew = false;

  if (insertArticle.rows.length > 0) {
    articleId = Number(insertArticle.rows[0].id);
    isNew = true;
  } else {
    const existing = await query(
      `SELECT id FROM articles WHERE canonical_url = $1`,
      [canonicalUrl]
    );
    if (existing.rows.length === 0) {
      throw new Error(`Failed to resolve article for ${canonicalUrl}`);
    }
    articleId = Number(existing.rows[0].id);
  }

  await query(
    `INSERT INTO sightings (article_id, source_id, source_url, points, num_comments)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (article_id, source_id, source_url)
     DO UPDATE SET
       points = EXCLUDED.points,
       num_comments = EXCLUDED.num_comments`,
    [
      articleId,
      sourceId,
      item.sourceUrl,
      item.points ?? 0,
      item.numComments ?? 0,
    ]
  );

  return { articleId, isNew };
}

/**
 * Builds a parameterized SQL expression returning the effective retention days
 * for article alias `a` — honoring the longest retention across ALL sightings
 * (and primary_source_id as fallback) so HN-first articles also covered by an
 * RSS feed receive the RSS retention window.
 */
function buildRetentionDaysSql(defaultRetentionDays: number): {
  sql: string;
  params: unknown[];
} {
  const perSourceOverrides = RSS_FEEDS.filter(
    (feed): feed is { sourceName: string; url: string; maxAgeDays: number } =>
      typeof feed.maxAgeDays === "number" && feed.maxAgeDays > 0
  );

  const params: unknown[] = [defaultRetentionDays];
  if (perSourceOverrides.length === 0) {
    return { sql: `$1::int`, params };
  }

  const whenClauses: string[] = [];
  for (const feed of perSourceOverrides) {
    params.push(feed.sourceName, feed.maxAgeDays);
    const nameIdx = params.length - 1;
    const daysIdx = params.length;
    whenClauses.push(`WHEN s_ret.name = $${nameIdx} THEN $${daysIdx}::int`);
  }

  const caseSql = `CASE ${whenClauses.join(" ")} ELSE $1::int END`;
  const sql = `GREATEST(
    COALESCE(
      (SELECT MAX(${caseSql})
       FROM sightings sg_ret
       JOIN sources s_ret ON s_ret.id = sg_ret.source_id
       WHERE sg_ret.article_id = a.id),
      $1::int
    ),
    COALESCE(
      (SELECT ${caseSql}
       FROM sources s_ret
       WHERE s_ret.id = a.primary_source_id),
      $1::int
    )
  )`;

  return { sql, params };
}

async function loadArticlesToEnrich(limit: number): Promise<ArticleToEnrich[]> {
  const retentionDays = getPositiveIntEnv("RETENTION_DAYS", DEFAULT_RETENTION_DAYS);
  const retention = buildRetentionDaysSql(retentionDays);
  const limitIdx = retention.params.length + 1;

  const result = await query(
    `SELECT a.id, a.canonical_url, a.title, a.content
     FROM articles a
     LEFT JOIN summaries s ON s.article_id = a.id
     WHERE s.article_id IS NULL
       AND COALESCE(a.published_at, a.first_seen_at)
         >= NOW() - make_interval(days => ${retention.sql})
     ORDER BY a.first_seen_at DESC, a.id DESC
     LIMIT $${limitIdx}`,
    [...retention.params, limit]
  );

  return result.rows.map((row) => ({
    id: Number(row.id),
    canonicalUrl: String(row.canonical_url),
    title: String(row.title),
    content: row.content === null || row.content === undefined ? null : String(row.content),
  }));
}

async function enrichPendingArticles(): Promise<{
  attempted: number;
  succeeded: number;
  failed: number;
}> {
  const limit = getPositiveIntEnv("ENRICH_LIMIT", DEFAULT_ENRICH_LIMIT);
  const delayMs = getNonNegativeIntEnv(
    "ENRICH_DELAY_MS",
    DEFAULT_ENRICH_DELAY_MS
  );

  const pending = await loadArticlesToEnrich(limit);
  if (pending.length === 0) {
    console.log("[pipeline] Enrichment: no articles pending enrichment");
    return { attempted: 0, succeeded: 0, failed: 0 };
  }

  const topicMap = await loadTopicMap();
  let succeeded = 0;
  let failed = 0;

  console.log(
    `[pipeline] Enrichment: starting ${pending.length} article(s) (limit=${limit}, delay=${delayMs}ms)`
  );

  for (let i = 0; i < pending.length; i++) {
    if (i > 0 && delayMs > 0) {
      await sleep(delayMs);
    }

    const article = pending[i];
    const progress = `[${i + 1}/${pending.length}]`;
    const startedAt = Date.now();
    const safeTitle = JSON.stringify(article.title);
    console.log(
      `[pipeline] ${progress} Enriching #${article.id}: ${safeTitle}`
    );

    try {
      const result = await enrichArticle(article, topicMap);
      succeeded += 1;
      console.log(
        `[pipeline] ${progress} Enriched #${article.id} in ${Date.now() - startedAt}ms (topics=${result.topics.join(", ")})`
      );
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(
        `[pipeline] ${progress} Enrichment failed for article ${article.id} (${safeTitle}): ${message}`
      );
    }
  }

  console.log(
    `[pipeline] Enrichment: attempted=${pending.length}, succeeded=${succeeded}, failed=${failed}`
  );
  return { attempted: pending.length, succeeded, failed };
}

async function cleanupOldArticles(): Promise<number> {
  const retentionDays = getPositiveIntEnv("RETENTION_DAYS", DEFAULT_RETENTION_DAYS);
  const retention = buildRetentionDaysSql(retentionDays);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const oldIdsResult = await client.query<{ id: string }>(
      `SELECT a.id
       FROM articles a
       WHERE COALESCE(a.published_at, a.first_seen_at)
         < NOW() - make_interval(days => ${retention.sql})`,
      retention.params
    );

    const ids = oldIdsResult.rows.map((r) => r.id);
    if (ids.length === 0) {
      await client.query("COMMIT");
      console.log(
        `[pipeline] Cleanup: no articles past retention (${retentionDays}d default)`
      );
      return 0;
    }

    await client.query(`DELETE FROM sightings WHERE article_id = ANY($1::bigint[])`, [ids]);
    await client.query(`DELETE FROM summaries WHERE article_id = ANY($1::bigint[])`, [ids]);
    await client.query(`DELETE FROM article_topics WHERE article_id = ANY($1::bigint[])`, [ids]);
    await client.query(`DELETE FROM articles WHERE id = ANY($1::bigint[])`, [ids]);

    await client.query("COMMIT");
    console.log(
      `[pipeline] Cleanup: deleted ${ids.length} article(s) past retention (${retentionDays}d default)`
    );
    return ids.length;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("[pipeline] Cleanup failed:", err);
    throw err;
  } finally {
    client.release();
  }
}

async function runPipeline() {
  try {
    const sourceMap = await loadSourceMap();
    const { items, failedSources } = await collectAll();

    const newArticleIds = new Set<number>();
    const existingArticleIds = new Set<number>();

    for (const item of items) {
      const sourceId = sourceMap.get(item.sourceName);
      if (sourceId === undefined) {
        console.warn(
          `[pipeline] Unknown source "${item.sourceName}", skipping "${item.title}"`
        );
        continue;
      }

      const result = await upsertItem(item, sourceId);
      if (!result) continue;

      if (result.isNew) {
        newArticleIds.add(result.articleId);
      } else if (!newArticleIds.has(result.articleId)) {
        existingArticleIds.add(result.articleId);
      }
    }

    console.log(
      `[pipeline] Summary: items fetched=${items.length}, new articles=${newArticleIds.size}, existing articles updated=${existingArticleIds.size}, failed sources=${failedSources.length}`
    );

    // Delete expired articles before enrichment so stale feed entries never
    // consume LLM quota.
    await cleanupOldArticles();

    const enrichStats = await enrichPendingArticles();

    if (failedSources.length > 0 && items.length > 0) {
      console.warn(
        `[pipeline] Warning: partial source failures skipped (${failedSources.join(", ")}); continuing green because ${items.length} items were collected`
      );
    }

    const issues: string[] = [];
    if (failedSources.length > 0 && items.length === 0) {
      issues.push(`all sources failed: ${failedSources.join(", ")}`);
    }
    if (enrichStats.attempted > 0 && enrichStats.succeeded === 0) {
      issues.push(`all ${enrichStats.attempted} enrichment attempt(s) failed`);
    }

    if (issues.length > 0) {
      console.error(`[pipeline] Run failed — ${issues.join("; ")}`);
      process.exitCode = 1;
    }
  } catch (error) {
    console.error("[pipeline] Ingestion failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runPipeline();
