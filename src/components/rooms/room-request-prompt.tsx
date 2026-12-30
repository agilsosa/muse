import { UsersThree } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  acceptRoomRequest,
  deleteRoomRequest,
  useFriendsQuery,
} from "../../lib/friends/friends";
import { useRoomSession } from "../../lib/rooms/room-session";
import { Button } from "../ui";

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
          .then(() => {
            void queryClient.invalidateQueries({ queryKey: ["friends"] });
          })
          .catch(() => {
            ackedRef.current.delete(id);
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

  const isPending = pendingId !== null;
  const errorMessage = errorState?.id === current.id ? errorState.message : null;
  const isActiveRoomInvite = Boolean(current.roomId);

  async function handleAccept(id: string) {
    if (pendingId !== null) return;
    setPendingId(id);
    setErrorState(null);

    try {
      const { roomId } = await acceptRoomRequest(id);
      setHiddenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
      void navigate({ to: "/rooms/$id", params: { id: roomId } });
    } catch (cause) {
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
    if (pendingId !== null) return;
    setPendingId(id);
    setErrorState(null);

    try {
      await deleteRoomRequest(id);
      setHiddenIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
    } catch (cause) {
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
      className="fixed inset-x-3 top-14 z-50 rounded-xl border border-subtle bg-elevated p-3.5 text-primary shadow-[var(--shadow-float)] wide:left-auto wide:right-4 wide:top-16 wide:w-96"
    >
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-subtle text-accent"
        >
          <UsersThree size={16} weight="fill" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">
            {isActiveRoomInvite
              ? `${current.from.name} invited you to their room`
              : `${current.from.name} wants to watch together`}
          </p>
          <p className="mt-0.5 text-[12px] text-secondary">
            {isActiveRoomInvite
              ? "Join their live room right now."
              : current.source === "accepter"
                ? "Using your current video"
                : "Using their current video"}
          </p>

          <div className="mt-2.5 flex items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={isPending}
              onClick={() => handleAccept(current.id)}
            >
              {isActiveRoomInvite ? "Join room" : "Accept"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={isPending}
              onClick={() => handleDecline(current.id)}
            >
              Decline
            </Button>
          </div>
        </div>
      </div>

      {errorMessage && (
        <p role="alert" className="mt-2 text-[12px] text-danger">
          {errorMessage}
        </p>
      )}
    </aside>
  );
}
