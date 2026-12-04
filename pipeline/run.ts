import "dotenv/config";
import { pool, query } from "../lib/db";
import { normalizeUrl } from "../lib/url";
import { collectHn } from "./collectors/hn";
import { collectRss } from "./collectors/rss";
import type { RawItem } from "./collectors/types";

async function loadSourceMap(): Promise<Map<string, number>> {
  const result = await query("SELECT id, name FROM sources");
  const map = new Map<string, number>();
  for (const row of result.rows) {
    map.set(String(row.name), Number(row.id));
  }
  return map;
}

async function collectAll(): Promise<RawItem[]> {
  const [hnResult, rssResult] = await Promise.allSettled([
    collectHn(),
    collectRss(),
  ]);

  const items: RawItem[] = [];

  if (hnResult.status === "fulfilled") {
    items.push(...hnResult.value);
  } else {
    console.error("[pipeline] Hacker News collector failed:", hnResult.reason);
  }

  if (rssResult.status === "fulfilled") {
    items.push(...rssResult.value);
  } else {
    console.error("[pipeline] RSS collector failed:", rssResult.reason);
  }

  return items;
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

async function runPipeline() {
  try {
    const sourceMap = await loadSourceMap();
    const items = await collectAll();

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
      `[pipeline] Summary: items fetched=${items.length}, new articles=${newArticleIds.size}, existing articles updated=${existingArticleIds.size}`
    );
  } catch (error) {
    console.error("[pipeline] Ingestion failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

runPipeline();
