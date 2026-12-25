// Purpose: Generates validated, L2-normalized 768-dim embeddings via Gemini gemini-embedding-001.

import { postJsonWithRetry } from "./http";

const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const EMBEDDING_MODEL = "gemini-embedding-001";
const OUTPUT_DIMENSIONALITY = 768;
const MAX_BATCH_SIZE = 100;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_RETRIES = 2;

interface GeminiEmbedResponse {
  embedding?: {
    values?: number[];
  };
}

interface GeminiBatchEmbedResponse {
  embeddings?: Array<{
    values?: number[];
  }>;
}

function getGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  return apiKey;
}

/**
 * Normalizes a vector to unit L2 length.
 */
export function normalizeVector(values: number[]): number[] {
  let sumSquares = 0;
  for (const v of values) {
    sumSquares += v * v;
  }
  const norm = Math.sqrt(sumSquares);
  if (!Number.isFinite(norm) || norm === 0) {
    return values.slice();
  }
  return values.map((v) => v / norm);
}

function validateAndNormalize(values: unknown): number[] {
  if (!Array.isArray(values) || values.length !== OUTPUT_DIMENSIONALITY) {
    const actual = Array.isArray(values) ? values.length : typeof values;
    throw new Error(
      `Expected ${OUTPUT_DIMENSIONALITY}-dimensional embedding, got ${actual}`
    );
  }

  for (const v of values) {
    if (typeof v !== "number" || !Number.isFinite(v)) {
      throw new Error("Embedding contains non-numeric or non-finite values");
    }
  }

  return normalizeVector(values);
}

/**
 * Generates a normalized 768-dimensional embedding for a single text string
 * using the Gemini embedding API.
 */
export async function embed(text: string): Promise<number[]> {
  const apiKey = getGeminiApiKey();
  const url = `${GEMINI_API_BASE}/models/${EMBEDDING_MODEL}:embedContent`;

  const data = await postJsonWithRetry<GeminiEmbedResponse>(
    url,
    {
      model: `models/${EMBEDDING_MODEL}`,
      content: { parts: [{ text }] },
      outputDimensionality: OUTPUT_DIMENSIONALITY,
    },
    {
      headers: { "x-goog-api-key": apiKey },
      timeoutMs: DEFAULT_TIMEOUT_MS,
      retries: DEFAULT_RETRIES,
    }
  );

  return validateAndNormalize(data.embedding?.values);
}

/**
 * Generates normalized 768-dimensional embeddings for multiple texts using
 * the Gemini batch embedding API, chunking requests to stay within API limits.
 */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const apiKey = getGeminiApiKey();
  const url = `${GEMINI_API_BASE}/models/${EMBEDDING_MODEL}:batchEmbedContents`;
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
    const chunk = texts.slice(i, i + MAX_BATCH_SIZE);
    const data = await postJsonWithRetry<GeminiBatchEmbedResponse>(
      url,
      {
        requests: chunk.map((text) => ({
          model: `models/${EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          outputDimensionality: OUTPUT_DIMENSIONALITY,
        })),
      },
      {
        headers: { "x-goog-api-key": apiKey },
        timeoutMs: DEFAULT_TIMEOUT_MS,
        retries: DEFAULT_RETRIES,
      }
    );

    const embeddings = data.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== chunk.length) {
      throw new Error(
        `Expected ${chunk.length} embeddings from batchEmbedContents, got ${
          Array.isArray(embeddings) ? embeddings.length : 0
        }`
      );
    }

    for (const item of embeddings) {
      results.push(validateAndNormalize(item?.values));
    }
  }

  return results;
}
