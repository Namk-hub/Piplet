// Purpose: Shared RawItem interface returned by all source collectors.

export interface RawItem {
  title: string;
  url: string;
  sourceName: string;
  sourceUrl: string;
  publishedAt: Date | null;
  points?: number;
  numComments?: number;
  snippet?: string;
}
