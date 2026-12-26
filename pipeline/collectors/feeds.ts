// Purpose: Declarative list of RSS/Atom feeds to ingest (sourceName must match seeded sources).

export interface FeedConfig {
  sourceName: string;
  url: string;
}

export const RSS_FEEDS: FeedConfig[] = [
  { sourceName: "hugging-face-blog", url: "https://huggingface.co/blog/feed.xml" },
  { sourceName: "openai-news", url: "https://openai.com/news/rss.xml" },
  { sourceName: "import-ai", url: "https://importai.substack.com/feed" },
  { sourceName: "simon-willison", url: "https://simonwillison.net/atom/everything/" },
  { sourceName: "google-deepmind", url: "https://deepmind.google/blog/rss.xml" },
  { sourceName: "arxiv-ai", url: "https://rss.arxiv.org/rss/cs.AI" },
  { sourceName: "techcrunch-ai", url: "https://techcrunch.com/category/artificial-intelligence/feed/" },
];
