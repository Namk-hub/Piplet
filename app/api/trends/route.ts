// Purpose: GET /api/trends — returns trending topics and stories ranked by velocity score in a recent window.

import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { parseClampedInt } from "@/lib/queries";

interface TrendingTopicRow {
  id: string | number;
  name: string;
  article_count: number;
  total_points: number;
}

interface TrendingStoryRow {
  id: string | number;
  title: string;
  canonical_url: string;
  first_seen_at: Date | string;
  primary_source_name: string;
  source_count: number;
  total_points: number;
  total_comments: number;
  velocity_score: number;
}

const DEFAULT_WINDOW_HOURS = 48;
const MAX_WINDOW_HOURS = 168;
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const windowHours = parseClampedInt(
      sp.get("hours"),
      DEFAULT_WINDOW_HOURS,
      1,
      MAX_WINDOW_HOURS
    );
    const limit = parseClampedInt(sp.get("limit"), DEFAULT_LIMIT, 1, MAX_LIMIT);

    const [topicsResult, storiesResult] = await Promise.all([
      query<TrendingTopicRow>(
        `SELECT
           t.id,
           t.name,
           COUNT(DISTINCT a.id)::int AS article_count,
           COALESCE(SUM(sg.points), 0)::int AS total_points
         FROM topics t
         JOIN article_topics atp ON atp.topic_id = t.id
         JOIN articles a ON a.id = atp.article_id
         LEFT JOIN sightings sg ON sg.article_id = a.id
         WHERE a.first_seen_at >= NOW() - make_interval(hours => $1)
         GROUP BY t.id, t.name
         ORDER BY article_count DESC, total_points DESC, t.name ASC
         LIMIT $2`,
        [windowHours, limit]
      ),
      query<TrendingStoryRow>(
        `SELECT
           a.id,
           a.title,
           a.canonical_url,
           a.first_seen_at,
           ps.name AS primary_source_name,
           COUNT(DISTINCT sg.source_id)::int AS source_count,
           COALESCE(SUM(sg.points), 0)::int AS total_points,
           COALESCE(SUM(sg.num_comments), 0)::int AS total_comments,
           (
             COUNT(DISTINCT sg.source_id) * 25
             + COALESCE(SUM(sg.points), 0)
             + COALESCE(SUM(sg.num_comments), 0) * 2
           )::int AS velocity_score
         FROM articles a
         JOIN sources ps ON ps.id = a.primary_source_id
         LEFT JOIN sightings sg ON sg.article_id = a.id
         WHERE a.first_seen_at >= NOW() - make_interval(hours => $1)
         GROUP BY a.id, a.title, a.canonical_url, a.first_seen_at, ps.name
         ORDER BY velocity_score DESC, a.first_seen_at DESC, a.id DESC
         LIMIT $2`,
        [windowHours, limit]
      ),
    ]);

    return NextResponse.json({
      windowHours,
      topics: topicsResult.rows.map((row) => ({
        id: Number(row.id),
        name: row.name,
        articleCount: Number(row.article_count ?? 0),
        totalPoints: Number(row.total_points ?? 0),
      })),
      stories: storiesResult.rows.map((row) => ({
        id: Number(row.id),
        title: row.title,
        canonicalUrl: row.canonical_url,
        firstSeenAt:
          row.first_seen_at instanceof Date
            ? row.first_seen_at.toISOString()
            : new Date(row.first_seen_at).toISOString(),
        primarySourceName: row.primary_source_name,
        sourceCount: Number(row.source_count ?? 0),
        totalPoints: Number(row.total_points ?? 0),
        totalComments: Number(row.total_comments ?? 0),
        velocityScore: Number(row.velocity_score ?? 0),
      })),
    });
  } catch (error) {
    console.error("[api/trends] Failed to load trends:", error);
    return NextResponse.json(
      { error: "Failed to load trends" },
      { status: 500 }
    );
  }
}
