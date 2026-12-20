import {
  CaretDown,
  CaretUp,
  ChatCircleText,
  Check,
  CrownSimple,
  DoorOpen,
  PaperPlaneRight,
  Play,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRoomSession } from "../lib/room-session";
import type { RoomParticipant, RoomQueueItem, RoomSnapshot } from "../lib/rooms";
import {
  ROOM_MAX_MESSAGE_LENGTH,
  ROOM_MAX_PARTICIPANTS,
  ROOM_MAX_QUEUE,
} from "../../worker/room-types";
import { RoomPlayer } from "./room-player";
import { RoomVideoPicker } from "./room-video-picker";

const smallButton =
  "flex h-7 shrink-0 items-center gap-1 rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-50";

const permissionToggle =
  "flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

const queueIconButton =
  "grid size-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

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
      className={`${permissionToggle} ${
        allowed ? "border-ink/30 bg-frame text-ink" : "border-line text-ink-soft"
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
  const messageCount = room.messages.length;

  useEffect(() => {
    const list = messagesRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messageCount]);

  function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || room.you.guest || !room.you.canChat || status !== "connected") return;
    if (sendChat(text)) setDraft("");
  }

  const recent = room.messages.slice(-8);

  return (
    <>
      <div
        ref={messagesRef}
        role="log"
        aria-live="polite"
        aria-label="Room chat"
        className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5"
      >
        {room.messages.length === 0 ? (
          <p className="text-[13px] leading-5 text-ink-soft">
            No messages yet.
            {room.you.guest
              ? " Sign in to join the chat."
              : room.you.canChat
                ? " Say hello."
                : ""}
          </p>
        ) : (
          <>
            {room.messages.length > recent.length && (
              <p className="mb-2 text-[11px] text-ink-soft">
                Showing the latest {recent.length} messages.
              </p>
            )}
            <ul className="flex flex-col gap-2.5">
              {recent.map((message) => (
                <li key={message.id} className="text-[13px] leading-5">
                  <div className="flex items-baseline gap-1.5">
                    <span className="truncate text-[12px] font-semibold">{message.name}</span>
                    {message.userId === room.hostId && (
                      <CrownSimple
                        size={11}
                        weight="fill"
                        className="shrink-0 text-ink-soft"
                        aria-label="Host"
                      />
                    )}
                  </div>
                  <p className="whitespace-pre-wrap break-words">{message.text}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {room.you.guest ? (
        <div className="border-t border-line p-3 text-[12px] leading-5 text-ink-soft">
          Guests can watch and listen.{" "}
          <Link
            to="/sign-in"
            className="font-semibold text-ink underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Sign in
          </Link>{" "}
          to chat and control playback.
        </div>
      ) : !room.you.canChat ? (
        <div
          role="status"
          className="border-t border-line p-3 text-[12px] leading-5 text-ink-soft"
        >
          You're muted in this room. The host can unmute you.
        </div>
      ) : (
        <form onSubmit={submitChat} className="border-t border-line p-2.5">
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
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3 text-[13px] transition-colors duration-150 placeholder:text-ink-soft/70 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            />
            <button
              type="submit"
              disabled={!draft.trim() || status !== "connected"}
              aria-label="Send message"
              className="grid size-9 shrink-0 place-items-center rounded-lg bg-frame text-ink transition-[filter] duration-150 hover:brightness-95 disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <PaperPlaneRight size={16} aria-hidden />
            </button>
          </div>
          {draft.length > ROOM_MAX_MESSAGE_LENGTH - 40 && (
            <p className="mt-1 text-right text-[11px] tabular-nums text-ink-soft">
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
      <li className="flex flex-col gap-1.5 rounded-lg border border-line p-2">
        <div className="flex items-start gap-2">
          {video.thumbnail ? (
            <img
              src={video.thumbnail}
              alt=""
              width={80}
              height={45}
              loading="lazy"
              className="aspect-video w-20 shrink-0 rounded bg-line object-cover"
            />
          ) : (
            <span className="aspect-video w-20 shrink-0 rounded bg-line" />
          )}
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-[13px] font-semibold leading-4">{video.title}</p>
            <p className="mt-1 truncate text-[11px] text-ink-soft">
              {video.channel}
              {video.duration ? ` · ${video.duration}` : ""}
            </p>
            <p className="truncate text-[11px] text-ink-soft">Added by {item.addedByName}</p>
          </div>
        </div>

        {(canModify || canPlay) && (
          <div className="flex items-center gap-1">
            {canPlay && (
              <button
                type="button"
                onClick={() => sendQueuePlay(item.id)}
                className={`${smallButton} border-ink/30 bg-frame text-ink`}
                aria-label={`Play ${video.title} from the queue`}
              >
                <Play size={12} weight="fill" aria-hidden />
                Play now
              </button>
            )}
            <span className="ml-auto flex items-center gap-1">
              {canModify && (
                <>
                  <button
                    type="button"
                    onClick={() => sendQueueMove(item.id, "up")}
                    disabled={index === 0}
                    aria-label={`Move ${video.title} up in the queue`}
                    className={queueIconButton}
                  >
                    <CaretUp size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQueueMove(item.id, "down")}
                    disabled={index === room.queue.length - 1}
                    aria-label={`Move ${video.title} down in the queue`}
                    className={queueIconButton}
                  >
                    <CaretDown size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    onClick={() => sendQueueRemove(item.id)}
                    aria-label={`Remove ${video.title} from the queue`}
                    className={queueIconButton}
                  >
                    <X size={14} aria-hidden />
                  </button>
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
        <p className="text-[12px] font-semibold text-ink-soft">Shared queue</p>
        <span className="text-[11px] tabular-nums text-ink-soft">
          {room.queue.length} / {ROOM_MAX_QUEUE}
        </span>
      </div>

      {room.you.guest ? (
        <p className="mt-2 text-[12px] leading-5 text-ink-soft">
          Guests can watch and listen. Sign in to add or change queued videos.
        </p>
      ) : full ? (
        <p className="mt-2 text-[12px] leading-5 text-ink-soft">
          The queue is full. Remove a video to add another.
        </p>
      ) : (
        <div className="mt-2">
          <RoomVideoPicker
            idPrefix="dock-video"
            openLabel="Add a video"
            placeholder="Search YouTube to add to the queue"
            hint="Pick a video to add it to the shared queue."
            onPick={(video) => sendQueueAdd(video)}
          />
        </div>
      )}

      {room.queue.length === 0 ? (
        <p className="mt-3 text-[13px] leading-5 text-ink-soft">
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
  const inRoom = room.participants.length;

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
        <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-soft">
          <UsersThree size={15} aria-hidden />
          In the room
        </p>
        <span className="text-[11px] tabular-nums text-ink-soft">
          {inRoom} / {ROOM_MAX_PARTICIPANTS}
        </span>
      </div>

      <ul className="mt-2 flex flex-col gap-2">
        {room.participants.map((participant) => {
          const userId = participant.userId;
          const canManage = canManageParticipant(participant);

          return (
            <li key={participant.id} className="flex flex-col gap-1.5">
              <div className="flex min-w-0 items-center gap-2 text-[13px]">
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-frame text-[12px] font-semibold text-ink"
                >
                  {(participant.name || "Guest").slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {participant.name || "Guest"}
                </span>
                {participant.id === room.you.id && (
                  <span className="shrink-0 text-[11px] text-ink-soft">You</span>
                )}
                {participant.guest && (
                  <span className="shrink-0 text-[11px] text-ink-soft">Guest</span>
                )}
                {participant.isHost && (
                  <span
                    className="flex shrink-0 items-center gap-1 text-[11px] text-ink-soft"
                    title="Host"
                  >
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
                <span className="ml-9 text-[11px] text-ink-soft">Muted</span>
              )}
            </li>
          );
        })}
      </ul>

      {room.you.isHost ? (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-[12px] font-semibold text-ink-soft">Default playback control</h3>
          <div
            role="group"
            aria-label="Default playback control permission"
            className="mt-2 grid grid-cols-2 gap-2"
          >
            <button
              type="button"
              aria-pressed={room.config.controlMode === "host"}
              onClick={() => sendControlMode("host")}
              title="Choose a default and reset individual playback choices"
              className="h-8 rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:border-ink/30 aria-pressed:bg-frame aria-pressed:text-ink"
            >
              Host only
            </button>
            <button
              type="button"
              aria-pressed={room.config.controlMode === "everyone"}
              onClick={() => sendControlMode("everyone")}
              title="Choose a default and reset individual playback choices"
              className="h-8 rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:border-ink/30 aria-pressed:bg-frame aria-pressed:text-ink"
            >
              Everyone signed in
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-3 text-[12px] leading-5 text-ink-soft">
          {room.you.guest
            ? "Guests can watch and listen, and change their own volume or fullscreen. Sign in to chat and control playback."
            : !room.you.canChat && !room.you.canControl
              ? "You're muted and cannot control playback. You can still watch and change your own volume or fullscreen."
              : !room.you.canChat
                ? "You're muted in chat, but you can control playback and your own volume or fullscreen."
                : room.you.canControl
                  ? "You can control playback and chat. You can also change your own volume or fullscreen."
                  : "You can chat and change your own volume or fullscreen. Only the host and people they choose can control playback."}
        </p>
      )}
    </div>
  );
}

export function RoomDock() {
  const room = useRoomSession();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [tab, setTab] = useState<"queue" | "chat" | "people">("queue");

  const snapshot = room.room;
  if (!snapshot) return null;

  const onRoomPage = pathname === `/rooms/${snapshot.id}`;
  const reconnecting = room.status !== "connected";

  function leaveRoom() {
    room.leaveRoom();
    if (onRoomPage) navigate({ to: "/" });
  }

  const tabs = [
    { id: "queue" as const, label: "Queue", count: snapshot.queue.length },
    { id: "chat" as const, label: "Chat", count: snapshot.messages.length },
    { id: "people" as const, label: "People", count: snapshot.participants.length },
  ];

  return (
    <aside
      aria-label="Watch room"
      className="order-1 flex max-h-[68dvh] min-h-0 flex-col overflow-hidden rounded-xl bg-panel wide:order-3 wide:max-h-none"
    >
      <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-ink-soft" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">
            In {snapshot.hostName || "host"}'s room
          </p>
          <p className="truncate text-[11px] text-ink-soft">
            {snapshot.participants.length} in room
            {reconnecting ? (room.status === "error" ? " · connection lost" : " · reconnecting…") : ""}
          </p>
        </div>
        {!onRoomPage && (
          <Link
            to="/rooms/$id"
            params={{ id: snapshot.id }}
            className="flex h-7 shrink-0 items-center rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Open room
          </Link>
        )}
        <button
          type="button"
          onClick={leaveRoom}
          aria-label="Leave room"
          title="Leave room"
          className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <DoorOpen size={15} aria-hidden />
        </button>
      </header>

      {room.error && room.status === "error" && (
        <div
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5 text-[12px]"
        >
          <span className="min-w-0 flex-1">{room.error}</span>
          <button type="button" onClick={room.retry} className={smallButton}>
            Reconnect
          </button>
        </div>
      )}

      {room.notice && (
        <p role="alert" className="shrink-0 border-b border-line px-3 py-1.5 text-[12px]">
          {room.notice}
        </p>
      )}

      <div className="shrink-0">
        <RoomPlayer
          embedded
          playback={snapshot.playback}
          canControl={snapshot.you.canControl}
          onPlayback={room.sendPlayback}
        />
      </div>

      <div
        role="tablist"
        aria-label="Room sections"
        className="flex shrink-0 items-center gap-0.5 border-t border-line px-2 py-1"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`room-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`room-panel-${item.id}`}
            onClick={() => setTab(item.id)}
            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[12px] font-semibold text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-selected:bg-frame aria-selected:text-ink"
          >
            {item.id === "chat" ? (
              <ChatCircleText size={14} aria-hidden />
            ) : item.id === "people" ? (
              <UsersThree size={14} aria-hidden />
            ) : (
              <Play size={13} aria-hidden />
            )}
            {item.label}
            <span className="text-[11px] tabular-nums opacity-70">{item.count}</span>
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`room-panel-${tab}`}
        aria-labelledby={`room-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-line"
      >
        {tab === "queue" ? (
          <QueueTab room={snapshot} />
        ) : tab === "chat" ? (
          <ChatTab room={snapshot} />
        ) : (
          <PeopleTab room={snapshot} />
        )}
      </div>
    </aside>
  );
}
