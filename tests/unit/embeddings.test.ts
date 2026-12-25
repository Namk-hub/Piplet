// Purpose: Unit tests for L2 vector normalization in lib/embeddings.ts.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeVector } from "../../lib/embeddings";

describe("normalizeVector", () => {
  it("normalizes a non-zero vector to unit L2 length without mutating input", () => {
    const input = [3, 4];
    const normalized = normalizeVector(input);

    assert.deepEqual(input, [3, 4]);
    assert.ok(Math.abs(normalized[0] - 0.6) < 1e-12);
    assert.ok(Math.abs(normalized[1] - 0.8) < 1e-12);

    const norm = Math.sqrt(normalized.reduce((acc, v) => acc + v * v, 0));
    assert.ok(Math.abs(norm - 1) < 1e-12);
  });

  it("returns a copy of the zero vector safely (no NaN)", () => {
    const input = [0, 0, 0];
    const normalized = normalizeVector(input);

    assert.deepEqual(normalized, [0, 0, 0]);
    assert.notEqual(normalized, input);
  });
});
