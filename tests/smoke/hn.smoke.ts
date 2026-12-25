// Purpose: Live smoke test verifying the Hacker News Algolia collector in pipeline/collectors/hn.ts.

import { collectHn } from "../../pipeline/collectors/hn";

async function main() {
  const startedAt = Date.now();
  const items = await collectHn();
  const elapsedMs = Date.now() - startedAt;

  console.log(`[smoke:hn] Fetched ${items.length} items in ${elapsedMs}ms`);

  for (const item of items) {
    if (!item.title || !item.url || item.sourceName !== "hackernews") {
      throw new Error(`Invalid RawItem shape: ${JSON.stringify(item)}`);
    }
  }

  for (const item of items.slice(0, 5)) {
    console.log(
      `  - [${item.points ?? 0} pts / ${item.numComments ?? 0} cmts] ${item.title} -> ${item.url}`
    );
  }

  console.log("[smoke:hn] PASS");
}

main().catch((err) => {
  console.error("[smoke:hn] FAIL:", err);
  process.exitCode = 1;
});
