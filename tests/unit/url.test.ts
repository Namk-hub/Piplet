// Purpose: Unit tests for canonical URL normalization in lib/url.ts.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeUrl } from "../../lib/url";

describe("normalizeUrl", () => {
  it("strips tracking params, utm_* params, fragment, and trailing slashes", () => {
    const input =
      "https://Example.COM/blog/ai-post///?utm_source=hn&b=2&fbclid=xyz&a=1#comments";
    assert.equal(normalizeUrl(input), "https://example.com/blog/ai-post?a=1&b=2");
  });

  it("handles tracking params case-insensitively and preserves non-tracking params", () => {
    const input =
      "https://news.ycombinator.com/item?id=12345&UTM_MEDIUM=email&Ref=twitter&gclid=abc";
    assert.equal(
      normalizeUrl(input),
      "https://news.ycombinator.com/item?id=12345"
    );
  });

  it("strips trailing slash from root path", () => {
    assert.equal(normalizeUrl("https://openai.com/"), "https://openai.com");
  });

  it("returns empty string for blank input", () => {
    assert.equal(normalizeUrl("   "), "");
  });

  it("falls back safely for malformed URLs", () => {
    assert.equal(normalizeUrl("not-a-url/path/#frag"), "not-a-url/path");
  });
});
