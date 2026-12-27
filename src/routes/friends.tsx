import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "../components/page-header";
import { UserAvatar } from "../components/user-avatar";
import {
  acceptFriendRequest,
  deleteFriendRequest,
  deleteRoomRequest,
  removeFriend,
  sendFriendRequest,
  sendRoomRequest,
  useFriendsQuery,
  type FriendSummary,
  type RoomRequestSource,
} from "../lib/friends";
import { useSession } from "../lib/session";

function initialOf(name: string, username: string) {
  return (name || username || "?").slice(0, 1).toUpperCase();
}

function statusOf(friend: FriendSummary) {
  if (!friend.online) return "Offline";
  if (friend.video) return `Watching ${friend.video.title}`;
  if (friend.inRoom) return "In a room";
  return "Online";
}

function FriendsPage() {
  const queryClient = useQueryClient();
  const { data: session, isPending: sessionPending } = useSession();
  const friends = useFriendsQuery();

  const [usernameInput, setUsernameInput] = useState("");
  const [addPending, setAddPending] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccess, setAddSuccess] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [choosingFriendId, setChoosingFriendId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  function setRowError(key: string, message: string | null) {
    setActionErrors((prev) => {
      const next = { ...prev };
      if (message) next[key] = message;
      else delete next[key];
      return next;
    });
  }

  async function refreshFriends() {
    await queryClient.invalidateQueries({ queryKey: ["friends"] });
  }

  async function submitAddFriend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = usernameInput.trim().replace(/^@+/, "");
    if (!cleaned || addPending) return;

    setAddPending(true);
    setAddError(null);
    setAddSuccess(null);

    try {
      await sendFriendRequest(cleaned);
      setUsernameInput("");
      setAddSuccess("Friend request sent.");
      await refreshFriends();
    } catch (cause) {
      setAddError(cause instanceof Error ? cause.message : "Could not send request.");
    } finally {
      setAddPending(false);
    }
  }

  async function handleAcceptRequest(userId: string) {
    setPendingAction(`accept:${userId}`);
    setRowError(`req:${userId}`, null);
    try {
      await acceptFriendRequest(userId);
      await refreshFriends();
    } catch (cause) {
      setRowError(
        `req:${userId}`,
        cause instanceof Error ? cause.message : "Could not accept request.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  async function handleDeleteRequest(userId: string) {
    setPendingAction(`delreq:${userId}`);
    setRowError(`req:${userId}`, null);
    try {
      await deleteFriendRequest(userId);
      await refreshFriends();
    } catch (cause) {
      setRowError(
        `req:${userId}`,
        cause instanceof Error ? cause.message : "Could not update request.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  async function handleRemoveFriend(userId: string) {
    setPendingAction(`remove:${userId}`);
    setRowError(`friend:${userId}`, null);
    try {
      await removeFriend(userId);
      setConfirmRemoveId(null);
      await refreshFriends();
    } catch (cause) {
      setRowError(
        `friend:${userId}`,
        cause instanceof Error ? cause.message : "Could not remove friend.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  async function handleSendRoomRequest(friendId: string, source: RoomRequestSource) {
    setPendingAction(`room:${friendId}`);
    setRowError(`friend:${friendId}`, null);
    try {
      await sendRoomRequest(friendId, source);
      setChoosingFriendId(null);
      await refreshFriends();
    } catch (cause) {
      setRowError(
        `friend:${friendId}`,
        cause instanceof Error ? cause.message : "Could not send room request.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  async function handleCancelRoomRequest(requestId: string, friendId: string) {
    setPendingAction(`cancel-room:${requestId}`);
    setRowError(`friend:${friendId}`, null);
    try {
      await deleteRoomRequest(requestId);
      await refreshFriends();
    } catch (cause) {
      setRowError(
        `friend:${friendId}`,
        cause instanceof Error ? cause.message : "Could not cancel room request.",
      );
    } finally {
      setPendingAction(null);
    }
  }

  const data = friends.data;
  const missingUsername = Boolean(data && data.username === null);
  const activeOutgoingRoom = data?.outgoingRoomRequests[0] ?? null;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <PageHeader
        eyebrow="Live presence"
        title="Friends"
        subtitle={
          data
            ? `${data.friends.filter((f) => f.online).length} online · ${data.friends.length} total`
            : "See what friends are watching and launch watch rooms together."
        }
      />

      {sessionPending && (
        <div role="status" aria-label="Loading friends" className="mt-8 motion-safe:animate-pulse">
          <div className="h-9 w-72 max-w-full rounded-lg bg-line" />
          <div className="mt-8 space-y-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <div className="size-9 rounded-full bg-line" />
                <div className="space-y-1.5">
                  <div className="h-4 w-36 rounded bg-line" />
                  <div className="h-3 w-48 rounded bg-line" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!sessionPending && !session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div
            className="max-w-[38ch] border border-subtle bg-surface p-6"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <h2 className="text-base font-semibold">Sign in to use friends</h2>
            <p className="mt-2 text-ink-soft">
              Add friends by username, see what they are watching live, and start rooms together.
            </p>
            <Link
              to="/sign-in"
              className="mt-4 inline-flex h-9 items-center rounded-[var(--radius-control)] bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {!sessionPending && session && friends.isPending && (
        <div role="status" aria-label="Loading friends" className="mt-8 motion-safe:animate-pulse">
          <div className="h-9 w-72 max-w-full rounded-lg bg-line" />
          <div className="mt-8 space-y-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <div className="size-9 rounded-full bg-line" />
                <div className="space-y-1.5">
                  <div className="h-4 w-36 rounded bg-line" />
                  <div className="h-3 w-48 rounded bg-line" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {!sessionPending && session && friends.isError && (
        <div role="alert" className="mt-8 text-sm">
          <p className="text-danger">{friends.error.message}</p>
          <button
            type="button"
            onClick={() => friends.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {!sessionPending && session && data && (
        <div className="mt-8 flex max-w-3xl flex-col gap-8">
          {missingUsername && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-sm">
              <p>Choose a username so friends can add you.</p>
              <Link
                to="/settings"
                search={{ tab: "profile" }}
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Choose username
              </Link>
            </div>
          )}

          <section aria-label="Add friend">
            <form onSubmit={submitAddFriend} className="flex flex-col gap-2">
              <label htmlFor="add-friend-username" className="text-[13px] font-semibold">
                Username
              </label>
              <div className="flex flex-wrap gap-2">
                <div className="flex h-9 w-64 min-w-0 max-w-full items-center rounded-lg border border-line bg-transparent px-3 text-sm transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">
                  <span aria-hidden className="select-none text-ink-soft">
                    @
                  </span>
                  <input
                    id="add-friend-username"
                    value={usernameInput}
                    onChange={(event) => {
                      setUsernameInput(event.target.value);
                      if (addError) setAddError(null);
                      if (addSuccess) setAddSuccess(null);
                    }}
                    disabled={missingUsername || addPending}
                    maxLength={24}
                    autoComplete="off"
                    placeholder="username"
                    className="min-w-0 flex-1 bg-transparent pl-0.5 text-sm outline-none disabled:opacity-60"
                  />
                </div>
                <button
                  type="submit"
                  disabled={missingUsername || addPending || usernameInput.trim().length === 0}
                  className="h-9 shrink-0 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {addPending ? "Sending…" : "Send request"}
                </button>
              </div>
            </form>

            {addSuccess && (
              <p role="status" className="mt-2 text-[13px] text-ink-soft">
                {addSuccess}
              </p>
            )}
            {addError && (
              <p role="alert" className="mt-2 text-[13px] text-danger">
                {addError}
              </p>
            )}
          </section>

          {data.incomingFriendRequests.length > 0 && (
            <section aria-label="Incoming friend requests">
              <h2 className="text-[12px] font-semibold text-ink-soft">Incoming requests</h2>
              <ul className="mt-2 divide-y divide-line">
                {data.incomingFriendRequests.map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        aria-hidden
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-frame text-sm font-semibold text-ink"
                      >
                        {initialOf(item.name, item.username)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.name}</p>
                        <p className="truncate text-[12px] text-ink-soft">@{item.username}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={missingUsername || pendingAction !== null}
                          onClick={() => handleAcceptRequest(item.id)}
                          className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={pendingAction !== null}
                          onClick={() => handleDeleteRequest(item.id)}
                          className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                    {actionErrors[`req:${item.id}`] && (
                      <p role="alert" className="mt-2 text-[13px] text-danger">
                        {actionErrors[`req:${item.id}`]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.outgoingFriendRequests.length > 0 && (
            <section aria-label="Outgoing friend requests">
              <h2 className="text-[12px] font-semibold text-ink-soft">Sent requests</h2>
              <ul className="mt-2 divide-y divide-line">
                {data.outgoingFriendRequests.map((item) => (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span
                        aria-hidden
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-ink/10 text-sm font-semibold text-ink"
                      >
                        {initialOf(item.name, item.username)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.name}</p>
                        <p className="truncate text-[12px] text-ink-soft">@{item.username}</p>
                      </div>
                      <button
                        type="button"
                        disabled={pendingAction !== null}
                        onClick={() => handleDeleteRequest(item.id)}
                        className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                      >
                        Cancel
                      </button>
                    </div>
                    {actionErrors[`req:${item.id}`] && (
                      <p role="alert" className="mt-2 text-[13px] text-danger">
                        {actionErrors[`req:${item.id}`]}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Friends list">
            <h2 className="text-[12px] font-semibold text-ink-soft">Your friends</h2>

            {data.friends.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">
                No friends yet. Add someone by username.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line">
                {data.friends.map((friend) => {
                  const waitingForThisFriend =
                    activeOutgoingRoom &&
                    activeOutgoingRoom.to.id === friend.id &&
                    activeOutgoingRoom.roomId === null;
                  const watchDisabled =
                    !friend.online ||
                    missingUsername ||
                    Boolean(activeOutgoingRoom) ||
                    pendingAction !== null;
                  const choosing = choosingFriendId === friend.id;
                  const confirmingRemove = confirmRemoveId === friend.id;

                  return (
                    <li key={friend.id} className="py-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="relative shrink-0">
                          <UserAvatar
                            userId={friend.id}
                            name={friend.name || friend.username}
                            avatarVersion={friend.avatarVersion}
                            size="md"
                          />
                          {friend.online && (
                            <span
                              aria-hidden
                              className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-online ring-2 ring-canvas"
                            />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <p className="truncate text-sm font-semibold">{friend.name}</p>
                            <span className="truncate text-[12px] text-ink-soft">
                              @{friend.username}
                            </span>
                          </div>
                          <p className="truncate text-[13px] text-ink-soft">{statusOf(friend)}</p>
                          {friend.online && friend.video?.channel && (
                            <p className="truncate text-[12px] text-ink-soft">
                              {friend.video.channel}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          {waitingForThisFriend ? (
                            <>
                              <span className="text-[13px] text-ink-soft">
                                Waiting for {friend.name}…
                              </span>
                              <button
                                type="button"
                                disabled={pendingAction !== null}
                                onClick={() =>
                                  handleCancelRoomRequest(activeOutgoingRoom.id, friend.id)
                                }
                                className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={watchDisabled}
                              onClick={() => {
                                setConfirmRemoveId(null);
                                setChoosingFriendId(choosing ? null : friend.id);
                              }}
                              className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Watch together
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={pendingAction !== null}
                            onClick={() => {
                              setChoosingFriendId(null);
                              setConfirmRemoveId(confirmingRemove ? null : friend.id);
                            }}
                            className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {choosing && !waitingForThisFriend && (
                        <div className="mt-3 rounded-lg border border-line px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={pendingAction !== null}
                              onClick={() => handleSendRoomRequest(friend.id, "sender")}
                              className="h-8 rounded-lg bg-accent px-3 text-[13px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                            >
                              Use my video
                            </button>
                            <button
                              type="button"
                              disabled={pendingAction !== null}
                              onClick={() => handleSendRoomRequest(friend.id, "accepter")}
                              className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                            >
                              Use {friend.name}&apos;s video
                            </button>
                            <button
                              type="button"
                              disabled={pendingAction !== null}
                              onClick={() => setChoosingFriendId(null)}
                              className="h-8 rounded-lg px-2.5 text-[13px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                            >
                              Cancel
                            </button>
                          </div>
                          <p className="mt-2 text-[12px] text-ink-soft">
                            If that side is not playing, the room starts empty.
                          </p>
                        </div>
                      )}

                      {confirmingRemove && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line px-3 py-2">
                          <span className="text-[13px] font-semibold">Remove friend?</span>
                          <button
                            type="button"
                            disabled={pendingAction !== null}
                            onClick={() => handleRemoveFriend(friend.id)}
                            className="h-8 rounded-lg bg-danger px-3 text-[13px] font-semibold text-panel transition-[filter] duration-150 hover:brightness-110 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
                          >
                            Remove
                          </button>
                          <button
                            type="button"
                            disabled={pendingAction !== null}
                            onClick={() => setConfirmRemoveId(null)}
                            className="h-8 rounded-lg border border-line px-3 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {actionErrors[`friend:${friend.id}`] && (
                        <p role="alert" className="mt-2 text-[13px] text-danger">
                          {actionErrors[`friend:${friend.id}`]}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/friends")({ component: FriendsPage });
