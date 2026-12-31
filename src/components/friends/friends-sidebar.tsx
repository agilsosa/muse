import { Dialog } from "@base-ui/react/dialog";
import { Popover } from "@base-ui/react/popover";
import { CaretDown, CaretRight, Play, UsersThree, X } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  sendRoomRequest,
  useFriendsQuery,
  type FriendSummary,
  type RoomRequestSource,
} from "../../lib/friends/friends";
import { usePlayerSession } from "../../lib/player/player-session";
import { useRoomSession } from "../../lib/rooms/room-session";
import { useSession } from "../../lib/auth/session";
import { Button, IconButton } from "../ui";
import { UserAvatar } from "../settings/user-avatar";

function friendSubtext(friend: FriendSummary) {
  if (friend.video) return `Watching ${friend.video.title}`;
  if (friend.inRoom) return "In a room";
  return "Online";
}

function FriendQuickPopover({
  friend,
  onDone,
}: {
  friend: FriendSummary;
  onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const { play } = usePlayerSession();
  const { room } = useRoomSession();
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function invite(source: RoomRequestSource, activeRoomId?: string) {
    setPending(true);
    setError(null);
    setStatus(null);
    try {
      await sendRoomRequest(friend.id, source, activeRoomId);
      setStatus("Invite sent.");
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
      onDone?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send invite.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="min-w-0">
        <p className="truncate text-[13px] font-semibold text-primary">{friend.name}</p>
        <p className="truncate text-[11px] text-secondary">@{friend.username}</p>
        <p className="mt-1 line-clamp-2 text-[12px] text-secondary">{friendSubtext(friend)}</p>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-subtle pt-2">
        {room ? (
          <Button
            size="sm"
            variant="primary"
            disabled={pending}
            onClick={() => invite("sender", room.id)}
            className="w-full"
          >
            Invite to current room
          </Button>
        ) : (
          <>
            <Button
              size="sm"
              variant="primary"
              disabled={pending}
              onClick={() => invite("sender")}
              className="w-full"
            >
              Watch together (my video)
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => invite("accepter")}
              className="w-full"
            >
              Watch together (their video)
            </Button>
          </>
        )}

        {friend.video && !room && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              if (friend.video) play(friend.video);
              onDone?.();
            }}
            className="w-full"
          >
            <Play size={13} weight="fill" aria-hidden />
            Play their video solo
          </Button>
        )}
      </div>

      {status && (
        <p role="status" className="text-[12px] text-secondary">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function FriendsSidebarSection() {
  const { data: session } = useSession();
  const friends = useFriendsQuery();
  const [open, setOpen] = useState(true);

  if (!session) return null;

  const online = (friends.data?.friends ?? []).filter((f) => f.online);
  const incomingCount = friends.data?.incomingFriendRequests.length ?? 0;

  return (
    <div className="mt-5 border-t border-subtle pt-4">
      <div className="flex items-center justify-between px-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          className="flex items-center gap-1 text-[11px] font-semibold text-muted transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {open ? <CaretDown size={11} aria-hidden /> : <CaretRight size={11} aria-hidden />}
          <span>Friends online</span>
          {online.length > 0 && (
            <span className="ml-0.5 tabular-nums text-secondary">({online.length})</span>
          )}
        </button>

        <Link
          to="/friends"
          className="text-[11px] font-semibold text-muted transition-colors duration-150 hover:text-primary"
        >
          {incomingCount > 0 ? `${incomingCount} req` : "Manage"}
        </Link>
      </div>

      {open && (
        <div className="mt-1.5">
          {online.length === 0 ? (
            <p className="px-2.5 py-1 text-[12px] text-muted">No friends online right now.</p>
          ) : (
            <ul className="flex flex-col gap-0.5">
              {online.slice(0, 6).map((friend) => (
                <li key={friend.id}>
                  <Popover.Root>
                    <Popover.Trigger className="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2 py-1.5 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-popup-open:bg-hover">
                      <span className="relative shrink-0">
                        <UserAvatar
                          userId={friend.id}
                          name={friend.name || friend.username}
                          avatarVersion={friend.avatarVersion}
                          size="sm"
                        />
                        <span
                          aria-hidden
                          className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-online ring-2 ring-sidebar"
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-semibold text-primary">
                          {friend.name}
                        </span>
                        <span className="block truncate text-[11px] text-secondary">
                          {friendSubtext(friend)}
                        </span>
                      </span>
                    </Popover.Trigger>
                    <Popover.Portal>
                      <Popover.Positioner side="right" align="start" sideOffset={8} className="z-50">
                        <Popover.Popup className="w-64 rounded-[var(--radius-card)] border border-subtle bg-elevated text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
                          <FriendQuickPopover friend={friend} />
                        </Popover.Popup>
                      </Popover.Positioner>
                    </Popover.Portal>
                  </Popover.Root>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function FriendsMobileDrawerButton() {
  const { data: session } = useSession();
  const friends = useFriendsQuery();
  const [open, setOpen] = useState(false);

  if (!session) return null;

  const online = (friends.data?.friends ?? []).filter((f) => f.online);
  const incomingCount = friends.data?.incomingFriendRequests.length ?? 0;

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={`Online friends (${online.length})`}
        className="relative inline-flex h-8 items-center gap-1 rounded-[var(--radius-control)] px-2 text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent wide:hidden"
      >
        <UsersThree size={18} aria-hidden />
        {online.length > 0 && (
          <span className="text-[11px] font-semibold tabular-nums text-primary">
            {online.length}
          </span>
        )}
        {incomingCount > 0 && (
          <span aria-hidden className="size-1.5 rounded-full bg-accent" />
        )}
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/45 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup className="fixed inset-x-0 bottom-0 z-50 flex max-h-[75dvh] flex-col overflow-hidden rounded-t-2xl border-t border-subtle bg-elevated shadow-[var(--shadow-float)]">
          <div className="flex shrink-0 items-center justify-between border-b border-subtle px-4 py-3">
            <Dialog.Title className="text-base font-semibold text-primary">
              Friends online ({online.length})
            </Dialog.Title>
            <div className="flex items-center gap-2">
              <Link
                to="/friends"
                onClick={() => setOpen(false)}
                className="text-[12px] font-semibold text-accent hover:underline"
              >
                All friends
              </Link>
              <Dialog.Close
                render={
                  <IconButton size="sm" aria-label="Close friends drawer">
                    <X size={16} aria-hidden />
                  </IconButton>
                }
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {online.length === 0 ? (
              <p className="py-6 text-center text-sm text-secondary">
                No friends are online right now.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {online.map((friend) => (
                  <li
                    key={friend.id}
                    className="overflow-hidden rounded-xl border border-subtle bg-surface"
                  >
                    <FriendQuickPopover friend={friend} onDone={() => setOpen(false)} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
