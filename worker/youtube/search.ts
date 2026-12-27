import type { Types, YT } from "youtubei.js";
import { resetClient, withClient } from "./client";
import type { Channel, SearchFilters, SearchPage, Video } from "./types";
import {
  isPlayableTitle,
  isUsableThumbnail,
  isYouTubeVideoId,
  pickAvatarUrl,
  pickBestThumbnail,
} from "./url";

type SearchFeed = YT.Search;

type RawVideo = {
  video_id?: string;
  title?: { toString(): string };
  author?: { id?: string; name?: string };
  thumbnails?: { url?: string; width?: number }[];
  best_thumbnail?: { url?: string; width?: number };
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
  const video = item as RawVideo & { type?: string };
  if (!isYouTubeVideoId(video.video_id)) return null;
  const type = (video.type ?? "").toLowerCase();
  if (type.includes("playlist") || type.includes("mix") || type.includes("radio")) return null;

  const title = video.title?.toString()?.trim() ?? null;
  if (!isPlayableTitle(title)) return null;

  const thumbnail = pickBestThumbnail(
    video.video_id,
    video.thumbnails,
    video.best_thumbnail ? [video.best_thumbnail] : null,
  );
  if (!isUsableThumbnail(thumbnail)) return null;

  return {
    id: video.video_id,
    title,
    channel: video.author?.name ?? "",
    channelId: video.author?.id ?? null,
    thumbnail,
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
    thumbnail: pickAvatarUrl(channel.author?.thumbnails),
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
type Entry = {
  at: number;
  feed: SearchFeed;
  pool: Video[];
  ids: Set<string>;
  channels: Channel[];
};
const cache = new Map<string, Entry>();
const ttl = 5 * 60_000;

const durations = {
  short: "under_three_mins",
  medium: "three_to_twenty_mins",
  long: "over_twenty_mins",
} as const;

export function toYouTubeFilters(filters: SearchFilters): Types.SearchFilters {
  // YouTube rejects duration and feature filters on channel searches, returning nothing.
  const channelOnly = filters.type === "channel";
  return {
    type: filters.type,
    prioritize: filters.sort,
    ...(filters.date === "any" ? {} : { upload_date: filters.date }),
    ...(filters.duration === "any" || channelOnly ? {} : { duration: durations[filters.duration] }),
    ...(filters.features.length === 0 || channelOnly
      ? {}
      : {
          features: filters.features.map((feature) => (feature === "cc" ? "creative_commons" : feature)),
        }),
  };
}

function filterKey(filters: SearchFilters): string {
  const features = [...new Set(filters.features)].sort().join(",");
  return [filters.type, filters.date, filters.duration, filters.sort, features].join("|");
}

function buildEntry(feed: SearchFeed): Entry {
  const pool: Video[] = [];
  const ids = new Set<string>();
  for (const video of feed.videos.map(toVideo)) {
    if (!video || ids.has(video.id)) continue;
    ids.add(video.id);
    pool.push(video);
  }
  return {
    at: Date.now(),
    feed,
    pool,
    ids,
    channels: feed.channels.map(toChannel).filter((channel): channel is Channel => channel !== null),
  };
}

export async function searchPage(query: string, offset: number, filters: SearchFilters): Promise<SearchPage> {
  const key = `${query.trim().toLowerCase()}\n${filterKey(filters)}`;
  let entry = cache.get(key);
  if (!entry || Date.now() - entry.at > ttl) {
    const ytFilters = toYouTubeFilters(filters);
    let feed = await withClient((yt) => yt.search(query, ytFilters));
    entry = buildEntry(feed);

    // Retry once with a fresh visitor ID if YouTube returned an empty shelf.
    if (entry.pool.length === 0 && entry.channels.length === 0) {
      resetClient();
      feed = await withClient((yt) => yt.search(query, ytFilters));
      entry = buildEntry(feed);
    }

    if (entry.pool.length > 0 || entry.channels.length > 0) {
      if (cache.size >= 50) cache.delete(cache.keys().next().value!);
      cache.set(key, entry);
    }
  }

  let rounds = 0;
  while (entry.pool.length < offset + pageSize && entry.feed.has_continuation && rounds < 10) {
    try {
      entry.feed = await entry.feed.getContinuation();
    } catch {
      cache.delete(key);
      break;
    }
    rounds += 1;
    for (const video of entry.feed.videos.map(toVideo)) {
      if (!video || entry.ids.has(video.id)) continue;
      entry.ids.add(video.id);
      entry.pool.push(video);
    }
  }

  const videos = entry.pool.slice(offset, offset + pageSize);
  // The route refuses offsets above 500, so never advertise one.
  const nextOffset =
    videos.length === 0 || offset + pageSize > 500
      ? null
      : offset + pageSize < entry.pool.length || entry.feed.has_continuation
        ? offset + pageSize
        : null;

  return {
    videos,
    channels: offset === 0 && filters.type !== "video" ? entry.channels : [],
    nextOffset,
  };
}

const suggestCache = new Map<string, { at: number; items: string[] }>();

export async function suggestQueries(query: string): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = suggestCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.items;

  try {
    const raw = await withClient((yt) => yt.getSearchSuggestions(query));
    const items = [...new Set(raw.map(toSuggestion).filter((item): item is string => Boolean(item)))].slice(0, 8);
    if (suggestCache.size >= 100) suggestCache.delete(suggestCache.keys().next().value!);
    suggestCache.set(key, { at: Date.now(), items });
    return items;
  } catch {
    return [];
  }
}
