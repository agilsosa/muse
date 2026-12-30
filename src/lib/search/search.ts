import type { Channel, SearchPage, Video } from "../../../worker/youtube/types";
import type { SearchFilters } from "../../../worker/youtube/types";

export type { Channel, SearchFilters, SearchPage, Video };

export async function fetchSearch(
  query: string,
  offset: number,
  filters: SearchFilters,
  signal: AbortSignal,
): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, offset: String(offset) });
  if (filters.type !== "all") params.set("type", filters.type);
  if (filters.date !== "any") params.set("date", filters.date);
  if (filters.duration !== "any") params.set("duration", filters.duration);
  if (filters.sort !== "relevance") params.set("sort", filters.sort);
  if (filters.features.length > 0) params.set("features", [...filters.features].sort().join(","));
  const response = await fetch(`/api/search?${params}`, { signal });
  const body = (await response.json()) as Partial<SearchPage> & { error?: string };

  if (!response.ok || !body.videos) {
    throw new Error(body.error ?? "Search failed. Try again.");
  }

  return { videos: body.videos, channels: body.channels ?? [], nextOffset: body.nextOffset ?? null };
}

export function uniqueVideos(videos: Video[]): Video[] {
  const seen = new Set<string>();
  const unique: Video[] = [];

  for (const video of videos) {
    if (seen.has(video.id)) continue;
    seen.add(video.id);
    unique.push(video);
  }

  return unique;
}

export async function fetchSuggestions(query: string, signal: AbortSignal): Promise<string[]> {
  const response = await fetch(`/api/search/suggest?q=${encodeURIComponent(query)}`, { signal });
  const body = (await response.json().catch(() => ({}))) as { suggestions?: string[] };
  return Array.isArray(body.suggestions) ? body.suggestions : [];
}
