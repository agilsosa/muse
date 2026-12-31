import { Hono } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { authRecovery } from "./auth-recovery";
import { avatars } from "./avatars";
import { channels } from "./channels";
import { friends } from "./friends";
import { gifs } from "./gif-resolve";
import { history } from "./history";
import { likes } from "./likes";
import { playlists } from "./playlists";
import { recentSearches } from "./recent-searches";
import { home } from "./recommendations";
import { rooms } from "./rooms";
import { subscriptions } from "./subscriptions";
import { searchPage, suggestQueries } from "./youtube/search";
import { getRelatedVideosPage, getVideoDetail } from "./youtube/video";

export { Room } from "./room";

const searchFeatureSchema = z.enum([
  "hd",
  "4k",
  "hdr",
  "subtitles",
  "live",
  "cc",
  "3d",
  "360",
  "vr180",
  "location",
  "purchased",
]);

const searchFeaturesSchema = z
  .string()
  .optional()
  .transform((value) => [...new Set((value ?? "").split(",").map((part) => part.trim()).filter(Boolean))].sort())
  .pipe(z.array(searchFeatureSchema));

const searchSchema = z.object({
  q: z.string().trim().min(1).max(100),
  offset: z.coerce.number().int().min(0).max(500).default(0),
  type: z.enum(["all", "video", "channel"]).default("all"),
  date: z.enum(["any", "today", "week", "month", "year"]).default("any"),
  duration: z.enum(["any", "short", "medium", "long"]).default("any"),
  sort: z.enum(["relevance", "popularity"]).default("relevance"),
  features: searchFeaturesSchema,
});

const suggestQuerySchema = z.object({ q: z.string().trim().min(1).max(100) });
const videoIdSchema = z.string().regex(/^[A-Za-z0-9_-]{6,20}$/);
const relatedQuerySchema = z.object({
  page: z.coerce.number().int().min(0).max(10).default(0),
});

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.on(["GET", "POST"], "/auth/*", (c) =>
  createAuth(c.env, c.executionCtx).handler(c.req.raw),
);
app.route("/auth-recovery", authRecovery);
app.route("/avatars", avatars);

app.route("/playlists", playlists);
app.route("/likes", likes);
app.route("/history", history);
app.route("/recent-searches", recentSearches);
app.route("/channels", channels);
app.route("/friends", friends);
app.route("/gifs", gifs);
app.route("/home", home);
app.route("/rooms", rooms);
app.route("/subscriptions", subscriptions);

function getColo(req: Request): string {
  const cf = (req as Request & { cf?: { colo?: string } }).cf;
  return cf?.colo ?? "local";
}

function getYouTubeApiKey(env: Env): string | undefined {
  const key = (env as Env & { YOUTUBE_API_KEY?: string }).YOUTUBE_API_KEY;
  return typeof key === "string" && key.trim().length > 0 ? key.trim() : undefined;
}

app.get("/videos/:id", async (c) => {
  const parsed = videoIdSchema.safeParse(c.req.param("id"));
  if (!parsed.success) {
    return c.json({ error: "Invalid video id." }, 400);
  }

  try {
    return c.json(
      await getVideoDetail(parsed.data, {
        db: c.env.DB,
        apiKey: getYouTubeApiKey(c.env),
        colo: getColo(c.req.raw),
        waitUntil: (p) => c.executionCtx.waitUntil(p),
      }),
    );
  } catch (error) {
    console.error("video detail failed", {
      colo: getColo(c.req.raw),
      videoId: parsed.data,
      error: error instanceof Error ? error.message : String(error),
    });
    return c.json({ error: "Could not load video details right now." }, 502);
  }
});

app.get("/videos/:id/related", async (c) => {
  const parsedId = videoIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) {
    return c.json({ error: "Invalid video id." }, 400);
  }

  const parsedQuery = relatedQuerySchema.safeParse({ page: c.req.query("page") });
  if (!parsedQuery.success) {
    return c.json({ error: "Invalid page parameter." }, 400);
  }

  try {
    return c.json(
      await getRelatedVideosPage(parsedId.data, parsedQuery.data.page, {
        db: c.env.DB,
        apiKey: getYouTubeApiKey(c.env),
        colo: getColo(c.req.raw),
        waitUntil: (p) => c.executionCtx.waitUntil(p),
      }),
    );
  } catch (error) {
    console.error("related videos failed", {
      colo: getColo(c.req.raw),
      videoId: parsedId.data,
      page: parsedQuery.data.page,
      error: error instanceof Error ? error.message : String(error),
    });
    return c.json({ error: "Could not load more related videos right now." }, 502);
  }
});

app.get("/search/suggest", async (c) => {
  const parsed = suggestQuerySchema.safeParse({ q: c.req.query("q") });
  if (!parsed.success) return c.json({ suggestions: [] });

  const q = parsed.data.q;
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
  const cacheKey = new Request(
    `https://muse-edge-cache.internal/api/search/suggest?q=${encodeURIComponent(q.toLowerCase())}`,
    { method: "GET" },
  );

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  const suggestions = await suggestQueries(q, {
    db: c.env.DB,
    waitUntil: (p) => c.executionCtx.waitUntil(p),
    colo: getColo(c.req.raw),
  });
  const response = c.json(
    { suggestions },
    200,
    suggestions.length > 0 ? { "Cache-Control": "public, max-age=300" } : { "Cache-Control": "no-store" },
  );

  if (cache && suggestions.length > 0) {
    c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
});

app.get("/search", async (c) => {
  const parsed = searchSchema.safeParse({
    q: c.req.query("q"),
    offset: c.req.query("offset"),
    type: c.req.query("type"),
    date: c.req.query("date"),
    duration: c.req.query("duration"),
    sort: c.req.query("sort"),
    features: c.req.queries("features")?.join(","),
  });
  if (!parsed.success) {
    return c.json({ error: "Enter a search term of 1 to 100 characters." }, 400);
  }

  const { q, offset, type, date, duration, sort, features } = parsed.data;
  const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
  const canonicalParams = new URLSearchParams({
    v: "2",
    q: q.toLowerCase(),
    offset: String(offset),
    type,
    date,
    duration,
    sort,
    features: features.join(","),
  });
  const cacheKey = new Request(
    `https://muse-edge-cache.internal/api/search?${canonicalParams.toString()}`,
    { method: "GET" },
  );

  if (cache) {
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
  }

  try {
    const data = await searchPage(
      q,
      offset,
      { type, date, duration, sort, features },
      {
        db: c.env.DB,
        apiKey: getYouTubeApiKey(c.env),
        waitUntil: (p) => c.executionCtx.waitUntil(p),
        colo: getColo(c.req.raw),
      },
    );
    const hasResults = data.videos.length > 0 || data.channels.length > 0;
    const response = c.json(
      data,
      200,
      hasResults ? { "Cache-Control": "public, max-age=180" } : { "Cache-Control": "no-store" },
    );

    if (cache && hasResults) {
      c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    return response;
  } catch (error) {
    console.error("search failed", {
      colo: getColo(c.req.raw),
      q: q.slice(0, 40),
      offset,
      error: error instanceof Error ? error.message : String(error),
    });
    return c.json({ error: "Search is unavailable right now. Try again." }, 502);
  }
});

export default app;
