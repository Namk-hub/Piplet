// Purpose: Live smoke test verifying text generation through the configured LLM_PROVIDER in lib/llm.ts.

import "dotenv/config";
import { generate, getLlmModel, getLlmProvider } from "../../lib/llm";

async function main() {
  const provider = getLlmProvider();
  const model = getLlmModel();
  const startedAt = Date.now();

  const response = await generate(
    'Reply with ONLY a valid JSON object: {"status":"ok","note":"one short sentence"}'
  );
  const elapsedMs = Date.now() - startedAt;

  console.log(
    `[smoke:llm] Provider=${provider} Model=${model} responded in ${elapsedMs}ms`
  );
  console.log(`[smoke:llm] Response: ${response}`);
  console.log("[smoke:llm] PASS");
}

main().catch((err) => {
  console.error("[smoke:llm] FAIL:", err);
  process.exitCode = 1;
});
