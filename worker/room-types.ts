import type { Video } from "./youtube/types";

export const ROOM_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const ROOM_EMPTY_GRACE_MS = 15 * 60 * 1000;
export const ROOM_MAX_PARTICIPANTS = 20;
export const ROOM_MAX_QUEUE = 50;
export const ROOM_MAX_MESSAGES = 100;
export const ROOM_MAX_MESSAGE_LENGTH = 280;
export const ROOM_CHAT_RATE_LIMIT = 5;
export const ROOM_CHAT_RATE_WINDOW_MS = 10_000;
export const ROOM_MAX_STROKES = 120;
export const ROOM_MAX_STROKE_POINTS = 256;
export const ROOM_DRAW_RATE_LIMIT = 30;
export const ROOM_DRAW_RATE_WINDOW_MS = 10_000;
export const ROOM_DRAW_COLORS = [
  "#ff3b0e",
  "#facc15",
  "#22d3ee",
  "#a855f7",
  "#ffffff",
] as const;
export const ROOM_RATE_MIN = 0.25;
export const ROOM_RATE_MAX = 2;
export const ROOM_ENDED_CLOSE_CODE = 4001;

export type ControlMode = "host" | "everyone";

export type RoomConfig = {
  controlMode: ControlMode;
};

export type RoomPlayback = {
  video: Video | null;
  playing: boolean;
  positionSeconds: number;
  rate: number;
  updatedAt: number;
};

export type RoomPlaybackInput = Omit<RoomPlayback, "updatedAt">;

export type RoomParticipant = {
  id: string;
  userId: string | null;
  name: string;
  avatarVersion?: number;
  guest: boolean;
  isHost: boolean;
  canControl: boolean;
  canChat: boolean;
  joinedAt: number;
};

export type RoomChatMessage = {
  id: string;
  userId: string;
  name: string;
  text: string;
  sentAt: number;
};

export type RoomQueueItem = {
  id: string;
  video: Video;
  addedBy: string;
  addedByName: string;
  addedAt: number;
};

export type DrawingTool = "pen" | "arrow" | "circle";
export type DrawingSize = "thin" | "medium" | "thick";
export type DrawingColor = (typeof ROOM_DRAW_COLORS)[number];
export type DrawingPoint = [number, number];

export type RoomDrawingStroke = {
  id: string;
  userId: string;
  userName: string;
  tool: DrawingTool;
  color: DrawingColor;
  size: DrawingSize;
  points: DrawingPoint[];
  createdAt: number;
};

export type RoomYou = {
  id: string;
  name: string;
  guest: boolean;
  isHost: boolean;
  canControl: boolean;
  canChat: boolean;
};

export type RoomSnapshot = {
  id: string;
  hostId: string;
  hostName: string;
  createdAt: number;
  config: RoomConfig;
  playback: RoomPlayback;
  queue: RoomQueueItem[];
  participants: RoomParticipant[];
  messages: RoomChatMessage[];
  strokes: RoomDrawingStroke[];
  you: RoomYou;
};

export type RoomServerMessage =
  | { type: "snapshot"; room: RoomSnapshot; serverTime?: number }
  | {
      type: "state";
      hostId: string;
      config: RoomConfig;
      participants: RoomParticipant[];
      you: RoomYou;
    }
  | { type: "playback"; playback: RoomPlayback; actorId?: string; serverTime?: number }
  | { type: "queue"; queue: RoomQueueItem[] }
  | { type: "chat"; message: RoomChatMessage }
  | { type: "draw-stroke"; stroke: RoomDrawingStroke }
  | { type: "draw-remove"; strokeId: string }
  | { type: "draw-clear" }
  | { type: "error"; message: string };

export type RoomClientMessage =
  | { type: "chat"; text: string }
  | {
      type: "playback";
      video: Video | null;
      playing: boolean;
      positionSeconds: number;
      rate: number;
    }
  | { type: "control-mode"; mode: ControlMode }
  | {
      type: "permission";
      userId: string;
      permission: "control" | "chat";
      allowed: boolean;
    }
  | { type: "queue-add"; video: Video }
  | { type: "queue-remove"; itemId: string }
  | { type: "queue-move"; itemId: string; direction: "up" | "down" }
  | { type: "queue-play"; itemId: string }
  | {
      type: "draw-stroke";
      id: string;
      tool: DrawingTool;
      color: DrawingColor;
      size: DrawingSize;
      points: DrawingPoint[];
    }
  | { type: "draw-undo" }
  | { type: "draw-clear" };
