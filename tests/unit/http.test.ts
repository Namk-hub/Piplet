// Purpose: Unit tests for HTTP JSON retry and error handling in lib/http.ts.

import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { HttpError, postJsonWithRetry } from "../../lib/http";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("postJsonWithRetry", () => {
  it("returns parsed JSON on first 200 response", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const result = await postJsonWithRetry<{ ok: boolean }>(
      "https://example.test/api",
      { hello: "world" },
      { baseDelayMs: 1 }
    );

    assert.deepEqual(result, { ok: true });
    assert.equal(calls, 1);
  });

  it("retries transient 503 and 429 responses then succeeds", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) return new Response("busy", { status: 503 });
      if (calls === 2) return new Response("rate limited", { status: 429 });
      return new Response(JSON.stringify({ attempt: calls }), { status: 200 });
    }) as typeof fetch;

    const result = await postJsonWithRetry<{ attempt: number }>(
      "https://example.test/api",
      {},
      { retries: 2, baseDelayMs: 1 }
    );

    assert.deepEqual(result, { attempt: 3 });
    assert.equal(calls, 3);
  });

  it("does not retry non-retryable 400 errors", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response("bad request", {
        status: 400,
        statusText: "Bad Request",
      });
    }) as typeof fetch;

    await assert.rejects(
      () =>
        postJsonWithRetry("https://example.test/api", {}, {
          retries: 2,
          baseDelayMs: 1,
        }),
      (err: unknown) =>
        err instanceof HttpError &&
        err.status === 400 &&
        err.message.includes("bad request")
    );
    assert.equal(calls, 1);
  });

  it("retries TypeError network failures and throws after exhausting retries", async () => {
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      throw new TypeError("fetch failed");
    }) as typeof fetch;

    await assert.rejects(
      () =>
        postJsonWithRetry("https://example.test/api", {}, {
          retries: 1,
          baseDelayMs: 1,
        }),
      TypeError
    );
    assert.equal(calls, 2);
  });
});
