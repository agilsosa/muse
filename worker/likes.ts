import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { likedVideo } from "./db/schema";

type Bindings = { Bindings: Env };

const videoIdSchema = z.string().regex(/^[\w-]{11}$/);

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
  videoId: videoIdSchema.optional(),
});

const videoSchema = z.object({
  title: z.string().trim().min(1).max(200),
  channel: z.string().trim().max(200),
  channelId: z.string().regex(/^[\w-]{10,64}$/).nullable().optional(),
  thumbnail: z.string().max(500).nullable().optional(),
  duration: z.string().max(20).nullable().optional(),
});

async function getUserId(c: Context<Bindings>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  return session?.user.id ?? null;
}

export const likes = new Hono<Bindings>();

likes.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to like videos." }, 401);

  const parsed = pageSchema.safeParse({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
    videoId: c.req.query("videoId"),
  });
  if (!parsed.success) return c.json({ error: "Invalid page." }, 400);

  const { limit, offset, videoId } = parsed.data;
  const db = drizzle(c.env.DB);

  const rows = await db
    .select({
      videoId: likedVideo.videoId,
      title: likedVideo.title,
      channel: likedVideo.channel,
      channelId: likedVideo.channelId,
      thumbnail: likedVideo.thumbnail,
      duration: likedVideo.duration,
    })
    .from(likedVideo)
    .where(eq(likedVideo.userId, userId))
    .orderBy(desc(likedVideo.createdAt))
    .limit(limit + 1)
    .offset(offset);

  const likes = rows.slice(0, limit);

  const liked = videoId
    ? (
        await db
          .select({ videoId: likedVideo.videoId })
          .from(likedVideo)
          .where(and(eq(likedVideo.userId, userId), eq(likedVideo.videoId, videoId)))
          .limit(1)
      ).length > 0
    : undefined;

  return c.json({
    likes,
    liked,
    nextOffset: rows.length > limit ? offset + limit : null,
  });
});

likes.put("/:videoId", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to like videos." }, 401);

  const videoId = videoIdSchema.safeParse(c.req.param("videoId"));
  if (!videoId.success) return c.json({ error: "Unknown video." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = videoSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Video details are incomplete." }, 400);

  await drizzle(c.env.DB)
    .insert(likedVideo)
    .values({
      userId,
      videoId: videoId.data,
      title: parsed.data.title,
      channel: parsed.data.channel,
      channelId: parsed.data.channelId ?? null,
      thumbnail: parsed.data.thumbnail ?? null,
      duration: parsed.data.duration ?? null,
      createdAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [likedVideo.userId, likedVideo.videoId],
      set: {
        title: parsed.data.title,
        channel: parsed.data.channel,
        channelId: sql`coalesce(excluded.channel_id, channel_id)`,
        thumbnail: parsed.data.thumbnail ?? null,
        duration: parsed.data.duration ?? null,
      },
    });

  return c.json({ liked: true });
});

likes.delete("/:videoId", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to like videos." }, 401);

  const videoId = videoIdSchema.safeParse(c.req.param("videoId"));
  if (!videoId.success) return c.json({ error: "Unknown video." }, 400);

  await drizzle(c.env.DB)
    .delete(likedVideo)
    .where(and(eq(likedVideo.userId, userId), eq(likedVideo.videoId, videoId.data)));

  return c.json({ liked: false });
});
