import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  ROOM_MAX_MESSAGES,
  ROOM_MAX_STROKES,
  type DrawingColor,
  type DrawingPoint,
  type DrawingSize,
  type DrawingTool,
} from "../../../worker/room-types";
import {
  roomSocketUrl,
  type RoomClientMessage,
  type RoomPlaybackInput,
  type RoomServerMessage,
  type RoomSnapshot,
} from "./rooms";
import type { Video } from "../search/search";

export type RoomConnectionStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error"
  | "ended";

export function useRoomConnection(roomId: string | null) {
  const queryClient = useQueryClient();
  const roomKey = ["room", roomId ?? "none"] as const;
  const roomQuery = useQuery({
    queryKey: roomKey,
    queryFn: () => null as RoomSnapshot | null,
    enabled: false,
    staleTime: Infinity,
  });
  const room = roomId ? (roomQuery.data ?? null) : null;
  const [status, setStatus] = useState<RoomConnectionStatus>(roomId ? "connecting" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attemptKey, setAttemptKey] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clockOffsetMsRef = useRef(0);
  const lastPlaybackActorIdRef = useRef<string | null>(null);

  function showNotice(message: string) {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 6000);
  }

  useEffect(() => {
    return () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!roomId) {
      setStatus("idle");
      setError(null);
      setNotice(null);
      return;
    }

    const id = roomId;
    const key = ["room", id] as const;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | null = null;
    let attempts = 0;

    queryClient.setQueryData<RoomSnapshot | null>(key, null);
    setError(null);
    setNotice(null);
    setStatus("connecting");

    function updateRoom(updater: (current: RoomSnapshot | null) => RoomSnapshot | null) {
      queryClient.setQueryData<RoomSnapshot | null>(key, (current) => updater(current ?? null));
    }

    function connect() {
      if (cancelled) return;

      const ws = new WebSocket(roomSocketUrl(id));
      socket = ws;
      socketRef.current = ws;

      ws.onmessage = (event) => {
        if (cancelled) return;

        let message: RoomServerMessage;
        try {
          message = JSON.parse(String(event.data)) as RoomServerMessage;
        } catch {
          return;
        }
        if (!message || typeof message !== "object" || !("type" in message)) return;

        if (message.type === "snapshot") {
          attempts = 0;
          if (typeof message.serverTime === "number" && Number.isFinite(message.serverTime)) {
            clockOffsetMsRef.current = message.serverTime - Date.now();
          }
          lastPlaybackActorIdRef.current = null;
          queryClient.setQueryData<RoomSnapshot | null>(key, message.room);
          setStatus("connected");
          setError(null);
          return;
        }

        if (message.type === "state") {
          updateRoom((current) =>
            current
              ? {
                  ...current,
                  hostId: message.hostId,
                  config: message.config,
                  participants: message.participants,
                  you: message.you,
                }
              : current,
          );
          return;
        }

        if (message.type === "playback") {
          if (typeof message.serverTime === "number" && Number.isFinite(message.serverTime)) {
            clockOffsetMsRef.current = message.serverTime - Date.now();
          }
          lastPlaybackActorIdRef.current = message.actorId ?? null;
          updateRoom((current) =>
            current ? { ...current, playback: message.playback } : current,
          );
          return;
        }

        if (message.type === "queue") {
          updateRoom((current) =>
            current ? { ...current, queue: message.queue } : current,
          );
          return;
        }

        if (message.type === "chat") {
          updateRoom((current) =>
            current
              ? {
                  ...current,
                  messages: [...current.messages, message.message].slice(-ROOM_MAX_MESSAGES),
                }
              : current,
          );
          return;
        }

        if (message.type === "draw-stroke") {
          updateRoom((current) => {
            if (!current) return current;
            const filtered = current.strokes.filter((s) => s.id !== message.stroke.id);
            return {
              ...current,
              strokes: [...filtered, message.stroke].slice(-ROOM_MAX_STROKES),
            };
          });
          return;
        }

        if (message.type === "draw-remove") {
          updateRoom((current) =>
            current
              ? {
                  ...current,
                  strokes: current.strokes.filter((s) => s.id !== message.strokeId),
                }
              : current,
          );
          return;
        }

        if (message.type === "draw-clear") {
          updateRoom((current) => (current ? { ...current, strokes: [] } : current));
          return;
        }

        if (message.type === "error") showNotice(message.message);
      };

      ws.onclose = (event) => {
        if (cancelled) return;
        socketRef.current = null;
        socket = null;

        if (event.code === 4001) {
          queryClient.setQueryData<RoomSnapshot | null>(key, null);
          setStatus("ended");
          setError("This room has ended.");
          return;
        }

        attempts += 1;
        if (attempts > 3) {
          setStatus("error");
          setError("Could not join this room. It may have ended, or it may be full.");
          return;
        }

        setStatus("reconnecting");
        timer = setTimeout(connect, attempts * 800);
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (socket) {
        socket.onmessage = null;
        socket.onclose = null;
        socket.close();
      }
      socketRef.current = null;
    };
  }, [roomId, attemptKey, queryClient]);

  function send(message: RoomClientMessage) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      showNotice("Still connecting. Try again.");
      return false;
    }

    try {
      setNotice(null);
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      showNotice("Could not send that. Try again.");
      return false;
    }
  }

  function sendChat(text: string) {
    return send({ type: "chat", text });
  }

  function sendPlayback(input: RoomPlaybackInput) {
    return send({ type: "playback", ...input });
  }

  function sendQueueAdd(video: Video) {
    return send({ type: "queue-add", video });
  }

  function sendQueueRemove(itemId: string) {
    return send({ type: "queue-remove", itemId });
  }

  function sendQueueMove(itemId: string, direction: "up" | "down") {
    return send({ type: "queue-move", itemId, direction });
  }

  function sendQueuePlay(itemId: string) {
    return send({ type: "queue-play", itemId });
  }

  function sendControlMode(mode: "host" | "everyone") {
    return send({ type: "control-mode", mode });
  }

  function sendPermission(userId: string, permission: "control" | "chat", allowed: boolean) {
    return send({ type: "permission", userId, permission, allowed });
  }

  function sendDrawStroke(input: {
    id: string;
    tool: DrawingTool;
    color: DrawingColor;
    size: DrawingSize;
    points: DrawingPoint[];
  }) {
    return send({ type: "draw-stroke", ...input });
  }

  function sendDrawUndo() {
    return send({ type: "draw-undo" });
  }

  function sendDrawClear() {
    return send({ type: "draw-clear" });
  }

  function retry() {
    setError(null);
    setStatus("connecting");
    setAttemptKey((key) => key + 1);
  }

  function getServerNow() {
    return Date.now() + clockOffsetMsRef.current;
  }

  return {
    status,
    room,
    error,
    notice,
    getServerNow,
    lastPlaybackActorIdRef,
    sendChat,
    sendPlayback,
    sendQueueAdd,
    sendQueueRemove,
    sendQueueMove,
    sendQueuePlay,
    sendControlMode,
    sendPermission,
    sendDrawStroke,
    sendDrawUndo,
    sendDrawClear,
    retry,
  };
}
