import { readYoutubeCache, writeYoutubeCache } from "./cache";
import { withClient } from "./client";
import type { Channel, SearchFilters, SearchPage, Video } from "./types";
import {
  isPlayableTitle,
  isUsableThumbnail,
  isYouTubeVideoId,
  pickAvatarUrl,
  pickBestThumbnail,
} from "./url";

export type SearchOptions = {
  db?: D1Database;
  apiKey?: string;
  waitUntil?: (promise: Promise<unknown>) => void;
  colo?: string;
};

type InnerTubeClientSpec = {
  name: "WEB" | "MWEB" | "ANDROID";
  url: string;
  headers: Record<string, string>;
  client: Record<string, unknown>;
};

type SessionContext = {
  visitorData?: string;
  apiKey?: string;
  clientVersion?: string;
};

const CLIENTS: InnerTubeClientSpec[] = [
  {
    name: "WEB",
    url: "https://www.youtube.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      Origin: "https://www.youtube.com",
      Referer: "https://www.youtube.com/",
      "X-Youtube-Client-Name": "1",
      "X-Youtube-Client-Version": "2.20261222.00.00",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    },
    client: {
      clientName: "WEB",
      clientVersion: "2.20261222.00.00",
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "MWEB",
    url: "https://m.youtube.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      Origin: "https://m.youtube.com",
      Referer: "https://m.youtube.com/",
      "X-Youtube-Client-Name": "2",
      "X-Youtube-Client-Version": "2.20261222.00.00",
      "User-Agent":
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Mobile Safari/537.36",
    },
    client: {
      clientName: "MWEB",
      clientVersion: "2.20261222.00.00",
      hl: "en",
      gl: "US",
    },
  },
  {
    name: "ANDROID",
    url: "https://youtubei.googleapis.com/youtubei/v1/search?prettyPrint=false&alt=json",
    headers: {
      Accept: "*/*",
      "X-Youtube-Client-Name": "3",
      "X-Youtube-Client-Version": "20.10.38",
      "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
      "X-Goog-Api-Format-Version": "2",
    },
    client: {
      clientName: "ANDROID",
      clientVersion: "20.10.38",
      androidSdkVersion: 34,
      hl: "en",
      gl: "US",
    },
  },
];

const FETCH_TIMEOUT_MS = 4_000;
const SUGGEST_TIMEOUT_MS = 4_000;
const PAGE_SIZE = 20;
const MEMORY_TTL_MS = 5 * 60_000;
const D1_SEARCH_TTL_MS = 15 * 60_000;
const D1_API_FALLBACK_TTL_MS = 30 * 60_000;
const D1_SUGGEST_TTL_MS = 60 * 60_000;

function writeVarint(out: number[], value: number) {
  let v = value >>> 0;
  while (v > 0x7f) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function writeVarintField(out: number[], tag: number, value: number) {
  writeVarint(out, tag);
  writeVarint(out, value);
}

const UPLOAD_DATE_ENUM = { today: 2, week: 3, month: 4, year: 5 } as const;
const SEARCH_TYPE_ENUM = { video: 1, channel: 2 } as const;
const DURATION_ENUM = { short: 4, medium: 5, long: 2 } as const;
const FEATURE_TAGS: Record<string, number> = {
  hd: 32,
  subtitles: 40,
  cc: 48,
  "3d": 56,
  live: 64,
  purchased: 72,
  "4k": 112,
  "360": 120,
  location: 184,
  hdr: 200,
  vr180: 208,
};

function bytesToBase64(bytes: number[]): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Encode InnerTube SearchFilter protobuf `params` without loading youtubei.js. */
function encodeSearchParams(filters: SearchFilters): string | undefined {
  const channelOnly = filters.type === "channel";
  const inner: number[] = [];

  if (filters.date !== "any") {
    writeVarintField(inner, 8, UPLOAD_DATE_ENUM[filters.date]);
  }
  if (filters.type !== "all") {
    writeVarintField(inner, 16, SEARCH_TYPE_ENUM[filters.type]);
  }
  if (filters.duration !== "any" && !channelOnly) {
    writeVarintField(inner, 24, DURATION_ENUM[filters.duration]);
  }
  if (!channelOnly) {
    for (const feature of filters.features) {
      const tag = FEATURE_TAGS[feature];
      if (tag !== undefined) writeVarintField(inner, tag, 1);
    }
  }

  const outer: number[] = [];
  if (filters.sort === "popularity") {
    writeVarintField(outer, 8, 3);
  }
  if (inner.length > 0) {
    writeVarint(outer, 18);
    writeVarint(outer, inner.length);
    outer.push(...inner);
  }

  if (outer.length === 0) return undefined;
  return encodeURIComponent(bytesToBase64(outer));
}

type TextRun = {
  text?: string;
  navigationEndpoint?: { browseEndpoint?: { browseId?: string } };
};

type RichText = {
  simpleText?: string;
  runs?: TextRun[];
};

function readText(field: unknown): string | null {
  if (!field) return null;
  if (typeof field === "string") return field.trim() || null;
  if (typeof field !== "object") return null;
  const rich = field as RichText;
  if (typeof rich.simpleText === "string") return rich.simpleText.trim() || null;
  if (Array.isArray(rich.runs)) {
    const joined = rich.runs
      .map((r) => (typeof r?.text === "string" ? r.text : ""))
      .join("")
      .trim();
    return joined || null;
  }
  return null;
}

function readChannelId(field: unknown): string | null {
  if (!field || typeof field !== "object") return null;
  const runs = (field as RichText).runs;
  if (!Array.isArray(runs)) return null;
  for (const run of runs) {
    const id = run?.navigationEndpoint?.browseEndpoint?.browseId;
    if (typeof id === "string" && id.length > 0) return id;
  }
  return null;
}

type RawThumbnail = { url?: string; width?: number };

type RawRenderer = {
  videoId?: string;
  channelId?: string;
  title?: unknown;
  headline?: unknown;
  displayName?: unknown;
  ownerText?: unknown;
  longBylineText?: unknown;
  shortBylineText?: unknown;
  lengthText?: unknown;
  thumbnailOverlays?: {
    thumbnailOverlayTimeStatusRenderer?: {
      text?: unknown;
      style?: string;
    };
  }[];
  shortViewCountText?: unknown;
  viewCountText?: unknown;
  publishedTimeText?: unknown;
  subscriberCountText?: unknown;
  videoCountText?: unknown;
  thumbnail?: { thumbnails?: RawThumbnail[] };
  thumbnails?: RawThumbnail[];
};

function parseVideoRenderer(raw: RawRenderer): Video | null {
  if (!isYouTubeVideoId(raw.videoId)) return null;
  const title = readText(raw.title) ?? readText(raw.headline);
  if (!isPlayableTitle(title)) return null;

  const thumbnail = pickBestThumbnail(raw.videoId, raw.thumbnail?.thumbnails ?? raw.thumbnails);
  if (!isUsableThumbnail(thumbnail)) return null;

  const byline = raw.ownerText ?? raw.longBylineText ?? raw.shortBylineText;
  const channel = readText(byline) ?? "";
  const channelId = readChannelId(byline);
  const overlayDuration =
    raw.thumbnailOverlays
      ?.map((o) => o.thumbnailOverlayTimeStatusRenderer)
      .find((r) => r && r.style !== "LIVE" && r.style !== "UPCOMING")
      ?.text;
  const rawDuration = readText(raw.lengthText) ?? readText(overlayDuration);
  const duration = rawDuration && /\d+:\d+/.test(rawDuration) ? rawDuration : null;
  const rawViews = readText(raw.shortViewCountText) ?? readText(raw.viewCountText);
  const viewCount =
    rawViews && /^\d+(?:[.,]\d+)?[KMB]?$/i.test(rawViews) ? `${rawViews} views` : rawViews;
  const publishedText = readText(raw.publishedTimeText);

  return {
    id: raw.videoId,
    title,
    channel,
    channelId,
    thumbnail,
    duration,
    viewCount,
    publishedText,
  };
}

function parseChannelRenderer(raw: RawRenderer): Channel | null {
  const id = typeof raw.channelId === "string" && raw.channelId.length > 0 ? raw.channelId : null;
  if (!id) return null;
  const name = readText(raw.title) ?? readText(raw.displayName) ?? "";
  const subscribers = readText(raw.subscriberCountText) ?? readText(raw.videoCountText);
  const thumbnail = pickAvatarUrl(raw.thumbnail?.thumbnails ?? raw.thumbnails);
  return { id, name, subscribers, thumbnail };
}

type ExtractedPage = {
  videos: Video[];
  channels: Channel[];
  continuation: string | null;
  session?: SessionContext;
};

function extractSearchResponse(data: unknown): ExtractedPage {
  const videos: Video[] = [];
  const channels: Channel[] = [];
  const videoIds = new Set<string>();
  const channelIds = new Set<string>();
  let continuation: string | null = null;

  function walk(node: unknown) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const obj = node as Record<string, unknown>;

    const videoRaw = (obj.videoRenderer ?? obj.videoWithContextRenderer ?? obj.compactVideoRenderer) as
      | RawRenderer
      | undefined;
    if (videoRaw && typeof videoRaw === "object") {
      const parsed = parseVideoRenderer(videoRaw);
      if (parsed && !videoIds.has(parsed.id)) {
        videoIds.add(parsed.id);
        videos.push(parsed);
      }
      return;
    }

    const channelRaw = (obj.channelRenderer ?? obj.compactChannelRenderer) as RawRenderer | undefined;
    if (channelRaw && typeof channelRaw === "object") {
      const parsed = parseChannelRenderer(channelRaw);
      if (parsed && !channelIds.has(parsed.id)) {
        channelIds.add(parsed.id);
        channels.push(parsed);
      }
      return;
    }

    // Skip playlist/mix/radio renderers so their inner thumbnails aren't misread
    if (obj.playlistRenderer || obj.radioRenderer || obj.lockupViewModel) {
      return;
    }

    if (!continuation) {
      const cmdToken = (
        obj.continuationItemRenderer as
          | { continuationEndpoint?: { continuationCommand?: { token?: unknown } } }
          | undefined
      )?.continuationEndpoint?.continuationCommand?.token;
      if (typeof cmdToken === "string" && cmdToken.length > 0) {
        continuation = cmdToken;
      } else {
        const nextToken = (obj.nextContinuationData as { continuation?: unknown } | undefined)
          ?.continuation;
        if (typeof nextToken === "string" && nextToken.length > 0) {
          continuation = nextToken;
        }
      }
    }

    for (const value of Object.values(obj)) {
      if (value && typeof value === "object") walk(value);
    }
  }

  walk(data);
  return { videos, channels, continuation };
}

async function fetchInnerTubeSearch(
  spec: InnerTubeClientSpec,
  payload: Record<string, unknown>,
  session?: SessionContext,
): Promise<ExtractedPage> {
  const useWebSession = spec.name === "WEB" && session;
  const url =
    useWebSession && session.apiKey
      ? `${spec.url}&key=${encodeURIComponent(session.apiKey)}`
      : spec.url;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Accept-Language": "en-US,en;q=0.9",
    ...spec.headers,
  };
  const client: Record<string, unknown> = { ...spec.client };

  if (useWebSession && session.clientVersion) {
    headers["X-Youtube-Client-Version"] = session.clientVersion;
    client.clientVersion = session.clientVersion;
  }
  if (session?.visitorData) {
    headers["X-Goog-Visitor-Id"] = session.visitorData;
    client.visitorData = session.visitorData;
  }

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      context: { client },
      ...payload,
    }),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const json = (await res.json()) as { responseContext?: { visitorData?: string } };
  const extracted = extractSearchResponse(json);
  const visitorData =
    typeof json?.responseContext?.visitorData === "string" && json.responseContext.visitorData
      ? json.responseContext.visitorData
      : session?.visitorData;
  if (visitorData || session?.apiKey || session?.clientVersion) {
    extracted.session = {
      visitorData,
      apiKey: session?.apiKey,
      clientVersion: session?.clientVersion,
    };
  }
  return extracted;
}

async function fetchYoutubeJsSearch(payload: Record<string, unknown>): Promise<ExtractedPage> {
  const response = await Promise.race([
    withClient((yt) =>
      yt.actions.execute("/search", {
        ...payload,
        parse: false,
      }),
    ),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("youtubei.js timeout")), FETCH_TIMEOUT_MS),
    ),
  ]);
  const data = (response as { data?: unknown })?.data ?? response;
  return extractSearchResponse(data);
}

async function fetchContinuationPage(
  continuation: string,
  session?: SessionContext,
): Promise<ExtractedPage> {
  const webSpec = CLIENTS[0];
  const mwebSpec = CLIENTS[1];
  const androidSpec = CLIENTS[2];
  const errors: string[] = [];

  const attempt = async (label: string, run: () => Promise<ExtractedPage>): Promise<ExtractedPage> => {
    try {
      const extracted = await run();
      if (extracted.videos.length === 0 && !extracted.continuation) {
        errors.push(`${label}:empty`);
        throw new Error("empty");
      }
      return extracted;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (reason !== "empty") errors.push(`${label}:${reason}`);
      throw err;
    }
  };

  try {
    return await Promise.any([
      attempt("YTJS", () => fetchYoutubeJsSearch({ continuation })),
      attempt("ANDROID", () => fetchInnerTubeSearch(androidSpec, { continuation }, session)),
      attempt("MWEB", () => fetchInnerTubeSearch(mwebSpec, { continuation }, session)),
      attempt("WEB", () => fetchInnerTubeSearch(webSpec, { continuation }, session)),
    ]);
  } catch {
    throw new Error(`Continuation upstream failed (${errors.join(", ")})`);
  }
}

async function fetchHtmlResultsSearch(
  query: string,
  encodedParams?: string,
): Promise<ExtractedPage> {
  const spPart = encodedParams ? `&sp=${encodedParams}` : "";
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}${spPart}&hl=en&gl=US`;
  const res = await fetch(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "en-US,en;q=0.9",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }

  const html = await res.text();
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1];
  const visitorData = html.match(/"VISITOR_DATA":"([^"]+)"/)?.[1];

  const marker = "var ytInitialData = ";
  const idx = html.indexOf(marker);
  if (idx === -1) {
    throw new Error("no ytInitialData");
  }
  const start = idx + marker.length;
  const end = html.indexOf(";</script>", start);
  if (end === -1) {
    throw new Error("unterminated ytInitialData");
  }

  const json = JSON.parse(html.slice(start, end));
  const extracted = extractSearchResponse(json);
  if (apiKey || clientVersion || visitorData) {
    extracted.session = { apiKey, clientVersion, visitorData };
  }
  return extracted;
}

function publishedAfterForDate(date: SearchFilters["date"]): string | undefined {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  if (date === "today") return new Date(now - day).toISOString();
  if (date === "week") return new Date(now - 7 * day).toISOString();
  if (date === "month") return new Date(now - 30 * day).toISOString();
  if (date === "year") return new Date(now - 365 * day).toISOString();
  return undefined;
}

type DataApiItem = {
  id?: { kind?: string; videoId?: string; channelId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    channelId?: string;
    thumbnails?: Record<string, { url?: string; width?: number }>;
  };
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

type DataApiVideoDetail = {
  duration: string | null;
  viewCount: string | null;
};

function parseIsoDuration(iso: string | undefined): string | null {
  if (!iso) return null;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  if (total <= 0) return null;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatCompactViewCount(raw: string | undefined): string | null {
  if (!raw) return null;
  const count = Number(raw);
  if (!Number.isFinite(count) || count < 0) return null;
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B views`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M views`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}K views`;
  return `${count} ${count === 1 ? "view" : "views"}`;
}

export async function fetchDataApiVideoDetails(
  videoIds: string[],
  apiKey: string,
): Promise<Map<string, DataApiVideoDetail>> {
  const details = new Map<string, DataApiVideoDetail>();
  const uniqueIds = [...new Set(videoIds.filter(isYouTubeVideoId))].slice(0, 50);
  if (uniqueIds.length === 0) return details;

  try {
    const params = new URLSearchParams({
      part: "contentDetails,statistics",
      id: uniqueIds.join(","),
      key: apiKey,
    });
    const res = await fetch(
      `https://youtube.googleapis.com/youtube/v3/videos?${params.toString()}`,
      { signal: AbortSignal.timeout(3500) },
    );
    if (!res.ok) return details;

    const body = (await res.json()) as {
      items?: {
        id?: string;
        contentDetails?: { duration?: string };
        statistics?: { viewCount?: string };
      }[];
    };

    for (const item of body.items ?? []) {
      if (!item.id) continue;
      details.set(item.id, {
        duration: parseIsoDuration(item.contentDetails?.duration),
        viewCount: formatCompactViewCount(item.statistics?.viewCount),
      });
    }
  } catch {
    // Non-fatal enrichment: return whatever we have.
  }

  return details;
}

async function fetchDataApiSearch(
  query: string,
  filters: SearchFilters,
  apiKey: string,
  offset: number,
  pageToken?: string,
): Promise<{ page: SearchPage; nextPageToken: string | null }> {
  const params = new URLSearchParams({
    part: "snippet",
    q: query,
    maxResults: String(PAGE_SIZE),
    key: apiKey,
  });
  if (pageToken) params.set("pageToken", pageToken);

  if (filters.type === "video") params.set("type", "video");
  else if (filters.type === "channel") params.set("type", "channel");
  else params.set("type", "video,channel");

  if (filters.sort === "popularity") params.set("order", "viewCount");

  const after = publishedAfterForDate(filters.date);
  if (after) params.set("publishedAfter", after);

  if (filters.type !== "channel") {
    if (filters.duration !== "any") params.set("videoDuration", filters.duration);
    if (filters.features.includes("live")) params.set("eventType", "live");
    if (filters.features.includes("hd")) params.set("videoDefinition", "high");
    if (filters.features.includes("cc")) params.set("videoLicense", "creativeCommon");
    if (filters.features.includes("subtitles")) params.set("videoCaption", "closedCaption");
  }

  const res = await fetch(`https://youtube.googleapis.com/youtube/v3/search?${params.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Data API HTTP ${res.status}`);
  }

  const body = (await res.json()) as { items?: DataApiItem[]; nextPageToken?: string };
  const videos: Video[] = [];
  const channels: Channel[] = [];

  for (const item of body.items ?? []) {
    const snippet = item.snippet;
    if (!snippet) continue;
    const thumbs = Object.values(snippet.thumbnails ?? {});

    if (item.id?.videoId && isYouTubeVideoId(item.id.videoId)) {
      const title = decodeHtmlEntities((snippet.title ?? "").trim());
      if (!isPlayableTitle(title)) continue;
      const thumbnail = pickBestThumbnail(item.id.videoId, thumbs);
      if (!isUsableThumbnail(thumbnail)) continue;
      videos.push({
        id: item.id.videoId,
        title,
        channel: decodeHtmlEntities((snippet.channelTitle ?? "").trim()),
        channelId: snippet.channelId ?? null,
        thumbnail,
        duration: null,
      });
    } else if (item.id?.channelId && offset === 0) {
      channels.push({
        id: item.id.channelId,
        name: decodeHtmlEntities((snippet.title ?? "").trim()),
        subscribers: null,
        thumbnail: pickAvatarUrl(thumbs),
      });
    }
  }

  if (videos.length > 0) {
    const details = await fetchDataApiVideoDetails(
      videos.map((v) => v.id),
      apiKey,
    );
    for (const video of videos) {
      const detail = details.get(video.id);
      if (!detail) continue;
      if (!video.duration && detail.duration) video.duration = detail.duration;
      if (!video.viewCount && detail.viewCount) video.viewCount = detail.viewCount;
    }
  }

  const nextPageToken =
    typeof body.nextPageToken === "string" && body.nextPageToken.length > 0
      ? body.nextPageToken
      : null;
  const nextOffset =
    videos.length > 0 && nextPageToken && offset + PAGE_SIZE <= 500 ? offset + PAGE_SIZE : null;

  return {
    page: { videos, channels, nextOffset },
    nextPageToken,
  };
}

type MemoryEntry = {
  at: number;
  pool: Video[];
  ids: Set<string>;
  channels: Channel[];
  continuation: string | null;
  session?: SessionContext;
};

type PersistedCursor =
  | {
      kind: "innertube";
      continuation: string | null;
      leftover: Video[];
      seenIds: string[];
      session?: SessionContext;
    }
  | {
      kind: "data-api";
      pageToken: string;
    };

const memoryCache = new Map<string, MemoryEntry>();
const D1_CURSOR_TTL_MS = 15 * 60_000;

function filterKey(filters: SearchFilters): string {
  const features = [...new Set(filters.features)].sort().join(",");
  return [filters.type, filters.date, filters.duration, filters.sort, features].join("|");
}

function scheduleWrite<T>(
  options: SearchOptions | undefined,
  cacheKey: string,
  value: T,
  ttlMs: number,
) {
  if (!options?.db) return;
  const writePromise = writeYoutubeCache(options.db, cacheKey, value, ttlMs);
  if (options.waitUntil) {
    options.waitUntil(writePromise);
  } else {
    void writePromise;
  }
}

export async function searchPage(
  query: string,
  offset: number,
  filters: SearchFilters,
  options?: SearchOptions,
): Promise<SearchPage> {
  const normalized = query.trim().toLowerCase();
  const fKey = filterKey(filters);
  const memKey = `${normalized}\n${fKey}`;
  const d1Key = `search:v2:${normalized}|${fKey}|${offset}`;
  const cursorKeyFor = (targetOffset: number) =>
    `search:cursor:v2:${normalized}|${fKey}|${targetOffset}`;

  // 1. Check in-memory isolate cache first when we already have enough buffered results.
  let entry = memoryCache.get(memKey);
  if (entry && Date.now() - entry.at <= MEMORY_TTL_MS && entry.pool.length >= offset + PAGE_SIZE) {
    const videos = entry.pool.slice(offset, offset + PAGE_SIZE);
    const nextOffset =
      videos.length === 0 || offset + PAGE_SIZE > 500
        ? null
        : offset + PAGE_SIZE < entry.pool.length || entry.continuation
          ? offset + PAGE_SIZE
          : null;
    if (nextOffset !== null) {
      scheduleWrite<PersistedCursor>(
        options,
        cursorKeyFor(nextOffset),
        {
          kind: "innertube",
          continuation: entry.continuation,
          leftover: entry.pool.slice(nextOffset),
          seenIds: [...entry.ids].slice(-200),
          session: entry.session,
        },
        D1_CURSOR_TTL_MS,
      );
    }
    return {
      videos,
      channels: offset === 0 && filters.type !== "video" ? entry.channels : [],
      nextOffset,
    };
  }

  // 2. Check D1 cross-PoP cache (works on *.workers.dev, unlike caches.default).
  let staleFallback: SearchPage | null = null;
  if (options?.db) {
    const cached = await readYoutubeCache<SearchPage>(options.db, d1Key);
    if (cached.fresh) return cached.fresh;
    staleFallback = cached.stale;
  }

  // 2b. For offset > 0 on a cold Worker isolate, resume directly from the persisted D1 cursor
  //     so pagination is O(1) upstream requests instead of replaying from offset 0.
  if (
    offset > 0 &&
    options?.db &&
    (!entry || Date.now() - entry.at > MEMORY_TTL_MS || entry.pool.length < offset)
  ) {
    const persisted = await readYoutubeCache<PersistedCursor>(options.db, cursorKeyFor(offset));
    const cursor = persisted.fresh;

    if (cursor?.kind === "data-api" && options.apiKey) {
      try {
        const { page, nextPageToken } = await fetchDataApiSearch(
          query,
          filters,
          options.apiKey,
          offset,
          cursor.pageToken,
        );
        if (page.videos.length > 0) {
          scheduleWrite(options, d1Key, page, D1_API_FALLBACK_TTL_MS);
          if (page.nextOffset !== null && nextPageToken) {
            scheduleWrite<PersistedCursor>(
              options,
              cursorKeyFor(page.nextOffset),
              { kind: "data-api", pageToken: nextPageToken },
              D1_API_FALLBACK_TTL_MS,
            );
          }
          return page;
        }
      } catch (apiErr) {
        console.warn("YouTube Data API cursor pagination failed", {
          colo: options.colo ?? "unknown",
          offset,
          error: apiErr instanceof Error ? apiErr.message : String(apiErr),
        });
      }
    }

    if (cursor?.kind === "innertube") {
      const seen = new Set<string>(cursor.seenIds);
      const batch: Video[] = [...cursor.leftover];
      for (const v of batch) seen.add(v.id);

      let continuation = cursor.continuation;
      let session = cursor.session;
      let continuationError: Error | null = null;
      let rounds = 0;

      while (batch.length < PAGE_SIZE && continuation && rounds < 3) {
        try {
          const next = await fetchContinuationPage(continuation, session);
          continuation = next.continuation;
          if (next.session) session = { ...session, ...next.session };
          rounds += 1;
          for (const video of next.videos) {
            if (seen.has(video.id)) continue;
            seen.add(video.id);
            batch.push(video);
          }
          if (next.videos.length === 0) break;
        } catch (err) {
          continuationError = err instanceof Error ? err : new Error(String(err));
          console.warn("search cursor continuation failed", {
            colo: options.colo ?? "unknown",
            query: normalized.slice(0, 40),
            offset,
            error: continuationError.message,
          });
          break;
        }
      }

      if (batch.length > 0) {
        const videos = batch.slice(0, PAGE_SIZE);
        const leftover = batch.slice(PAGE_SIZE);
        const nextOffset =
          offset + PAGE_SIZE > 500
            ? null
            : leftover.length > 0 || continuation
              ? offset + PAGE_SIZE
              : null;

        const page: SearchPage = { videos, channels: [], nextOffset };
        if (!continuationError) {
          scheduleWrite(options, d1Key, page, D1_SEARCH_TTL_MS);
        }
        if (nextOffset !== null) {
          scheduleWrite<PersistedCursor>(
            options,
            cursorKeyFor(nextOffset),
            {
              kind: "innertube",
              continuation,
              leftover,
              seenIds: [...seen].slice(-200),
              session,
            },
            D1_CURSOR_TTL_MS,
          );
        }
        return page;
      }

      if (continuationError) {
        if (staleFallback) return staleFallback;
        throw continuationError;
      }
    }
  }

  // 3. Race HTML, youtubei.js, WEB, and ANDROID in parallel so a tarpitted endpoint
  //    doesn't stall the request. Fall back to MWEB if all fail.
  const params = encodeSearchParams(filters);
  const errors: string[] = [];

  if (!entry || Date.now() - entry.at > MEMORY_TTL_MS) {
    entry = undefined;
    const webSpec = CLIENTS[0];
    const mwebSpec = CLIENTS[1];
    const androidSpec = CLIENTS[2];

    const attempt = async (
      label: string,
      run: () => Promise<ExtractedPage>,
    ): Promise<ExtractedPage> => {
      try {
        const extracted = await run();
        if (extracted.videos.length === 0 && extracted.channels.length === 0) {
          errors.push(`${label}:empty`);
          throw new Error("empty");
        }
        return extracted;
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        if (reason !== "empty") errors.push(`${label}:${reason}`);
        throw err;
      }
    };

    try {
      const winner = await Promise.any([
        attempt("HTML", () => fetchHtmlResultsSearch(query, params)),
        attempt("YTJS", () => fetchYoutubeJsSearch({ query, ...(params ? { params } : {}) })),
        attempt("WEB", () =>
          fetchInnerTubeSearch(webSpec, { query, ...(params ? { params } : {}) }),
        ),
        attempt("ANDROID", () =>
          fetchInnerTubeSearch(androidSpec, { query, ...(params ? { params } : {}) }),
        ),
      ]);
      entry = {
        at: Date.now(),
        pool: winner.videos,
        ids: new Set(winner.videos.map((v) => v.id)),
        channels: winner.channels,
        continuation: winner.continuation,
        session: winner.session,
      };
    } catch {
      // One last quick attempt via MWEB before falling back to Data API / stale cache.
      try {
        const fallback = await attempt("MWEB", () =>
          fetchInnerTubeSearch(mwebSpec, { query, ...(params ? { params } : {}) }),
        );
        entry = {
          at: Date.now(),
          pool: fallback.videos,
          ids: new Set(fallback.videos.map((v) => v.id)),
          channels: fallback.channels,
          continuation: fallback.continuation,
          session: fallback.session,
        };
      } catch {
        // Handled below via Data API v3 or stale D1 cache.
      }
    }

    if (entry) {
      if (memoryCache.size >= 50) memoryCache.delete(memoryCache.keys().next().value!);
      memoryCache.set(memKey, entry);
    }
  }

  // 4. If all InnerTube clients failed, try official YouTube Data API v3 (if configured),
  //    or serve stale D1 cache if available.
  if (!entry) {
    console.warn("InnerTube search failed across all clients", {
      colo: options?.colo ?? "unknown",
      query: normalized.slice(0, 40),
      offset,
      errors,
    });

    if (options?.apiKey && offset === 0) {
      try {
        const { page: apiPage, nextPageToken } = await fetchDataApiSearch(
          query,
          filters,
          options.apiKey,
          0,
        );
        if (apiPage.videos.length > 0 || apiPage.channels.length > 0) {
          scheduleWrite(options, d1Key, apiPage, D1_API_FALLBACK_TTL_MS);
          if (apiPage.nextOffset !== null && nextPageToken) {
            scheduleWrite<PersistedCursor>(
              options,
              cursorKeyFor(apiPage.nextOffset),
              { kind: "data-api", pageToken: nextPageToken },
              D1_API_FALLBACK_TTL_MS,
            );
          }
          return apiPage;
        }
      } catch (apiErr) {
        console.warn("YouTube Data API fallback failed", {
          colo: options?.colo ?? "unknown",
          error: apiErr instanceof Error ? apiErr.message : String(apiErr),
        });
      }
    }

    if (staleFallback) {
      return staleFallback;
    }

    throw new Error(`Search upstream failed (${errors.join(", ")})`);
  }

  // 5. Page through continuations if the requested offset exceeds our current buffer.
  let rounds = 0;
  let continuationError: Error | null = null;
  while (entry.pool.length < offset + PAGE_SIZE && entry.continuation && rounds < 10) {
    try {
      const next = await fetchContinuationPage(entry.continuation, entry.session);
      entry.continuation = next.continuation;
      if (next.session) entry.session = { ...entry.session, ...next.session };
      rounds += 1;
      for (const video of next.videos) {
        if (entry.ids.has(video.id)) continue;
        entry.ids.add(video.id);
        entry.pool.push(video);
      }
      if (next.videos.length === 0) break;
    } catch (err) {
      continuationError = err instanceof Error ? err : new Error(String(err));
      console.warn("search continuation failed", {
        colo: options?.colo ?? "unknown",
        query: normalized.slice(0, 40),
        offset,
        rounds,
        error: continuationError.message,
      });
      break;
    }
  }

  const videos = entry.pool.slice(offset, offset + PAGE_SIZE);

  // Never silently return an empty 200 page when offset > 0 failed upstream:
  // surface an error so the UI shows a retry button instead of ending infinite scroll.
  if (videos.length === 0 && offset > 0 && continuationError) {
    if (staleFallback) return staleFallback;
    throw continuationError;
  }

  const nextOffset =
    videos.length === 0 || offset + PAGE_SIZE > 500
      ? null
      : offset + PAGE_SIZE < entry.pool.length || entry.continuation
        ? offset + PAGE_SIZE
        : null;

  const page: SearchPage = {
    videos,
    channels: offset === 0 && filters.type !== "video" ? entry.channels : [],
    nextOffset,
  };

  if (nextOffset !== null) {
    scheduleWrite<PersistedCursor>(
      options,
      cursorKeyFor(nextOffset),
      {
        kind: "innertube",
        continuation: entry.continuation,
        leftover: entry.pool.slice(nextOffset),
        seenIds: [...entry.ids].slice(-200),
        session: entry.session,
      },
      D1_CURSOR_TTL_MS,
    );
  }

  if ((page.videos.length > 0 || page.channels.length > 0) && !continuationError) {
    scheduleWrite(options, d1Key, page, D1_SEARCH_TTL_MS);
  } else if (page.videos.length === 0 && page.channels.length === 0 && staleFallback) {
    return staleFallback;
  }

  return page;
}

const suggestMemoryCache = new Map<string, { at: number; items: string[] }>();

export async function suggestQueries(query: string, options?: SearchOptions): Promise<string[]> {
  const key = query.trim().toLowerCase();
  const hit = suggestMemoryCache.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.items;

  const d1Key = `suggest:v1:${key}`;
  let staleItems: string[] | null = null;
  if (options?.db) {
    const cached = await readYoutubeCache<string[]>(options.db, d1Key);
    if (cached.fresh) {
      suggestMemoryCache.set(key, { at: Date.now(), items: cached.fresh });
      return cached.fresh;
    }
    staleItems = cached.stale;
  }

  try {
    const url = `https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { "Accept-Language": "en-US,en;q=0.9" },
      signal: AbortSignal.timeout(SUGGEST_TIMEOUT_MS),
    });
    if (!res.ok) return staleItems ?? [];

    const text = await res.text();
    const start = text.indexOf("(");
    const end = text.lastIndexOf(")");
    if (start === -1 || end <= start) return staleItems ?? [];

    const parsed = JSON.parse(text.slice(start + 1, end)) as [unknown, unknown[]];
    const rawList = Array.isArray(parsed?.[1]) ? parsed[1] : [];
    const items = [
      ...new Set(
        rawList
          .map((entry) => (Array.isArray(entry) && typeof entry[0] === "string" ? entry[0].trim() : ""))
          .filter(Boolean),
      ),
    ].slice(0, 8);

    if (items.length > 0) {
      if (suggestMemoryCache.size >= 100) {
        suggestMemoryCache.delete(suggestMemoryCache.keys().next().value!);
      }
      suggestMemoryCache.set(key, { at: Date.now(), items });
      scheduleWrite(options, d1Key, items, D1_SUGGEST_TTL_MS);
    }

    return items.length > 0 ? items : (staleItems ?? []);
  } catch {
    return staleItems ?? [];
  }
}
