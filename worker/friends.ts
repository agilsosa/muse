import { and, eq, gte, inArray, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono, type Context } from "hono";
import { createAuth } from "./auth";
import { friendRequest, friendship, user, userPresence } from "./db/schema";
import {
  friendRequestInputSchema,
  idParamSchema,
  presenceInputSchema,
} from "./friends-schema";
import {
  FRIEND_PRESENCE_FRESH_MS,
  type FriendRequestSummary,
  type FriendsResponse,
  type FriendSummary,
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

function toPersonSummary(row: {
  id: string;
  name: string;
  username: string | null;
  displayUsername: string | null;
}): PersonSummary {
  return {
    id: row.id,
    name: row.name,
    username: row.displayUsername ?? row.username ?? "",
  };
}

export const friends = new Hono<Bindings>();

friends.get("/", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to use friends." }, 401);

  const db = drizzle(c.env.DB);
  const meId = session.user.id;
  const freshCutoff = new Date(Date.now() - FRIEND_PRESENCE_FRESH_MS);

  const [meRows, friendRows, incomingRows, outgoingRows] = await Promise.all([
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
        createdAt: friendRequest.createdAt,
      })
      .from(friendRequest)
      .innerJoin(user, eq(friendRequest.toUserId, user.id))
      .where(eq(friendRequest.fromUserId, meId)),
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

  const meRow = meRows[0];
  const response: FriendsResponse = {
    username: meRow?.username ? (meRow.displayUsername ?? meRow.username) : null,
    friends: friendSummaries,
    incomingFriendRequests,
    outgoingFriendRequests,
    incomingRoomRequests: [],
    outgoingRoomRequests: [],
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
  ]);

  return c.body(null, 204);
});
