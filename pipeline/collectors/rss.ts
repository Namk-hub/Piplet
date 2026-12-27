// Purpose: Fetches and parses configured RSS/Atom feeds with per-feed error isolation, min-date filtering, and item capping.

import Parser from "rss-parser";
import { RSS_FEEDS, type FeedConfig } from "./feeds";
import type { RawItem } from "./types";

const USER_AGENT = "Mozilla/5.0 (compatible; Piplet/0.1; +https://github.com/Namk-hub/Piplet)";
const FETCH_TIMEOUT_MS = 15_000;
export const DEFAULT_MAX_ITEMS_PER_FEED = 50;
export const DEFAULT_MIN_PUBLISHED_DATE = new Date("2000-01-01T00:00:00.000Z");

export interface RssCollectOptions {
  maxItemsPerFeed?: number;
  minPublishedDate?: Date;
  onFeedError?: (feed: FeedConfig, error: unknown) => void;
}

function parseDate(raw?: string): Date | null {
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

function cleanSnippet(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\s+/g, " ").trim();
  return cleaned || undefined;
}

/**
 * Drops items published before `minPublishedDate` (when a date exists),
 * sorts newest-first, and caps the result to `maxItems`.
 */
export function filterAndCapItems(
  items: RawItem[],
  maxItems: number = DEFAULT_MAX_ITEMS_PER_FEED,
  minPublishedDate: Date = DEFAULT_MIN_PUBLISHED_DATE
): RawItem[] {
  const minTime = minPublishedDate.getTime();
  const filtered = items.filter(
    (item) => item.publishedAt === null || item.publishedAt.getTime() >= minTime
  );

  filtered.sort((a, b) => {
    const aTime = a.publishedAt?.getTime() ?? -Infinity;
    const bTime = b.publishedAt?.getTime() ?? -Infinity;
    return bTime - aTime;
  });

  return maxItems > 0 ? filtered.slice(0, maxItems) : [];
}

async function fetchFeed(
  parser: Parser,
  feed: FeedConfig,
  options: RssCollectOptions
): Promise<RawItem[]> {
  const res = await fetch(feed.url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept:
        "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }

  const xml = await res.text();
  const parsed = await parser.parseString(xml);

  const items: RawItem[] = [];
  for (const entry of parsed.items ?? []) {
    const title = entry.title?.trim();
    const url = entry.link?.trim();
    if (!title || !url) continue;

    items.push({
      title,
      url,
      sourceName: feed.sourceName,
      sourceUrl: url,
      publishedAt: parseDate(entry.isoDate ?? entry.pubDate),
      snippet: cleanSnippet(entry.contentSnippet ?? entry.summary),
    });
  }

  const baseMinDate = options.minPublishedDate ?? DEFAULT_MIN_PUBLISHED_DATE;
  const effectiveMinDate =
    typeof feed.maxAgeDays === "number" && feed.maxAgeDays > 0
      ? new Date(
          Math.max(
            baseMinDate.getTime(),
            Date.now() - feed.maxAgeDays * 86_400_000
          )
        )
      : baseMinDate;

  return filterAndCapItems(
    items,
    options.maxItemsPerFeed ?? DEFAULT_MAX_ITEMS_PER_FEED,
    effectiveMinDate
  );
}

/**
 * Fetches and parses all configured RSS/Atom feeds.
 * Broken feeds are logged and skipped without failing the rest of the run.
 */
export async function collectRss(
  feeds: FeedConfig[] = RSS_FEEDS,
  options: RssCollectOptions = {}
): Promise<RawItem[]> {
  const parser = new Parser({
    headers: { "User-Agent": USER_AGENT },
    timeout: FETCH_TIMEOUT_MS,
  });

  const results = await Promise.all(
    feeds.map(async (feed) => {
      try {
        return await fetchFeed(parser, feed, options);
      } catch (err) {
        options.onFeedError?.(feed, err);
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[rss] Skipping broken feed ${feed.sourceName} (${feed.url}): ${message}`);
        return [];
      }
    })
  );

  return results.flat();
}
