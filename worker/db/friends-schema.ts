import { z } from "zod";
import { videoSchema } from "./room-schema";

export const friendRequestInputSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(24)
    .regex(/^[a-z0-9_]+$/),
});

export const presenceInputSchema = z.object({
  video: videoSchema.nullable(),
  inRoom: z.boolean(),
});

export const idParamSchema = z.string().trim().min(1).max(128);

export const roomRequestIdSchema = z.uuid();

export const roomRequestInputSchema = z.object({
  friendId: z.string().trim().min(1).max(128),
  source: z.enum(["sender", "accepter"]),
  roomId: z.uuid().optional(),
});
