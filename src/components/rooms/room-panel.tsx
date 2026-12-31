import {
  CaretDown,
  CaretUp,
  ChatCircleText,
  Check,
  CrownSimple,
  PaperPlaneRight,
  Play,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ROOM_MAX_MESSAGE_LENGTH,
  ROOM_MAX_PARTICIPANTS,
  ROOM_MAX_QUEUE,
} from "../../../worker/room-types";
import { useRoomSession } from "../../lib/rooms/room-session";
import type { RoomParticipant, RoomQueueItem, RoomSnapshot } from "../../lib/rooms/rooms";
import { RoomChatMessageContent } from "./room-chat-message";
import { RoomVideoPicker } from "./room-video-picker";
import { Button, IconButton } from "../ui";
import { DurationBadge } from "../video/duration-badge";
import { UserAvatar } from "../settings/user-avatar";

export type RoomTab = "chat" | "queue" | "people";

function PermissionToggle({
  label,
  allowed,
  ariaLabel,
  onToggle,
}: {
  label: string;
  allowed: boolean;
  ariaLabel: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={allowed}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`flex h-7 items-center gap-1 rounded-[var(--radius-control)] border px-2 text-[11px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        allowed
          ? "border-accent bg-accent-subtle text-primary"
          : "border-strong bg-surface text-secondary hover:bg-hover hover:text-primary"
      }`}
    >
      {allowed ? <Check size={12} weight="bold" aria-hidden /> : <X size={12} aria-hidden />}
      {label}
    </button>
  );
}

function ChatTab({ room }: { room: RoomSnapshot }) {
  const { status, sendChat } = useRoomSession();
  const [draft, setDraft] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);
  const messageCount = room.messages.length;

  useEffect(() => {
    const list = messagesRef.current;
    if (list && pinnedRef.current) list.scrollTop = list.scrollHeight;
  }, [messageCount]);

  function handleScroll() {
    const list = messagesRef.current;
    if (!list) return;
    pinnedRef.current = list.scrollHeight - list.scrollTop - list.clientHeight < 48;
  }

  function scrollToBottomIfPinned() {
    const list = messagesRef.current;
    if (list && pinnedRef.current) list.scrollTop = list.scrollHeight;
  }

  function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || room.you.guest || !room.you.canChat || status !== "connected") return;
    if (sendChat(text)) setDraft("");
  }

  return (
    <>
      <div
        ref={messagesRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        aria-label="Room chat"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        {room.messages.length === 0 ? (
          <p className="text-[13px] leading-5 text-secondary">
            No messages yet.
            {room.you.guest
              ? " Sign in to join the chat."
              : room.you.canChat
                ? " Say hello."
                : ""}
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {room.messages.map((message) => (
              <li key={message.id} className="text-[13px] leading-5">
                <div className="flex items-baseline gap-1.5">
                  <span className="truncate text-[12px] font-semibold text-primary">
                    {message.name}
                  </span>
                  {message.userId === room.hostId && (
                    <CrownSimple
                      size={11}
                      weight="fill"
                      className="shrink-0 text-accent"
                      aria-label="Host"
                    />
                  )}
                </div>
                <RoomChatMessageContent
                  text={message.text}
                  onMediaLoad={scrollToBottomIfPinned}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      {room.you.guest ? (
        <div className="border-t border-subtle p-3 text-[12px] leading-5 text-secondary">
          Guests can watch and listen.{" "}
          <Link
            to="/sign-in"
            className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Sign in
          </Link>{" "}
          to chat and control playback.
        </div>
      ) : !room.you.canChat ? (
        <div role="status" className="border-t border-subtle p-3 text-[12px] leading-5 text-secondary">
          You&apos;re muted in this room. The host can unmute you.
        </div>
      ) : (
        <form onSubmit={submitChat} className="border-t border-subtle p-2.5">
          <label htmlFor="room-chat-input" className="sr-only">
            Message
          </label>
          <div className="flex items-center gap-2">
            <input
              id="room-chat-input"
              type="text"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={ROOM_MAX_MESSAGE_LENGTH}
              placeholder="Send a message"
              autoComplete="off"
              disabled={status !== "connected"}
              className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-strong bg-canvas px-3 text-[13px] text-primary placeholder:text-muted transition-colors duration-150 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
            <IconButton
              type="submit"
              variant="accent"
              size="lg"
              disabled={!draft.trim() || status !== "connected"}
              aria-label="Send message"
            >
              <PaperPlaneRight size={15} aria-hidden />
            </IconButton>
          </div>
          {draft.length > ROOM_MAX_MESSAGE_LENGTH - 40 && (
            <p className="mt-1 text-right text-[11px] tabular-nums text-muted">
              {draft.length} / {ROOM_MAX_MESSAGE_LENGTH}
            </p>
          )}
        </form>
      )}
    </>
  );
}

function QueueTab({ room }: { room: RoomSnapshot }) {
  const { status, sendQueueAdd, sendQueueMove, sendQueuePlay, sendQueueRemove } =
    useRoomSession();
  const canModify = !room.you.guest && status === "connected";
  const canPlay = room.you.canControl && status === "connected";
  const full = room.queue.length >= ROOM_MAX_QUEUE;

  function QueueItem({ item, index }: { item: RoomQueueItem; index: number }) {
    const { video } = item;
    return (
      <li className="flex flex-col gap-2 rounded-[var(--radius-thumb)] border border-subtle bg-canvas p-2">
        <div className="flex items-start gap-2.5">
          <div className="relative aspect-video w-20 shrink-0 overflow-hidden rounded-[var(--radius-thumb)] bg-hover">
            {video.thumbnail && (
              <img
                src={video.thumbnail}
                alt=""
                width={80}
                height={45}
                loading="lazy"
                className="size-full object-cover"
              />
            )}
            <DurationBadge duration={video.duration} size="sm" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[13px] font-semibold leading-4 text-primary">
              {video.title}
            </p>
            <p className="mt-1 truncate text-[11px] text-secondary">{video.channel}</p>
            <p className="truncate text-[11px] text-muted">Added by {item.addedByName}</p>
          </div>
        </div>

        {(canModify || canPlay) && (
          <div className="flex items-center gap-1">
            {canPlay && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => sendQueuePlay(item.id)}
                aria-label={`Play ${video.title} from the queue`}
              >
                <Play size={11} weight="fill" aria-hidden />
                Play now
              </Button>
            )}
            <span className="ml-auto flex items-center gap-0.5">
              {canModify && (
                <>
                  <IconButton
                    size="sm"
                    onClick={() => sendQueueMove(item.id, "up")}
                    disabled={index === 0}
                    aria-label={`Move ${video.title} up in the queue`}
                  >
                    <CaretUp size={14} aria-hidden />
                  </IconButton>
                  <IconButton
                    size="sm"
                    onClick={() => sendQueueMove(item.id, "down")}
                    disabled={index === room.queue.length - 1}
                    aria-label={`Move ${video.title} down in the queue`}
                  >
                    <CaretDown size={14} aria-hidden />
                  </IconButton>
                  <IconButton
                    size="sm"
                    onClick={() => sendQueueRemove(item.id)}
                    aria-label={`Remove ${video.title} from the queue`}
                  >
                    <X size={14} aria-hidden />
                  </IconButton>
                </>
              )}
            </span>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-semibold text-secondary">Shared queue</p>
        <span className="text-[11px] tabular-nums text-muted">
          {room.queue.length} / {ROOM_MAX_QUEUE}
        </span>
      </div>

      {room.you.guest ? (
        <p className="mt-2 text-[12px] leading-5 text-secondary">
          Guests can watch and listen. Sign in to add or change queued videos.
        </p>
      ) : full ? (
        <p className="mt-2 text-[12px] leading-5 text-secondary">
          The queue is full. Remove a video to add another.
        </p>
      ) : (
        <div className="mt-2.5">
          <RoomVideoPicker
            idPrefix="room-queue-video"
            openLabel="Add a video"
            placeholder="Search YouTube to add to the queue"
            hint="Pick a video to add it to the shared queue."
            onPick={(video) => sendQueueAdd(video)}
          />
        </div>
      )}

      {room.queue.length === 0 ? (
        <p className="mt-3 text-[13px] leading-5 text-secondary">
          The queue is empty. Add videos for everyone to watch next.
        </p>
      ) : (
        <ul aria-label="Room queue" className="mt-3 flex flex-col gap-2">
          {room.queue.map((item, index) => (
            <QueueItem key={item.id} item={item} index={index} />
          ))}
        </ul>
      )}
    </div>
  );
}

function PeopleTab({ room }: { room: RoomSnapshot }) {
  const { sendControlMode, sendPermission } = useRoomSession();

  function canManageParticipant(participant: RoomParticipant) {
    return (
      room.you.isHost &&
      !participant.isHost &&
      !participant.guest &&
      participant.userId !== null
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-secondary">
          <UsersThree size={15} aria-hidden />
          In the room
        </p>
        <span className="text-[11px] tabular-nums text-muted">
          {room.participants.length} / {ROOM_MAX_PARTICIPANTS}
        </span>
      </div>

      <ul className="mt-2.5 flex flex-col gap-2.5">
        {room.participants.map((participant) => {
          const userId = participant.userId;
          const canManage = canManageParticipant(participant);

          return (
            <li key={participant.id} className="flex flex-col gap-1.5">
              <div className="flex min-w-0 items-center gap-2 text-[13px]">
                <UserAvatar
                  userId={participant.userId}
                  name={participant.name || "Guest"}
                  avatarVersion={participant.avatarVersion}
                  size="sm"
                />
                <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                  {participant.name || "Guest"}
                </span>
                {participant.id === room.you.id && (
                  <span className="shrink-0 text-[11px] text-muted">You</span>
                )}
                {participant.guest && (
                  <span className="shrink-0 text-[11px] text-muted">Guest</span>
                )}
                {participant.isHost && (
                  <span className="flex shrink-0 items-center text-accent" title="Host">
                    <CrownSimple size={13} weight="fill" aria-hidden />
                    <span className="sr-only">Host</span>
                  </span>
                )}
              </div>

              {canManage && userId && (
                <div className="ml-9 flex flex-wrap items-center gap-1.5">
                  <PermissionToggle
                    label="Playback"
                    allowed={participant.canControl}
                    ariaLabel={`${
                      participant.canControl ? "Block" : "Allow"
                    } playback control for ${participant.name}`}
                    onToggle={() => sendPermission(userId, "control", !participant.canControl)}
                  />
                  <PermissionToggle
                    label="Chat"
                    allowed={participant.canChat}
                    ariaLabel={`${
                      participant.canChat ? "Mute" : "Unmute"
                    } ${participant.name} in chat`}
                    onToggle={() => sendPermission(userId, "chat", !participant.canChat)}
                  />
                </div>
              )}

              {!canManage && !participant.guest && !participant.canChat && (
                <span className="ml-9 text-[11px] text-muted">Muted</span>
              )}
            </li>
          );
        })}
      </ul>

      {room.you.isHost ? (
        <div className="mt-4 border-t border-subtle pt-3">
          <h3 className="text-[12px] font-semibold text-secondary">Default playback control</h3>
          <div
            role="group"
            aria-label="Default playback control permission"
            className="mt-2 grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              aria-pressed={room.config.controlMode === "host"}
              onClick={() => sendControlMode("host")}
              className={`h-8 rounded-lg border px-2 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                room.config.controlMode === "host"
                  ? "border-accent bg-accent-subtle text-primary"
                  : "border-strong bg-canvas text-secondary hover:bg-hover hover:text-primary"
              }`}
            >
              Host only
            </button>
            <button
              type="button"
              aria-pressed={room.config.controlMode === "everyone"}
              onClick={() => sendControlMode("everyone")}
              className={`h-8 rounded-lg border px-2 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                room.config.controlMode === "everyone"
                  ? "border-accent bg-accent-subtle text-primary"
                  : "border-strong bg-canvas text-secondary hover:bg-hover hover:text-primary"
              }`}
            >
              Everyone signed in
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 border-t border-subtle pt-3 text-[12px] leading-5 text-secondary">
          {room.you.guest
            ? "Guests can watch and listen. Sign in to chat and control playback."
            : room.you.canControl
              ? "You can control playback and chat."
              : "Only the host and people they choose can control playback."}
        </p>
      )}
    </div>
  );
}

export function RoomPanel({ room }: { room: RoomSnapshot }) {
  const [tab, setTab] = useState<RoomTab>("chat");
  const [seen, setSeen] = useState<{ roomId: string; messageId: string } | null>(null);
  const lastMessageId = room.messages.at(-1)?.id ?? null;
  const chatVisible = tab === "chat";

  useEffect(() => {
    if (!lastMessageId || !chatVisible) return;
    setSeen((current) =>
      current?.roomId === room.id && current.messageId === lastMessageId
        ? current
        : { roomId: room.id, messageId: lastMessageId },
    );
  }, [room.id, lastMessageId, chatVisible]);

  const seenMessageId = seen?.roomId === room.id ? seen.messageId : null;
  const seenIndex = seenMessageId
    ? room.messages.findIndex((message) => message.id === seenMessageId)
    : -1;
  const chatUnread = chatVisible
    ? 0
    : seenIndex >= 0
      ? room.messages.length - 1 - seenIndex
      : room.messages.length;

  const tabs: { id: RoomTab; label: string; count: number }[] = [
    { id: "chat", label: "Chat", count: chatUnread },
    { id: "queue", label: "Queue", count: room.queue.length },
    { id: "people", label: "People", count: room.participants.length },
  ];

  return (
    <section
      aria-label="Room panel"
      className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-[var(--radius-card)] border border-subtle bg-surface wide:min-h-0"
    >
      <div
        role="tablist"
        aria-label="Room sections"
        className="flex shrink-0 items-center gap-1 border-b border-subtle p-1.5"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              id={`room-tab-${item.id}`}
              aria-selected={active}
              aria-controls={`room-panel-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-control)] px-2 text-[12px] font-semibold transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                active
                  ? "bg-accent-subtle text-primary"
                  : "text-secondary hover:bg-hover hover:text-primary"
              }`}
            >
              {item.id === "chat" ? (
                <ChatCircleText size={14} aria-hidden />
              ) : item.id === "people" ? (
                <UsersThree size={14} aria-hidden />
              ) : (
                <Play size={13} aria-hidden />
              )}
              {item.label}
              {item.count > 0 && (
                <span className="text-[11px] tabular-nums opacity-75">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`room-panel-${tab}`}
        aria-labelledby={`room-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        {tab === "chat" ? (
          <ChatTab room={room} />
        ) : tab === "queue" ? (
          <QueueTab room={room} />
        ) : (
          <PeopleTab room={room} />
        )}
      </div>
    </section>
  );
}
