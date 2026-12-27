import { readYoutubeCache, writeYoutubeCache } from "./cache";
import { withClient } from "./client";
import type { Video, VideoDetail } from "./types";
import {
  isPlayableTitle,
  isUsableThumbnail,
  isYouTubeVideoId,
  pickAvatarUrl,
  pickBestThumbnail,
} from "./url";

type CacheEntry = { at: number; data: VideoDetail };

const cache = new Map<string, CacheEntry>();
const TTL_MS = 5 * 60_000;
const D1_VIDEO_TTL_MS = 20 * 60_000;
const MAX_CACHE_ENTRIES = 80;

export type VideoDetailOptions = {
  db?: D1Database;
  waitUntil?: (promise: Promise<unknown>) => void;
};

function formatDuration(seconds: number | undefined): string | null {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return null;
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function formatViews(count: number | undefined): string | null {
  if (count === undefined || !Number.isFinite(count) || count < 0) return null;
  return `${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(count)} views`;
}

function textOf(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "object" && "toString" in value) {
    const str = String(value).trim();
    return str && str !== "[object Object]" ? str : null;
  }
  return null;
}

type RawRelated = {
  type?: string;
  content_type?: string;
  id?: string;
  video_id?: string;
  content_id?: string;
  title?: unknown;
  author?: { id?: string; name?: string };
  thumbnails?: { url?: string }[];
  best_thumbnail?: { url?: string };
  duration?: { text?: string; seconds?: number };
  metadata?: {
    title?: unknown;
    metadata?: {
      metadata_rows?: { metadata_parts?: { text?: unknown }[] }[];
    };
  };
  content_image?: {
    image?: { url?: string }[];
    overlays?: { badges?: { text?: string }[] }[];
  };
};

function isPlaylistOrMixItem(raw: RawRelated): boolean {
  const type = (raw.type ?? "").toLowerCase();
  if (type.includes("playlist") || type.includes("mix") || type.includes("radio")) return true;
  const contentType = (raw.content_type ?? "").toUpperCase();
  if (contentType && contentType !== "VIDEO") return true;
  return false;
}

function parseRelatedItem(item: unknown): Video | null {
  if (!item || typeof item !== "object") return null;
  const raw = item as RawRelated;
  if (isPlaylistOrMixItem(raw)) return null;

  // CompactVideo shape
  const directId = raw.id ?? raw.video_id;
  if (isYouTubeVideoId(directId)) {
    const title = textOf(raw.title);
    if (!isPlayableTitle(title)) return null;
    const thumbnail = pickBestThumbnail(
      directId,
      raw.thumbnails,
      raw.best_thumbnail ? [raw.best_thumbnail] : null,
    );
    if (!isUsableThumbnail(thumbnail)) return null;
    return {
      id: directId,
      title,
      channel: raw.author?.name ?? "",
      channelId: raw.author?.id ?? null,
      thumbnail,
      duration: raw.duration?.text ?? formatDuration(raw.duration?.seconds),
    };
  }

  // LockupView shape (newer InnerTube watch_next_feed items)
  if (isYouTubeVideoId(raw.content_id) && raw.metadata) {
    const title = textOf(raw.metadata.title);
    if (!isPlayableTitle(title)) return null;
    const thumbnail = pickBestThumbnail(raw.content_id, raw.content_image?.image);
    if (!isUsableThumbnail(thumbnail)) return null;
    const channel =
      textOf(raw.metadata.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text) ?? "";
    const duration =
      raw.content_image?.overlays?.flatMap((o) => o.badges ?? []).find((b) => b.text)?.text ?? null;
    return {
      id: raw.content_id,
      title,
      channel,
      channelId: null,
      thumbnail,
      duration,
    };
  }

  return null;
}

export async function getVideoDetail(
  videoId: string,
  options?: VideoDetailOptions,
): Promise<VideoDetail> {
  const cached = cache.get(videoId);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return cached.data;
  }

  const d1Key = `video:v1:${videoId}`;
  let staleFallback: VideoDetail | null = null;
  if (options?.db) {
    const d1Cached = await readYoutubeCache<VideoDetail>(options.db, d1Key);
    if (d1Cached.fresh) {
      cache.set(videoId, { at: Date.now(), data: d1Cached.fresh });
      return d1Cached.fresh;
    }
    staleFallback = d1Cached.stale;
  }

  let info;
  try {
    info = await withClient((yt) => yt.getInfo(videoId));
  } catch (err) {
    if (staleFallback) return staleFallback;
    throw err;
  }

  const basic = info.basic_info;
  const primary = info.primary_info;
  const secondary = info.secondary_info;

  const title = basic.title?.trim() || textOf(primary?.title) || "Untitled";
  const channel =
    secondary?.owner?.author?.name?.trim() || basic.author?.trim() || basic.channel?.name?.trim() || "";
  const channelId =
    secondary?.owner?.author?.id ?? basic.channel_id ?? basic.channel?.id ?? null;
  const thumbnail =
    pickBestThumbnail(videoId, basic.thumbnail) ??
    `https://i.ytimg.com/vi/${videoId}/hq720.jpg`;
  const channelThumbnail = pickAvatarUrl(
    secondary?.owner?.author?.thumbnails,
    (basic.channel as { thumbnail?: { url?: string; width?: number }[] } | undefined)?.thumbnail,
  );
  const duration = formatDuration(basic.duration);

  const description =
    textOf(secondary?.description) ?? (basic.short_description?.trim() || null);
  const viewCount =
    textOf(primary?.view_count?.short_view_count) ??
    textOf(primary?.view_count?.view_count) ??
    formatViews(basic.view_count);
  const publishedText =
    textOf(primary?.relative_date) ?? textOf(primary?.published) ?? null;

  const related: Video[] = [];
  const seen = new Set<string>([videoId]);
  const feed = Array.isArray(info.watch_next_feed) ? info.watch_next_feed : [];
  for (const item of feed) {
    const parsed = parseRelatedItem(item);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    related.push(parsed);
    if (related.length >= 16) break;
  }

  const data: VideoDetail = {
    video: {
      id: videoId,
      title,
      channel,
      channelId,
      thumbnail,
      duration,
    },
    description,
    viewCount,
    publishedText,
    channelThumbnail,
    related,
  };

  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(videoId, { at: Date.now(), data });

  if (options?.db) {
    const writePromise = writeYoutubeCache(options.db, d1Key, data, D1_VIDEO_TTL_MS);
    if (options.waitUntil) {
      options.waitUntil(writePromise);
    } else {
      void writePromise;
    }
  }

  return data;
}
