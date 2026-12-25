// Purpose: Unit tests for SQL filter builders, parameter clamping, and row mapping in lib/queries.ts.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildArticleFilters,
  mapArticleRow,
  parseClampedInt,
  type ArticleBaseRow,
} from "../../lib/queries";

describe("parseClampedInt", () => {
  it("falls back when null, empty, or non-numeric", () => {
    assert.equal(parseClampedInt(null, 20, 1, 50), 20);
    assert.equal(parseClampedInt("", 20, 1, 50), 20);
    assert.equal(parseClampedInt("abc", 20, 1, 50), 20);
  });

  it("clamps parsed integers within [min, max]", () => {
    assert.equal(parseClampedInt("-5", 20, 1, 50), 1);
    assert.equal(parseClampedInt("999", 20, 1, 50), 50);
    assert.equal(parseClampedInt("12", 20, 1, 50), 12);
  });
});

describe("buildArticleFilters", () => {
  it("returns empty clauses when no filters are supplied", () => {
    const res = buildArticleFilters({});
    assert.deepEqual(res.whereClauses, []);
    assert.deepEqual(res.params, []);
    assert.equal(res.nextIndex, 1);
  });

  it("builds parameterized clauses respecting startIndex", () => {
    const res = buildArticleFilters(
      { source: "hackernews", topic: "agents", summarizedOnly: true },
      3
    );

    assert.equal(res.whereClauses.length, 3);
    assert.match(res.whereClauses[0], /\$3/);
    assert.match(res.whereClauses[1], /LOWER\(\$4\)/);
    assert.equal(res.whereClauses[2], "sum_tbl.article_id IS NOT NULL");
    assert.deepEqual(res.params, ["hackernews", "agents"]);
    assert.equal(res.nextIndex, 5);
  });
});

describe("mapArticleRow", () => {
  it("sums points/comments across sightings and maps summary fields", () => {
    const row: ArticleBaseRow = {
      id: "42",
      title: "Test Article",
      canonical_url: "https://example.com/post",
      published_at: "2026-01-01T00:00:00.000Z",
      first_seen_at: new Date("2026-01-01T01:00:00.000Z"),
      primary_source_id: "1",
      primary_source_name: "hackernews",
      primary_source_type: "community",
      summary_text: "Summary text.",
      why_it_matters: "It matters.",
      summary_model: "gemini-2.5-flash",
      topics: ["agents", "AI tools"],
      sightings: [
        {
          sourceName: "hackernews",
          sourceType: "community",
          sourceUrl: "https://news.ycombinator.com/item?id=1",
          points: 120,
          numComments: 45,
          firstSeenAt: "2026-01-01T01:00:00.000Z",
        },
        {
          sourceName: "simon-willison",
          sourceType: "blog",
          sourceUrl: "https://simonwillison.net/post",
          points: 0,
          numComments: 0,
          firstSeenAt: "2026-01-01T02:00:00.000Z",
        },
      ],
    };

    const mapped = mapArticleRow(row);
    assert.equal(mapped.id, 42);
    assert.equal(mapped.primarySource.id, 1);
    assert.equal(mapped.totalPoints, 120);
    assert.equal(mapped.totalComments, 45);
    assert.deepEqual(mapped.summary, {
      text: "Summary text.",
      whyItMatters: "It matters.",
      model: "gemini-2.5-flash",
    });
    assert.deepEqual(mapped.topics, ["agents", "AI tools"]);
  });

  it("collapses summary to null when all summary columns are null", () => {
    const row: ArticleBaseRow = {
      id: 7,
      title: "Unsummarized",
      canonical_url: "https://example.com/raw",
      published_at: null,
      first_seen_at: "2026-01-01T00:00:00.000Z",
      primary_source_id: 2,
      primary_source_name: "openai-news",
      primary_source_type: "blog",
      summary_text: null,
      why_it_matters: null,
      summary_model: null,
      topics: null,
      sightings: null,
    };

    const mapped = mapArticleRow(row);
    assert.equal(mapped.summary, null);
    assert.equal(mapped.publishedAt, null);
    assert.deepEqual(mapped.topics, []);
    assert.deepEqual(mapped.sightings, []);
    assert.equal(mapped.totalPoints, 0);
    assert.equal(mapped.totalComments, 0);
  });
});
