// Purpose: Extracts full article text, generates validated LLM summary/topics JSON, embeds it, and saves atomically.

import { Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import { pool, query } from "./db";
import { embed } from "./embeddings";
import { generate, getLlmModel } from "./llm";

const SHORT_SNIPPET_WORD_THRESHOLD = 200;
const MAX_CONTENT_WORDS = 2_000;
const PAGE_FETCH_TIMEOUT_MS = 10_000;
const USER_AGENT = "piplet-news-aggregator/0.1 (+https://github.com/piplet)";

export interface ArticleToEnrich {
  id: number;
  canonicalUrl: string;
  title: string;
  content: string | null;
}

export interface EnrichmentPayload {
  summary: string;
  why_it_matters: string;
  topics: string[];
}

export interface EnrichmentResult extends EnrichmentPayload {
  articleId: number;
  model: string;
  embeddingDimensions: number;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function truncateToWords(text: string, maxWords: number): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const words = trimmed.split(/\s+/);
  if (words.length <= maxWords) {
    return words.join(" ");
  }
  return words.slice(0, maxWords).join(" ");
}

/**
 * Loads the fixed topics table into a map of canonical topic name -> topic id.
 */
export async function loadTopicMap(): Promise<Map<string, number>> {
  const result = await query("SELECT id, name FROM topics ORDER BY id ASC");
  const map = new Map<string, number>();
  for (const row of result.rows) {
    map.set(String(row.name), Number(row.id));
  }
  return map;
}

async function fetchAndExtractPageText(url: string): Promise<string | null> {
  const res = await fetch(url, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept:
        "text/html,application/xhtml+xml,application/xml;q=0.9,text/plain;q=0.8,*/*;q=0.5",
    },
    signal: AbortSignal.timeout(PAGE_FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }

  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  if (
    contentType &&
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml+xml") &&
    !contentType.includes("text/plain")
  ) {
    return null;
  }

  const rawBody = await res.text();
  if (!rawBody.trim()) return null;

  if (contentType.includes("text/plain")) {
    return rawBody.replace(/\s+/g, " ").trim() || null;
  }

  const virtualConsole = new VirtualConsole();
  const dom = new JSDOM(rawBody, { url, virtualConsole });
  try {
    const reader = new Readability(dom.window.document);
    const parsed = reader.parse();
    let extracted = parsed?.textContent?.replace(/\s+/g, " ").trim();
    if (!extracted && dom.window.document.body) {
      for (const el of dom.window.document.querySelectorAll(
        "script, style, noscript"
      )) {
        el.remove();
      }
      extracted = dom.window.document.body.textContent
        ?.replace(/\s+/g, " ")
        .trim();
    }
    return extracted || null;
  } finally {
    dom.window.close();
  }
}

/**
 * Returns article text capped at ~2000 words, fetching and extracting the
 * full web page via Readability + JSDOM when the stored snippet is short.
 */
export async function getArticleText(article: ArticleToEnrich): Promise<string> {
  const snippet = article.content?.replace(/\s+/g, " ").trim() ?? "";
  let candidate = snippet;

  if (countWords(snippet) < SHORT_SNIPPET_WORD_THRESHOLD) {
    try {
      const extracted = await fetchAndExtractPageText(article.canonicalUrl);
      if (extracted && countWords(extracted) > countWords(snippet)) {
        candidate = extracted;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `[enrich] Failed to fetch full text for article ${article.id} (${article.canonicalUrl}): ${message}`
      );
    }
  }

  const capped = truncateToWords(candidate, MAX_CONTENT_WORDS);
  if (!capped) {
    throw new Error(
      `No article text available for article ${article.id} (${article.canonicalUrl})`
    );
  }
  return capped;
}

function stripJsonCodeFence(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : trimmed;
}

/**
 * Parses and strictly validates the LLM JSON response against the required
 * schema and the fixed list of allowed topics.
 */
export function parseAndValidateEnrichment(
  rawResponse: string,
  allowedTopics: string[]
): EnrichmentPayload {
  const cleaned = stripJsonCodeFence(rawResponse);
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON from LLM: ${msg}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("LLM response must be a JSON object");
  }

  const record = parsed as Record<string, unknown>;

  if (typeof record.summary !== "string" || !record.summary.trim()) {
    throw new Error("LLM JSON missing non-empty string field 'summary'");
  }
  if (
    typeof record.why_it_matters !== "string" ||
    !record.why_it_matters.trim()
  ) {
    throw new Error("LLM JSON missing non-empty string field 'why_it_matters'");
  }
  if (!Array.isArray(record.topics)) {
    throw new Error("LLM JSON field 'topics' must be an array");
  }

  const canonicalByLower = new Map<string, string>();
  for (const name of allowedTopics) {
    canonicalByLower.set(name.toLowerCase(), name);
  }

  const selectedTopics: string[] = [];
  const seen = new Set<string>();

  for (const item of record.topics) {
    if (typeof item !== "string" || !item.trim()) {
      throw new Error("Each topic in 'topics' must be a non-empty string");
    }
    const canonical = canonicalByLower.get(item.trim().toLowerCase());
    if (!canonical) {
      throw new Error(
        `Invalid topic "${item}". Must be one of: ${allowedTopics.join(", ")}`
      );
    }
    if (!seen.has(canonical)) {
      seen.add(canonical);
      selectedTopics.push(canonical);
    }
  }

  if (selectedTopics.length < 1 || selectedTopics.length > 3) {
    throw new Error(
      `Expected 1 to 3 valid topics, got ${selectedTopics.length}`
    );
  }

  return {
    summary: record.summary.trim(),
    why_it_matters: record.why_it_matters.trim(),
    topics: selectedTopics,
  };
}

function buildEnrichmentPrompt(
  title: string,
  url: string,
  text: string,
  allowedTopics: string[]
): string {
  return [
    "Analyze the following AI news article and respond with ONLY a valid JSON object (no markdown fences, no extra text).",
    "",
    "Required JSON schema:",
    "{",
    '  "summary": "2-3 clear, factual sentences summarizing the article.",',
    '  "why_it_matters": "1 concise sentence explaining why this matters for AI builders or researchers.",',
    '  "topics": ["1 to 3 topic strings chosen strictly from the allowed list below"]',
    "}",
    "",
    `Allowed topics (choose 1 to 3 exact strings from this list only): ${JSON.stringify(allowedTopics)}`,
    "",
    `Title: ${title}`,
    `URL: ${url}`,
    "",
    "Article text:",
    text,
  ].join("\n");
}

function buildRepairPrompt(
  originalPrompt: string,
  previousOutput: string,
  validationError: string,
  allowedTopics: string[]
): string {
  return [
    originalPrompt,
    "",
    "Your previous response was invalid.",
    `Validation error: ${validationError}`,
    `Previous response: ${previousOutput.slice(0, 1000)}`,
    "",
    `Return ONLY a valid JSON object with keys "summary", "why_it_matters", and "topics" (1-3 values strictly from ${JSON.stringify(allowedTopics)}).`,
  ].join("\n");
}

async function generateStructuredEnrichment(
  article: ArticleToEnrich,
  text: string,
  allowedTopics: string[]
): Promise<EnrichmentPayload> {
  const prompt = buildEnrichmentPrompt(
    article.title,
    article.canonicalUrl,
    text,
    allowedTopics
  );

  const firstRaw = await generate(prompt);
  try {
    return parseAndValidateEnrichment(firstRaw, allowedTopics);
  } catch (firstErr) {
    const errorMsg =
      firstErr instanceof Error ? firstErr.message : String(firstErr);
    console.warn(
      `[enrich] Invalid LLM JSON for article ${article.id}, retrying once: ${errorMsg}`
    );

    const repairPrompt = buildRepairPrompt(
      prompt,
      firstRaw,
      errorMsg,
      allowedTopics
    );
    const secondRaw = await generate(repairPrompt);
    return parseAndValidateEnrichment(secondRaw, allowedTopics);
  }
}

async function saveEnrichment(
  articleId: number,
  enrichment: EnrichmentPayload,
  topicIds: number[],
  embedding: number[],
  model: string
): Promise<void> {
  const vectorLiteral = `[${embedding.join(",")}]`;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `INSERT INTO summaries (article_id, text, why_it_matters, model)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (article_id) DO UPDATE SET
         text = EXCLUDED.text,
         why_it_matters = EXCLUDED.why_it_matters,
         model = EXCLUDED.model,
         created_at = NOW()`,
      [articleId, enrichment.summary, enrichment.why_it_matters, model]
    );

    await client.query(`DELETE FROM article_topics WHERE article_id = $1`, [
      articleId,
    ]);

    await client.query(
      `INSERT INTO article_topics (article_id, topic_id)
       SELECT $1, unnest($2::bigint[])
       ON CONFLICT (article_id, topic_id) DO NOTHING`,
      [articleId, topicIds]
    );

    await client.query(
      `UPDATE articles SET embedding = $2::vector WHERE id = $1`,
      [articleId, vectorLiteral]
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Enriches a single article by extracting text, generating structured
 * summary/why_it_matters/topics JSON, embedding title + summary, and
 * persisting summaries, article_topics, and articles.embedding atomically.
 */
export async function enrichArticle(
  article: ArticleToEnrich,
  providedTopicMap?: Map<string, number>
): Promise<EnrichmentResult> {
  const topicMap = providedTopicMap ?? (await loadTopicMap());
  const allowedTopics = Array.from(topicMap.keys());
  if (allowedTopics.length === 0) {
    throw new Error("Topics table is empty; run db:seed before enriching");
  }

  const text = await getArticleText(article);
  const enrichment = await generateStructuredEnrichment(
    article,
    text,
    allowedTopics
  );

  const topicIds = enrichment.topics.map((name) => {
    const id = topicMap.get(name);
    if (id === undefined) {
      throw new Error(`Resolved topic "${name}" missing from topic map`);
    }
    return id;
  });

  const embeddingInput = `${article.title.trim()}\n\n${enrichment.summary}`;
  const embedding = await embed(embeddingInput);
  const model = getLlmModel();

  await saveEnrichment(article.id, enrichment, topicIds, embedding, model);

  return {
    articleId: article.id,
    ...enrichment,
    model,
    embeddingDimensions: embedding.length,
  };
}
