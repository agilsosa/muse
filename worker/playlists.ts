import { and, desc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { playlist, playlistItem } from "./db/schema";

type Bindings = { Bindings: Env };

const nameSchema = z.object({ name: z.string().trim().min(1).max(60) });

const colorSchema = z.enum(["coral", "sage", "mist", "plum"]);

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    color: colorSchema.optional(),
  })
  .refine((value) => value.name !== undefined || value.color !== undefined);

const orderSchema = z.object({
  videoIds: z.array(z.string().regex(/^[\w-]{11}$/)).min(1).max(1000),
});

const videoSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  title: z.string().trim().min(1).max(200),
  channel: z.string().trim().max(200),
  channelId: z.string().regex(/^[\w-]{10,64}$/).nullable().optional(),
  thumbnail: z.string().max(500).nullable().optional(),
  duration: z.string().max(20).nullable().optional(),
});

async function readJson(c: Context<Bindings>) {
  return c.req.json().catch(() => null);
}

async function getUserId(c: Context<Bindings>) {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  return session?.user.id ?? null;
}

export const playlists = new Hono<Bindings>();

playlists.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const videoId = c.req.query("videoId");
  if (videoId !== undefined && !/^[\w-]{11}$/.test(videoId)) {
    return c.json({ error: "Unknown video." }, 400);
  }

  const db = drizzle(c.env.DB);
  const rows = await db
    .select({
      id: playlist.id,
      name: playlist.name,
      color: playlist.color,
      createdAt: playlist.createdAt,
      itemCount: sql<number>`count(${playlistItem.videoId})`,
      saved: sql<number>`exists (
        select 1 from ${playlistItem}
        where ${playlistItem.playlistId} = ${playlist.id}
          and ${playlistItem.videoId} = ${videoId ?? ""}
      )`,
    })
    .from(playlist)
    .leftJoin(playlistItem, eq(playlistItem.playlistId, playlist.id))
    .where(eq(playlist.userId, userId))
    .groupBy(playlist.id)
    .orderBy(desc(playlist.createdAt));

  const covers = new Map<string, string[]>();
  if (rows.length > 0) {
    const thumbs = await db.all<{ playlistId: string; thumbnail: string }>(sql`
      select playlist_id as playlistId, thumbnail
      from (
        select
          pi.playlist_id,
          pi.thumbnail,
          row_number() over (partition by pi.playlist_id order by pi.position asc) as rn
        from ${playlistItem} pi
        inner join ${playlist} p on p.id = pi.playlist_id
        where p.user_id = ${userId}
          and pi.thumbnail is not null
          and pi.thumbnail != ''
      )
      where rn <= 4
      order by playlist_id, rn
    `);

    for (const thumb of thumbs) {
      const list = covers.get(thumb.playlistId) ?? [];
      list.push(thumb.thumbnail);
      covers.set(thumb.playlistId, list);
    }
  }

  return c.json({
    playlists: rows.map((row) => ({ ...row, thumbnails: covers.get(row.id) ?? [] })),
  });
});

playlists.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const body = (await readJson(c)) as { name?: unknown; color?: unknown } | null;
  const parsed = nameSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Enter a name of 1 to 60 characters." }, 400);

  const color = colorSchema.safeParse(body?.color);

  const [row] = await drizzle(c.env.DB)
    .insert(playlist)
    .values({
      id: crypto.randomUUID(),
      userId,
      name: parsed.data.name,
      color: color.success ? color.data : "coral",
      createdAt: new Date(),
    })
    .returning();

  return c.json({ playlist: { ...row, itemCount: 0, thumbnails: [] } }, 201);
});

playlists.get("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const db = drizzle(c.env.DB);
  const [row] = await db
    .select()
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!row) return c.json({ error: "Playlist not found." }, 404);

  const items = await db
    .select()
    .from(playlistItem)
    .where(eq(playlistItem.playlistId, row.id))
    .orderBy(playlistItem.position);

  return c.json({ playlist: { ...row, items } });
});

playlists.post("/:id/items", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const parsed = videoSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "This video cannot be saved." }, 400);

  const db = drizzle(c.env.DB);
  const [owned] = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!owned) return c.json({ error: "Playlist not found." }, 404);

  const [next] = await db
    .select({ position: sql<number>`coalesce(max(${playlistItem.position}), 0) + 1` })
    .from(playlistItem)
    .where(eq(playlistItem.playlistId, owned.id));

  await db
    .insert(playlistItem)
    .values({
      playlistId: owned.id,
      videoId: parsed.data.id,
      position: next?.position ?? 1,
      title: parsed.data.title,
      channel: parsed.data.channel,
      channelId: parsed.data.channelId ?? null,
      thumbnail: parsed.data.thumbnail ?? null,
      duration: parsed.data.duration ?? null,
    })
    .onConflictDoNothing();

  return c.json({ ok: true });
});

playlists.delete("/:id/items/:videoId", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const db = drizzle(c.env.DB);
  const [owned] = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!owned) return c.json({ error: "Playlist not found." }, 404);

  await db
    .delete(playlistItem)
    .where(
      and(
        eq(playlistItem.playlistId, owned.id),
        eq(playlistItem.videoId, c.req.param("videoId")),
      ),
    );

  return c.json({ ok: true });
});

playlists.patch("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const body = (await readJson(c)) as { name?: unknown; color?: unknown } | null;
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Enter a name of 1 to 60 characters." }, 400);

  const db = drizzle(c.env.DB);
  const [owned] = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!owned) return c.json({ error: "Playlist not found." }, 404);

  const [row] = await db
    .update(playlist)
    .set(parsed.data)
    .where(eq(playlist.id, owned.id))
    .returning();

  return c.json({ playlist: row });
});

playlists.put("/:id/items/order", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const parsed = orderSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "That order cannot be saved." }, 400);
  if (new Set(parsed.data.videoIds).size !== parsed.data.videoIds.length) {
    return c.json({ error: "That order cannot be saved." }, 400);
  }

  const db = drizzle(c.env.DB);
  const [owned] = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!owned) return c.json({ error: "Playlist not found." }, 404);

  const existing = await db
    .select({ videoId: playlistItem.videoId })
    .from(playlistItem)
    .where(eq(playlistItem.playlistId, owned.id));

  const known = new Set(existing.map((item) => item.videoId));
  if (
    known.size !== parsed.data.videoIds.length ||
    parsed.data.videoIds.some((videoId) => !known.has(videoId))
  ) {
    return c.json({ error: "That order cannot be saved." }, 400);
  }

  const updates = parsed.data.videoIds.map((videoId, position) =>
    db
      .update(playlistItem)
      .set({ position: position + 1 })
      .where(and(eq(playlistItem.playlistId, owned.id), eq(playlistItem.videoId, videoId))),
  );

  // videoIds has at least one entry, so the batch tuple is safe to assert.
  await db.batch(updates as [(typeof updates)[number], ...(typeof updates)[number][]]);

  return c.json({ ok: true });
});

playlists.delete("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to use playlists." }, 401);

  const db = drizzle(c.env.DB);
  const [owned] = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.id, c.req.param("id")), eq(playlist.userId, userId)))
    .limit(1);
  if (!owned) return c.json({ error: "Playlist not found." }, 404);

  await db.delete(playlistItem).where(eq(playlistItem.playlistId, owned.id));
  await db.delete(playlist).where(eq(playlist.id, owned.id));

  return c.json({ ok: true });
});
