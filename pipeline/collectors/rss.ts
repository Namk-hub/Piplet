import Parser from "rss-parser";
import { RSS_FEEDS, type FeedConfig } from "./feeds";
import type { RawItem } from "./types";

const USER_AGENT = "piplet-news-aggregator/0.1 (+https://github.com/piplet)";
const FETCH_TIMEOUT_MS = 15_000;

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

async function fetchFeed(parser: Parser, feed: FeedConfig): Promise<RawItem[]> {
  const res = await fetch(feed.url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept:
        "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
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

  return items;
}

/**
 * Fetches and parses all configured RSS/Atom feeds.
 * Broken feeds are logged and skipped without failing the rest of the run.
 */
export async function collectRss(
  feeds: FeedConfig[] = RSS_FEEDS
): Promise<RawItem[]> {
  const parser = new Parser({
    headers: { "User-Agent": USER_AGENT },
    timeout: FETCH_TIMEOUT_MS,
  });

  const results = await Promise.all(
    feeds.map(async (feed) => {
      try {
        return await fetchFeed(parser, feed);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[rss] Skipping broken feed ${feed.sourceName} (${feed.url}): ${message}`);
        return [];
      }
    })
  );

  return results.flat();
}
