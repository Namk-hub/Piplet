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
