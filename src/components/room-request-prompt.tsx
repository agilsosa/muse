import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  acceptRoomRequest,
  deleteRoomRequest,
  useFriendsQuery,
} from "../lib/friends";
import { useRoomSession } from "../lib/room-session";

export function RoomRequestAlerts() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { activeRoomId, room } = useRoomSession();
  const friends = useFriendsQuery();

  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{ id: string; message: string } | null>(null);

  const handledRef = useRef<Set<string>>(new Set());
  const ackedRef = useRef<Set<string>>(new Set());

  const outgoingAccepted =
    friends.data?.outgoingRoomRequests.find((item) => item.roomId !== null) ?? null;

  useEffect(() => {
    if (!outgoingAccepted || !outgoingAccepted.roomId) return;

    const { id, roomId } = outgoingAccepted;

    if (activeRoomId === roomId || room?.id === roomId) {
      if (!ackedRef.current.has(id)) {
        ackedRef.current.add(id);
        void deleteRoomRequest(id)
          .catch(() => {})
          .finally(() => {
            void queryClient.invalidateQueries({ queryKey: ["friends"] });
          });
      }
      return;
    }

    const key = `${id}:${roomId}`;
    if (!handledRef.current.has(key)) {
      handledRef.current.add(key);
      void navigate({ to: "/rooms/$id", params: { id: roomId } });
    }
  }, [outgoingAccepted, activeRoomId, room?.id, navigate, queryClient]);

  const current =
    friends.data?.incomingRoomRequests.find((item) => !hiddenIds.includes(item.id)) ?? null;

  if (!current) return null;

  const isPending = pendingId === current.id;
  const errorMessage = errorState?.id === current.id ? errorState.message : null;

  async function handleAccept(id: string) {
    setPendingId(id);
    setErrorState(null);
    setHiddenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

    try {
      const { roomId } = await acceptRoomRequest(id);
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
      void navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch (cause) {
      setHiddenIds((prev) => prev.filter((item) => item !== id));
      setErrorState({
        id,
        message: cause instanceof Error ? cause.message : "Could not accept request.",
      });
      void queryClient.invalidateQueries({ queryKey: ["friends"] });
    } finally {
      setPendingId(null);
    }
  }

  async function handleDecline(id: string) {
    setPendingId(id);
    setErrorState(null);
    setHiddenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));

    try {
      await deleteRoomRequest(id);
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
    } catch (cause) {
      setHiddenIds((prev) => prev.filter((item) => item !== id));
      setErrorState({
        id,
        message: cause instanceof Error ? cause.message : "Could not decline request.",
      });
    } finally {
      setPendingId(null);
    }
  }

  return (
    <aside
      role="region"
      aria-label="Room invitation"
      className="fixed bottom-20 left-2 right-2 z-50 rounded-xl border border-line bg-panel px-4 py-3 text-ink transition-opacity duration-150 wide:bottom-auto wide:left-1/2 wide:right-auto wide:top-4 wide:w-[26rem] wide:-translate-x-1/2"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {current.from.name} wants to watch together
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">
            {current.source === "accepter" ? "Using your video" : "Using their video"}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleAccept(current.id)}
            className="h-8 rounded-lg bg-frame px-3 text-[13px] font-semibold transition-[filter] duration-150 hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Accept
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => handleDecline(current.id)}
            className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Decline
          </button>
        </div>
      </div>

      {errorMessage && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {errorMessage}
        </p>
      )}
    </aside>
  );
}
