import {
  ArrowsIn,
  ArrowsOut,
  CaretDown,
  CaretUp,
  ChatCircleText,
  Check,
  CopySimple,
  CrownSimple,
  DoorOpen,
  PaperPlaneRight,
  Play,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { RoomConnectionStatus } from "../lib/room-connection";
import { useRoomSession } from "../lib/room-session";
import { endRoom, type RoomParticipant, type RoomQueueItem, type RoomSnapshot } from "../lib/rooms";
import {
  ROOM_MAX_MESSAGE_LENGTH,
  ROOM_MAX_PARTICIPANTS,
  ROOM_MAX_QUEUE,
} from "../../worker/room-types";
import { RoomPlayer } from "./room-player";
import { RoomVideoPicker } from "./room-video-picker";

const smallButton =
  "flex h-7 shrink-0 items-center gap-1 rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:pointer-events-none disabled:opacity-50";

const secondaryButton =
  "flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

function isDesktopViewport() {
  return window.matchMedia("(min-width: 900px)").matches;
}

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

type RoomTab = "queue" | "chat" | "people";

function FullRoomHeader({ room }: { room: RoomSnapshot }) {
  const session = useRoomSession();
  const navigate = useNavigate();
  const [copied, setCopied] = useState<"idle" | "copied" | "error">("idle");
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied("copied");
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied("idle"), 2000);
    } catch {
      setCopied("error");
    }
  }

  function leave() {
    session.leaveRoom();
    navigate({ to: "/" });
  }

  async function handleEndRoom() {
    setEnding(true);
    setEndError(null);

    try {
      await endRoom(room.id);
      session.leaveRoom();
      navigate({ to: "/" });
    } catch (cause) {
      setEndError(cause instanceof Error ? cause.message : "Could not end the room. Try again.");
      setEnding(false);
    }
  }

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 wide:px-5">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-ink-soft">
            Hosted by {room.hostName || "the host"}
          </p>
          <p className="mt-1 text-[12px] text-ink-soft">
            {room.participants.length} in room · {room.queue.length} queued
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyInvite}
            aria-label={
              copied === "copied"
                ? "Invite link copied"
                : copied === "error"
                  ? "Could not copy invite link"
                  : "Copy invite link"
            }
            className={secondaryButton}
          >
            {copied === "copied" ? (
              <Check size={15} aria-hidden />
            ) : (
              <CopySimple size={15} aria-hidden />
            )}
            {copied === "copied"
              ? "Link copied"
              : copied === "error"
                ? "Copy failed"
                : "Copy invite link"}
          </button>

          <button type="button" onClick={leave} className={secondaryButton}>
            <DoorOpen size={15} aria-hidden />
            Leave
          </button>

          {room.you.isHost && (
            <button
              type="button"
              onClick={() => {
                setConfirmEnd(true);
                setEndError(null);
              }}
              disabled={ending}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-danger/40 px-2.5 text-[13px] font-semibold text-danger transition-colors duration-150 hover:bg-danger/10 disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              End room
            </button>
          )}
        </div>
      </header>

      {confirmEnd && room.you.isHost && (
        <div className="mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger/5 px-4 py-3 wide:mx-5">
          <p className="text-sm font-semibold">End this room for everyone?</p>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmEnd(false)}
              disabled={ending}
              className={secondaryButton}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleEndRoom}
              disabled={ending}
              className="h-8 rounded-lg bg-danger px-3 text-[13px] font-semibold text-panel transition-[filter] duration-150 hover:brightness-95 disabled:pointer-events-none disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger"
            >
              {ending ? "Ending…" : "End for everyone"}
            </button>
          </div>
          {endError && (
            <p role="alert" className="w-full text-[13px] text-danger">
              {endError}
            </p>
          )}
        </div>
      )}
    </>
  );
}

function MiniDockHeader({
  room,
  status,
  onExpand,
}: {
  room: RoomSnapshot;
  status: RoomConnectionStatus;
  onExpand: () => void;
}) {
  return (
    <header className="flex shrink-0 items-center border-b border-line">
      <button
        type="button"
        onClick={onExpand}
        aria-label={`Expand room dock. In ${room.hostName || "host"}'s room`}
        aria-expanded={false}
        title="Expand room dock"
        className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <span
          aria-hidden
          className={`size-1.5 shrink-0 rounded-full ${
            status === "connected" ? "bg-ink-soft" : "bg-danger"
          }`}
        />
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
          In {room.hostName || "host"}'s room
        </span>
        <ArrowsOut size={14} className="shrink-0 text-ink-soft" aria-hidden />
      </button>
    </header>
  );
}

function ExpandedDockHeader({
  room,
  onShrink,
}: {
  room: RoomSnapshot;
  onShrink: () => void;
}) {
  const session = useRoomSession();
  const navigate = useNavigate();

  function leave() {
    session.leaveRoom();
    navigate({ to: "/" });
  }

  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
      <span
        aria-hidden
        className={`size-1.5 shrink-0 rounded-full ${
          session.status === "connected" ? "bg-ink-soft" : "bg-danger"
        }`}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold">In {room.hostName || "host"}'s room</p>
        <p className="truncate text-[11px] text-ink-soft">{room.participants.length} in room</p>
      </div>
      <Link
        to="/rooms/$id"
        params={{ id: room.id }}
        className="flex h-7 shrink-0 items-center rounded-lg border border-line px-2 text-[12px] font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        Open room
      </Link>
      <button
        type="button"
        onClick={onShrink}
        aria-label="Shrink room dock"
        aria-expanded={true}
        title="Shrink room dock"
        className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <ArrowsIn size={15} aria-hidden />
      </button>
      <button
        type="button"
        onClick={leave}
        aria-label="Leave room"
        title="Leave room"
        className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <DoorOpen size={15} aria-hidden />
      </button>
    </header>
  );
}

function RoomTabs({
  room,
  tab,
  onTab,
  chatUnread,
}: {
  room: RoomSnapshot;
  tab: RoomTab;
  onTab: (tab: RoomTab) => void;
  chatUnread: number;
}) {
  const tabs: { id: RoomTab; label: string; count: number }[] = [
    { id: "queue", label: "Queue", count: room.queue.length },
    { id: "chat", label: "Chat", count: chatUnread },
    { id: "people", label: "People", count: room.participants.length },
  ];

  return (
    <>
      <div
        role="tablist"
        aria-label="Room sections"
        className="flex shrink-0 items-center gap-0.5 px-2 py-1"
      >
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`room-tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`room-panel-${item.id}`}
            onClick={() => onTab(item.id)}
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
          <QueueTab room={room} />
        ) : tab === "chat" ? (
          <ChatTab room={room} />
        ) : (
          <PeopleTab room={room} />
        )}
      </div>
    </>
  );
}

export function RoomDock() {
  const session = useRoomSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [tab, setTab] = useState<RoomTab>("queue");
  const [expanded, setExpanded] = useState(isDesktopViewport);
  const [seen, setSeen] = useState<{ roomId: string; messageId: string } | null>(null);
  const snapshot = session.room;
  const snapshotId = snapshot?.id ?? null;
  const lastMessageId = snapshot?.messages.at(-1)?.id ?? null;
  const onRoomPage = Boolean(snapshot && pathname === `/rooms/${snapshot.id}`);
  const compact = Boolean(snapshot) && !onRoomPage && !expanded;
  const chatVisible = Boolean(snapshot) && tab === "chat" && !compact;

  useEffect(() => {
    if (!snapshotId || !lastMessageId || !chatVisible) return;
    setSeen((current) =>
      current?.roomId === snapshotId && current.messageId === lastMessageId
        ? current
        : { roomId: snapshotId, messageId: lastMessageId },
    );
  }, [snapshotId, lastMessageId, chatVisible]);

  if (!snapshot) return null;

  const seenMessageId = seen?.roomId === snapshot.id ? seen.messageId : null;
  const seenIndex = seenMessageId
    ? snapshot.messages.findIndex((message) => message.id === seenMessageId)
    : -1;
  const chatUnread = chatVisible
    ? 0
    : seenIndex >= 0
      ? snapshot.messages.length - 1 - seenIndex
      : snapshot.messages.length;
  const status = session.status;
  const statusText =
    status === "connected" || status === "idle"
      ? ""
      : status === "error"
        ? session.error ?? "Connection lost."
        : status === "reconnecting"
          ? "Reconnecting to the room…"
          : status === "connecting"
            ? "Connecting to the room…"
            : session.error ?? "Room ended.";

  const rootClass = onRoomPage
    ? "order-2 flex min-h-0 flex-col overflow-hidden rounded-xl bg-panel"
    : expanded
      ? "fixed left-2 right-2 bottom-16 z-40 flex max-h-[calc(100dvh_-_5rem)] flex-col overflow-y-auto rounded-xl border border-line bg-panel wide:bottom-4 wide:left-auto wide:right-4 wide:w-[380px] wide:max-h-[calc(100dvh_-_2rem)]"
      : "fixed right-2 bottom-16 z-40 flex w-44 flex-col overflow-hidden rounded-xl border border-line bg-panel wide:bottom-4 wide:right-4 wide:w-56";

  const bodyClass = onRoomPage
    ? "flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3 wide:grid wide:grid-cols-[minmax(0,1fr)_360px] wide:items-stretch wide:gap-4 wide:overflow-hidden wide:p-4"
    : "flex shrink-0 flex-col";

  const playerWrapperClass = onRoomPage
    ? "min-w-0 shrink-0 wide:min-h-0 wide:overflow-y-auto"
    : "w-full shrink-0";

  const tabsWrapperClass = onRoomPage
    ? "flex h-64 min-h-0 shrink-0 flex-col wide:h-auto"
    : "w-full shrink-0";

  const tabsCardClass = onRoomPage
    ? "flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-panel"
    : "flex h-64 shrink-0 flex-col overflow-hidden border-t border-line bg-panel";

  return (
    <aside aria-label="Room" className={rootClass}>
      {onRoomPage ? (
        <FullRoomHeader key="header" room={snapshot} />
      ) : expanded ? (
        <ExpandedDockHeader key="header" room={snapshot} onShrink={() => setExpanded(false)} />
      ) : (
        <MiniDockHeader
          key="header"
          room={snapshot}
          status={status}
          onExpand={() => setExpanded(true)}
        />
      )}

      {statusText && (
        <div
          key="status"
          role="status"
          className="flex shrink-0 items-center gap-2 border-b border-line px-3 py-1.5 text-[12px]"
        >
          <span className="min-w-0 flex-1">{statusText}</span>
          {status === "error" && (
            <button type="button" onClick={session.retry} className={smallButton}>
              Reconnect
            </button>
          )}
        </div>
      )}

      {session.notice && (
        <p
          key="notice"
          role="alert"
          className="shrink-0 border-b border-line px-3 py-1.5 text-[12px]"
        >
          {session.notice}
        </p>
      )}

      <div key="body" className={bodyClass}>
        <div key="player" className={playerWrapperClass}>
          <RoomPlayer
            embedded={!onRoomPage}
            compact={compact}
            playback={snapshot.playback}
            canControl={snapshot.you.canControl}
            onPlayback={session.sendPlayback}
            onPlaybackEnded={() => {
              const next = snapshot.queue[0];
              if (!next || !snapshot.you.canControl) return false;
              return session.sendQueuePlay(next.id);
            }}
          />
        </div>

        {!compact && (
          <div key="tabs" className={tabsWrapperClass}>
            <div className={tabsCardClass}>
              <RoomTabs room={snapshot} tab={tab} onTab={setTab} chatUnread={chatUnread} />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
