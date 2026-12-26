
// Purpose: Idempotently seeds the initial news sources and fixed topic taxonomy.

import "dotenv/config";
import { query, pool } from "../lib/db";

async function seed() {
  try {
    // Initial news sources
    const sources = [
      ["hackernews", "community"],
      ["hugging-face-blog", "blog"],
      ["openai-news", "blog"],
      ["import-ai", "newsletter"],
      ["simon-willison", "blog"],
      ["google-deepmind", "blog"],
      ["arxiv-ai", "research"],
      ["techcrunch-ai", "news"],
    ];

    // Insert sources
    for (const [name, type] of sources) {
      await query(
        `INSERT INTO sources (name, type)
         VALUES ($1, $2)
         ON CONFLICT (name) DO NOTHING`,
        [name, type]
      );
    }

    // Initial topics
    const topics = [
      "agents",
      "RAG",
      "LLM research",
      "open-source models",
      "AI tools",
      "robotics",
      "AI policy",
      "startups and funding",
      "multimodal",
      "infrastructure and chips",
      "safety",
    ];

    // Insert topics
    for (const name of topics) {
      await query(
        `INSERT INTO topics (name)
         VALUES ($1)
         ON CONFLICT (name) DO NOTHING`,
        [name]
      );
    }

    console.log("Database seeded successfully!");
  } catch (error) {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

seed();
