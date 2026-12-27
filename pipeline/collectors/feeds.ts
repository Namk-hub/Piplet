// Purpose: Declarative list of RSS/Atom feeds to ingest (sourceName must match seeded sources).

export interface FeedConfig {
  sourceName: string;
  url: string;
  /** Optional per-feed max age in days (used during collection & retention cleanup). */
  maxAgeDays?: number;
}

export const DEFAULT_RSS_MAX_AGE_DAYS = 180;

export const RSS_FEEDS: FeedConfig[] = [
  { sourceName: "hugging-face-blog", url: "https://huggingface.co/blog/feed.xml", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "openai-news", url: "https://openai.com/news/rss.xml", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "import-ai", url: "https://importai.substack.com/feed", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "simon-willison", url: "https://simonwillison.net/atom/everything/", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "google-deepmind", url: "https://deepmind.google/blog/rss.xml", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "arxiv-ai", url: "https://rss.arxiv.org/rss/cs.AI", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
  { sourceName: "techcrunch-ai", url: "https://techcrunch.com/category/artificial-intelligence/feed/", maxAgeDays: DEFAULT_RSS_MAX_AGE_DAYS },
];
