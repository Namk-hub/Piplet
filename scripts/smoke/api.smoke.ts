// Purpose: Live smoke test probing /api/sources, /api/feed, /api/trends, and /api/search on a running server.

const BASE_URL = (process.env.API_BASE_URL?.trim() || "http://localhost:3000").replace(
  /\/+$/,
  ""
);

async function check(path: string, expectedKeys: string[]) {
  const url = `${BASE_URL}${path}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${path} returned HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as Record<string, unknown>;
  for (const key of expectedKeys) {
    if (!(key in data)) {
      throw new Error(`${path} response missing key "${key}"`);
    }
  }
  return data;
}

async function main() {
  const sources = await check("/api/sources", ["sources"]);
  console.log(
    `[smoke:api] GET /api/sources OK (${Array.isArray(sources.sources) ? sources.sources.length : 0} sources)`
  );

  const feed = await check("/api/feed?limit=5&sort=recent", ["items", "pagination"]);
  console.log(
    `[smoke:api] GET /api/feed OK (${Array.isArray(feed.items) ? feed.items.length : 0} items)`
  );

  const trends = await check("/api/trends?hours=48&limit=5", [
    "windowHours",
    "topics",
    "stories",
  ]);
  console.log(
    `[smoke:api] GET /api/trends OK (${Array.isArray(trends.topics) ? trends.topics.length : 0} topics, ${Array.isArray(trends.stories) ? trends.stories.length : 0} stories)`
  );

  const search = await check("/api/search?q=AI&limit=5", [
    "query",
    "mode",
    "items",
    "total",
  ]);
  console.log(
    `[smoke:api] GET /api/search OK (mode=${String(search.mode)}, total=${String(search.total)})`
  );

  console.log("[smoke:api] PASS");
}

main().catch((err) => {
  console.error("[smoke:api] FAIL:", err);
  process.exitCode = 1;
});
