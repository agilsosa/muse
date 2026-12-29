import { and, desc, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { likedVideo, recentSearch, recommendationReset, watchHistory } from "./db/schema";
import { searchPage, type SearchOptions } from "./youtube/search";
import type { SearchFilters, Video } from "./youtube/types";
import { getVideoDetail } from "./youtube/video";

export const recommendationTopics = [
  "for-you",
  "music",
  "tech",
  "gaming",
  "podcasts",
  "documentaries",
  "live",
  "lofi",
] as const;

export type RecommendationTopic = (typeof recommendationTopics)[number];

export type RecommendationsResponse = {
  videos: Video[];
  personalized: boolean;
  sourceLabel: string;
  nextPage: number | null;
};

const querySchema = z.object({
  topic: z.enum(recommendationTopics).default("for-you"),
  seed: z
    .string()
    .regex(/^[A-Za-z0-9_-]{6,20}$/)
    .optional(),
  term: z.string().trim().min(1).max(80).optional(),
  rotate: z.coerce.number().int().min(0).max(50).default(0),
  page: z.coerce.number().int().min(0).max(15).default(0),
});

const baseFilters: SearchFilters = {
  type: "video",
  date: "any",
  duration: "any",
  sort: "relevance",
  features: [],
};

const topicQueries: Record<Exclude<RecommendationTopic, "for-you">, { q: string; filters: SearchFilters }> = {
  music: { q: "live music session", filters: baseFilters },
  tech: { q: "technology deep dive review", filters: { ...baseFilters, date: "month" } },
  gaming: { q: "video game documentary essay", filters: baseFilters },
  podcasts: { q: "podcast full episode", filters: { ...baseFilters, duration: "long" } },
  documentaries: { q: "mini documentary", filters: { ...baseFilters, duration: "medium" } },
  live: { q: "live stream", filters: { ...baseFilters, features: ["live"] } },
  lofi: { q: "lofi chill beats", filters: baseFilters },
};

const fallbackQueries = [
  "tiny desk concert",
  "mini documentary",
  "science explained",
  "architecture design tour",
  "lofi hip hop mix",
  "music production breakdown",
];

function interleave(buckets: Video[][], exclude: Set<string>, limit: number): Video[] {
  const result: Video[] = [];
  const seen = new Set<string>(exclude);
  const maxLen = buckets.reduce((max, b) => Math.max(max, b.length), 0);

  for (let i = 0; i < maxLen && result.length < limit; i++) {
    for (const bucket of buckets) {
      const item = bucket[i];
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      result.push(item);
      if (result.length >= limit) break;
    }
  }

  return result;
}

export const home = new Hono<{ Bindings: Env }>();

home.post("/recommendations/reset", async (c) => {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session?.user) {
    return c.json({ error: "Sign in to reset recommendations." }, 401);
  }

  const db = drizzle(c.env.DB);
  const resetAt = new Date();
  await db
    .insert(recommendationReset)
    .values({ userId: session.user.id, resetAt })
    .onConflictDoUpdate({
      target: recommendationReset.userId,
      set: { resetAt },
    });

  return c.json({ ok: true, resetAt: resetAt.getTime() });
});

home.get("/recommendations", async (c) => {
  const parsed = querySchema.safeParse({
    topic: c.req.query("topic") || undefined,
    seed: c.req.query("seed") || undefined,
    term: c.req.query("term") || undefined,
    rotate: c.req.query("rotate") || undefined,
    page: c.req.query("page") || undefined,
  });

  if (!parsed.success) {
    return c.json({ error: "Invalid recommendation parameters." }, 400);
  }

  const { topic, seed, term, rotate, page } = parsed.data;
  const step = rotate + page;
  const maxPage = 15;
  const cf = (c.req.raw as Request & { cf?: { colo?: string } }).cf;
  const rawApiKey = (c.env as Env & { YOUTUBE_API_KEY?: string }).YOUTUBE_API_KEY;
  const ytOptions: SearchOptions = {
    db: c.env.DB,
    apiKey: typeof rawApiKey === "string" && rawApiKey.trim().length > 0 ? rawApiKey.trim() : undefined,
    waitUntil: (p) => c.executionCtx.waitUntil(p),
    colo: cf?.colo ?? "local",
  };

  try {
    // Topic-specific feed
    if (topic !== "for-you") {
      const config = topicQueries[topic];
      const offset = (step % 15) * 20;
      const result = await searchPage(config.q, offset, config.filters, ytOptions);
      const videos = result.videos.slice(0, 20);
      const body: RecommendationsResponse = {
        videos,
        personalized: false,
        sourceLabel: topic.charAt(0).toUpperCase() + topic.slice(1),
        nextPage: page < maxPage && result.nextOffset !== null && videos.length > 0 ? page + 1 : null,
      };
      return c.json(body);
    }

    // Personalized "For you" feed
    const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
    const watchedIds = new Set<string>();
    const videoSeeds: string[] = [];
    const searchSeeds: string[] = [];

    if (session?.user) {
      const db = drizzle(c.env.DB);
      const userId = session.user.id;

      const [resetRow] = await db
        .select({ resetAt: recommendationReset.resetAt })
        .from(recommendationReset)
        .where(eq(recommendationReset.userId, userId))
        .limit(1);
      const resetAt = resetRow?.resetAt ?? null;

      const [historyRows, likedRows, searchRows] = await Promise.all([
        db
          .select({ videoId: watchHistory.videoId })
          .from(watchHistory)
          .where(
            resetAt
              ? and(eq(watchHistory.userId, userId), gt(watchHistory.updatedAt, resetAt))
              : eq(watchHistory.userId, userId),
          )
          .orderBy(desc(watchHistory.updatedAt))
          .limit(12),
        db
          .select({ videoId: likedVideo.videoId })
          .from(likedVideo)
          .where(
            resetAt
              ? and(eq(likedVideo.userId, userId), gt(likedVideo.createdAt, resetAt))
              : eq(likedVideo.userId, userId),
          )
          .orderBy(desc(likedVideo.createdAt))
          .limit(12),
        db
          .select({ term: recentSearch.term })
          .from(recentSearch)
          .where(
            resetAt
              ? and(eq(recentSearch.userId, userId), gt(recentSearch.searchedAt, resetAt))
              : eq(recentSearch.userId, userId),
          )
          .orderBy(desc(recentSearch.searchedAt))
          .limit(6),
      ]);

      for (const row of historyRows) watchedIds.add(row.videoId);

      // Build a combined pool of unique video seeds (alternating history & likes)
      const combinedPool: string[] = [];
      const poolSeen = new Set<string>();
      const maxSeedRows = Math.max(historyRows.length, likedRows.length);
      for (let i = 0; i < maxSeedRows; i++) {
        const h = historyRows[i]?.videoId;
        if (h && !poolSeen.has(h)) {
          poolSeen.add(h);
          combinedPool.push(h);
        }
        const l = likedRows[i]?.videoId;
        if (l && !poolSeen.has(l)) {
          poolSeen.add(l);
          combinedPool.push(l);
        }
      }

      if (combinedPool.length > 0 && step * 2 < combinedPool.length + 2) {
        const start = (step * 2) % combinedPool.length;
        videoSeeds.push(combinedPool[start]);
        if (combinedPool.length > 1) {
          videoSeeds.push(combinedPool[(start + 1) % combinedPool.length]);
        }
      }

      if (searchRows.length > 0) {
        searchSeeds.push(searchRows[step % searchRows.length].term);
      }
    } else {
      if (seed && page === 0) {
        watchedIds.add(seed);
        videoSeeds.push(seed);
      }
      if (term) {
        searchSeeds.push(term);
      }
    }

    const personalized = videoSeeds.length > 0 || searchSeeds.length > 0;
    const tasks: Promise<Video[]>[] = [];
    let upstreamFailures = 0;

    for (const id of videoSeeds) {
      tasks.push(
        getVideoDetail(id, ytOptions)
          .then((detail) => detail.related)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
      );
    }

    const searchOffset = Math.min(200, Math.floor(step / Math.max(1, searchSeeds.length)) * 20);
    for (const q of searchSeeds) {
      tasks.push(
        searchPage(q, searchOffset, baseFilters, ytOptions)
          .then((result) => result.videos)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
      );
    }

    // Curated fallback if no personal signals yet or paging deeper into feed
    if (tasks.length === 0 || (page > 0 && tasks.length < 2)) {
      const q1 = fallbackQueries[(step * 2) % fallbackQueries.length];
      const q2 = fallbackQueries[(step * 2 + 1) % fallbackQueries.length];
      const fallbackOffset = Math.floor((step * 2) / fallbackQueries.length) * 20;
      tasks.push(
        searchPage(q1, fallbackOffset, baseFilters, ytOptions)
          .then((result) => result.videos)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
        searchPage(q2, fallbackOffset, baseFilters, ytOptions)
          .then((result) => result.videos)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
      );
    }

    let usedPersonalized = personalized;
    const settled = await Promise.all(tasks);
    let videos = interleave(settled, watchedIds, 20);

    // If excluding watched videos left too few items, relax exclusion
    if (videos.length < 8) {
      videos = interleave(settled, new Set(), 20);
    }

    // If personalized sources all failed or came back empty, fall back to curated queries
    if (videos.length === 0 && personalized) {
      const q1 = fallbackQueries[(step * 2) % fallbackQueries.length];
      const q2 = fallbackQueries[(step * 2 + 1) % fallbackQueries.length];
      const fallbackOffset = Math.floor((step * 2) / fallbackQueries.length) * 20;
      const fallbackSettled = await Promise.all([
        searchPage(q1, fallbackOffset, baseFilters, ytOptions)
          .then((result) => result.videos)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
        searchPage(q2, fallbackOffset, baseFilters, ytOptions)
          .then((result) => result.videos)
          .catch(() => {
            upstreamFailures += 1;
            return [];
          }),
      ]);
      videos = interleave(fallbackSettled, watchedIds, 20);
      if (videos.length === 0) {
        videos = interleave(fallbackSettled, new Set(), 20);
      }
      usedPersonalized = false;
    }

    if (videos.length === 0 && (page === 0 || upstreamFailures > 0)) {
      return c.json({ error: "Could not load recommendations right now. Try again." }, 502);
    }

    const body: RecommendationsResponse = {
      videos,
      personalized: usedPersonalized,
      sourceLabel: usedPersonalized
        ? "Based on your recent activity"
        : "Curated picks to get you started",
      nextPage: page < maxPage && videos.length > 0 ? page + 1 : null,
    };

    return c.json(body);
  } catch (error) {
    console.error("recommendations failed", error);
    return c.json({ error: "Could not load recommendations right now. Try again." }, 502);
  }
});
