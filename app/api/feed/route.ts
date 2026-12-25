// Purpose: GET /api/feed — paginated articles with source/topic/summarized filters and recent/top sorting.

import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  ARTICLE_FROM_JOINS,
  ARTICLE_SELECT_COLUMNS,
  buildArticleFilters,
  countFilteredArticles,
  mapArticleRow,
  parseClampedInt,
  type ArticleBaseRow,
} from "@/lib/queries";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const source = sp.get("source")?.trim() || undefined;
    const topic = sp.get("topic")?.trim() || undefined;
    const summarizedOnly = sp.get("summarized") === "true";
    const sort = sp.get("sort")?.trim().toLowerCase() === "top" ? "top" : "recent";
    const page = parseClampedInt(sp.get("page"), 1, 1, 10_000);
    const limit = parseClampedInt(sp.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);
    const offset = (page - 1) * limit;

    const { whereClauses, params, nextIndex } = buildArticleFilters({
      source,
      topic,
      summarizedOnly,
    });

    const whereSql =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : "";

    const orderBySql =
      sort === "top"
        ? `ORDER BY COALESCE((SELECT SUM(sg_o.points) FROM sightings sg_o WHERE sg_o.article_id = a.id), 0) DESC, a.first_seen_at DESC, a.id DESC`
        : `ORDER BY COALESCE(a.published_at, a.first_seen_at) DESC, a.first_seen_at DESC, a.id DESC`;

    const [total, rowsResult] = await Promise.all([
      countFilteredArticles(whereSql, params),
      query<ArticleBaseRow>(
        `SELECT ${ARTICLE_SELECT_COLUMNS}
         ${ARTICLE_FROM_JOINS}
         ${whereSql}
         ${orderBySql}
         LIMIT $${nextIndex} OFFSET $${nextIndex + 1}`,
        [...params, limit, offset]
      ),
    ]);

    const items = rowsResult.rows.map(mapArticleRow);
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return NextResponse.json({
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasMore: page < totalPages,
      },
    });
  } catch (error) {
    console.error("[api/feed] Failed to load feed:", error);
    return NextResponse.json(
      { error: "Failed to load feed" },
      { status: 500 }
    );
  }
}
