import { Menu } from "@base-ui/react/menu";
import {
  Books,
  CaretDown,
  Gear,
  House,
  MagnifyingGlass,
  SignIn,
  SignOut,
  UsersThree,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { authClient } from "../lib/auth";
import { clearPresence, usePresenceHeartbeat } from "../lib/friends";
import {
  playlistTone,
  playlistsQuery,
  toVideo,
  type PlaylistDetail,
} from "../lib/playlists";
import { PlayerProvider, type RepeatMode } from "../lib/player";
import type { Video } from "../lib/search";
import { RoomSessionProvider, useRoomSession } from "../lib/room-session";
import { useSession } from "../lib/session";
import { clearWatchProgress } from "../lib/watch-progress";
import { PlayerDock } from "./player-dock";
import { RoomDock } from "./room-dock";
import { RoomRequestAlerts } from "./room-request-prompt";
import { SettingsDialog } from "./settings-dialog";

export const frameSurface =
  "min-h-dvh bg-[linear-gradient(165deg,var(--frame),color-mix(in_oklab,var(--frame)_88%,black))] font-sans text-ink";

function shuffleItems<T>(items: T[]) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <RoomSessionProvider>
      <AppShellContent>{children}</AppShellContent>
    </RoomSessionProvider>
  );
}

function AppShellContent({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const { room, leaveRoom } = useRoomSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const [video, setVideo] = useState<Video | null>(null);
  const [resumeAt, setResumeAt] = useState(0);
  const [queue, setQueue] = useState<{
    playlistId: string;
    name: string;
    items: PlaylistDetail["items"];
    originalItems: PlaylistDetail["items"];
  } | null>(null);
  const [index, setIndex] = useState(0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const href = useRouterState({ select: (state) => state.location.href });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const inRoom = Boolean(room);
  const roomFullPage = Boolean(room && pathname === `/rooms/${room.id}`);
  const soloDockVisible = Boolean(video) && !pathname.startsWith("/rooms/") && !inRoom;

  usePresenceHeartbeat({
    video: room ? room.playback.video : video,
    inRoom,
  });

  // Back or a link while the dialog is open should close it with the page change.
  useEffect(() => {
    setSettingsOpen(false);
  }, [href]);

  function play(item: Video, startAt = 0) {
    setQueue(null);
    setIndex(0);
    setResumeAt(startAt);
    setVideo(item);
  }

  function playPlaylist(playlist: PlaylistDetail, videoId?: string) {
    if (playlist.items.length === 0) return;

    const found = videoId ? playlist.items.findIndex((item) => item.videoId === videoId) : 0;
    const start = found >= 0 ? found : 0;
    const current = playlist.items[start];
    const items = shuffle
      ? [current, ...shuffleItems(playlist.items.filter((item) => item.videoId !== current.videoId))]
      : playlist.items;

    setQueue({
      playlistId: playlist.id,
      name: playlist.name,
      items,
      originalItems: playlist.items,
    });
    setIndex(shuffle ? 0 : start);
    setResumeAt(0);
    setVideo(toVideo(current));
  }

  function syncPlaylist(playlist: PlaylistDetail) {
    if (!queue || queue.playlistId !== playlist.id) return;

    const currentId = queue.items[index]?.videoId;
    let items: PlaylistDetail["items"];

    if (shuffle) {
      const known = new Map(playlist.items.map((item) => [item.videoId, item]));
      items = queue.items.filter((item) => known.has(item.videoId)).map((item) => known.get(item.videoId)!);
      for (const item of playlist.items) {
        if (!items.some((entry) => entry.videoId === item.videoId)) items.push(item);
      }
    } else {
      items = playlist.items;
    }

    const found = items.findIndex((item) => item.videoId === currentId);
    if (found >= 0) {
      setQueue({ ...queue, name: playlist.name, items, originalItems: playlist.items });
      setIndex(found);
      return;
    }

    if (items.length > 0) {
      setQueue({ ...queue, name: playlist.name, items, originalItems: playlist.items });
      setIndex(0);
      setResumeAt(0);
      setVideo(toVideo(items[0]));
      return;
    }

    setQueue(null);
    setIndex(0);
  }

  function clearQueue() {
    setQueue(null);
    setIndex(0);
  }

  function toggleShuffle() {
    if (!queue) return;

    const current = queue.items[index];
    setShuffle(!shuffle);

    if (shuffle) {
      const items = queue.originalItems;
      setQueue({ ...queue, items });
      setIndex(Math.max(0, items.findIndex((item) => item.videoId === current?.videoId)));
    } else {
      const rest = queue.originalItems.filter((item) => item.videoId !== current?.videoId);
      const items = current ? [current, ...shuffleItems(rest)] : shuffleItems(rest);
      setQueue({ ...queue, items });
      setIndex(0);
    }
  }

  function cycleRepeat() {
    setRepeat(repeat === "off" ? "all" : repeat === "all" ? "one" : "off");
  }

  function next() {
    if (!queue) return;

    const target = queue.items[index + 1];
    if (target) {
      setIndex(index + 1);
      setResumeAt(0);
      setVideo(toVideo(target));
      return;
    }

    if (repeat === "all" && queue.items.length > 0) {
      setIndex(0);
      setResumeAt(0);
      setVideo(toVideo(queue.items[0]));
    }
  }

  function previous() {
    if (!queue) return;

    if (index > 0) {
      setIndex(index - 1);
      setResumeAt(0);
      setVideo(toVideo(queue.items[index - 1]));
      return;
    }

    if (repeat === "all" && queue.items.length > 0) {
      setIndex(queue.items.length - 1);
      setResumeAt(0);
      setVideo(toVideo(queue.items[queue.items.length - 1]));
    }
  }

  function close() {
    setVideo(null);
    setResumeAt(0);
    setQueue(null);
    setIndex(0);
  }

  async function signOut() {
    await clearPresence();
    await authClient.signOut();
    queryClient.setQueryData(["session"], null);
    leaveRoom();
    clearWatchProgress();
    queryClient.removeQueries({ queryKey: ["playlists"] });
    queryClient.removeQueries({ queryKey: ["playlist"] });
    queryClient.removeQueries({ queryKey: ["likes"] });
    queryClient.removeQueries({ queryKey: ["history"] });
    queryClient.removeQueries({ queryKey: ["recent-searches"] });
    queryClient.removeQueries({ queryKey: ["friends"] });
    navigate({ to: "/sign-in" });
  }

  return (
    <div className={frameSurface}>
      <PlayerProvider
        value={{
          video,
          queue,
          index,
          shuffle,
          repeat,
          play,
          playPlaylist,
          syncPlaylist,
          clearQueue,
          toggleShuffle,
          cycleRepeat,
          next,
          previous,
          close,
        }}
      >
        <div className="grid h-dvh grid-cols-1 grid-rows-[minmax(0,1fr)_auto] gap-2 p-2 wide:grid-cols-[220px_minmax(0,1fr)] wide:grid-rows-1">
          {!inRoom && soloDockVisible && (
            <PlayerDock video={video!} resumeAt={resumeAt} onClose={() => setVideo(null)} />
          )}

          <aside className="order-3 flex items-center gap-3 px-1 wide:order-1 wide:flex-col wide:items-stretch wide:gap-0">
          <Link
            to="/"
            className="hidden rounded-lg font-serif text-2xl italic leading-none wide:mb-8 wide:block wide:px-3 wide:py-2"
          >
            muse
          </Link>

          <nav aria-label="Library" className="flex items-center gap-1 wide:flex-col wide:items-stretch">
            <Link
              to="/"
              activeOptions={{ exact: true }}
              activeProps={{ className: "bg-frame-active text-ink" }}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <House size={18} weight="regular" aria-hidden />
              <span className="hidden text-sm font-semibold wide:inline">Home</span>
            </Link>
            <Link
              to="/search"
              search={{ q: "" }}
              activeOptions={{ includeSearch: false }}
              activeProps={{ className: "bg-frame-active text-ink" }}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <MagnifyingGlass size={18} weight="regular" aria-hidden />
              <span className="hidden text-sm font-semibold wide:inline">Search</span>
            </Link>
            <Link
              to="/library"
              activeProps={{ className: "bg-frame-active text-ink" }}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <Books size={18} weight="regular" aria-hidden />
              <span className="hidden text-sm font-semibold wide:inline">Library</span>
            </Link>
            <Link
              to="/friends"
              activeProps={{ className: "bg-frame-active text-ink" }}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <UsersThree size={18} weight="regular" aria-hidden />
              <span className="hidden text-sm font-semibold wide:inline">Friends</span>
            </Link>
          </nav>

          <div className="mt-8 hidden wide:block">
            <h2 className="px-3 text-[12px] font-semibold text-ink-soft">Playlists</h2>

            {!session && (
              <p className="mt-2 px-3 text-[13px] leading-5 text-ink-soft">Sign in to make playlists.</p>
            )}

            {session && playlists.isPending && (
              <p className="mt-2 px-3 text-[13px] text-ink-soft">Loading playlists…</p>
            )}

            {session && playlists.isError && (
              <p className="mt-2 px-3 text-[13px] text-ink-soft">{playlists.error.message}</p>
            )}

            {session && playlists.data?.length === 0 && (
              <p className="mt-2 px-3 text-[13px] leading-5 text-ink-soft">
                Save a video to make your first playlist.
              </p>
            )}

            {session && playlists.data && playlists.data.length > 0 && (
              <ul className="mt-2 flex max-h-64 flex-col gap-0.5 overflow-y-auto">
                {playlists.data.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/playlist/$id"
                      params={{ id: item.id }}
                      activeProps={{ className: "bg-frame-active text-ink" }}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                      <span
                        aria-hidden
                        className={`h-3 w-1 shrink-0 rounded-full ring-1 ring-ink/25 ring-inset ${playlistTone[item.color] ?? "bg-frame"}`}
                      />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      <span className="text-[12px] tabular-nums">{item.itemCount}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="ml-auto flex items-center gap-3 wide:ml-0 wide:mt-auto wide:flex-col wide:items-stretch wide:gap-4 wide:border-t wide:border-line wide:pt-4">
            <div className="flex items-center gap-3 wide:order-first">
              {session ? (
                <Menu.Root>
                  <Menu.Trigger
                    aria-label="Account menu"
                    className="flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-left text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-popup-open:bg-ink/5 data-popup-open:text-ink wide:w-full"
                  >
                    <span
                      aria-hidden
                      className="grid size-8 shrink-0 place-items-center rounded-full bg-frame text-sm font-semibold text-ink"
                    >
                      {(session.user.name || session.user.email || "?").slice(0, 1).toUpperCase()}
                    </span>
                    <span className="hidden min-w-0 flex-1 wide:block">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {session.user.name}
                      </span>
                      <span className="block truncate text-[12px] text-ink-soft">
                        {session.user.email}
                      </span>
                    </span>
                    <CaretDown
                      size={13}
                      className="hidden shrink-0 wide:block"
                      aria-hidden
                    />
                  </Menu.Trigger>

                  <Menu.Portal>
                    <Menu.Positioner side="top" align="end" sideOffset={6} className="z-50">
                      <Menu.Popup className="min-w-52 rounded-xl border border-line bg-panel p-1 text-ink transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none">
                        <div className="px-2.5 py-2">
                          <p className="truncate text-[13px] font-semibold">{session.user.name}</p>
                          {(session.user.displayUsername ?? session.user.username) && (
                            <p className="truncate text-[12px] text-ink-soft">
                              @{session.user.displayUsername ?? session.user.username}
                            </p>
                          )}
                          <p className="truncate text-[11px] text-ink-soft">
                            {session.user.email}
                          </p>
                        </div>
                        <div role="separator" className="my-1 h-px bg-line" />
                        <Menu.Item
                          onClick={() => setSettingsOpen(true)}
                          className="flex cursor-default items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-ink outline-none data-highlighted:bg-ink/5 focus-visible:bg-ink/5"
                        >
                          <Gear size={16} weight="regular" aria-hidden />
                          Settings
                        </Menu.Item>
                        <Menu.Item
                          onClick={signOut}
                          className="flex cursor-default items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-ink outline-none data-highlighted:bg-ink/5 focus-visible:bg-ink/5"
                        >
                          <SignOut size={16} aria-hidden />
                          Sign out
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              ) : (
                <Link
                  to="/sign-in"
                  aria-label="Sign in"
                  className="flex items-center gap-3 rounded-lg px-2 py-2 text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink wide:px-3"
                >
                  <SignIn size={18} aria-hidden />
                  <span className="hidden text-sm font-semibold wide:inline">Sign in</span>
                </Link>
              )}
            </div>
          </div>
        </aside>

        <div className="order-2 flex min-h-0 flex-col gap-2">
          <RoomRequestAlerts />
          {inRoom && <RoomDock />}
          <main
            className={`min-h-0 flex-1 overflow-y-auto rounded-xl bg-panel ${
              roomFullPage ? "hidden" : ""
            }`}
          >
            {children}
          </main>
        </div>
        </div>

        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </PlayerProvider>
    </div>
  );
}
