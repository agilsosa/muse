import { createContext, useContext, type ReactNode } from "react";
import type { Video } from "./search";

type Player = {
  video: Video | null;
  play: (video: Video) => void;
  close: () => void;
};

const PlayerContext = createContext<Player | null>(null);

export function PlayerProvider({ value, children }: { value: Player; children: ReactNode }) {
  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const player = useContext(PlayerContext);
  if (!player) throw new Error("usePlayer must be used inside PlayerProvider");
  return player;
}
