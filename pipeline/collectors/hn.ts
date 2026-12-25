// Purpose: Fetches recent AI-related Hacker News stories (>30 points, last 48h) via the Algolia API.

import type { RawItem } from "./types";

const HN_ALGOLIA_ENDPOINT = "https://hn.algolia.com/api/v1/search_by_date";
const HN_QUERIES = ["AI", "LLM", "GPT", "agents"];
const MIN_POINTS = 30;
const LOOKBACK_HOURS = 48;
const HITS_PER_PAGE = 100;
const FETCH_TIMEOUT_MS = 15_000;

interface AlgoliaHit {
  objectID: string;
  title?: string | null;
  url?: string | null;
  story_text?: string | null;
  points?: number | null;
  num_comments?: number | null;
  created_at?: string;
  created_at_i?: number;
}

interface AlgoliaResponse {
  hits: AlgoliaHit[];
  nbPages: number;
}

function cleanHtml(html?: string | null): string | undefined {
  if (!html) return undefined;
  const text = html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text || undefined;
}

async function fetchQueryHits(
  term: string,
  sinceUnix: number
): Promise<AlgoliaHit[]> {
  const hits: AlgoliaHit[] = [];
  let page = 0;
  let totalPages = 1;

  while (page < totalPages) {
    const params = new URLSearchParams({
      query: term,
      tags: "story",
      numericFilters: `points>${MIN_POINTS},created_at_i>${sinceUnix}`,
      hitsPerPage: String(HITS_PER_PAGE),
      page: String(page),
    });

    const res = await fetch(`${HN_ALGOLIA_ENDPOINT}?${params.toString()}`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (!res.ok) {
      throw new Error(`HN Algolia HTTP ${res.status} ${res.statusText}`);
    }

    const data = (await res.json()) as AlgoliaResponse;
    hits.push(...(data.hits ?? []));
    totalPages = Math.min(data.nbPages ?? 1, 10);
    page += 1;
  }

  return hits;
}

/**
 * Fetches AI-related Hacker News stories (>30 points, last 48 hours) from
 * the Algolia search API and deduplicates across search terms.
 */
export async function collectHn(): Promise<RawItem[]> {
  const sinceUnix = Math.floor(
    (Date.now() - LOOKBACK_HOURS * 60 * 60 * 1000) / 1000
  );

  const queryResults = await Promise.all(
    HN_QUERIES.map((term) => fetchQueryHits(term, sinceUnix))
  );

  const seenIds = new Set<string>();
  const items: RawItem[] = [];

  for (const hit of queryResults.flat()) {
    if (!hit.objectID || seenIds.has(hit.objectID)) continue;
    seenIds.add(hit.objectID);

    const title = hit.title?.trim();
    if (!title) continue;

    const sourceUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
    const url = hit.url?.trim() || sourceUrl;

    let publishedAt: Date | null = null;
    if (hit.created_at) {
      const parsed = new Date(hit.created_at);
      if (!Number.isNaN(parsed.getTime())) publishedAt = parsed;
    } else if (typeof hit.created_at_i === "number") {
      publishedAt = new Date(hit.created_at_i * 1000);
    }

    items.push({
      title,
      url,
      sourceName: "hackernews",
      sourceUrl,
      publishedAt,
      points: typeof hit.points === "number" ? hit.points : undefined,
      numComments:
        typeof hit.num_comments === "number" ? hit.num_comments : undefined,
      snippet: cleanHtml(hit.story_text),
    });
  }

  return items;
}
