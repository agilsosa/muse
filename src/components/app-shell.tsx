import { House, MagnifyingGlass, Moon, SignIn, SignOut, Sun } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { authClient } from "../lib/auth";
import {
  playlistTone,
  playlistsQuery,
  toVideo,
  type PlaylistDetail,
} from "../lib/playlists";
import { PlayerProvider } from "../lib/player";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";
import { saveTheme, themes, type Mode, type Theme } from "../lib/theme";
import { PlayerDock } from "./player-dock";

export const frameSurface =
  "min-h-dvh bg-[linear-gradient(165deg,var(--frame),color-mix(in_oklab,var(--frame)_88%,black))] font-sans text-ink";

export function AppShell({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const [theme, setTheme] = useState<Theme>(
    () => (document.documentElement.dataset.theme as Theme) ?? "coral",
  );
  const [mode, setMode] = useState<Mode>(
    () => (document.documentElement.dataset.mode as Mode) ?? "light",
  );
  const [video, setVideo] = useState<Video | null>(null);
  const [queue, setQueue] = useState<{ playlistId: string; name: string; items: PlaylistDetail["items"] } | null>(
    null,
  );
  const [index, setIndex] = useState(0);

  function play(item: Video) {
    setQueue(null);
    setVideo(item);
  }

  function playPlaylist(playlist: PlaylistDetail, videoId?: string) {
    if (playlist.items.length === 0) return;

    const found = videoId ? playlist.items.findIndex((item) => item.videoId === videoId) : 0;
    const start = found >= 0 ? found : 0;
    setQueue({ playlistId: playlist.id, name: playlist.name, items: playlist.items });
    setIndex(start);
    setVideo(toVideo(playlist.items[start]));
  }

  function next() {
    if (!queue) return;
    const target = queue.items[index + 1];
    if (!target) return;
    setIndex(index + 1);
    setVideo(toVideo(target));
  }

  function previous() {
    if (!queue || index === 0) return;
    setIndex(index - 1);
    setVideo(toVideo(queue.items[index - 1]));
  }

  function close() {
    setVideo(null);
    setQueue(null);
  }

  function pickTheme(next: Theme) {
    setTheme(next);
    saveTheme(next, mode);
  }

  function toggleMode() {
    const next = mode === "dark" ? "light" : "dark";
    setMode(next);
    saveTheme(theme, next);
  }

  async function signOut() {
    await authClient.signOut();
    queryClient.setQueryData(["session"], null);
    queryClient.removeQueries({ queryKey: ["playlists"] });
    queryClient.removeQueries({ queryKey: ["playlist"] });
    navigate({ to: "/sign-in" });
  }

  return (
    <div className={frameSurface}>
      <PlayerProvider value={{ video, queue, index, play, playPlaylist, next, previous, close }}>
        <div
          className={`grid h-dvh grid-cols-1 gap-2 p-2 ${
            video
              ? "grid-rows-[auto_minmax(0,1fr)_auto] wide:grid-cols-[220px_minmax(0,1fr)_360px]"
              : "grid-rows-[minmax(0,1fr)_auto] wide:grid-cols-[220px_minmax(0,1fr)]"
          } wide:grid-rows-1`}
        >
          {video && <PlayerDock video={video} onClose={() => setVideo(null)} />}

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
            <div role="group" aria-label="Frame color" className="flex items-center gap-2">
              {themes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-theme={item.id}
                  aria-label={`${item.label} frame`}
                  aria-pressed={theme === item.id}
                  onClick={() => pickTheme(item.id)}
                  className="size-[18px] rounded-full bg-frame ring-1 ring-ink/20 ring-inset transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-panel"
                />
              ))}
            </div>

            <button
              type="button"
              onClick={toggleMode}
              aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              className="grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink wide:justify-self-start"
            >
              {mode === "dark" ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}
            </button>

            <div className="flex items-center gap-3 wide:order-first">
              {session ? (
                <>
                  <div className="hidden min-w-0 wide:block">
                    <p className="truncate text-sm font-semibold">{session.user.name}</p>
                    <p className="truncate text-[12px] text-ink-soft">{session.user.email}</p>
                  </div>
                  <button
                    type="button"
                    onClick={signOut}
                    aria-label="Sign out"
                    className="grid size-8 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <SignOut size={18} aria-hidden />
                  </button>
                </>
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

        <main className="order-2 min-h-0 overflow-y-auto rounded-xl bg-panel">{children}</main>
        </div>
      </PlayerProvider>
    </div>
  );
}
