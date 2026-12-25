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
];
