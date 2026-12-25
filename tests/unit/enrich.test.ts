// Purpose: Unit tests for word counting, truncation, and LLM JSON validation in lib/enrich.ts.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countWords,
  parseAndValidateEnrichment,
  truncateToWords,
} from "../../lib/enrich";

const ALLOWED_TOPICS = [
  "agents",
  "RAG",
  "LLM research",
  "open-source models",
  "AI tools",
];

describe("countWords & truncateToWords", () => {
  it("counts words ignoring repeated whitespace", () => {
    assert.equal(countWords(""), 0);
    assert.equal(countWords("   \n\t  "), 0);
    assert.equal(countWords("hello   world\nfrom  piplet"), 4);
  });

  it("truncates to maxWords and preserves shorter strings", () => {
    assert.equal(truncateToWords("one two three", 5), "one two three");
    assert.equal(truncateToWords("one two three four five", 3), "one two three");
  });
});

describe("parseAndValidateEnrichment", () => {
  it("parses valid JSON, strips markdown fences, canonicalizes & deduplicates topics", () => {
    const raw = [
      "```json",
      JSON.stringify({
        summary: "  A concise two-sentence summary.  ",
        why_it_matters: "  It lowers inference cost.  ",
        topics: ["rag", "Agents", "RAG"],
      }),
      "```",
    ].join("\n");

    const parsed = parseAndValidateEnrichment(raw, ALLOWED_TOPICS);
    assert.deepEqual(parsed, {
      summary: "A concise two-sentence summary.",
      why_it_matters: "It lowers inference cost.",
      topics: ["RAG", "agents"],
    });
  });

  it("rejects invalid JSON", () => {
    assert.throws(
      () => parseAndValidateEnrichment("{not json}", ALLOWED_TOPICS),
      /Invalid JSON/
    );
  });

  it("rejects missing required fields", () => {
    assert.throws(
      () =>
        parseAndValidateEnrichment(
          JSON.stringify({ summary: "hi", topics: ["RAG"] }),
          ALLOWED_TOPICS
        ),
      /why_it_matters/
    );
  });

  it("rejects topics outside the allowed taxonomy", () => {
    assert.throws(
      () =>
        parseAndValidateEnrichment(
          JSON.stringify({
            summary: "Summary.",
            why_it_matters: "Why.",
            topics: ["crypto"],
          }),
          ALLOWED_TOPICS
        ),
      /Invalid topic/
    );
  });

  it("rejects 0 or >3 unique topics", () => {
    assert.throws(
      () =>
        parseAndValidateEnrichment(
          JSON.stringify({
            summary: "Summary.",
            why_it_matters: "Why.",
            topics: [],
          }),
          ALLOWED_TOPICS
        ),
      /1 to 3/
    );

    assert.throws(
      () =>
        parseAndValidateEnrichment(
          JSON.stringify({
            summary: "Summary.",
            why_it_matters: "Why.",
            topics: ["agents", "RAG", "LLM research", "AI tools"],
          }),
          ALLOWED_TOPICS
        ),
      /1 to 3/
    );
  });
});
