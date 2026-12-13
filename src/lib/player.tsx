import { createContext, useContext, type ReactNode } from "react";
import type { PlaylistDetail, PlaylistItem } from "./playlists";
import type { Video } from "./search";

export type PlaybackQueue = {
  playlistId: string;
  name: string;
  items: PlaylistItem[];
} | null;

type Player = {
  video: Video | null;
  queue: PlaybackQueue;
  index: number;
  play: (video: Video) => void;
  playPlaylist: (playlist: PlaylistDetail, videoId?: string) => void;
  next: () => void;
  previous: () => void;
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
