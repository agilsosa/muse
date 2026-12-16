import { Hono } from "hono";
import { z } from "zod";
import { channelPage } from "./youtube/channel";

type Bindings = { Bindings: Env };

const idSchema = z.string().regex(/^[\w-]{10,64}$/);
const offsetSchema = z.coerce.number().int().min(0).max(500).default(0);

export const channels = new Hono<Bindings>();

channels.get("/:id", async (c) => {
  const id = idSchema.safeParse(c.req.param("id"));
  const offset = offsetSchema.safeParse(c.req.query("offset"));
  if (!id.success || !offset.success) return c.json({ error: "Channel not found." }, 404);

  try {
    const page = await channelPage(id.data, offset.data);
    if (!page) return c.json({ error: "Channel not found." }, 404);
    return c.json(page);
  } catch (error) {
    console.error("channel failed", error);
    return c.json({ error: "This channel is unavailable right now. Try again." }, 502);
  }
});
