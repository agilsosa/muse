import type { YT } from "youtubei.js";
import { getClient } from "./client";
import type { Channel, SearchPage, Video } from "./types";

type SearchFeed = YT.Search;

type RawVideo = {
  video_id?: string;
  title?: { toString(): string };
  author?: { id?: string; name?: string };
  best_thumbnail?: { url?: string };
  duration?: { text?: string };
};

type RawChannel = {
  id?: string;
  author?: {
    id?: string;
    name?: string;
    thumbnails?: { url?: string }[];
  };
  subscribers?: { toString(): string };
  subscriber_count?: { toString(): string };
};

export function toVideo(item: unknown): Video | null {
  const video = item as RawVideo;
  if (!video.video_id) return null;

  return {
    id: video.video_id,
    title: video.title?.toString() ?? "Untitled",
    channel: video.author?.name ?? "",
    channelId: video.author?.id ?? null,
    thumbnail: video.best_thumbnail?.url ?? null,
    duration: video.duration?.text ?? null,
  };
}

function toChannel(item: unknown): Channel | null {
  const channel = item as RawChannel;
  const id = channel.author?.id ?? channel.id;
  if (!id) return null;

  return {
    id,
    name: channel.author?.name ?? "",
    subscribers: (channel.subscribers ?? channel.subscriber_count)?.toString() ?? null,
    thumbnail: channel.author?.thumbnails?.[0]?.url ?? null,
  };
}

function toSuggestion(item: unknown): string | null {
  if (typeof item === "string") return item.trim() || null;

  if (item && typeof item === "object" && "text" in item) {
    const text = (item as { text?: unknown }).text;
    return typeof text === "string" ? text.trim() || null : null;
  }

  return null;
}

const pageSize = 20;
type Entry = { at: number; feed: SearchFeed; pool: Video[]; ids: Set<string>; channels: Channel[] };
const cache = new Map<string, Entry>();
const ttl = 5 * 60_000;

export async function searchPage(query: string, offset: number): Promise<SearchPage> {
  const key = query.trim().toLowerCase();
  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > ttl) {
    const feed = await (await getClient()).search(query);
    const pool: Video[] = [];
    const ids = new Set<string>();
    for (const video of feed.videos.map(toVideo)) {
      if (!video || ids.has(video.id)) continue;
      ids.add(video.id);
      pool.push(video);
    }
    entry = {
      at: Date.now(),
      feed,
      pool,
      ids,
      channels: feed.channels.map(toChannel).filter((channel): channel is Channel => channel !== null),
    };
    if (cache.size >= 50) cache.delete(cache.keys().next().value!);
    cache.set(key, entry);
  }

  while (entry.pool.length < offset + pageSize && entry.feed.has_continuation) {
    entry.feed = await entry.feed.getContinuation();
    for (const video of entry.feed.videos.map(toVideo)) {
      if (!video || entry.ids.has(video.id)) continue;
      entry.ids.add(video.id);
      entry.pool.push(video);
    }
  }

  const videos = entry.pool.slice(offset, offset + pageSize);
  const nextOffset =
    videos.length === 0
      ? null
      : offset + pageSize < entry.pool.length || entry.feed.has_continuation
        ? offset + pageSize
        : null;

  return { videos, channels: offset === 0 ? entry.channels : [], nextOffset };
}

const suggestCache = new Map<string, { at: number; items: string[] }>();

export async function suggestQueries(query: string): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = suggestCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.items;

  try {
    const raw = await (await getClient()).getSearchSuggestions(query);
    const items = [...new Set(raw.map(toSuggestion).filter((item): item is string => Boolean(item)))].slice(0, 8);
    if (suggestCache.size >= 100) suggestCache.delete(suggestCache.keys().next().value!);
    suggestCache.set(key, { at: Date.now(), items });
    return items;
  } catch {
    return [];
  }
}
