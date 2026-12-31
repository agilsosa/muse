import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import { z } from "zod";
import { getSessionUserId } from "./auth";
import { subscription } from "./db/schema";
import { fetchSubscriptionsFeed } from "./youtube/feed";

type Bindings = { Bindings: Env };

const channelIdSchema = z.string().regex(/^[\w-]{10,64}$/);

const listQuerySchema = z.object({
  channelId: channelIdSchema.optional(),
});

const subscribeBodySchema = z.object({
  name: z.string().trim().min(1).max(200),
  handle: z.string().trim().max(100).nullable().optional(),
  thumbnail: z.string().max(500).nullable().optional(),
});

const feedQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).max(2000).default(0),
  limit: z.coerce.number().int().min(1).max(60).default(24),
  channelId: channelIdSchema.optional(),
});

export const subscriptions = new Hono<Bindings>();

subscriptions.get("/", async (c) => {
  const userId = await getSessionUserId(c);
  if (!userId) return c.json({ error: "Sign in to view subscriptions." }, 401);

  const parsed = listQuerySchema.safeParse({
    channelId: c.req.query("channelId") || undefined,
  });
  if (!parsed.success) return c.json({ error: "Invalid channel id." }, 400);

  const db = drizzle(c.env.DB);
  const rows = await db
    .select({
      channelId: subscription.channelId,
      name: subscription.name,
      handle: subscription.handle,
      thumbnail: subscription.thumbnail,
      createdAt: subscription.createdAt,
    })
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .orderBy(desc(subscription.createdAt));

  const subscribed = parsed.data.channelId
    ? rows.some((row) => row.channelId === parsed.data.channelId)
    : undefined;

  return c.json({
    subscriptions: rows.map((row) => ({
      channelId: row.channelId,
      name: row.name,
      handle: row.handle,
      thumbnail: row.thumbnail,
      createdAt: row.createdAt.getTime(),
    })),
    subscribed,
  });
});

subscriptions.get("/feed", async (c) => {
  const userId = await getSessionUserId(c);
  if (!userId) return c.json({ error: "Sign in to view your subscription feed." }, 401);

  const parsed = feedQuerySchema.safeParse({
    offset: c.req.query("offset"),
    limit: c.req.query("limit"),
    channelId: c.req.query("channelId") || undefined,
  });
  if (!parsed.success) return c.json({ error: "Invalid feed parameters." }, 400);

  const { offset, limit, channelId } = parsed.data;
  const db = drizzle(c.env.DB);

  const rows = await db
    .select({
      channelId: subscription.channelId,
      name: subscription.name,
      thumbnail: subscription.thumbnail,
    })
    .from(subscription)
    .where(
      channelId
        ? and(eq(subscription.userId, userId), eq(subscription.channelId, channelId))
        : eq(subscription.userId, userId),
    )
    .orderBy(desc(subscription.createdAt))
    .limit(60);

  if (rows.length === 0) {
    return c.json({
      videos: [],
      nextOffset: null,
      channelCount: 0,
      partialFailureCount: 0,
    });
  }

  try {
    const rawApiKey = (c.env as Env & { YOUTUBE_API_KEY?: string }).YOUTUBE_API_KEY;
    const apiKey =
      typeof rawApiKey === "string" && rawApiKey.trim().length > 0 ? rawApiKey.trim() : undefined;
    const feed = await fetchSubscriptionsFeed(rows, { offset, limit, apiKey });
    return c.json({
      videos: feed.videos,
      nextOffset: feed.nextOffset,
      channelCount: rows.length,
      partialFailureCount: feed.partialFailureCount,
    });
  } catch (error) {
    console.error("subscriptions feed failed", error);
    return c.json({ error: "Could not load your subscription feed right now. Try again." }, 502);
  }
});

subscriptions.put("/:channelId", async (c) => {
  const userId = await getSessionUserId(c);
  if (!userId) return c.json({ error: "Sign in to subscribe to channels." }, 401);

  const channelId = channelIdSchema.safeParse(c.req.param("channelId"));
  if (!channelId.success) return c.json({ error: "Unknown channel." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = subscribeBodySchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Channel details are incomplete." }, 400);

  await drizzle(c.env.DB)
    .insert(subscription)
    .values({
      userId,
      channelId: channelId.data,
      name: parsed.data.name,
      handle: parsed.data.handle ?? null,
      thumbnail: parsed.data.thumbnail ?? null,
      createdAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [subscription.userId, subscription.channelId],
      set: {
        name: parsed.data.name,
        handle: sql`coalesce(excluded.handle, handle)`,
        thumbnail: sql`coalesce(excluded.thumbnail, thumbnail)`,
      },
    });

  return c.json({ subscribed: true });
});

subscriptions.delete("/:channelId", async (c) => {
  const userId = await getSessionUserId(c);
  if (!userId) return c.json({ error: "Sign in to manage subscriptions." }, 401);

  const channelId = channelIdSchema.safeParse(c.req.param("channelId"));
  if (!channelId.success) return c.json({ error: "Unknown channel." }, 400);

  await drizzle(c.env.DB)
    .delete(subscription)
    .where(and(eq(subscription.userId, userId), eq(subscription.channelId, channelId.data)));

  return c.json({ subscribed: false });
});
