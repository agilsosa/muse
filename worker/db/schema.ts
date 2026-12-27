import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";
import type { RoomRequestSource } from "../friends-types";

export * from "./auth-schema";

export type PlaylistVisibility = "private" | "friends" | "unlisted";

export const playlist = sqliteTable(
  "playlist",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("coral"),
    visibility: text("visibility").$type<PlaylistVisibility>().notNull().default("private"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("playlist_userId_idx").on(table.userId)],
);

export const likedVideo = sqliteTable(
  "liked_video",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    videoId: text("video_id").notNull(),
    title: text("title").notNull(),
    channel: text("channel").notNull(),
    channelId: text("channel_id"),
    thumbnail: text("thumbnail"),
    duration: text("duration"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.videoId] })],
);

export const playlistItem = sqliteTable(
  "playlist_item",
  {
    playlistId: text("playlist_id")
      .notNull()
      .references(() => playlist.id, { onDelete: "cascade" }),
    videoId: text("video_id").notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    channel: text("channel").notNull(),
    channelId: text("channel_id"),
    thumbnail: text("thumbnail"),
    duration: text("duration"),
  },
  (table) => [primaryKey({ columns: [table.playlistId, table.videoId] })],
);

export const watchHistory = sqliteTable(
  "watch_history",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    videoId: text("video_id").notNull(),
    title: text("title").notNull(),
    channel: text("channel").notNull(),
    channelId: text("channel_id"),
    thumbnail: text("thumbnail"),
    duration: text("duration"),
    positionSeconds: real("position_seconds").notNull(),
    durationSeconds: real("duration_seconds").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.videoId] }),
    index("watch_history_user_updated_idx").on(table.userId, table.updatedAt),
  ],
);

export const recentSearch = sqliteTable(
  "recent_search",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    termKey: text("term_key").notNull(),
    term: text("term").notNull(),
    searchedAt: integer("searched_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.termKey] })],
);

export const friendship = sqliteTable(
  "friendship",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    friendId: text("friend_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.friendId] }),
    index("friendship_friendId_idx").on(table.friendId),
  ],
);

export const friendRequest = sqliteTable(
  "friend_request",
  {
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.fromUserId, table.toUserId] }),
    index("friend_request_toUserId_idx").on(table.toUserId),
  ],
);

export const userPresence = sqliteTable("user_presence", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  videoJson: text("video_json"),
  inRoom: integer("in_room", { mode: "boolean" }).notNull().default(false),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const roomRequest = sqliteTable(
  "room_request",
  {
    id: text("id").primaryKey(),
    fromUserId: text("from_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toUserId: text("to_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source").$type<RoomRequestSource>().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    roomId: text("room_id"),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("room_request_toUserId_idx").on(table.toUserId),
    index("room_request_fromUserId_idx").on(table.fromUserId),
  ],
);

export const subscription = sqliteTable(
  "subscription",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    channelId: text("channel_id").notNull(),
    name: text("name").notNull(),
    handle: text("handle"),
    thumbnail: text("thumbnail"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.channelId] }),
    index("subscription_user_created_idx").on(table.userId, table.createdAt),
  ],
);

export const recoveryCode = sqliteTable(
  "recovery_code",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("recovery_code_userId_idx").on(table.userId),
    index("recovery_code_user_hash_idx").on(table.userId, table.codeHash),
  ],
);

export type EnrollmentPurpose = "signup" | "recovery";

export const enrollmentTicket = sqliteTable(
  "enrollment_ticket",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    purpose: text("purpose").$type<EnrollmentPurpose>().notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    consumedAt: integer("consumed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("enrollment_ticket_userId_idx").on(table.userId)],
);

export const youtubeCache = sqliteTable(
  "youtube_cache",
  {
    cacheKey: text("cache_key").primaryKey(),
    payload: text("payload").notNull(),
    updatedAt: integer("updated_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
  },
  (table) => [index("youtube_cache_expiresAt_idx").on(table.expiresAt)],
);

export const recommendationReset = sqliteTable("recommendation_reset", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  resetAt: integer("reset_at", { mode: "timestamp_ms" }).notNull(),
});
