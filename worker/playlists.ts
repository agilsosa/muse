import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { friendship, playlist, playlistItem, user } from "./db/schema";
import { fetchSpotifyPlaylist } from "./spotify-playlist";
import {
  fetchYouTubePlaylist,
  matchSpotifyBatch,
  parsePlaylistUrl,
} from "./youtube/playlist-import";

type Bindings = { Bindings: Env };

const nameSchema = z.object({ name: z.string().trim().min(1).max(60) });

const colorSchema = z.enum(["coral", "sage", "mist", "plum"]);
const visibilitySchema = z.enum(["private", "friends", "unlisted"]);

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    color: colorSchema.optional(),
    visibility: visibilitySchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.color !== undefined || value.visibility !== undefined,
  );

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

const importParseSchema = z.object({
  url: z.string().trim().min(1).max(500),
});

const spotifyTrackSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().max(200),
  durationSeconds: z.number().int().min(1).max(86_400).nullable(),
});

const importMatchSchema = z.object({
  tracks: z.array(spotifyTrackSchema).min(1).max(10),
});

const importCommitSchema = z
  .object({
    mode: z.enum(["new", "existing"]).default("new"),
    name: z.string().trim().min(1).max(60).optional(),
    color: colorSchema.optional(),
    targetPlaylistId: z.string().min(1).max(100).optional(),
    videos: z.array(videoSchema).min(1).max(500),
  })
  .refine(
    (data) =>
      (data.mode === "new" && Boolean(data.name)) ||
      (data.mode === "existing" && Boolean(data.targetPlaylistId)),
    { message: "Provide a playlist name or choose an existing playlist." },
  );

const mergeSchema = z
  .object({
    sourcePlaylistIds: z.array(z.string().min(1).max(100)).min(2).max(20),
    mode: z.enum(["new", "existing"]).default("new"),
    name: z.string().trim().min(1).max(60).optional(),
    color: colorSchema.optional(),
    targetPlaylistId: z.string().min(1).max(100).optional(),
    deleteSources: z.boolean().default(false),
  })
  .refine(
    (data) =>
      (data.mode === "new" && Boolean(data.name)) ||
      (data.mode === "existing" && Boolean(data.targetPlaylistId)),
    { message: "Provide a playlist name or choose an existing playlist." },
  );

type VideoInput = z.infer<typeof videoSchema>;

async function insertPlaylistItemsBatch(
  db: ReturnType<typeof drizzle>,
  playlistId: string,
  startPosition: number,
  videos: VideoInput[],
) {
  const chunkSize = 50;
  for (let i = 0; i < videos.length; i += chunkSize) {
    const chunk = videos.slice(i, i + chunkSize);
    const statements = chunk.map((v, offset) =>
      db
        .insert(playlistItem)
        .values({
          playlistId,
          videoId: v.id,
          position: startPosition + i + offset,
          title: v.title,
          channel: v.channel,
          channelId: v.channelId ?? null,
          thumbnail: v.thumbnail ?? null,
          duration: v.duration ?? null,
        })
        .onConflictDoNothing(),
    );
    if (statements.length > 0) {
      await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
    }
  }
}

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
      visibility: playlist.visibility,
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
          row_number() over (partition by pi.playlist_id order by pi.position asc) as rn,
          count(*) over (partition by pi.playlist_id) as cnt
        from ${playlistItem} pi
        inner join ${playlist} p on p.id = pi.playlist_id
        where p.user_id = ${userId}
          and pi.thumbnail is not null
          and pi.thumbnail != ''
      )
      where cnt <= 4
         or rn = 1
         or rn = ((cnt - 1) / 3) + 1
         or rn = (((cnt - 1) * 2) / 3) + 1
         or rn = cnt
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

playlists.post("/import/parse", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to import playlists." }, 401);

  const parsed = importParseSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Paste a playlist link." }, 400);

  const info = parsePlaylistUrl(parsed.data.url);
  if (!info) {
    return c.json(
      { error: "Paste a valid YouTube, YouTube Music, or Spotify playlist URL." },
      400,
    );
  }

  try {
    if (info.source === "spotify") {
      const spotify = await fetchSpotifyPlaylist(info.id);
      return c.json({
        source: "spotify" as const,
        title: spotify.title,
        tracks: spotify.tracks,
        truncated: spotify.truncated,
      });
    }

    const yt = await fetchYouTubePlaylist(info.id, info.source);
    return c.json({
      source: yt.source,
      title: yt.title,
      videos: yt.videos,
      truncated: yt.truncated,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load that playlist. Try again.";
    return c.json({ error: message }, 502);
  }
});

playlists.post("/import/match", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to import playlists." }, 401);

  const parsed = importMatchSchema.safeParse(await readJson(c));
  if (!parsed.success) return c.json({ error: "Invalid track batch." }, 400);

  try {
    const results = await matchSpotifyBatch(parsed.data.tracks);
    return c.json({ results });
  } catch (error) {
    console.error("spotify match failed", error);
    return c.json({ error: "Could not match tracks right now. Try again." }, 502);
  }
});

playlists.post("/import/commit", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to import playlists." }, 401);

  const parsed = importCommitSchema.safeParse(await readJson(c));
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid playlist import data." },
      400,
    );
  }

  const db = drizzle(c.env.DB);
  const { mode, name, color, targetPlaylistId, videos } = parsed.data;

  // Deduplicate incoming videos while preserving order
  const unique: VideoInput[] = [];
  const seen = new Set<string>();
  for (const video of videos) {
    if (seen.has(video.id)) continue;
    seen.add(video.id);
    unique.push(video);
  }

  let playlistId: string;
  let startPosition = 1;

  if (mode === "existing" && targetPlaylistId) {
    const [owned] = await db
      .select({ id: playlist.id })
      .from(playlist)
      .where(and(eq(playlist.id, targetPlaylistId), eq(playlist.userId, userId)))
      .limit(1);
    if (!owned) return c.json({ error: "Target playlist not found." }, 404);

    playlistId = owned.id;
    const [next] = await db
      .select({ position: sql<number>`coalesce(max(${playlistItem.position}), 0) + 1` })
      .from(playlistItem)
      .where(eq(playlistItem.playlistId, playlistId));
    startPosition = next?.position ?? 1;
  } else {
    const [created] = await db
      .insert(playlist)
      .values({
        id: crypto.randomUUID(),
        userId,
        name: name!.trim().slice(0, 60),
        color: color ?? "coral",
        createdAt: new Date(),
      })
      .returning();
    playlistId = created.id;
  }

  await insertPlaylistItemsBatch(db, playlistId, startPosition, unique);

  return c.json({ playlistId, importedCount: unique.length }, 201);
});

playlists.post("/merge", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to merge playlists." }, 401);

  const parsed = mergeSchema.safeParse(await readJson(c));
  if (!parsed.success) {
    return c.json(
      { error: parsed.error.issues[0]?.message ?? "Select at least two playlists to merge." },
      400,
    );
  }

  const db = drizzle(c.env.DB);
  const uniqueSourceIds = [...new Set(parsed.data.sourcePlaylistIds)];
  if (uniqueSourceIds.length < 2) {
    return c.json({ error: "Select at least two different playlists." }, 400);
  }

  // Verify ownership of all source playlists
  const ownedSources = await db
    .select({ id: playlist.id })
    .from(playlist)
    .where(and(eq(playlist.userId, userId), inArray(playlist.id, uniqueSourceIds)));
  if (ownedSources.length !== uniqueSourceIds.length) {
    return c.json({ error: "One or more selected playlists could not be found." }, 404);
  }

  let targetId: string;
  let startPosition = 1;
  const existingVideoIds = new Set<string>();

  if (parsed.data.mode === "existing" && parsed.data.targetPlaylistId) {
    const [ownedTarget] = await db
      .select({ id: playlist.id })
      .from(playlist)
      .where(and(eq(playlist.id, parsed.data.targetPlaylistId), eq(playlist.userId, userId)))
      .limit(1);
    if (!ownedTarget) return c.json({ error: "Target playlist not found." }, 404);

    targetId = ownedTarget.id;
    const currentItems = await db
      .select({ videoId: playlistItem.videoId, position: playlistItem.position })
      .from(playlistItem)
      .where(eq(playlistItem.playlistId, targetId));
    for (const item of currentItems) {
      existingVideoIds.add(item.videoId);
      if (item.position >= startPosition) startPosition = item.position + 1;
    }
  } else {
    const [created] = await db
      .insert(playlist)
      .values({
        id: crypto.randomUUID(),
        userId,
        name: parsed.data.name!.trim().slice(0, 60),
        color: parsed.data.color ?? "coral",
        createdAt: new Date(),
      })
      .returning();
    targetId = created.id;
  }

  // Gather items from each source playlist in user-selected order
  const allSourceItems = await db
    .select()
    .from(playlistItem)
    .where(inArray(playlistItem.playlistId, uniqueSourceIds))
    .orderBy(asc(playlistItem.position));

  const byPlaylist = new Map<string, typeof allSourceItems>();
  for (const item of allSourceItems) {
    const list = byPlaylist.get(item.playlistId) ?? [];
    list.push(item);
    byPlaylist.set(item.playlistId, list);
  }

  const toInsert: VideoInput[] = [];
  for (const sourceId of uniqueSourceIds) {
    for (const item of byPlaylist.get(sourceId) ?? []) {
      if (existingVideoIds.has(item.videoId)) continue;
      existingVideoIds.add(item.videoId);
      toInsert.push({
        id: item.videoId,
        title: item.title,
        channel: item.channel,
        channelId: item.channelId,
        thumbnail: item.thumbnail,
        duration: item.duration,
      });
    }
  }

  await insertPlaylistItemsBatch(db, targetId, startPosition, toInsert);

  if (parsed.data.deleteSources) {
    const toDelete = uniqueSourceIds.filter((id) => id !== targetId);
    if (toDelete.length > 0) {
      await db
        .delete(playlist)
        .where(and(eq(playlist.userId, userId), inArray(playlist.id, toDelete)));
    }
  }

  return c.json({ playlistId: targetId, addedCount: toInsert.length }, 201);
});

async function loadReadablePlaylist(
  db: ReturnType<typeof drizzle>,
  playlistId: string,
  viewerId: string | null,
) {
  const [row] = await db
    .select({
      id: playlist.id,
      userId: playlist.userId,
      name: playlist.name,
      color: playlist.color,
      visibility: playlist.visibility,
      createdAt: playlist.createdAt,
      ownerName: user.name,
      ownerUsername: user.displayUsername,
      ownerHandle: user.username,
    })
    .from(playlist)
    .leftJoin(user, eq(user.id, playlist.userId))
    .where(eq(playlist.id, playlistId))
    .limit(1);

  if (!row) return null;

  const isOwner = Boolean(viewerId && row.userId === viewerId);
  if (!isOwner) {
    if (row.visibility === "private") return null;
    if (row.visibility === "friends") {
      if (!viewerId) return null;
      const [edge] = await db
        .select({ friendId: friendship.friendId })
        .from(friendship)
        .where(and(eq(friendship.userId, viewerId), eq(friendship.friendId, row.userId)))
        .limit(1);
      if (!edge) return null;
    }
  }

  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    color: row.color,
    visibility: row.visibility,
    createdAt: row.createdAt,
    isOwner,
    owner: {
      name: row.ownerName ?? "muse user",
      username: row.ownerUsername ?? row.ownerHandle ?? null,
    },
  };
}

playlists.get("/:id", async (c) => {
  const viewerId = await getUserId(c);
  const db = drizzle(c.env.DB);
  const readable = await loadReadablePlaylist(db, c.req.param("id"), viewerId);
  if (!readable) return c.json({ error: "Playlist not found." }, 404);

  const items = await db
    .select()
    .from(playlistItem)
    .where(eq(playlistItem.playlistId, readable.id))
    .orderBy(playlistItem.position);

  return c.json({ playlist: { ...readable, items } });
});

playlists.post("/:id/copy", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Sign in to save a copy of this playlist." }, 401);

  const db = drizzle(c.env.DB);
  const readable = await loadReadablePlaylist(db, c.req.param("id"), userId);
  if (!readable) return c.json({ error: "Playlist not found." }, 404);

  const items = await db
    .select()
    .from(playlistItem)
    .where(eq(playlistItem.playlistId, readable.id))
    .orderBy(playlistItem.position);

  const [created] = await db
    .insert(playlist)
    .values({
      id: crypto.randomUUID(),
      userId,
      name: readable.name.slice(0, 60),
      color: readable.color,
      visibility: "private",
      createdAt: new Date(),
    })
    .returning();

  const videos: VideoInput[] = items.map((item) => ({
    id: item.videoId,
    title: item.title,
    channel: item.channel,
    channelId: item.channelId,
    thumbnail: item.thumbnail,
    duration: item.duration,
  }));

  await insertPlaylistItemsBatch(db, created.id, 1, videos);

  return c.json({ playlistId: created.id }, 201);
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
