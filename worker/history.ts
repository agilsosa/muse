import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { watchHistory } from "./db/schema";

type Bindings = { Bindings: Env };

const videoIdSchema = z.string().regex(/^[\w-]{11}$/);

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

const putSchema = z.object({
  title: z.string().trim().min(1).max(200),
  channel: z.string().trim().max(200),
  channelId: z.string().regex(/^[\w-]{10,64}$/).nullable().optional(),
  thumbnail: z.string().max(500).nullable().optional(),
  duration: z.string().max(20).nullable().optional(),
  positionSeconds: z.number().min(0),
  durationSeconds: z.number().gt(0).max(86400),
});

async function getUserId(c: Context<Bindings>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  return session?.user.id ?? null;
}

export const history = new Hono<Bindings>();

history.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to see your history." }, 401);

  const parsed = pageSchema.safeParse({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
  });
  if (!parsed.success) return c.json({ error: "Invalid page." }, 400);

  const { limit, offset } = parsed.data;

  const rows = await drizzle(c.env.DB)
    .select({
      videoId: watchHistory.videoId,
      title: watchHistory.title,
      channel: watchHistory.channel,
      channelId: watchHistory.channelId,
      thumbnail: watchHistory.thumbnail,
      duration: watchHistory.duration,
      positionSeconds: watchHistory.positionSeconds,
      durationSeconds: watchHistory.durationSeconds,
      updatedAt: watchHistory.updatedAt,
    })
    .from(watchHistory)
    .where(eq(watchHistory.userId, userId))
    .orderBy(desc(watchHistory.updatedAt))
    .limit(limit + 1)
    .offset(offset);

  const items = rows.slice(0, limit).map((row) => ({
    ...row,
    updatedAt: row.updatedAt.getTime(),
  }));

  return c.json({ items, nextOffset: rows.length > limit ? offset + limit : null });
});

history.put("/:videoId", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to save your history." }, 401);

  const videoId = videoIdSchema.safeParse(c.req.param("videoId"));
  if (!videoId.success) return c.json({ error: "Unknown video." }, 400);

  const body = await c.req.json().catch(() => null);
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Watch progress is invalid." }, 400);

  const { positionSeconds, durationSeconds } = parsed.data;
  if (positionSeconds <= 0) return c.json({ error: "Watch progress is invalid." }, 400);

  const position = Math.min(positionSeconds, durationSeconds);

  await drizzle(c.env.DB)
    .insert(watchHistory)
    .values({
      userId,
      videoId: videoId.data,
      title: parsed.data.title,
      channel: parsed.data.channel,
      channelId: parsed.data.channelId ?? null,
      thumbnail: parsed.data.thumbnail ?? null,
      duration: parsed.data.duration ?? null,
      positionSeconds: position,
      durationSeconds,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [watchHistory.userId, watchHistory.videoId],
      set: {
        title: parsed.data.title,
        channel: parsed.data.channel,
        channelId: parsed.data.channelId ?? null,
        thumbnail: parsed.data.thumbnail ?? null,
        duration: parsed.data.duration ?? null,
        positionSeconds: position,
        durationSeconds,
        updatedAt: new Date(),
      },
    });

  return c.body(null, 204);
});

history.delete("/:videoId", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to see your history." }, 401);

  const videoId = videoIdSchema.safeParse(c.req.param("videoId"));
  if (!videoId.success) return c.json({ error: "Unknown video." }, 400);

  await drizzle(c.env.DB)
    .delete(watchHistory)
    .where(and(eq(watchHistory.userId, userId), eq(watchHistory.videoId, videoId.data)));

  return c.body(null, 204);
});

history.delete("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to see your history." }, 401);

  await drizzle(c.env.DB).delete(watchHistory).where(eq(watchHistory.userId, userId));

  return c.body(null, 204);
});
