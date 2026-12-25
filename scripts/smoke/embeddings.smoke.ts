// Purpose: Live smoke test verifying 768-dim L2-normalized Gemini embeddings in lib/embeddings.ts.

import "dotenv/config";
import { embed } from "../../lib/embeddings";

async function main() {
  const startedAt = Date.now();
  const vector = await embed("Autonomous AI agents using tool calls and RAG");
  const elapsedMs = Date.now() - startedAt;

  const norm = Math.sqrt(vector.reduce((acc, v) => acc + v * v, 0));
  console.log(
    `[smoke:embeddings] Received ${vector.length}-d vector (L2 norm=${norm.toFixed(6)}) in ${elapsedMs}ms`
  );

  if (vector.length !== 768) {
    throw new Error(`Expected 768 dimensions, got ${vector.length}`);
  }
  if (Math.abs(norm - 1) > 1e-4) {
    throw new Error(`Expected unit norm (~1.0), got ${norm}`);
  }

  console.log("[smoke:embeddings] PASS");
}

main().catch((err) => {
  console.error("[smoke:embeddings] FAIL:", err);
  process.exitCode = 1;
});
