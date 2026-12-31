import { readYoutubeCache, writeYoutubeCache } from "./cache";
import { withClient } from "./client";
import { searchPage, type SearchOptions } from "./search";
import type { RelatedVideosPage, SearchFilters, Video, VideoDetail } from "./types";
import {
  isPlayableTitle,
  isUsableThumbnail,
  isYouTubeVideoId,
  pickAvatarUrl,
  pickBestThumbnail,
} from "./url";

type CacheEntry = { at: number; data: VideoDetail };

type WatchNextSessionInfo = {
  watch_next_feed?: unknown[] | null;
  wn_has_continuation?: boolean;
  getWatchNextContinuation?: () => Promise<WatchNextSessionInfo>;
};

type RelatedSession = {
  at: number;
  info: WatchNextSessionInfo | null;
  pool: Video[];
  seen: Set<string>;
  fallbackOffset: number;
  fallbackExhausted: boolean;
};

const cache = new Map<string, CacheEntry>();
const relatedSessions = new Map<string, RelatedSession>();
const TTL_MS = 5 * 60_000;
const D1_VIDEO_TTL_MS = 20 * 60_000;
const MAX_CACHE_ENTRIES = 80;
const MAX_RELATED_SESSIONS = 40;
const RELATED_PAGE_SIZE = 16;
const RELATED_MAX_PAGE = 10;

const fallbackSearchFilters: SearchFilters = {
  type: "video",
  date: "any",
  duration: "any",
  sort: "relevance",
  features: [],
};

export type VideoDetailOptions = {
  db?: D1Database;
  apiKey?: string;
  colo?: string;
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

  const allRelated: Video[] = [];
  const seen = new Set<string>([videoId]);
  const feed = Array.isArray(info.watch_next_feed) ? info.watch_next_feed : [];
  for (const item of feed) {
    const parsed = parseRelatedItem(item);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    allRelated.push(parsed);
  }

  const related = allRelated.slice(0, RELATED_PAGE_SIZE);

  if (relatedSessions.size >= MAX_RELATED_SESSIONS && !relatedSessions.has(videoId)) {
    const oldest = relatedSessions.keys().next().value;
    if (oldest) relatedSessions.delete(oldest);
  }
  relatedSessions.set(videoId, {
    at: Date.now(),
    info: info as unknown as WatchNextSessionInfo,
    pool: allRelated,
    seen,
    fallbackOffset: 0,
    fallbackExhausted: false,
  });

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

export async function getRelatedVideosPage(
  videoId: string,
  page: number,
  options?: VideoDetailOptions,
): Promise<RelatedVideosPage> {
  const safePage = Math.max(0, Math.min(RELATED_MAX_PAGE, Math.floor(page)));

  if (safePage === 0) {
    const detail = await getVideoDetail(videoId, options);
    return {
      videos: detail.related,
      nextPage: detail.related.length > 0 ? 1 : null,
    };
  }

  const detail = await getVideoDetail(videoId, options);
  let session = relatedSessions.get(videoId);
  if (!session || Date.now() - session.at >= TTL_MS) {
    const seen = new Set<string>([videoId, ...detail.related.map((v) => v.id)]);
    session = {
      at: Date.now(),
      info: null,
      pool: [...detail.related],
      seen,
      fallbackOffset: 0,
      fallbackExhausted: false,
    };
    if (relatedSessions.size >= MAX_RELATED_SESSIONS && !relatedSessions.has(videoId)) {
      const oldest = relatedSessions.keys().next().value;
      if (oldest) relatedSessions.delete(oldest);
    }
    relatedSessions.set(videoId, session);
  }

  const start = safePage * RELATED_PAGE_SIZE;
  const targetCount = start + RELATED_PAGE_SIZE;

  // 1. Pull watch_next continuations from youtubei.js when available
  let continuationRounds = 0;
  while (
    session.pool.length < targetCount &&
    session.info?.wn_has_continuation &&
    typeof session.info.getWatchNextContinuation === "function" &&
    continuationRounds < 2
  ) {
    continuationRounds += 1;
    try {
      const nextInfo = await session.info.getWatchNextContinuation();
      session.info = nextInfo;
      const nextFeed = Array.isArray(nextInfo.watch_next_feed) ? nextInfo.watch_next_feed : [];
      let added = 0;
      for (const item of nextFeed) {
        const parsed = parseRelatedItem(item);
        if (!parsed || session.seen.has(parsed.id)) continue;
        session.seen.add(parsed.id);
        session.pool.push(parsed);
        added += 1;
      }
      if (added === 0) break;
    } catch {
      session.info = null;
      break;
    }
  }

  // 2. Fallback to related search when watch_next continuation is unavailable or exhausted
  if (session.pool.length < targetCount && !session.fallbackExhausted) {
    const query = [detail.video.title, detail.video.channel]
      .filter(Boolean)
      .join(" ")
      .slice(0, 90)
      .trim();

    if (query) {
      const searchOpts: SearchOptions = {
        db: options?.db,
        apiKey: options?.apiKey,
        colo: options?.colo,
        waitUntil: options?.waitUntil,
      };
      try {
        const result = await searchPage(query, session.fallbackOffset, fallbackSearchFilters, searchOpts);
        let added = 0;
        for (const item of result.videos) {
          if (session.seen.has(item.id)) continue;
          session.seen.add(item.id);
          session.pool.push(item);
          added += 1;
        }
        if (result.nextOffset === null || added === 0) {
          session.fallbackExhausted = true;
        } else {
          session.fallbackOffset = result.nextOffset;
        }
      } catch (err) {
        // If we have no videos at all for this page, surface the error so the UI shows Retry.
        if (session.pool.length <= start) {
          throw err;
        }
      }
    } else {
      session.fallbackExhausted = true;
    }
  }

  session.at = Date.now();
  const videos = session.pool.slice(start, targetCount);
  const canLoadMore =
    safePage < RELATED_MAX_PAGE &&
    videos.length > 0 &&
    (session.pool.length > targetCount ||
      Boolean(session.info?.wn_has_continuation) ||
      !session.fallbackExhausted);

  return {
    videos,
    nextPage: canLoadMore ? safePage + 1 : null,
  };
}
