import { z } from "zod";
import {
  ROOM_DRAW_COLORS,
  ROOM_MAX_MESSAGE_LENGTH,
  ROOM_MAX_QUEUE,
  ROOM_MAX_STROKE_POINTS,
  ROOM_RATE_MAX,
  ROOM_RATE_MIN,
} from "../room-types";

const maxPlaybackSeconds = 24 * 60 * 60;

export const videoSchema = z.object({
  id: z.string().regex(/^[\w-]{11}$/),
  title: z.string().trim().min(1).max(200),
  channel: z.string().trim().max(200),
  channelId: z.string().regex(/^[\w-]{10,64}$/).nullable(),
  thumbnail: z
    .string()
    .max(500)
    .refine((value) => /^https?:\/\//.test(value), "Invalid thumbnail URL")
    .nullable(),
  duration: z.string().max(20).nullable(),
});

const playbackFields = {
  video: videoSchema.nullable(),
  playing: z.boolean(),
  positionSeconds: z.number().finite().min(0).max(maxPlaybackSeconds),
  rate: z.number().finite().min(ROOM_RATE_MIN).max(ROOM_RATE_MAX),
};

export const createRoomSchema = z.object({
  video: videoSchema.nullable().optional(),
  positionSeconds: z.number().finite().min(0).max(maxPlaybackSeconds).optional(),
  playing: z.boolean().optional(),
  rate: z.number().finite().min(ROOM_RATE_MIN).max(ROOM_RATE_MAX).optional(),
  queue: z.array(videoSchema).max(ROOM_MAX_QUEUE).optional(),
});

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("chat"),
    text: z.string().trim().min(1).max(ROOM_MAX_MESSAGE_LENGTH),
  }),
  z.object({
    type: z.literal("playback"),
    ...playbackFields,
  }),
  z.object({
    type: z.literal("control-mode"),
    mode: z.enum(["host", "everyone"]),
  }),
  z.object({
    type: z.literal("permission"),
    userId: z.string().trim().min(1).max(128),
    permission: z.enum(["control", "chat"]),
    allowed: z.boolean(),
  }),
  z.object({
    type: z.literal("queue-add"),
    video: videoSchema,
  }),
  z.object({
    type: z.literal("queue-remove"),
    itemId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal("queue-move"),
    itemId: z.string().trim().min(1).max(64),
    direction: z.enum(["up", "down"]),
  }),
  z.object({
    type: z.literal("queue-play"),
    itemId: z.string().trim().min(1).max(64),
  }),
  z.object({
    type: z.literal("draw-stroke"),
    id: z.string().trim().min(1).max(64),
    tool: z.enum(["pen", "arrow", "circle"]),
    color: z.enum(ROOM_DRAW_COLORS),
    size: z.enum(["thin", "medium", "thick"]),
    points: z
      .array(z.tuple([z.number().finite().min(0).max(1), z.number().finite().min(0).max(1)]))
      .min(2)
      .max(ROOM_MAX_STROKE_POINTS),
  }),
  z.object({
    type: z.literal("draw-undo"),
  }),
  z.object({
    type: z.literal("draw-clear"),
  }),
]);
