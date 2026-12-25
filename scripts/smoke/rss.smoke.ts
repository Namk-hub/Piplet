// Purpose: Live smoke test verifying all configured RSS/Atom feeds in pipeline/collectors/rss.ts.

import { RSS_FEEDS, type FeedConfig } from "../../pipeline/collectors/feeds";
import { collectRss } from "../../pipeline/collectors/rss";

async function main() {
  const startedAt = Date.now();
  const failures: Array<{ feed: FeedConfig; message: string }> = [];
  const items = await collectRss(RSS_FEEDS, {
    onFeedError: (feed, err) => {
      const message = err instanceof Error ? err.message : String(err);
      failures.push({ feed, message });
    },
  });
  const elapsedMs = Date.now() - startedAt;

  console.log(`[smoke:rss] Fetched ${items.length} total items in ${elapsedMs}ms`);

  const bySource = new Map<string, typeof items>();
  for (const feed of RSS_FEEDS) {
    bySource.set(feed.sourceName, []);
  }
  for (const item of items) {
    if (!item.title || !item.url) {
      throw new Error(`Invalid RawItem shape: ${JSON.stringify(item)}`);
    }
    const list = bySource.get(item.sourceName) ?? [];
    list.push(item);
    bySource.set(item.sourceName, list);
  }

  for (const [source, list] of bySource.entries()) {
    const sample = list[0]?.title ?? "(none)";
    console.log(`  - ${source}: ${list.length} items | latest: ${sample}`);
  }

  if (failures.length > 0) {
    const summary = failures
      .map((f) => `${f.feed.sourceName} (${f.message})`)
      .join(", ");
    throw new Error(`${failures.length} RSS feed(s) failed: ${summary}`);
  }

  if (items.length === 0) {
    throw new Error("All RSS feeds returned 0 items");
  }

  console.log("[smoke:rss] PASS");
}

main().catch((err) => {
  console.error("[smoke:rss] FAIL:", err);
  process.exitCode = 1;
});
