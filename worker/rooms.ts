import { Hono, type Context } from "hono";
import { z } from "zod";
import { createAuth } from "./auth";
import { createRoomSchema } from "./db/room-schema";

type Bindings = { Bindings: Env };

const roomIdSchema = z.uuid();

async function readSession(c: Context<Bindings>) {
  return createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
}

function roomIdOf(c: Context<Bindings>) {
  const parsed = roomIdSchema.safeParse(c.req.param("id"));
  return parsed.success ? parsed.data : null;
}

export const rooms = new Hono<Bindings>();

rooms.post("/", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to start a room." }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = createRoomSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "That room could not be started." }, 400);

  const id = crypto.randomUUID();
  const { video = null, positionSeconds = 0, playing, rate = 1, queue } = parsed.data;

  try {
    await c.env.ROOM.getByName(id).initialize({
      id,
      hostId: session.user.id,
      hostName: (session.user.name || "Host").slice(0, 60),
      video,
      positionSeconds,
      playing: playing ?? video !== null,
      rate,
      queue,
    });
  } catch (error) {
    console.error("room create failed", error);
    return c.json({ error: "Could not start a room. Try again." }, 500);
  }

  return c.json({ roomId: id }, 201);
});

rooms.get("/:id/ws", async (c) => {
  const id = roomIdOf(c);
  if (!id) return c.json({ error: "Room not found or already ended." }, 404);

  if (c.req.header("Upgrade")?.toLowerCase() !== "websocket") {
    return c.json({ error: "Expected a WebSocket connection." }, 426);
  }

  const session = await readSession(c);
  const headers = new Headers(c.req.raw.headers);
  headers.delete("x-muse-user-id");
  headers.delete("x-muse-user-name");
  headers.delete("x-muse-user-avatar-version");

  if (session?.user) {
    headers.set("x-muse-user-id", session.user.id);
    headers.set("x-muse-user-name", encodeURIComponent((session.user.name || "Signed in").slice(0, 60)));
    const rawAvatarVersion = (session.user as { avatarVersion?: number | null }).avatarVersion;
    if (typeof rawAvatarVersion === "number" && Number.isFinite(rawAvatarVersion) && rawAvatarVersion >= 0) {
      headers.set("x-muse-user-avatar-version", String(Math.floor(rawAvatarVersion)));
    }
  }

  const request = new Request(c.req.raw, { headers });
  return c.env.ROOM.getByName(id).fetch(request);
});

rooms.delete("/:id", async (c) => {
  const session = await readSession(c);
  if (!session?.user) return c.json({ error: "Sign in to manage this room." }, 401);

  const id = roomIdOf(c);
  if (!id) return c.json({ error: "Room not found or already ended." }, 404);

  const result = await c.env.ROOM.getByName(id).closeByHost(session.user.id);
  if (result === "not_found") {
    return c.json({ error: "Room not found or already ended." }, 404);
  }
  if (result === "forbidden") {
    return c.json({ error: "Only the host can end this room." }, 403);
  }

  return c.json({ ok: true });
});
