import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useRoomConnection } from "./room-connection";

const storageKey = "muse.active-room";
const roomIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readStoredRoom() {
  try {
    const value = localStorage.getItem(storageKey);
    return value && roomIdPattern.test(value) ? value : null;
  } catch {
    return null;
  }
}

function useRoomSessionValue() {
  const [activeRoomId, setActiveRoomId] = useState<string | null>(readStoredRoom);
  const connection = useRoomConnection(activeRoomId);

  useEffect(() => {
    try {
      if (activeRoomId) localStorage.setItem(storageKey, activeRoomId);
      else localStorage.removeItem(storageKey);
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, [activeRoomId]);

  useEffect(() => {
    const failedWithoutRoom = connection.status === "error" && !connection.room;
    if (connection.status !== "ended" && !failedWithoutRoom) return;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      // Storage can be unavailable in private browsing.
    }
    if (failedWithoutRoom && !window.location.pathname.startsWith("/rooms/")) {
      setActiveRoomId(null);
    }
  }, [connection.status, connection.room]);

  const enterRoom = useCallback((roomId: string) => {
    setActiveRoomId((current) => (current === roomId ? current : roomId));
  }, []);

  const leaveRoom = useCallback(() => {
    setActiveRoomId(null);
  }, []);

  return { ...connection, activeRoomId, enterRoom, leaveRoom };
}

type RoomSession = ReturnType<typeof useRoomSessionValue>;

const RoomSessionContext = createContext<RoomSession | null>(null);

export function RoomSessionProvider({ children }: { children: ReactNode }) {
  const value = useRoomSessionValue();
  return <RoomSessionContext.Provider value={value}>{children}</RoomSessionContext.Provider>;
}

export function useRoomSession() {
  const session = useContext(RoomSessionContext);
  if (!session) throw new Error("useRoomSession must be used inside RoomSessionProvider");
  return session;
}
