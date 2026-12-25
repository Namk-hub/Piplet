// Purpose: Unit tests for RSS date filtering, newest-first sorting, and per-feed item capping.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterAndCapItems } from "../../pipeline/collectors/rss";
import type { RawItem } from "../../pipeline/collectors/types";

function makeItem(title: string, date: string | null): RawItem {
  return {
    title,
    url: `https://example.com/${encodeURIComponent(title)}`,
    sourceName: "openai-news",
    sourceUrl: `https://example.com/${encodeURIComponent(title)}`,
    publishedAt: date ? new Date(date) : null,
  };
}

describe("filterAndCapItems", () => {
  it("filters out items published before minPublishedDate (year 2000 default)", () => {
    const items = [
      makeItem("old-1999", "1999-12-31T23:59:59.000Z"),
      makeItem("epoch-1970", "1970-01-01T00:00:00.000Z"),
      makeItem("y2k", "2000-01-01T00:00:00.000Z"),
      makeItem("modern", "2026-05-01T00:00:00.000Z"),
      makeItem("undated", null),
    ];

    const result = filterAndCapItems(items, 50);
    assert.deepEqual(
      result.map((i) => i.title),
      ["modern", "y2k", "undated"]
    );
  });

  it("sorts newest-first and caps to maxItems", () => {
    const items = [
      makeItem("oldest", "2024-01-01T00:00:00.000Z"),
      makeItem("newest", "2026-12-01T00:00:00.000Z"),
      makeItem("middle", "2025-06-01T00:00:00.000Z"),
      makeItem("undated", null),
    ];

    const result = filterAndCapItems(items, 2);
    assert.deepEqual(
      result.map((i) => i.title),
      ["newest", "middle"]
    );
  });
});
