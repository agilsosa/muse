import type { Video } from "./youtube/types";

export const FRIEND_PRESENCE_FRESH_MS = 90_000;
export const ROOM_REQUEST_TTL_MS = 120_000;
export const ROOM_REQUEST_ACCEPTED_MS = 300_000;

export type PersonSummary = {
  id: string;
  name: string;
  username: string;
  avatarVersion?: number;
};

export type FriendSummary = PersonSummary & {
  online: boolean;
  video: Video | null;
  inRoom: boolean;
};

export type FriendRequestSummary = PersonSummary & {
  createdAt: number;
};

export type RoomRequestSource = "sender" | "accepter";

export type IncomingRoomRequest = {
  id: string;
  from: PersonSummary;
  source: RoomRequestSource;
  expiresAt: number;
  roomId: string | null;
};

export type OutgoingRoomRequest = {
  id: string;
  to: PersonSummary;
  source: RoomRequestSource;
  expiresAt: number;
  roomId: string | null;
};

export type FriendsResponse = {
  username: string | null;
  friends: FriendSummary[];
  incomingFriendRequests: FriendRequestSummary[];
  outgoingFriendRequests: FriendRequestSummary[];
  incomingRoomRequests: IncomingRoomRequest[];
  outgoingRoomRequests: OutgoingRoomRequest[];
};
