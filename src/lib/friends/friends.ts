import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import type {
  FriendRequestSummary,
  FriendsResponse,
  FriendSummary,
  IncomingRoomRequest,
  OutgoingRoomRequest,
  PersonSummary,
  RoomRequestSource,
} from "../../../worker/friends-types";
import { request } from "../api";
import type { Video } from "../search/search";
import { useSession } from "../auth/session";

export type {
  FriendRequestSummary,
  FriendsResponse,
  FriendSummary,
  IncomingRoomRequest,
  OutgoingRoomRequest,
  PersonSummary,
  RoomRequestSource,
};

const HEARTBEAT_MS = 20_000;
const POLL_MS = 5_000;

export function friendsQuery() {
  return {
    queryKey: ["friends"] as const,
    queryFn: () => request<FriendsResponse>("/friends"),
  };
}

export function useFriendsQuery() {
  const { data: session } = useSession();
  return useQuery({
    ...friendsQuery(),
    enabled: Boolean(session),
    refetchInterval: POLL_MS,
  });
}

export async function sendFriendRequest(username: string): Promise<void> {
  await request<{ ok: true }>("/friends/requests", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export async function acceptFriendRequest(userId: string): Promise<void> {
  await request<{ friend: FriendSummary }>(
    `/friends/requests/${encodeURIComponent(userId)}/accept`,
    { method: "POST" },
  );
}

export async function deleteFriendRequest(userId: string): Promise<void> {
  await request<void>(`/friends/requests/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
}

export async function removeFriend(userId: string): Promise<void> {
  await request<void>(`/friends/${encodeURIComponent(userId)}`, {
    method: "DELETE",
  });
}

export async function sendRoomRequest(
  friendId: string,
  source: RoomRequestSource,
  roomId?: string,
): Promise<{ request: OutgoingRoomRequest }> {
  return request<{ request: OutgoingRoomRequest }>("/friends/room-requests", {
    method: "POST",
    body: JSON.stringify({ friendId, source, ...(roomId ? { roomId } : {}) }),
  });
}

export async function acceptRoomRequest(id: string): Promise<{ roomId: string }> {
  return request<{ roomId: string }>(
    `/friends/room-requests/${encodeURIComponent(id)}/accept`,
    { method: "POST" },
  );
}

export async function deleteRoomRequest(id: string): Promise<void> {
  await request<void>(`/friends/room-requests/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function sendPresence(input: {
  video: Video | null;
  inRoom: boolean;
}): Promise<void> {
  await request<void>("/friends/presence", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function clearPresence(): Promise<void> {
  try {
    await fetch("/api/friends/presence", { method: "DELETE" });
  } catch {
    // Best-effort cleanup on sign out.
  }
}

export function usePresenceHeartbeat(input: {
  video: Video | null;
  inRoom: boolean;
}): void {
  const { data: session } = useSession();
  const signedIn = Boolean(session);
  const videoKey = input.video ? JSON.stringify(input.video) : "";
  const inRoom = input.inRoom;

  useEffect(() => {
    if (!signedIn) return;

    const payload = {
      video: videoKey ? (JSON.parse(videoKey) as Video) : null,
      inRoom,
    };

    const beat = () => {
      void sendPresence(payload).catch(() => {});
    };

    beat();
    const timer = window.setInterval(beat, HEARTBEAT_MS);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        beat();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [signedIn, videoKey, inRoom]);
}
