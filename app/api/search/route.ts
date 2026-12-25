// Purpose: GET /api/search — hybrid pgvector + keyword search with automatic keyword-only fallback.

import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { embed } from "@/lib/embeddings";
import {
  ARTICLE_FROM_JOINS,
  ARTICLE_SELECT_COLUMNS,
  buildArticleFilters,
  mapArticleRow,
  parseClampedInt,
  type ArticleBaseRow,
  type SearchArticle,
} from "@/lib/queries";

interface SearchRow extends ArticleBaseRow {
  similarity: number | null;
  score: number;
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const MAX_QUERY_LENGTH = 500;
const MIN_COSINE_SIMILARITY = 0.35;

function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function mapSearchRow(row: SearchRow): SearchArticle {
  const base = mapArticleRow(row);
  return {
    ...base,
    similarity:
      row.similarity === null || row.similarity === undefined
        ? null
        : Number(row.similarity),
    score: Number(row.score ?? 0),
  };
}

async function runHybridSearch(
  vectorLiteral: string,
  likePattern: string,
  source: string | undefined,
  topic: string | undefined,
  limit: number
): Promise<SearchArticle[]> {
  const { whereClauses, params, nextIndex } = buildArticleFilters(
    { source, topic },
    3
  );

  const keywordMatchSql = `(
    a.title ILIKE $2 ESCAPE '\\'
    OR COALESCE(sum_tbl.text, '') ILIKE $2 ESCAPE '\\'
    OR COALESCE(sum_tbl.why_it_matters, '') ILIKE $2 ESCAPE '\\'
    OR COALESCE(a.content, '') ILIKE $2 ESCAPE '\\'
  )`;

  whereClauses.push(
    `((a.embedding IS NOT NULL AND (1 - (a.embedding <=> $1::vector)) >= $${nextIndex}) OR ${keywordMatchSql})`
  );

  const similarityExpr = `CASE WHEN a.embedding IS NOT NULL THEN (1 - (a.embedding <=> $1::vector)) ELSE NULL END`;
  const scoreExpr = `(
    COALESCE(${similarityExpr}, 0)
    + CASE
        WHEN a.title ILIKE $2 ESCAPE '\\' THEN 0.15
        WHEN COALESCE(sum_tbl.text, '') ILIKE $2 ESCAPE '\\'
          OR COALESCE(sum_tbl.why_it_matters, '') ILIKE $2 ESCAPE '\\' THEN 0.08
        WHEN COALESCE(a.content, '') ILIKE $2 ESCAPE '\\' THEN 0.04
        ELSE 0
      END
  )`;

  const result = await query<SearchRow>(
    `SELECT
       ${ARTICLE_SELECT_COLUMNS},
       ${similarityExpr} AS similarity,
       ${scoreExpr} AS score
     ${ARTICLE_FROM_JOINS}
     WHERE ${whereClauses.join(" AND ")}
     ORDER BY score DESC, a.first_seen_at DESC, a.id DESC
     LIMIT $${nextIndex + 1}`,
    [vectorLiteral, likePattern, ...params, MIN_COSINE_SIMILARITY, limit]
  );

  return result.rows.map(mapSearchRow);
}

async function runKeywordSearch(
  likePattern: string,
  source: string | undefined,
  topic: string | undefined,
  limit: number
): Promise<SearchArticle[]> {
  const { whereClauses, params, nextIndex } = buildArticleFilters(
    { source, topic },
    2
  );

  whereClauses.push(
    `(
      a.title ILIKE $1 ESCAPE '\\'
      OR COALESCE(sum_tbl.text, '') ILIKE $1 ESCAPE '\\'
      OR COALESCE(sum_tbl.why_it_matters, '') ILIKE $1 ESCAPE '\\'
      OR COALESCE(a.content, '') ILIKE $1 ESCAPE '\\'
    )`
  );

  const scoreExpr = `(
    CASE
      WHEN a.title ILIKE $1 ESCAPE '\\' THEN 1.0
      WHEN COALESCE(sum_tbl.text, '') ILIKE $1 ESCAPE '\\'
        OR COALESCE(sum_tbl.why_it_matters, '') ILIKE $1 ESCAPE '\\' THEN 0.6
      ELSE 0.3
    END
  )`;

  const result = await query<SearchRow>(
    `SELECT
       ${ARTICLE_SELECT_COLUMNS},
       NULL::double precision AS similarity,
       ${scoreExpr} AS score
     ${ARTICLE_FROM_JOINS}
     WHERE ${whereClauses.join(" AND ")}
     ORDER BY score DESC, a.first_seen_at DESC, a.id DESC
     LIMIT $${nextIndex}`,
    [likePattern, ...params, limit]
  );

  return result.rows.map(mapSearchRow);
}

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const rawQuery = sp.get("q")?.trim() ?? "";

    if (!rawQuery) {
      return NextResponse.json(
        { error: "Missing required query parameter 'q'" },
        { status: 400 }
      );
    }

    if (rawQuery.length > MAX_QUERY_LENGTH) {
      return NextResponse.json(
        { error: `Query exceeds maximum length of ${MAX_QUERY_LENGTH} characters` },
        { status: 400 }
      );
    }

    const source = sp.get("source")?.trim() || undefined;
    const topic = sp.get("topic")?.trim() || undefined;
    const limit = parseClampedInt(sp.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);
    const likePattern = `%${escapeIlikePattern(rawQuery)}%`;

    let mode: "hybrid" | "keyword" = "hybrid";
    let items: SearchArticle[];

    try {
      const queryVector = await embed(rawQuery);
      const vectorLiteral = `[${queryVector.join(",")}]`;
      items = await runHybridSearch(
        vectorLiteral,
        likePattern,
        source,
        topic,
        limit
      );
    } catch (embedErr) {
      const message =
        embedErr instanceof Error ? embedErr.message : String(embedErr);
      console.warn(
        `[api/search] Vector embedding unavailable, falling back to keyword search: ${message}`
      );
      mode = "keyword";
      items = await runKeywordSearch(likePattern, source, topic, limit);
    }

    return NextResponse.json({
      query: rawQuery,
      mode,
      items,
      total: items.length,
    });
  } catch (error) {
    console.error("[api/search] Search failed:", error);
    return NextResponse.json(
      { error: "Search failed" },
      { status: 500 }
    );
  }
}
