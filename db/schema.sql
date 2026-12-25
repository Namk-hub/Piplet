
-- Purpose: Core PostgreSQL + pgvector schema (sources, articles, sightings, summaries, topics, article_topics).

-- Enable pgvector extension for vector embeddings
CREATE EXTENSION IF NOT EXISTS vector;


-- 1. SOURCES TABLE
CREATE TABLE IF NOT EXISTS sources (
    id BIGSERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    type TEXT,
    base_url TEXT
);


-- 2. ARTICLES TABLE
CREATE TABLE IF NOT EXISTS articles (
    id BIGSERIAL PRIMARY KEY,
    canonical_url TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    content TEXT,
    primary_source_id BIGINT REFERENCES sources(id),
    published_at TIMESTAMPTZ,
    first_seen_at TIMESTAMPTZ DEFAULT NOW(),
    embedding VECTOR(768)
);


-- 3. SIGHTINGS TABLE
CREATE TABLE IF NOT EXISTS sightings (
    id BIGSERIAL PRIMARY KEY,
    article_id BIGINT REFERENCES articles(id),
    source_id BIGINT REFERENCES sources(id),
    source_url TEXT NOT NULL,
    points INTEGER DEFAULT 0,
    num_comments INTEGER DEFAULT 0,
    first_seen_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(article_id, source_id, source_url)
);


-- 4. SUMMARIES TABLE
CREATE TABLE IF NOT EXISTS summaries (
    article_id BIGINT PRIMARY KEY REFERENCES articles(id),
    text TEXT,
    why_it_matters TEXT,
    model TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);


-- 5. TOPICS TABLE
CREATE TABLE IF NOT EXISTS topics (
    id BIGSERIAL PRIMARY KEY,
    name TEXT UNIQUE NOT NULL
);


-- 6. ARTICLE_TOPICS TABLE
CREATE TABLE IF NOT EXISTS article_topics (
    article_id BIGINT REFERENCES articles(id),
    topic_id BIGINT REFERENCES topics(id),

    PRIMARY KEY(article_id, topic_id)
);


-- 7. INDEXES

-- Quickly retrieve recently discovered articles
CREATE INDEX IF NOT EXISTS idx_articles_first_seen
ON articles(first_seen_at DESC);


-- Quickly find sightings belonging to an article
CREATE INDEX IF NOT EXISTS idx_sightings_article_id
ON sightings(article_id);


-- Vector similarity search using cosine distance
CREATE INDEX IF NOT EXISTS idx_articles_embedding
ON articles
USING hnsw (embedding vector_cosine_ops);
