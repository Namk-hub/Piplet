// Purpose: Provider-agnostic LLM text generation client supporting Gemini and Ollama.

import { postJsonWithRetry } from "./http";

export type LlmProvider = "ollama" | "gemini";

export interface GenerateOptions {
  timeoutMs?: number;
  retries?: number;
}

const DEFAULT_OLLAMA_URL = "http://localhost:11434";
const OLLAMA_MODEL = "gemma4:e2b";
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_RETRIES = 2;

interface OllamaGenerateResponse {
  response?: string;
  error?: string;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
}

export function getLlmProvider(): LlmProvider {
  const raw = (process.env.LLM_PROVIDER ?? "gemini").trim().toLowerCase();
  if (raw === "ollama" || raw === "gemini") {
    return raw;
  }
  throw new Error(
    `Unsupported LLM_PROVIDER "${process.env.LLM_PROVIDER}". Expected "ollama" or "gemini".`
  );
}

export function getLlmModel(): string {
  const provider = getLlmProvider();
  if (provider === "ollama") {
    return OLLAMA_MODEL;
  }
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

async function generateWithOllama(
  prompt: string,
  timeoutMs: number,
  retries: number
): Promise<string> {
  const baseUrl = (
    process.env.OLLAMA_URL?.trim() || DEFAULT_OLLAMA_URL
  ).replace(/\/+$/, "");

  const data = await postJsonWithRetry<OllamaGenerateResponse>(
    `${baseUrl}/api/generate`,
    {
      model: OLLAMA_MODEL,
      prompt,
      stream: false,
    },
    { timeoutMs, retries }
  );

  if (data.error) {
    throw new Error(`Ollama error: ${data.error}`);
  }

  const text = data.response?.trim();
  if (!text) {
    throw new Error("Ollama returned an empty response");
  }

  return text;
}

async function generateWithGemini(
  prompt: string,
  timeoutMs: number,
  retries: number
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(model)}:generateContent`;

  const data = await postJsonWithRetry<GeminiGenerateResponse>(
    url,
    {
      contents: [{ parts: [{ text: prompt }] }],
    },
    {
      headers: { "x-goog-api-key": apiKey },
      timeoutMs,
      retries,
    }
  );

  const candidate = data.candidates?.[0];
  const text = candidate?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("")
    .trim();

  if (!text) {
    const reason = candidate?.finishReason ?? "unknown";
    throw new Error(`Gemini returned an empty response (finishReason: ${reason})`);
  }

  return text;
}

/**
 * Generates text from a prompt using the configured LLM_PROVIDER
 * ("ollama" with gemma4:e2b or "gemini"), with retries and timeout.
 */
export async function generate(
  prompt: string,
  options: GenerateOptions = {}
): Promise<string> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const provider = getLlmProvider();

  if (provider === "ollama") {
    return generateWithOllama(prompt, timeoutMs, retries);
  }
  return generateWithGemini(prompt, timeoutMs, retries);
}
