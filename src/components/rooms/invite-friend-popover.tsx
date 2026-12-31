import { Popover } from "@base-ui/react/popover";
import { Check, UserPlus } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { sendRoomRequest, useFriendsQuery } from "../../lib/friends/friends";
import { useSession } from "../../lib/auth/session";
import { Button } from "../ui";
import { UserAvatar } from "../settings/user-avatar";

export function InviteFriendPopover({ roomId }: { roomId: string }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const friends = useFriendsQuery();
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!session) return null;

  const online = (friends.data?.friends ?? []).filter((f) => f.online);

  async function invite(friendId: string) {
    setSendingId(friendId);
    setError(null);
    try {
      await sendRoomRequest(friendId, "sender", roomId);
      setSentIds((prev) => (prev.includes(friendId) ? prev : [...prev, friendId]));
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send invite.");
    } finally {
      setSendingId(null);
    }
  }

  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <Button size="sm" variant="primary">
            <UserPlus size={14} aria-hidden />
            Invite friend
          </Button>
        }
      />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Popover.Popup className="w-72 rounded-[var(--radius-card)] border border-subtle bg-elevated p-3 text-primary shadow-[var(--shadow-float)] outline-none transition-[opacity,transform] duration-150 data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:transition-none">
            <p className="text-[12px] font-semibold text-secondary">Invite online friends</p>

            {online.length === 0 ? (
              <p className="mt-2 text-[13px] text-secondary">
                No friends online right now. You can still share the invite link.
              </p>
            ) : (
              <ul className="mt-2 flex max-h-60 flex-col gap-1.5 overflow-y-auto">
                {online.map((friend) => {
                  const sent = sentIds.includes(friend.id);
                  return (
                    <li
                      key={friend.id}
                      className="flex items-center gap-2 rounded-[var(--radius-thumb)] border border-subtle bg-surface px-2.5 py-2"
                    >
                      <span className="relative shrink-0">
                        <UserAvatar
                          userId={friend.id}
                          name={friend.name || friend.username}
                          avatarVersion={friend.avatarVersion}
                          size="sm"
                        />
                        <span
                          aria-hidden
                          className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-online ring-2 ring-surface"
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-semibold text-primary">
                          {friend.name}
                        </p>
                        <p className="truncate text-[11px] text-secondary">@{friend.username}</p>
                      </div>
                      <Button
                        size="sm"
                        variant={sent ? "ghost" : "secondary"}
                        disabled={sendingId !== null || sent}
                        onClick={() => invite(friend.id)}
                      >
                        {sent ? (
                          <>
                            <Check size={12} weight="bold" aria-hidden />
                            Sent
                          </>
                        ) : sendingId === friend.id ? (
                          "Sending…"
                        ) : (
                          "Invite"
                        )}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}

            {error && (
              <p role="alert" className="mt-2 text-[12px] text-danger">
                {error}
              </p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
