// Purpose: GET /api/sources — returns all sources with distinct article counts from sightings.

import { NextResponse, connection } from "next/server";
import { query } from "@/lib/db";

interface SourceRow {
  id: string | number;
  name: string;
  type: string | null;
  base_url: string | null;
  article_count: number;
}

export async function GET() {
  await connection();

  try {
    const result = await query<SourceRow>(
      `SELECT
         s.id,
         s.name,
         s.type,
         s.base_url,
         COUNT(DISTINCT sg.article_id)::int AS article_count
       FROM sources s
       LEFT JOIN sightings sg ON sg.source_id = s.id
       GROUP BY s.id, s.name, s.type, s.base_url
       ORDER BY article_count DESC, s.name ASC`
    );

    const sources = result.rows.map((row) => ({
      id: Number(row.id),
      name: row.name,
      type: row.type,
      baseUrl: row.base_url,
      articleCount: Number(row.article_count ?? 0),
    }));

    return NextResponse.json({ sources });
  } catch (error) {
    console.error("[api/sources] Failed to load sources:", error);
    return NextResponse.json(
      { error: "Failed to load sources" },
      { status: 500 }
    );
  }
}
