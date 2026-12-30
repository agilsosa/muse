import type {
  ControlMode,
  RoomChatMessage,
  RoomClientMessage,
  RoomConfig,
  RoomParticipant,
  RoomPlayback,
  RoomPlaybackInput,
  RoomQueueItem,
  RoomServerMessage,
  RoomSnapshot,
  RoomYou,
} from "../../../worker/room-types";
import { request } from "../api";
import type { Video } from "../search/search";

export type {
  ControlMode,
  RoomChatMessage,
  RoomClientMessage,
  RoomConfig,
  RoomParticipant,
  RoomPlayback,
  RoomPlaybackInput,
  RoomQueueItem,
  RoomServerMessage,
  RoomSnapshot,
  RoomYou,
};

export async function createRoom(input: {
  video: Video;
  positionSeconds?: number;
  playing?: boolean;
  rate?: number;
  queue?: Video[];
}): Promise<{ roomId: string }> {
  return request("/rooms", { method: "POST", body: JSON.stringify(input) });
}

export async function endRoom(roomId: string): Promise<void> {
  await request(`/rooms/${encodeURIComponent(roomId)}`, { method: "DELETE" });
}

export function roomSocketUrl(roomId: string) {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/rooms/${encodeURIComponent(roomId)}/ws`;
}

export function playbackPositionAt(playback: RoomPlayback, now = Date.now()) {
  if (!playback.playing) return Math.max(0, playback.positionSeconds);
  const elapsedSeconds = Math.max(0, (now - playback.updatedAt) / 1000);
  return Math.max(0, playback.positionSeconds + elapsedSeconds * playback.rate);
}
