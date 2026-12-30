import { DurableObject } from "cloudflare:workers";
import { clientMessageSchema } from "./db/room-schema";
import {
  ROOM_CHAT_RATE_LIMIT,
  ROOM_CHAT_RATE_WINDOW_MS,
  ROOM_DRAW_RATE_LIMIT,
  ROOM_DRAW_RATE_WINDOW_MS,
  ROOM_EMPTY_GRACE_MS,
  ROOM_ENDED_CLOSE_CODE,
  ROOM_MAX_AGE_MS,
  ROOM_MAX_MESSAGES,
  ROOM_MAX_PARTICIPANTS,
  ROOM_MAX_QUEUE,
  ROOM_MAX_STROKES,
  ROOM_RATE_MAX,
  ROOM_RATE_MIN,
  type ControlMode,
  type DrawingColor,
  type DrawingPoint,
  type DrawingSize,
  type DrawingTool,
  type RoomChatMessage,
  type RoomDrawingStroke,
  type RoomParticipant,
  type RoomPlayback,
  type RoomQueueItem,
  type RoomServerMessage,
  type RoomSnapshot,
  type RoomYou,
} from "./room-types";
import type { Video } from "./youtube/types";

type MetaRow = {
  room_id: string;
  host_id: string;
  host_name: string;
  created_at: number;
  control_mode: ControlMode;
  empty_since: number | null;
};

type PlaybackRow = {
  video_json: string | null;
  playing: number;
  position_seconds: number;
  rate: number;
  updated_at: number;
};

type ChatRow = {
  id: string;
  user_id: string;
  name: string;
  text: string;
  sent_at: number;
};

type QueueRow = {
  id: string;
  video_json: string;
  added_by: string;
  added_by_name: string;
  added_at: number;
  position: number;
};

type PermissionRow = {
  user_id: string;
  can_control: number | null;
  can_chat: number | null;
};

type DrawingStrokeRow = {
  id: string;
  user_id: string;
  user_name: string;
  tool: DrawingTool;
  color: DrawingColor;
  size: DrawingSize;
  points_json: string;
  created_at: number;
};

type Permission = {
  canControl: boolean | null;
  canChat: boolean | null;
};

type Permissions = Map<string, Permission>;

type ConnectionState = {
  id: string;
  userId: string | null;
  name: string;
  avatarVersion?: number;
  guest: boolean;
  joinedAt: number;
  chatTimes: number[];
  drawTimes?: number[];
};

export type CreateRoomOptions = {
  id: string;
  hostId: string;
  hostName: string;
  video: Video | null;
  positionSeconds?: number;
  playing?: boolean;
  rate?: number;
  queue?: Video[];
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function isOpen(socket: WebSocket) {
  return socket.readyState === 1;
}

export class Room extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS meta (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          room_id TEXT NOT NULL,
          host_id TEXT NOT NULL,
          host_name TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          control_mode TEXT NOT NULL DEFAULT 'host',
          empty_since INTEGER
        );
        CREATE TABLE IF NOT EXISTS playback (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          video_json TEXT,
          playing INTEGER NOT NULL DEFAULT 0,
          position_seconds REAL NOT NULL DEFAULT 0,
          rate REAL NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chat (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          text TEXT NOT NULL,
          sent_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS chat_sent_at_idx ON chat(sent_at);
        CREATE TABLE IF NOT EXISTS permissions (
          user_id TEXT PRIMARY KEY,
          can_control INTEGER,
          can_chat INTEGER
        );
        CREATE TABLE IF NOT EXISTS queue (
          id TEXT PRIMARY KEY,
          video_json TEXT NOT NULL,
          added_by TEXT NOT NULL,
          added_by_name TEXT NOT NULL,
          added_at INTEGER NOT NULL,
          position INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS queue_position_idx ON queue(position);
        CREATE TABLE IF NOT EXISTS drawing_strokes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          user_name TEXT NOT NULL,
          tool TEXT NOT NULL,
          color TEXT NOT NULL,
          size TEXT NOT NULL,
          points_json TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS drawing_strokes_created_at_idx ON drawing_strokes(created_at);
      `);
    });
  }

  async initialize(options: CreateRoomOptions): Promise<void> {
    if (this.meta()) throw new Error("Room already exists");

    const now = Date.now();
    const hasVideo = options.video !== null;
    const playing = hasVideo && options.playing !== false;
    const positionSeconds = clamp(options.positionSeconds ?? 0, 0, 24 * 60 * 60);
    const rate = clamp(options.rate ?? 1, ROOM_RATE_MIN, ROOM_RATE_MAX);

    this.ctx.storage.sql.exec(
      `INSERT INTO meta (id, room_id, host_id, host_name, created_at, control_mode, empty_since)
       VALUES (1, ?, ?, ?, ?, 'host', ?)`,
      options.id,
      options.hostId,
      options.hostName,
      now,
      now,
    );
    this.ctx.storage.sql.exec(
      `INSERT INTO playback (id, video_json, playing, position_seconds, rate, updated_at)
       VALUES (1, ?, ?, ?, ?, ?)`,
      options.video ? JSON.stringify(options.video) : null,
      playing ? 1 : 0,
      positionSeconds,
      rate,
      now,
    );

    const initialQueue = (options.queue ?? []).slice(0, ROOM_MAX_QUEUE);
    for (let i = 0; i < initialQueue.length; i += 1) {
      this.ctx.storage.sql.exec(
        `INSERT INTO queue (id, video_json, added_by, added_by_name, added_at, position)
         VALUES (?, ?, ?, ?, ?, ?)`,
        crypto.randomUUID(),
        JSON.stringify(initialQueue[i]),
        options.hostId,
        options.hostName,
        now,
        i + 1,
      );
    }

    await this.ctx.storage.setAlarm(now + ROOM_EMPTY_GRACE_MS);
  }

  async closeByHost(userId: string): Promise<"ok" | "forbidden" | "not_found"> {
    const meta = this.meta();
    if (!meta) return "not_found";
    if (meta.host_id !== userId) return "forbidden";
    await this.endRoom();
    return "ok";
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return Response.json({ error: "Expected a WebSocket connection." }, { status: 426 });
    }

    const meta = this.meta();
    if (!meta) {
      return Response.json({ error: "Room not found or already ended." }, { status: 404 });
    }

    const now = Date.now();
    if (now >= meta.created_at + ROOM_MAX_AGE_MS) {
      await this.endRoom();
      return Response.json({ error: "This room has ended." }, { status: 404 });
    }

    if (this.activeSockets().length >= ROOM_MAX_PARTICIPANTS) {
      return Response.json({ error: "This room is full." }, { status: 409 });
    }

    const userIdHeader = request.headers.get("x-muse-user-id")?.trim() ?? "";
    const userId = userIdHeader ? userIdHeader.slice(0, 64) : null;

    let name = "";
    const encodedName = request.headers.get("x-muse-user-name") ?? "";
    try {
      name = decodeURIComponent(encodedName).trim().slice(0, 60);
    } catch {
      name = "";
    }

    if (!userId) {
      name = "Guest";
    } else if (!name) {
      name = "Signed in";
    }

    const rawAvatarVersion = Number(request.headers.get("x-muse-user-avatar-version") ?? "0");
    const avatarVersion =
      Number.isFinite(rawAvatarVersion) && rawAvatarVersion >= 0 ? Math.floor(rawAvatarVersion) : 0;

    const state: ConnectionState = {
      id: crypto.randomUUID(),
      userId,
      name,
      avatarVersion,
      guest: userId === null,
      joinedAt: now,
      chatTimes: [],
      drawTimes: [],
    };

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(state);

    this.ctx.storage.sql.exec("UPDATE meta SET empty_since = NULL WHERE id = 1");
    await this.ctx.storage.setAlarm(meta.created_at + ROOM_MAX_AGE_MS);

    this.send(server, { type: "snapshot", room: this.snapshot(meta, state), serverTime: Date.now() });
    this.broadcastState(meta, server);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== "string") {
      this.sendError(ws, "That message could not be sent.");
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(message);
    } catch {
      this.sendError(ws, "That message could not be sent.");
      return;
    }

    const parsed = clientMessageSchema.safeParse(payload);
    if (!parsed.success) {
      this.sendError(ws, "That message could not be sent.");
      return;
    }

    const state = this.stateOf(ws);
    const meta = this.meta();
    if (!state || !meta) {
      this.closeSocket(ws, 1000, "Room ended");
      return;
    }

    const now = Date.now();
    if (now >= meta.created_at + ROOM_MAX_AGE_MS) {
      await this.endRoom();
      return;
    }

    const incoming = parsed.data;

    if (incoming.type === "chat") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to chat.");
        return;
      }

      if (!this.canChat(meta, state, this.permissionMap())) {
        this.sendError(ws, "You're muted in this room. The host can unmute you.");
        return;
      }

      const recent = state.chatTimes.filter((time) => now - time < ROOM_CHAT_RATE_WINDOW_MS);
      if (recent.length >= ROOM_CHAT_RATE_LIMIT) {
        this.sendError(ws, "You're sending messages too quickly. Wait a moment.");
        return;
      }

      const chat: RoomChatMessage = {
        id: crypto.randomUUID(),
        userId: state.userId,
        name: state.name,
        text: incoming.text,
        sentAt: now,
      };

      this.ctx.storage.sql.exec(
        "INSERT INTO chat (id, user_id, name, text, sent_at) VALUES (?, ?, ?, ?, ?)",
        chat.id,
        chat.userId,
        chat.name,
        chat.text,
        chat.sentAt,
      );
      this.ctx.storage.sql.exec(
        `DELETE FROM chat WHERE id NOT IN (
          SELECT id FROM chat ORDER BY sent_at DESC, rowid DESC LIMIT ?
        )`,
        ROOM_MAX_MESSAGES,
      );

      state.chatTimes = [...recent, now];
      ws.serializeAttachment(state);
      this.broadcast({ type: "chat", message: chat });
      return;
    }

    if (incoming.type === "playback") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to control playback.");
        return;
      }

      if (!this.canControl(meta, state, this.permissionMap())) {
        this.sendError(ws, "You do not have permission to control playback in this room.");
        return;
      }

      const previous = this.playback();
      const playback: RoomPlayback = {
        video: incoming.video,
        playing: incoming.playing && incoming.video !== null,
        positionSeconds: clamp(incoming.positionSeconds, 0, 24 * 60 * 60),
        rate: clamp(incoming.rate, ROOM_RATE_MIN, ROOM_RATE_MAX),
        updatedAt: now,
      };

      this.ctx.storage.sql.exec(
        `UPDATE playback
         SET video_json = ?, playing = ?, position_seconds = ?, rate = ?, updated_at = ?
         WHERE id = 1`,
        playback.video ? JSON.stringify(playback.video) : null,
        playback.playing ? 1 : 0,
        playback.positionSeconds,
        playback.rate,
        playback.updatedAt,
      );

      this.broadcast({ type: "playback", playback, actorId: state.id, serverTime: now });
      if (playback.playing || playback.video?.id !== previous.video?.id) {
        this.clearDrawingsAndBroadcast();
      }
      return;
    }

    if (incoming.type === "queue-add") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to add videos to the queue.");
        return;
      }

      if (this.queueRows().length >= ROOM_MAX_QUEUE) {
        this.sendError(ws, `The queue is full. It holds up to ${ROOM_MAX_QUEUE} videos.`);
        return;
      }

      const rows = this.queueRows();
      const position = rows.reduce((max, row) => Math.max(max, row.position), 0) + 1;
      const id = crypto.randomUUID();
      this.ctx.storage.sql.exec(
        `INSERT INTO queue (id, video_json, added_by, added_by_name, added_at, position)
         VALUES (?, ?, ?, ?, ?, ?)`,
        id,
        JSON.stringify(incoming.video),
        state.userId,
        state.name,
        now,
        position,
      );

      const current = this.playback();
      if (!current.video && this.canControl(meta, state, this.permissionMap())) {
        const playback: RoomPlayback = {
          video: incoming.video,
          playing: true,
          positionSeconds: 0,
          rate: current.rate,
          updatedAt: now,
        };
        this.ctx.storage.sql.exec(
          `UPDATE playback
           SET video_json = ?, playing = 1, position_seconds = 0, rate = ?, updated_at = ?
           WHERE id = 1`,
          JSON.stringify(playback.video),
          playback.rate,
          playback.updatedAt,
        );
        this.ctx.storage.sql.exec("DELETE FROM queue WHERE id = ?", id);
        this.broadcast({ type: "queue", queue: this.queue() });
        this.broadcast({ type: "playback", playback, serverTime: now });
        this.clearDrawingsAndBroadcast();
        return;
      }

      this.broadcast({ type: "queue", queue: this.queue() });
      return;
    }

    if (incoming.type === "queue-remove") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to change the queue.");
        return;
      }

      const exists = this.queueRows().some((row) => row.id === incoming.itemId);
      if (!exists) {
        this.sendError(ws, "That video is no longer in the queue.");
        return;
      }
      this.ctx.storage.sql.exec("DELETE FROM queue WHERE id = ?", incoming.itemId);
      this.broadcast({ type: "queue", queue: this.queue() });
      return;
    }

    if (incoming.type === "queue-move") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to change the queue.");
        return;
      }

      const rows = this.queueRows();
      const index = rows.findIndex((row) => row.id === incoming.itemId);
      if (index < 0) {
        this.sendError(ws, "That video is no longer in the queue.");
        return;
      }
      const targetIndex = incoming.direction === "up" ? index - 1 : index + 1;
      const other = rows[targetIndex];
      if (!other) return;

      const item = rows[index];
      this.ctx.storage.sql.exec(
        "UPDATE queue SET position = ? WHERE id = ?",
        other.position,
        item.id,
      );
      this.ctx.storage.sql.exec(
        "UPDATE queue SET position = ? WHERE id = ?",
        item.position,
        other.id,
      );
      this.broadcast({ type: "queue", queue: this.queue() });
      return;
    }

    if (incoming.type === "queue-play") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to control playback.");
        return;
      }

      if (!this.canControl(meta, state, this.permissionMap())) {
        this.sendError(ws, "You do not have permission to control playback in this room.");
        return;
      }

      const row = this.queueRows().find((candidate) => candidate.id === incoming.itemId);
      if (!row) {
        this.sendError(ws, "That video is no longer in the queue.");
        return;
      }

      let video: Video;
      try {
        video = JSON.parse(row.video_json) as Video;
      } catch {
        this.sendError(ws, "That video could not be played.");
        return;
      }

      const current = this.playback();
      const playback: RoomPlayback = {
        video,
        playing: true,
        positionSeconds: 0,
        rate: current.rate,
        updatedAt: now,
      };
      this.ctx.storage.sql.exec("DELETE FROM queue WHERE id = ?", row.id);
      this.ctx.storage.sql.exec(
        `UPDATE playback
         SET video_json = ?, playing = 1, position_seconds = 0, rate = ?, updated_at = ?
         WHERE id = 1`,
        JSON.stringify(playback.video),
        playback.rate,
        playback.updatedAt,
      );
      this.broadcast({ type: "queue", queue: this.queue() });
      this.broadcast({ type: "playback", playback, serverTime: now });
      this.clearDrawingsAndBroadcast();
      return;
    }

    if (incoming.type === "draw-stroke") {
      if (state.guest || !state.userId) {
        this.sendError(ws, "Guests can watch and listen. Sign in to draw.");
        return;
      }

      if (!this.canChat(meta, state, this.permissionMap())) {
        this.sendError(ws, "You're muted in this room. The host can unmute you.");
        return;
      }

      const currentPlayback = this.playback();
      if (!currentPlayback.video || currentPlayback.playing) {
        return;
      }

      const recentDraws = (state.drawTimes ?? []).filter(
        (time) => now - time < ROOM_DRAW_RATE_WINDOW_MS,
      );
      if (recentDraws.length >= ROOM_DRAW_RATE_LIMIT) {
        this.sendError(ws, "You're drawing too quickly. Wait a moment.");
        return;
      }

      const stroke: RoomDrawingStroke = {
        id: incoming.id,
        userId: state.userId,
        userName: state.name,
        tool: incoming.tool,
        color: incoming.color,
        size: incoming.size,
        points: incoming.points,
        createdAt: now,
      };

      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO drawing_strokes
         (id, user_id, user_name, tool, color, size, points_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        stroke.id,
        stroke.userId,
        stroke.userName,
        stroke.tool,
        stroke.color,
        stroke.size,
        JSON.stringify(stroke.points),
        stroke.createdAt,
      );
      this.ctx.storage.sql.exec(
        `DELETE FROM drawing_strokes WHERE id NOT IN (
          SELECT id FROM drawing_strokes ORDER BY created_at DESC, rowid DESC LIMIT ?
        )`,
        ROOM_MAX_STROKES,
      );

      state.drawTimes = [...recentDraws, now];
      ws.serializeAttachment(state);
      this.broadcast({ type: "draw-stroke", stroke });
      return;
    }

    if (incoming.type === "draw-undo") {
      if (state.guest || !state.userId) return;
      if (!this.canChat(meta, state, this.permissionMap())) return;

      const latest = this.ctx.storage.sql
        .exec<{ id: string }>(
          "SELECT id FROM drawing_strokes WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
          state.userId,
        )
        .toArray()[0];

      if (!latest) return;
      this.ctx.storage.sql.exec("DELETE FROM drawing_strokes WHERE id = ?", latest.id);
      this.broadcast({ type: "draw-remove", strokeId: latest.id });
      return;
    }

    if (incoming.type === "draw-clear") {
      if (state.guest || !state.userId) return;
      if (!this.canChat(meta, state, this.permissionMap())) return;
      this.clearDrawingsAndBroadcast();
      return;
    }

    if (!state.userId || state.userId !== meta.host_id) {
      this.sendError(ws, "Only the host can change room permissions.");
      return;
    }

    if (incoming.type === "control-mode") {
      this.ctx.storage.sql.exec(
        "UPDATE meta SET control_mode = ? WHERE id = 1",
        incoming.mode,
      );
      this.ctx.storage.sql.exec("UPDATE permissions SET can_control = NULL");
      const next = this.meta();
      if (next) this.broadcastState(next);
      return;
    }

    if (incoming.userId === meta.host_id) {
      this.sendError(ws, "The host always has full access.");
      return;
    }

    const target = this.activeSockets()
      .map((socket) => this.stateOf(socket))
      .find((candidate) => candidate?.userId === incoming.userId);
    if (!target) {
      this.sendError(ws, "That person is no longer in the room.");
      return;
    }

    this.ctx.storage.sql.exec(
      "INSERT OR IGNORE INTO permissions (user_id, can_control, can_chat) VALUES (?, NULL, NULL)",
      incoming.userId,
    );
    if (incoming.permission === "control") {
      this.ctx.storage.sql.exec(
        "UPDATE permissions SET can_control = ? WHERE user_id = ?",
        incoming.allowed ? 1 : 0,
        incoming.userId,
      );
    } else {
      this.ctx.storage.sql.exec(
        "UPDATE permissions SET can_chat = ? WHERE user_id = ?",
        incoming.allowed ? 1 : 0,
        incoming.userId,
      );
    }
    this.broadcastState(meta);
  }

  async webSocketClose(
    ws: WebSocket,
    code: number,
    reason: string,
    _wasClean: boolean,
  ): Promise<void> {
    const meta = this.meta();
    if (meta) {
      const remaining = this.activeSockets().filter((socket) => socket !== ws);
      if (remaining.length === 0) {
        const now = Date.now();
        const emptySince = meta.empty_since ?? now;
        this.ctx.storage.sql.exec(
          "UPDATE meta SET empty_since = ? WHERE id = 1",
          emptySince,
        );
        await this.ctx.storage.setAlarm(
          Math.min(emptySince + ROOM_EMPTY_GRACE_MS, meta.created_at + ROOM_MAX_AGE_MS),
        );
      } else {
        this.broadcastState(meta, ws);
      }
    }

    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      this.closeSocket(ws, code, reason);
    } else {
      this.closeSocket(ws);
    }
  }

  async webSocketError(ws: WebSocket, _error: unknown): Promise<void> {
    this.closeSocket(ws, 1011, "Connection error");
  }

  async alarm(): Promise<void> {
    const meta = this.meta();
    if (!meta) return;

    const now = Date.now();
    const maxAgeAt = meta.created_at + ROOM_MAX_AGE_MS;
    if (now >= maxAgeAt) {
      await this.endRoom();
      return;
    }

    if (this.activeSockets().length === 0) {
      const emptySince = meta.empty_since ?? now;
      if (meta.empty_since === null) {
        this.ctx.storage.sql.exec(
          "UPDATE meta SET empty_since = ? WHERE id = 1",
          emptySince,
        );
      }
      const emptyAt = emptySince + ROOM_EMPTY_GRACE_MS;
      if (now >= emptyAt) {
        await this.endRoom();
        return;
      }
      await this.ctx.storage.setAlarm(Math.min(emptyAt, maxAgeAt));
      return;
    }

    if (meta.empty_since !== null) {
      this.ctx.storage.sql.exec("UPDATE meta SET empty_since = NULL WHERE id = 1");
    }
    await this.ctx.storage.setAlarm(maxAgeAt);
  }

  private async endRoom() {
    for (const socket of this.ctx.getWebSockets()) {
      this.closeSocket(socket, ROOM_ENDED_CLOSE_CODE, "Room ended");
    }
    this.ctx.storage.sql.exec("DELETE FROM drawing_strokes");
    this.ctx.storage.sql.exec("DELETE FROM chat");
    this.ctx.storage.sql.exec("DELETE FROM queue");
    this.ctx.storage.sql.exec("DELETE FROM permissions");
    this.ctx.storage.sql.exec("DELETE FROM playback");
    this.ctx.storage.sql.exec("DELETE FROM meta");
    await this.ctx.storage.deleteAlarm();
  }

  private meta(): MetaRow | null {
    return (
      this.ctx.storage.sql
        .exec<MetaRow>(
          "SELECT room_id, host_id, host_name, created_at, control_mode, empty_since FROM meta WHERE id = 1",
        )
        .toArray()[0] ?? null
    );
  }

  private playback(): RoomPlayback {
    const row = this.ctx.storage.sql
      .exec<PlaybackRow>(
        "SELECT video_json, playing, position_seconds, rate, updated_at FROM playback WHERE id = 1",
      )
      .toArray()[0];

    if (!row) {
      return {
        video: null,
        playing: false,
        positionSeconds: 0,
        rate: 1,
        updatedAt: Date.now(),
      };
    }

    let video: Video | null = null;
    if (row.video_json) {
      try {
        video = JSON.parse(row.video_json) as Video;
      } catch {
        video = null;
      }
    }

    return {
      video,
      playing: Boolean(row.playing),
      positionSeconds: row.position_seconds,
      rate: row.rate,
      updatedAt: row.updated_at,
    };
  }

  private messages(): RoomChatMessage[] {
    return this.ctx.storage.sql
      .exec<ChatRow>(
        "SELECT id, user_id, name, text, sent_at FROM chat ORDER BY sent_at ASC, rowid ASC LIMIT ?",
        ROOM_MAX_MESSAGES,
      )
      .toArray()
      .map((row) => ({
        id: row.id,
        userId: row.user_id,
        name: row.name,
        text: row.text,
        sentAt: row.sent_at,
      }));
  }

  private queueRows(): QueueRow[] {
    return this.ctx.storage.sql
      .exec<QueueRow>(
        "SELECT id, video_json, added_by, added_by_name, added_at, position FROM queue ORDER BY position ASC, added_at ASC, rowid ASC",
      )
      .toArray();
  }

  private queue(): RoomQueueItem[] {
    const items: RoomQueueItem[] = [];
    for (const row of this.queueRows()) {
      let video: Video;
      try {
        video = JSON.parse(row.video_json) as Video;
      } catch {
        continue;
      }
      items.push({
        id: row.id,
        video,
        addedBy: row.added_by,
        addedByName: row.added_by_name,
        addedAt: row.added_at,
      });
    }
    return items;
  }

  private permissionMap(): Permissions {
    const permissions: Permissions = new Map();
    const rows = this.ctx.storage.sql
      .exec<PermissionRow>("SELECT user_id, can_control, can_chat FROM permissions")
      .toArray();

    for (const row of rows) {
      permissions.set(row.user_id, {
        canControl: row.can_control === null ? null : Boolean(row.can_control),
        canChat: row.can_chat === null ? null : Boolean(row.can_chat),
      });
    }
    return permissions;
  }

  private canControl(meta: MetaRow, state: ConnectionState, permissions: Permissions) {
    if (!state.userId) return false;
    if (state.userId === meta.host_id) return true;
    const override = permissions.get(state.userId)?.canControl;
    if (override !== null && override !== undefined) return override;
    return meta.control_mode === "everyone";
  }

  private canChat(meta: MetaRow, state: ConnectionState, permissions: Permissions) {
    if (!state.userId) return false;
    if (state.userId === meta.host_id) return true;
    const override = permissions.get(state.userId)?.canChat;
    return override ?? true;
  }

  private participants(meta: MetaRow, permissions: Permissions): RoomParticipant[] {
    const participants: RoomParticipant[] = [];
    for (const socket of this.activeSockets()) {
      const state = this.stateOf(socket);
      if (!state) continue;
      participants.push({
        id: state.id,
        userId: state.userId,
        name: state.name,
        avatarVersion: state.avatarVersion ?? 0,
        guest: state.guest,
        isHost: Boolean(state.userId && state.userId === meta.host_id),
        canControl: this.canControl(meta, state, permissions),
        canChat: this.canChat(meta, state, permissions),
        joinedAt: state.joinedAt,
      });
    }
    return participants;
  }

  private you(meta: MetaRow, state: ConnectionState, permissions: Permissions): RoomYou {
    const isHost = Boolean(state.userId && state.userId === meta.host_id);
    return {
      id: state.id,
      name: state.name,
      guest: state.guest,
      isHost,
      canControl: this.canControl(meta, state, permissions),
      canChat: this.canChat(meta, state, permissions),
    };
  }

  private drawingStrokes(): RoomDrawingStroke[] {
    const rows = this.ctx.storage.sql
      .exec<DrawingStrokeRow>(
        "SELECT id, user_id, user_name, tool, color, size, points_json, created_at FROM drawing_strokes ORDER BY created_at ASC, rowid ASC LIMIT ?",
        ROOM_MAX_STROKES,
      )
      .toArray();

    const strokes: RoomDrawingStroke[] = [];
    for (const row of rows) {
      let points: DrawingPoint[];
      try {
        points = JSON.parse(row.points_json) as DrawingPoint[];
      } catch {
        continue;
      }
      strokes.push({
        id: row.id,
        userId: row.user_id,
        userName: row.user_name,
        tool: row.tool,
        color: row.color,
        size: row.size,
        points,
        createdAt: row.created_at,
      });
    }
    return strokes;
  }

  private clearDrawingsAndBroadcast() {
    const count = this.ctx.storage.sql
      .exec<{ count: number }>("SELECT COUNT(*) AS count FROM drawing_strokes")
      .toArray()[0]?.count;
    if (!count) return;
    this.ctx.storage.sql.exec("DELETE FROM drawing_strokes");
    this.broadcast({ type: "draw-clear" });
  }

  private snapshot(meta: MetaRow, state: ConnectionState): RoomSnapshot {
    const permissions = this.permissionMap();
    return {
      id: meta.room_id,
      hostId: meta.host_id,
      hostName: meta.host_name,
      createdAt: meta.created_at,
      config: { controlMode: meta.control_mode },
      playback: this.playback(),
      queue: this.queue(),
      participants: this.participants(meta, permissions),
      messages: this.messages(),
      strokes: this.drawingStrokes(),
      you: this.you(meta, state, permissions),
    };
  }

  private activeSockets(): WebSocket[] {
    return this.ctx.getWebSockets().filter(isOpen);
  }

  private stateOf(socket: WebSocket): ConnectionState | null {
    const state = socket.deserializeAttachment() as ConnectionState | null;
    if (!state || typeof state.id !== "string") return null;
    if (typeof state.userId !== "string" && state.userId !== null) return null;
    return state;
  }

  private send(socket: WebSocket, message: RoomServerMessage) {
    try {
      if (isOpen(socket)) socket.send(JSON.stringify(message));
    } catch {
      // The close handler will clean up a socket that dropped mid-send.
    }
  }

  private sendError(socket: WebSocket, message: string) {
    this.send(socket, { type: "error", message });
  }

  private broadcast(message: RoomServerMessage, exclude?: WebSocket) {
    for (const socket of this.activeSockets()) {
      if (socket === exclude) continue;
      this.send(socket, message);
    }
  }

  private broadcastState(meta: MetaRow, exclude?: WebSocket) {
    const permissions = this.permissionMap();
    const participants = this.participants(meta, permissions);
    for (const socket of this.activeSockets()) {
      if (socket === exclude) continue;
      const state = this.stateOf(socket);
      if (!state) continue;
      this.send(socket, {
        type: "state",
        hostId: meta.host_id,
        config: { controlMode: meta.control_mode },
        participants,
        you: this.you(meta, state, permissions),
      });
    }
  }

  private closeSocket(socket: WebSocket, code?: number, reason?: string) {
    try {
      if (code !== undefined) socket.close(code, reason);
      else socket.close();
    } catch {
      // Already closing.
    }
  }
}
