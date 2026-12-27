import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, ne, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { createAuth } from "./auth";
import { friendRequest, friendship, roomRequest, user, userPresence } from "./db/schema";
import {
  friendRequestInputSchema,
  idParamSchema,
  presenceInputSchema,
  roomRequestIdSchema,
  roomRequestInputSchema,
} from "./friends-schema";
import {
  FRIEND_PRESENCE_FRESH_MS,
  ROOM_REQUEST_ACCEPTED_MS,
  ROOM_REQUEST_TTL_MS,
  type FriendRequestSummary,
  type FriendsResponse,
  type FriendSummary,
  type IncomingRoomRequest,
  type OutgoingRoomRequest,
  type PersonSummary,
} from "./friends-types";
import { videoSchema } from "./room-schema";
import type { Video } from "./youtube/types";

type Bindings = { Bindings: Env };

async function readSession(c: Context<Bindings>) {
  return createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
}

function parsePresenceVideo(videoJson: string | null): Video | null {
  if (!videoJson) return null;
  try {
    const parsed = videoSchema.safeParse(JSON.parse(videoJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function safeDisplayUsername(
  username: string | null,
  displayUsername: string | null,
): string | null {
  if (!username) return null;
  if (displayUsername && displayUsername.toLowerCase() === username) {
    return displayUsername;
  }
  return username;
}

function toPersonSummary(row: {
  id: string;
  name: string;
  username: string | null;
  displayUsername: string | null;
  avatarVersion?: number | null;
}): PersonSummary {
  return {
    id: row.id,
    name: row.name,
    username: safeDisplayUsername(row.username, row.displayUsername) ?? "",
    avatarVersion: row.avatarVersion ?? 0,
  };
}

export const friends = new Hono<Bindings>();

friends.get("/", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const freshCutoff = new Date(nowMs - FRIEND_PRESENCE_FRESH_MS);
  const acceptedCutoff = new Date(nowMs - ROOM_REQUEST_ACCEPTED_MS);

  const [
    meRows,
    friendRows,
    incomingRows,
    outgoingRows,
    incomingRoomRows,
    outgoingRoomRows,
  ] = await Promise.all([
    db
      .select({
        id: user.id,
        username: user.username,
        displayUsername: user.displayUsername,
      })
      .from(user)
      .where(eq(user.id, meId))
      .limit(1),
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        displayUsername: user.displayUsername,
        avatarVersion: user.avatar_version,
      })
      .from(friendship)
      .innerJoin(user, eq(friendship.friendId, user.id))
      .where(eq(friendship.userId, meId)),
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        displayUsername: user.displayUsername,
        avatarVersion: user.avatar_version,
        createdAt: friendRequest.createdAt,
      })
      .from(friendRequest)
      .innerJoin(user, eq(friendRequest.fromUserId, user.id))
      .where(eq(friendRequest.toUserId, meId)),
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        displayUsername: user.displayUsername,
        avatarVersion: user.avatar_version,
        createdAt: friendRequest.createdAt,
      })
      .from(friendRequest)
      .innerJoin(user, eq(friendRequest.toUserId, user.id))
      .where(eq(friendRequest.fromUserId, meId)),
    db
      .select({
        id: roomRequest.id,
        source: roomRequest.source,
        expiresAt: roomRequest.expiresAt,
        roomId: roomRequest.roomId,
        fromId: user.id,
        fromName: user.name,
        fromUsername: user.username,
        fromDisplayUsername: user.displayUsername,
      })
      .from(roomRequest)
      .innerJoin(user, eq(roomRequest.fromUserId, user.id))
      .where(
        and(
          eq(roomRequest.toUserId, meId),
          isNull(roomRequest.acceptedAt),
          gt(roomRequest.expiresAt, now),
        ),
      )
      .orderBy(asc(roomRequest.createdAt), asc(roomRequest.id)),
    db
      .select({
        id: roomRequest.id,
        source: roomRequest.source,
        expiresAt: roomRequest.expiresAt,
        roomId: roomRequest.roomId,
        acceptedAt: roomRequest.acceptedAt,
        toId: user.id,
        toName: user.name,
        toUsername: user.username,
        toDisplayUsername: user.displayUsername,
      })
      .from(roomRequest)
      .innerJoin(user, eq(roomRequest.toUserId, user.id))
      .where(
        and(
          eq(roomRequest.fromUserId, meId),
          or(
            and(isNull(roomRequest.acceptedAt), gt(roomRequest.expiresAt, now)),
            and(isNotNull(roomRequest.acceptedAt), gt(roomRequest.acceptedAt, acceptedCutoff)),
          ),
        ),
      )
      .orderBy(asc(roomRequest.createdAt), asc(roomRequest.id)),
  ]);

  const friendIds = friendRows.map((row) => row.id);
  const presenceRows =
    friendIds.length > 0
      ? await db
          .select({
            userId: userPresence.userId,
            videoJson: userPresence.videoJson,
            inRoom: userPresence.inRoom,
          })
          .from(userPresence)
          .where(
            and(
              inArray(userPresence.userId, friendIds),
              gte(userPresence.updatedAt, freshCutoff),
            ),
          )
      : [];

  const presenceMap = new Map(
    presenceRows.map((row) => [
      row.userId,
      {
        video: parsePresenceVideo(row.videoJson),
        inRoom: Boolean(row.inRoom),
      },
    ]),
  );

  const friendSummaries: FriendSummary[] = friendRows
    .map((row) => {
      const live = presenceMap.get(row.id);
      return {
        ...toPersonSummary(row),
        online: Boolean(live),
        video: live ? live.video : null,
        inRoom: live ? live.inRoom : false,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const incomingFriendRequests: FriendRequestSummary[] = incomingRows
    .map((row) => ({
      ...toPersonSummary(row),
      createdAt: row.createdAt.getTime(),
    }))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const outgoingFriendRequests: FriendRequestSummary[] = outgoingRows
    .map((row) => ({
      ...toPersonSummary(row),
      createdAt: row.createdAt.getTime(),
    }))
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const incomingRoomRequests: IncomingRoomRequest[] = incomingRoomRows.map((row) => ({
    id: row.id,
    from: toPersonSummary({
      id: row.fromId,
      name: row.fromName,
      username: row.fromUsername,
      displayUsername: row.fromDisplayUsername,
    }),
    source: row.source,
    expiresAt: row.expiresAt.getTime(),
    roomId: row.roomId ?? null,
  }));

  const outgoingRoomRequests: OutgoingRoomRequest[] = outgoingRoomRows.map((row) => ({
    id: row.id,
    to: toPersonSummary({
      id: row.toId,
      name: row.toName,
      username: row.toUsername,
      displayUsername: row.toDisplayUsername,
    }),
    source: row.source,
    expiresAt: row.expiresAt.getTime(),
    roomId: row.acceptedAt ? (row.roomId ?? null) : null,
  }));

  const meRow = meRows[0];
  const response: FriendsResponse = {
    username: meRow ? safeDisplayUsername(meRow.username, meRow.displayUsername) : null,
    friends: friendSummaries,
    incomingFriendRequests,
    outgoingFriendRequests,
    incomingRoomRequests,
    outgoingRoomRequests,
  };

  return c.json(response);
});

friends.post("/requests", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;

  const [meRow] = await db
    .select({ username: user.username })
    .from(user)
    .where(eq(user.id, meId))
    .limit(1);

  if (!meRow?.username) {
    return c.json({ error: "Choose a username before adding friends." }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = friendRequestInputSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "Enter a username with 3 to 24 letters, numbers, or underscores." },
      400,
    );
  }

  const [target] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.username, parsed.data.username))
    .limit(1);

  if (!target) {
    return c.json({ error: "No account with that username." }, 404);
  }

  if (target.id === meId) {
    return c.json({ error: "You cannot add yourself." }, 400);
  }

  const [existingFriend, existingRequests] = await Promise.all([
    db
      .select({ friendId: friendship.friendId })
      .from(friendship)
      .where(and(eq(friendship.userId, meId), eq(friendship.friendId, target.id)))
      .limit(1),
    db
      .select({
        fromUserId: friendRequest.fromUserId,
        toUserId: friendRequest.toUserId,
      })
      .from(friendRequest)
      .where(
        or(
          and(eq(friendRequest.fromUserId, meId), eq(friendRequest.toUserId, target.id)),
          and(eq(friendRequest.fromUserId, target.id), eq(friendRequest.toUserId, meId)),
        ),
      ),
  ]);

  if (existingFriend.length > 0) {
    return c.json({ error: "You are already friends." }, 409);
  }

  if (existingRequests.some((r) => r.fromUserId === target.id)) {
    return c.json({ error: "They already sent you a request." }, 409);
  }

  if (existingRequests.some((r) => r.fromUserId === meId)) {
    return c.json({ error: "You already sent them a request." }, 409);
  }

  await db.insert(friendRequest).values({
    fromUserId: meId,
    toUserId: target.id,
    createdAt: new Date(),
  });

  return c.json({ ok: true }, 201);
});

friends.post("/requests/:userId/accept", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const parsedId = idParamSchema.safeParse(c.req.param("userId"));
  if (!parsedId.success) return c.json({ error: "Friend request not found." }, 404);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const requesterId = parsedId.data;

  const [meRow] = await db
    .select({ username: user.username })
    .from(user)
    .where(eq(user.id, meId))
    .limit(1);

  if (!meRow?.username) {
    return c.json({ error: "Choose a username before adding friends." }, 400);
  }

  const [pending] = await db
    .select({
      id: user.id,
      name: user.name,
      username: user.username,
      displayUsername: user.displayUsername,
    })
    .from(friendRequest)
    .innerJoin(user, eq(friendRequest.fromUserId, user.id))
    .where(and(eq(friendRequest.fromUserId, requesterId), eq(friendRequest.toUserId, meId)))
    .limit(1);

  if (!pending) {
    return c.json({ error: "Friend request not found." }, 404);
  }

  const now = new Date();
  await db.batch([
    db
      .insert(friendship)
      .values([
        { userId: meId, friendId: requesterId, createdAt: now },
        { userId: requesterId, friendId: meId, createdAt: now },
      ])
      .onConflictDoNothing(),
    db
      .delete(friendRequest)
      .where(
        or(
          and(eq(friendRequest.fromUserId, requesterId), eq(friendRequest.toUserId, meId)),
          and(eq(friendRequest.fromUserId, meId), eq(friendRequest.toUserId, requesterId)),
        ),
      ),
  ]);

  const freshCutoff = new Date(Date.now() - FRIEND_PRESENCE_FRESH_MS);
  const [live] = await db
    .select({
      videoJson: userPresence.videoJson,
      inRoom: userPresence.inRoom,
    })
    .from(userPresence)
    .where(
      and(eq(userPresence.userId, requesterId), gte(userPresence.updatedAt, freshCutoff)),
    )
    .limit(1);

  const friend: FriendSummary = {
    ...toPersonSummary(pending),
    online: Boolean(live),
    video: live ? parsePresenceVideo(live.videoJson) : null,
    inRoom: live ? Boolean(live.inRoom) : false,
  };

  return c.json({ friend }, 200);
});

friends.delete("/requests/:userId", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const parsedId = idParamSchema.safeParse(c.req.param("userId"));
  if (!parsedId.success) return c.json({ error: "Invalid user." }, 400);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const otherId = parsedId.data;

  await db
    .delete(friendRequest)
    .where(
      or(
        and(eq(friendRequest.fromUserId, meId), eq(friendRequest.toUserId, otherId)),
        and(eq(friendRequest.fromUserId, otherId), eq(friendRequest.toUserId, meId)),
      ),
    );

  return c.body(null, 204);
});

friends.put("/presence", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = presenceInputSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Presence is invalid." }, 400);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const videoJson = parsed.data.video ? JSON.stringify(parsed.data.video) : null;
  const now = new Date();

  await db
    .insert(userPresence)
    .values({
      userId: meId,
      videoJson,
      inRoom: parsed.data.inRoom,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userPresence.userId,
      set: {
        videoJson,
        inRoom: parsed.data.inRoom,
        updatedAt: now,
      },
    });

  return c.body(null, 204);
});

friends.delete("/presence", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const db = drizzle(c.env.DB);
  await db.delete(userPresence).where(eq(userPresence.userId, session.user.id));

  return c.body(null, 204);
});

friends.post("/room-requests", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = roomRequestInputSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "Room request is invalid." }, 400);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const { friendId, source, roomId: existingRoomId } = parsed.data;
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const freshCutoff = new Date(nowMs - FRIEND_PRESENCE_FRESH_MS);
  const acceptedCutoff = new Date(nowMs - ROOM_REQUEST_ACCEPTED_MS);

  const [friendRows, presenceRows, existingOutgoing] = await Promise.all([
    db
      .select({
        id: user.id,
        name: user.name,
        username: user.username,
        displayUsername: user.displayUsername,
      })
      .from(friendship)
      .innerJoin(user, eq(friendship.friendId, user.id))
      .where(and(eq(friendship.userId, meId), eq(friendship.friendId, friendId)))
      .limit(1),
    db
      .select({ userId: userPresence.userId })
      .from(userPresence)
      .where(
        and(eq(userPresence.userId, friendId), gte(userPresence.updatedAt, freshCutoff)),
      )
      .limit(1),
    db
      .select({ id: roomRequest.id })
      .from(roomRequest)
      .where(
        and(
          eq(roomRequest.fromUserId, meId),
          or(
            and(isNull(roomRequest.acceptedAt), gt(roomRequest.expiresAt, now)),
            and(isNotNull(roomRequest.acceptedAt), gt(roomRequest.acceptedAt, acceptedCutoff)),
          ),
        ),
      )
      .limit(1),
  ]);

  const friendRow = friendRows[0];
  if (!friendRow) {
    return c.json({ error: "Friend not found." }, 404);
  }

  if (presenceRows.length === 0) {
    return c.json({ error: "That friend is offline." }, 409);
  }

  if (existingOutgoing.length > 0) {
    return c.json({ error: "You already have a room request waiting." }, 409);
  }

  const id = crypto.randomUUID();
  const expiresAtMs = nowMs + ROOM_REQUEST_TTL_MS;

  const insertResult = await c.env.DB.prepare(
    `INSERT INTO room_request (id, from_user_id, to_user_id, source, created_at, expires_at, room_id)
     SELECT ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (
       SELECT 1 FROM room_request
       WHERE from_user_id = ?
         AND ((accepted_at IS NULL AND expires_at > ?) OR (accepted_at IS NOT NULL AND accepted_at > ?))
     )`,
  )
    .bind(
      id,
      meId,
      friendId,
      source,
      nowMs,
      expiresAtMs,
      existingRoomId ?? null,
      meId,
      nowMs,
      nowMs - ROOM_REQUEST_ACCEPTED_MS,
    )
    .run();

  if ((insertResult.meta?.changes ?? 0) === 0) {
    return c.json({ error: "You already have a room request waiting." }, 409);
  }

  const request: OutgoingRoomRequest = {
    id,
    to: toPersonSummary(friendRow),
    source,
    expiresAt: expiresAtMs,
    roomId: null,
  };

  return c.json({ request }, 201);
});

friends.post("/room-requests/:id/accept", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const parsedId = roomRequestIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) return c.json({ error: "Room request not found." }, 404);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const requestId = parsedId.data;
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const freshCutoff = new Date(nowMs - FRIEND_PRESENCE_FRESH_MS);

  const [row] = await db
    .select()
    .from(roomRequest)
    .where(eq(roomRequest.id, requestId))
    .limit(1);

  if (!row) {
    return c.json({ error: "Room request not found." }, 404);
  }

  if (row.toUserId !== meId) {
    return c.json({ error: "Only the invited friend can accept." }, 403);
  }

  if (row.acceptedAt !== null) {
    return c.json({ error: "That request was already accepted." }, 409);
  }

  if (row.expiresAt.getTime() <= nowMs) {
    await db.delete(roomRequest).where(eq(roomRequest.id, row.id));
    return c.json({ error: "That request expired." }, 410);
  }

  const [stillFriends, requesterPresence] = await Promise.all([
    db
      .select({ friendId: friendship.friendId })
      .from(friendship)
      .where(and(eq(friendship.userId, meId), eq(friendship.friendId, row.fromUserId)))
      .limit(1),
    db
      .select({
        videoJson: userPresence.videoJson,
      })
      .from(userPresence)
      .where(
        and(eq(userPresence.userId, row.fromUserId), gte(userPresence.updatedAt, freshCutoff)),
      )
      .limit(1),
  ]);

  if (stillFriends.length === 0) {
    await db.delete(roomRequest).where(eq(roomRequest.id, row.id));
    return c.json({ error: "Friend not found." }, 404);
  }

  if (!requesterPresence[0]) {
    await db.delete(roomRequest).where(eq(roomRequest.id, row.id));
    return c.json({ error: "That request expired." }, 410);
  }

  // If inviting into an existing active room, just mark accepted and return its roomId.
  if (row.roomId) {
    const [updateExisting] = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE room_request
         SET accepted_at = ?
         WHERE id = ? AND to_user_id = ? AND accepted_at IS NULL AND expires_at > ?`,
      ).bind(nowMs, row.id, meId, nowMs),
      c.env.DB.prepare(
        `DELETE FROM room_request
         WHERE to_user_id = ? AND id != ? AND accepted_at IS NULL
           AND EXISTS (SELECT 1 FROM room_request WHERE id = ? AND accepted_at IS NOT NULL)`,
      ).bind(meId, row.id, row.id),
    ]);

    if ((updateExisting?.meta?.changes ?? 0) === 0) {
      return c.json({ error: "That request was already handled." }, 409);
    }

    return c.json({ roomId: row.roomId }, 200);
  }

  let video: Video | null = null;
  if (row.source === "sender") {
    video = parsePresenceVideo(requesterPresence[0].videoJson);
  } else {
    const [accepterPresence] = await db
      .select({ videoJson: userPresence.videoJson })
      .from(userPresence)
      .where(and(eq(userPresence.userId, meId), gte(userPresence.updatedAt, freshCutoff)))
      .limit(1);
    video = accepterPresence ? parsePresenceVideo(accepterPresence.videoJson) : null;
  }

  const [requester] = await db
    .select({ name: user.name })
    .from(user)
    .where(eq(user.id, row.fromUserId))
    .limit(1);

  const roomId = crypto.randomUUID();

  try {
    await c.env.ROOM.getByName(roomId).initialize({
      id: roomId,
      hostId: row.fromUserId,
      hostName: (requester?.name || "Host").slice(0, 60),
      video,
      positionSeconds: 0,
      playing: video !== null,
      rate: 1,
    });
  } catch (error) {
    console.error("room request initialize failed", error);
    return c.json({ error: "Could not start a room. Try again." }, 500);
  }

  const [updateResult] = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE room_request
       SET room_id = ?, accepted_at = ?
       WHERE id = ? AND to_user_id = ? AND accepted_at IS NULL AND expires_at > ?`,
    ).bind(roomId, nowMs, row.id, meId, nowMs),
    c.env.DB.prepare(
      `DELETE FROM room_request
       WHERE to_user_id = ? AND id != ? AND accepted_at IS NULL
         AND EXISTS (SELECT 1 FROM room_request WHERE id = ? AND accepted_at IS NOT NULL)`,
    ).bind(meId, row.id, row.id),
  ]);

  if ((updateResult?.meta?.changes ?? 0) === 0) {
    await c.env.ROOM.getByName(roomId)
      .closeByHost(row.fromUserId)
      .catch(() => {});
    return c.json({ error: "That request was already handled." }, 409);
  }

  return c.json({ roomId }, 200);
});

friends.delete("/room-requests/:id", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const parsedId = roomRequestIdSchema.safeParse(c.req.param("id"));
  if (!parsedId.success) return c.json({ error: "Room request not found." }, 404);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const requestId = parsedId.data;

  const [row] = await db
    .select()
    .from(roomRequest)
    .where(eq(roomRequest.id, requestId))
    .limit(1);

  if (!row) {
    return c.body(null, 204);
  }

  if (row.fromUserId !== meId && row.toUserId !== meId) {
    return c.json({ error: "You cannot dismiss this request." }, 403);
  }

  if (row.roomId !== null && row.fromUserId !== meId) {
    return c.json({ error: "Only the sender can dismiss this request." }, 403);
  }

  await db.delete(roomRequest).where(eq(roomRequest.id, row.id));
  return c.body(null, 204);
});

friends.delete("/:userId", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const parsedId = idParamSchema.safeParse(c.req.param("userId"));
  if (!parsedId.success) return c.json({ error: "Invalid user." }, 400);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const otherId = parsedId.data;

  await db.batch([
    db
      .delete(friendship)
      .where(
        or(
          and(eq(friendship.userId, meId), eq(friendship.friendId, otherId)),
          and(eq(friendship.userId, otherId), eq(friendship.friendId, meId)),
        ),
      ),
    db
      .delete(friendRequest)
      .where(
        or(
          and(eq(friendRequest.fromUserId, meId), eq(friendRequest.toUserId, otherId)),
          and(eq(friendRequest.fromUserId, otherId), eq(friendRequest.toUserId, meId)),
        ),
      ),
    db
      .delete(roomRequest)
      .where(
        and(
          isNull(roomRequest.roomId),
          or(
            and(eq(roomRequest.fromUserId, meId), eq(roomRequest.toUserId, otherId)),
            and(eq(roomRequest.fromUserId, otherId), eq(roomRequest.toUserId, meId)),
          ),
        ),
      ),
  ]);

  return c.body(null, 204);
});
