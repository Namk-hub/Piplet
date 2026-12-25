// Purpose: Shared SQL query fragments, parameterized filters, and row mappers for article API routes.

import { query } from "./db";

export interface ArticleSighting {
  sourceName: string;
  sourceType: string | null;
  sourceUrl: string;
  points: number;
  numComments: number;
  firstSeenAt: string;
}

export interface ArticleSummary {
  text: string | null;
  whyItMatters: string | null;
  model: string | null;
}

export interface FeedArticle {
  id: number;
  title: string;
  canonicalUrl: string;
  publishedAt: string | null;
  firstSeenAt: string;
  primarySource: {
    id: number;
    name: string;
    type: string | null;
  };
  summary: ArticleSummary | null;
  topics: string[];
  sightings: ArticleSighting[];
  totalPoints: number;
  totalComments: number;
}

export interface SearchArticle extends FeedArticle {
  similarity: number | null;
  score: number;
}

interface RawSightingJson {
  sourceName: string;
  sourceType: string | null;
  sourceUrl: string;
  points: number;
  numComments: number;
  firstSeenAt: string;
}

export interface ArticleBaseRow {
  id: string | number;
  title: string;
  canonical_url: string;
  published_at: Date | string | null;
  first_seen_at: Date | string;
  primary_source_id: string | number;
  primary_source_name: string;
  primary_source_type: string | null;
  summary_text: string | null;
  why_it_matters: string | null;
  summary_model: string | null;
  topics: string[] | null;
  sightings: RawSightingJson[] | null;
}

export const ARTICLE_SELECT_COLUMNS = `
  a.id,
  a.title,
  a.canonical_url,
  a.published_at,
  a.first_seen_at,
  ps.id AS primary_source_id,
  ps.name AS primary_source_name,
  ps.type AS primary_source_type,
  sum_tbl.text AS summary_text,
  sum_tbl.why_it_matters,
  sum_tbl.model AS summary_model,
  COALESCE(
    (
      SELECT array_agg(t.name ORDER BY t.name)
      FROM article_topics at2
      JOIN topics t ON t.id = at2.topic_id
      WHERE at2.article_id = a.id
    ),
    ARRAY[]::text[]
  ) AS topics,
  COALESCE(
    (
      SELECT json_agg(
        json_build_object(
          'sourceName', s2.name,
          'sourceType', s2.type,
          'sourceUrl', sg.source_url,
          'points', sg.points,
          'numComments', sg.num_comments,
          'firstSeenAt', sg.first_seen_at
        )
        ORDER BY sg.points DESC, sg.first_seen_at ASC
      )
      FROM sightings sg
      JOIN sources s2 ON s2.id = sg.source_id
      WHERE sg.article_id = a.id
    ),
    '[]'::json
  ) AS sightings
`;

export const ARTICLE_FROM_JOINS = `
  FROM articles a
  JOIN sources ps ON ps.id = a.primary_source_id
  LEFT JOIN summaries sum_tbl ON sum_tbl.article_id = a.id
`;

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapArticleRow(row: ArticleBaseRow): FeedArticle {
  const sightings: ArticleSighting[] = Array.isArray(row.sightings)
    ? row.sightings.map((s) => ({
        sourceName: s.sourceName,
        sourceType: s.sourceType ?? null,
        sourceUrl: s.sourceUrl,
        points: Number(s.points ?? 0),
        numComments: Number(s.numComments ?? 0),
        firstSeenAt: toIsoString(s.firstSeenAt),
      }))
    : [];

  let totalPoints = 0;
  let totalComments = 0;
  for (const s of sightings) {
    totalPoints += s.points;
    totalComments += s.numComments;
  }

  const hasSummary =
    row.summary_text !== null ||
    row.why_it_matters !== null ||
    row.summary_model !== null;

  return {
    id: Number(row.id),
    title: row.title,
    canonicalUrl: row.canonical_url,
    publishedAt: row.published_at ? toIsoString(row.published_at) : null,
    firstSeenAt: toIsoString(row.first_seen_at),
    primarySource: {
      id: Number(row.primary_source_id),
      name: row.primary_source_name,
      type: row.primary_source_type,
    },
    summary: hasSummary
      ? {
          text: row.summary_text,
          whyItMatters: row.why_it_matters,
          model: row.summary_model,
        }
      : null,
    topics: Array.isArray(row.topics) ? row.topics : [],
    sightings,
    totalPoints,
    totalComments,
  };
}

export interface ArticleFilterOptions {
  source?: string;
  topic?: string;
  summarizedOnly?: boolean;
}

/**
 * Builds parameterized WHERE clauses for source, topic, and summary filters.
 */
export function buildArticleFilters(
  filters: ArticleFilterOptions,
  startIndex = 1
): { whereClauses: string[]; params: unknown[]; nextIndex: number } {
  const whereClauses: string[] = [];
  const params: unknown[] = [];
  let idx = startIndex;

  if (filters.source) {
    whereClauses.push(
      `EXISTS (
        SELECT 1
        FROM sightings sg_f
        JOIN sources s_f ON s_f.id = sg_f.source_id
        WHERE sg_f.article_id = a.id AND s_f.name = $${idx}
      )`
    );
    params.push(filters.source);
    idx += 1;
  }

  if (filters.topic) {
    whereClauses.push(
      `EXISTS (
        SELECT 1
        FROM article_topics at_f
        JOIN topics t_f ON t_f.id = at_f.topic_id
        WHERE at_f.article_id = a.id AND LOWER(t_f.name) = LOWER($${idx})
      )`
    );
    params.push(filters.topic);
    idx += 1;
  }

  if (filters.summarizedOnly) {
    whereClauses.push(`sum_tbl.article_id IS NOT NULL`);
  }

  return { whereClauses, params, nextIndex: idx };
}

export function parseClampedInt(
  raw: string | null,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export async function countFilteredArticles(
  whereSql: string,
  params: unknown[]
): Promise<number> {
  const result = await query<{ total: string | number }>(
    `SELECT COUNT(*)::int AS total ${ARTICLE_FROM_JOINS} ${whereSql}`,
    params
  );
  return Number(result.rows[0]?.total ?? 0);
}
