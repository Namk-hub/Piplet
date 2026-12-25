// Purpose: Live smoke test verifying full-page Readability/JSDOM extraction in lib/enrich.ts.

import { countWords, getArticleText } from "../../lib/enrich";

const DEFAULT_URL = "https://simonwillison.net/";

async function main() {
  const targetUrl = process.argv[2]?.trim() || DEFAULT_URL;
  const startedAt = Date.now();

  const text = await getArticleText({
    id: 0,
    canonicalUrl: targetUrl,
    title: "Smoke Test",
    content: null,
  });

  const elapsedMs = Date.now() - startedAt;
  const words = countWords(text);

  console.log(
    `[smoke:extract] Extracted ${words} words from ${targetUrl} in ${elapsedMs}ms`
  );
  console.log(`[smoke:extract] Preview: ${text.slice(0, 220)}...`);

  if (words === 0 || words > 2_000) {
    throw new Error(`Unexpected extracted word count: ${words}`);
  }

  console.log("[smoke:extract] PASS");
}

main().catch((err) => {
  console.error("[smoke:extract] FAIL:", err);
  process.exitCode = 1;
});
