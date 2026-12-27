import { Menu } from "@base-ui/react/menu";
import {
  ArrowLeft,
  BellSimple,
  Books,
  CaretLeft,
  CaretRight,
  DoorOpen,
  Gear,
  House,
  MagnifyingGlass,
  Play,
  SignIn,
  SignOut,
  UsersThree,
  X,
} from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { authClient } from "../lib/auth";
import { clearPresence, usePresenceHeartbeat } from "../lib/friends";
import { usePlayerSession } from "../lib/player-session";
import { playlistTone, playlistsQuery } from "../lib/playlists";
import { usePreferences } from "../lib/preferences";
import {
  addRecentTerm,
  addServerSearch,
  readRecentSearches,
  recentSearchesQuery,
  rememberSearch,
} from "../lib/recent-searches";
import { useRoomSession } from "../lib/room-session";
import { fetchSuggestions } from "../lib/search";
import { useSession } from "../lib/session";
import { subscriptionsQuery } from "../lib/subscriptions";
import { clearWatchProgress } from "../lib/watch-progress";
import { ChannelAvatar } from "./channel-avatar";
import { FriendsMobileDrawerButton, FriendsSidebarSection } from "./friends-sidebar";
import { HomeCustomizer } from "./home-customizer";
import { PlayerSlot } from "./player-slot";
import { RoomRequestAlerts } from "./room-request-prompt";
import { SettingsDialog } from "./settings-dialog";
import { Badge, IconButton } from "./ui";

function Wordmark() {
  return (
    <Link
      to="/"
      className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-md bg-accent text-accent-fg"
      >
        <Play size={12} weight="fill" />
      </span>
      <span className="text-[19px] font-bold tracking-[-0.04em] leading-none">muse</span>
    </Link>
  );
}

function useIsWideViewport() {
  const [isWide, setIsWide] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 900px)").matches : true,
  );

  useEffect(() => {
    const media = window.matchMedia("(min-width: 900px)");
    const onChange = () => setIsWide(media.matches);
    onChange();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return isWide;
}

function MobileMiniBar() {
  const { video, queue, inRoom, close } = usePlayerSession();
  const { room, leaveRoom } = useRoomSession();
  const navigate = useNavigate();

  if (!video) return null;

  function openStage() {
    if (inRoom && room) {
      navigate({ to: "/rooms/$id", params: { id: room.id } });
    } else if (video) {
      navigate({
        to: "/watch",
        search: queue ? { v: video.id, list: queue.playlistId } : { v: video.id },
      });
    }
  }

  return (
    <div
      aria-label="Active playback"
      className="flex shrink-0 items-center gap-2.5 border-b border-subtle bg-surface pr-2 wide:hidden"
    >
      <PlayerSlot
        kind="mobile-mini"
        className="aspect-video w-[180px] shrink-0 sm:w-[200px]"
      />
      <button
        type="button"
        onClick={openStage}
        className="min-w-0 flex-1 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <p className="line-clamp-2 text-[12px] font-semibold leading-4 text-primary">
          {video.title}
        </p>
        <p className="mt-0.5 truncate text-[11px] text-secondary">
          {inRoom && room
            ? `${room.hostName || "Host"}'s room · ${room.participants.length}`
            : video.channel}
        </p>
      </button>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          size="sm"
          onClick={() => {
            if (inRoom) leaveRoom();
            close();
          }}
          aria-label={inRoom ? "Leave room" : "Close player"}
        >
          {inRoom ? <DoorOpen size={14} aria-hidden /> : <X size={14} aria-hidden />}
        </IconButton>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { data: session } = useSession();
  const { preferences, updatePreferences } = usePreferences();
  const { room, leaveRoom } = useRoomSession();
  const { video, inRoom } = usePlayerSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const subscriptions = useQuery({ ...subscriptionsQuery(), enabled: Boolean(session) });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState("");
  const [debouncedDraft, setDebouncedDraft] = useState("");
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [localRecent, setLocalRecent] = useState(readRecentSearches);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const href = useRouterState({ select: (state) => state.location.href });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const searchStr = useRouterState({ select: (state) => state.location.searchStr });

  const serverRecent = useQuery({ ...recentSearchesQuery(), enabled: Boolean(session) });
  const recentTerms = session ? (serverRecent.data?.terms ?? []) : localRecent;

  const suggestions = useQuery({
    queryKey: ["suggest", debouncedDraft],
    queryFn: ({ signal }) => fetchSuggestions(debouncedDraft, signal),
    enabled: suggestOpen && debouncedDraft.length > 0,
    staleTime: 60_000,
    retry: false,
  });

  const isWide = useIsWideViewport();
  const collapsed = preferences.sidebarCollapsed;
  const onStageRoute = pathname.startsWith("/rooms/") || pathname.startsWith("/watch");
  const showMobileMini = !isWide && Boolean(video) && !onStageRoute;

  usePresenceHeartbeat({ video, inRoom });

  useEffect(() => {
    const onOpenCustomizer = () => {
      setSettingsOpen(false);
      setCustomizerOpen(true);
    };
    window.addEventListener("muse:open-customizer", onOpenCustomizer);
    return () => window.removeEventListener("muse:open-customizer", onOpenCustomizer);
  }, []);

  useEffect(() => {
    setSettingsOpen(false);
    setSuggestOpen(false);
  }, [href]);

  // Keep top search bar synced with /search?q=...
  useEffect(() => {
    if (pathname !== "/search") return;
    const params = new URLSearchParams(searchStr);
    const q = params.get("q") ?? "";
    setSearchDraft(q);
  }, [pathname, searchStr]);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedDraft(searchDraft.trim()), 180);
    return () => clearTimeout(id);
  }, [searchDraft]);

  useEffect(() => () => clearTimeout(blurTimerRef.current), []);

  useEffect(() => {
    if (mobileSearchOpen) {
      mobileSearchInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

  // Global "/" shortcut to focus top search bar, and Cmd/Ctrl+B to toggle sidebar
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;

      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        updatePreferences({ sidebarCollapsed: !preferences.sidebarCollapsed });
        return;
      }

      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      if (!searchInputRef.current) return;
      event.preventDefault();
      searchInputRef.current.focus();
      searchInputRef.current.select();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preferences.sidebarCollapsed, updatePreferences]);

  function runSearch(raw: string) {
    const q = raw.trim();
    setSuggestOpen(false);
    setMobileSearchOpen(false);
    searchInputRef.current?.blur();
    mobileSearchInputRef.current?.blur();

    if (!q) {
      void navigate({ to: "/search", search: { q: "" } });
      return;
    }

    setSearchDraft(q);
    if (session) {
      queryClient.setQueryData<{ terms: string[] }>(["recent-searches"], (old) => ({
        terms: addRecentTerm(old?.terms ?? [], q),
      }));
      void addServerSearch(q).catch(() =>
        queryClient.invalidateQueries({ queryKey: ["recent-searches"] }),
      );
    } else {
      setLocalRecent(rememberSearch(q));
    }

    void navigate({ to: "/search", search: { q } });
  }

  function submitTopSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    runSearch(searchDraft);
  }

  const dropdownItems = searchDraft.trim().length > 0 ? (suggestions.data ?? []) : recentTerms;
  const showDropdown = suggestOpen && dropdownItems.length > 0;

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
    queryClient.removeQueries({ queryKey: ["subscriptions"] });
    navigate({ to: "/sign-in" });
  }

  const navLinkClass =
    "group relative flex items-center gap-3 rounded-[var(--radius-control)] border border-transparent px-3 py-2 text-[13px] font-semibold text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  const activeNavProps = {
    className: "border-subtle bg-surface text-primary",
  };

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-canvas font-sans text-primary">
      {/* Persistent Top Bar */}
      <header className="relative z-[45] flex h-[56px] shrink-0 items-center gap-2 border-b border-subtle bg-canvas px-3 wide:gap-3 wide:px-4">
        {mobileSearchOpen ? (
          <form
            onSubmit={submitTopSearch}
            role="search"
            className="relative flex w-full items-center gap-1.5 wide:hidden"
          >
            <IconButton
              size="md"
              onClick={() => {
                setMobileSearchOpen(false);
                setSuggestOpen(false);
              }}
              aria-label="Close search"
            >
              <ArrowLeft size={18} aria-hidden />
            </IconButton>

            <div className="relative flex min-w-0 flex-1 items-center">
              <input
                ref={mobileSearchInputRef}
                type="search"
                value={searchDraft}
                onChange={(event) => {
                  setSearchDraft(event.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => {
                  clearTimeout(blurTimerRef.current);
                  setSuggestOpen(true);
                }}
                onBlur={() => {
                  blurTimerRef.current = setTimeout(() => setSuggestOpen(false), 150);
                }}
                placeholder="Search YouTube…"
                aria-label="Search YouTube"
                enterKeyHint="search"
                className="h-9 w-full rounded-lg border border-strong bg-surface pl-3 pr-9 text-sm text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-1 grid size-7 place-items-center rounded-md text-secondary hover:bg-hover hover:text-primary"
              >
                <MagnifyingGlass size={16} aria-hidden />
              </button>
            </div>

            {showDropdown && (
              <ul
                role="listbox"
                aria-label="Search suggestions"
                className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-subtle bg-elevated p-1 shadow-[var(--shadow-float)]"
              >
                {dropdownItems.slice(0, 8).map((item) => (
                  <li key={item}>
                    <button
                      type="button"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => runSearch(item)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-primary hover:bg-hover"
                    >
                      <MagnifyingGlass size={14} className="shrink-0 text-muted" aria-hidden />
                      <span className="truncate">{item}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
        ) : (
          <>
            <div className="flex items-center">
              <Wordmark />
            </div>

            {/* Desktop global search */}
            <form
              onSubmit={submitTopSearch}
              role="search"
              className="relative mx-auto hidden w-full max-w-xl items-center wide:flex"
            >
              <div className="relative flex w-full items-center">
                <input
                  ref={searchInputRef}
                  type="search"
                  value={searchDraft}
                  onChange={(event) => {
                    setSearchDraft(event.target.value);
                    setSuggestOpen(true);
                  }}
                  onFocus={() => {
                    clearTimeout(blurTimerRef.current);
                    setSuggestOpen(true);
                  }}
                  onBlur={() => {
                    blurTimerRef.current = setTimeout(() => setSuggestOpen(false), 150);
                  }}
                  placeholder="Search videos and channels…"
                  aria-label="Search YouTube"
                  className="h-9 w-full rounded-[var(--radius-control)] border border-subtle bg-surface/85 pl-4 pr-16 text-[13px] text-primary placeholder:text-muted transition-colors duration-150 focus:border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
                {!searchDraft && (
                  <kbd
                    aria-hidden
                    className="pointer-events-none absolute right-9 hidden rounded border border-subtle bg-canvas px-1.5 py-0.5 text-[10px] font-semibold text-muted sm:inline"
                  >
                    /
                  </kbd>
                )}
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="absolute right-1.5 grid size-7 place-items-center rounded-[var(--radius-control)] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <MagnifyingGlass size={15} aria-hidden />
                </button>
              </div>

              {showDropdown && (
                <ul
                  role="listbox"
                  aria-label="Search suggestions"
                  className="absolute inset-x-0 top-full z-50 mt-2 max-h-72 overflow-y-auto border border-subtle bg-elevated p-1.5 shadow-[var(--shadow-float)]"
                  style={{ borderRadius: "var(--radius-card)" }}
                >
                  {dropdownItems.slice(0, 8).map((item) => (
                    <li key={item}>
                      <button
                        type="button"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => runSearch(item)}
                        className="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-3 py-2 text-left text-[13px] text-primary hover:bg-hover"
                      >
                        <MagnifyingGlass size={14} className="shrink-0 text-muted" aria-hidden />
                        <span className="truncate">{item}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </form>

            <div className="ml-auto flex items-center gap-1.5 wide:ml-0 wide:gap-2">
              {inRoom && room && pathname !== `/rooms/${room.id}` && (
                <Link
                  to="/rooms/$id"
                  params={{ id: room.id }}
                  className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <Badge variant="online">
                    <span className="size-1.5 rounded-full bg-online" aria-hidden />
                    In room ({room.participants.length})
                  </Badge>
                </Link>
              )}

              <IconButton
                size="md"
                onClick={() => setMobileSearchOpen(true)}
                aria-label="Search"
                className="wide:hidden"
              >
                <MagnifyingGlass size={18} aria-hidden />
              </IconButton>

              <FriendsMobileDrawerButton />

          {session ? (
            <Menu.Root>
              <Menu.Trigger
                aria-label="Account menu"
                className="flex items-center gap-2 rounded-lg p-1 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span
                  aria-hidden
                  className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-semibold text-accent-fg"
                >
                  {(session.user.name || session.user.username || "?").slice(0, 1).toUpperCase()}
                </span>
              </Menu.Trigger>

              <Menu.Portal>
                <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
                  <Menu.Popup className="min-w-52 rounded-xl border border-subtle bg-elevated p-1 text-primary shadow-[var(--shadow-float)] transition-[opacity,transform] duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none">
                    <div className="px-2.5 py-2">
                      <p className="truncate text-[13px] font-semibold">{session.user.name}</p>
                      {(session.user.displayUsername ?? session.user.username) && (
                        <p className="truncate text-[12px] text-secondary">
                          @{session.user.displayUsername ?? session.user.username}
                        </p>
                      )}
                    </div>
                    <div role="separator" className="my-1 h-px bg-subtle" />
                    <Menu.Item
                      onClick={() => setSettingsOpen(true)}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-primary outline-none data-highlighted:bg-hover"
                    >
                      <Gear size={16} aria-hidden />
                      Settings
                    </Menu.Item>
                    <Menu.Item
                      onClick={signOut}
                      className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-primary outline-none data-highlighted:bg-hover"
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
              className="echofi-roll-btn inline-flex h-8 items-center rounded-[var(--radius-control)] bg-accent px-4 text-[13px] font-semibold text-accent-fg transition-colors duration-150 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="echofi-roll-label">
                <span className="echofi-roll-primary">
                  <SignIn size={14} aria-hidden />
                  Sign in
                </span>
                <span aria-hidden className="echofi-roll-clone">
                  <SignIn size={14} aria-hidden />
                  Sign in
                </span>
              </span>
            </Link>
              )}
            </div>
          </>
        )}
      </header>

      {/* Mobile In-Flow Mini-Player Strip */}
      {showMobileMini && <MobileMiniBar />}

      {/* Main Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Left Sidebar */}
        <aside
          aria-label="Primary navigation"
          className={`group/sidebar relative z-30 hidden shrink-0 flex-col border-r border-subtle bg-sidebar transition-[width] duration-200 wide:flex ${
            collapsed ? "w-[68px] items-center px-2.5 py-4" : "w-[248px] px-3.5 py-4"
          }`}
        >
          {preferences.backdrop !== "clean" && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="absolute -top-20 left-1/2 h-44 w-56 -translate-x-1/2 rounded-full blur-3xl"
                style={{
                  opacity: "calc(var(--glow-opacity) * 0.55)",
                  background:
                    "radial-gradient(ellipse at center, var(--accent) 0%, transparent 72%)",
                }}
              />
            </div>
          )}

          {/* Subtle border-edge rail toggle (also Cmd/Ctrl+B) */}
          <button
            type="button"
            onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar (Ctrl+B)" : "Collapse sidebar (Ctrl+B)"}
            className="group/rail absolute -right-2.5 inset-y-0 z-40 flex w-5 items-center justify-center focus-visible:outline-none"
          >
            <span
              aria-hidden
              className="absolute inset-y-0 left-1/2 z-0 w-px -translate-x-1/2 bg-accent/0 transition-colors duration-150 group-hover/rail:bg-accent/55"
            />
            <span className="relative z-10 grid size-6 place-items-center rounded-[var(--radius-control)] border border-subtle bg-elevated text-secondary opacity-0 shadow-sm transition-all duration-150 group-hover/sidebar:opacity-100 group-hover/rail:border-strong group-hover/rail:text-primary group-focus-visible/rail:opacity-100 group-focus-visible/rail:outline-2 group-focus-visible/rail:outline-offset-2 group-focus-visible/rail:outline-accent">
              {collapsed ? (
                <CaretRight size={12} weight="bold" aria-hidden />
              ) : (
                <CaretLeft size={12} weight="bold" aria-hidden />
              )}
            </span>
          </button>

          <nav aria-label="Library" className="relative z-10 flex w-full flex-col gap-1">
            <Link
              to="/"
              activeOptions={{ exact: true }}
              activeProps={activeNavProps}
              title="Home"
              className={`${navLinkClass} ${collapsed ? "justify-center px-0" : ""}`}
            >
              <House size={18} aria-hidden />
              {!collapsed && <span className="flex-1">Home</span>}
              {!collapsed && (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-accent opacity-0 transition-opacity duration-200 [.border-subtle_&]:opacity-100"
                />
              )}
            </Link>
            <Link
              to="/subscriptions"
              activeProps={activeNavProps}
              title="Subscriptions"
              className={`${navLinkClass} ${collapsed ? "justify-center px-0" : ""}`}
            >
              <BellSimple size={18} aria-hidden />
              {!collapsed && <span className="flex-1">Subscriptions</span>}
              {!collapsed && (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-accent opacity-0 transition-opacity duration-200 [.border-subtle_&]:opacity-100"
                />
              )}
            </Link>
            <Link
              to="/library"
              activeProps={activeNavProps}
              title="Library"
              className={`${navLinkClass} ${collapsed ? "justify-center px-0" : ""}`}
            >
              <Books size={18} aria-hidden />
              {!collapsed && <span className="flex-1">Library</span>}
              {!collapsed && (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-accent opacity-0 transition-opacity duration-200 [.border-subtle_&]:opacity-100"
                />
              )}
            </Link>
            <Link
              to="/friends"
              activeProps={activeNavProps}
              title="Friends"
              className={`${navLinkClass} ${collapsed ? "justify-center px-0" : ""}`}
            >
              <UsersThree size={18} aria-hidden />
              {!collapsed && <span className="flex-1">Friends</span>}
              {!collapsed && (
                <span
                  aria-hidden
                  className="size-1.5 rounded-full bg-accent opacity-0 transition-opacity duration-200 [.border-subtle_&]:opacity-100"
                />
              )}
            </Link>
          </nav>

          {!collapsed && (
            <div className="relative z-10 mt-6 flex min-h-0 flex-1 flex-col overflow-y-auto border-t border-subtle pt-5">
              <div>
                <h2 className="flex items-center gap-2 px-3 text-[11px] font-semibold text-muted">
                  <span className="size-1 rounded-full bg-accent/80" aria-hidden />
                  Playlists
                </h2>

                {!session && (
                  <p className="mt-2 px-3 text-[12px] leading-5 text-secondary">
                    Sign in to build playlists.
                  </p>
                )}

                {session && playlists.isPending && (
                  <p className="mt-2 px-3 text-[12px] text-secondary">Loading…</p>
                )}

                {session && playlists.isError && (
                  <p className="mt-2 px-3 text-[12px] text-danger">{playlists.error.message}</p>
                )}

                {session && playlists.data?.length === 0 && (
                  <p className="mt-2 px-3 text-[12px] leading-5 text-secondary">
                    Save a video to create your first playlist.
                  </p>
                )}

                {session && playlists.data && playlists.data.length > 0 && (
                  <ul className="mt-2 flex max-h-52 flex-col gap-0.5 overflow-y-auto">
                    {playlists.data.map((item) => (
                      <li key={item.id}>
                        <Link
                          to="/playlist/$id"
                          params={{ id: item.id }}
                          activeProps={activeNavProps}
                          className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-transparent px-3 py-1.5 text-[13px] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <span
                            aria-hidden
                            className={`h-3 w-1 shrink-0 rounded-full ${playlistTone[item.color] ?? "bg-accent"}`}
                          />
                          <span className="min-w-0 flex-1 truncate">{item.name}</span>
                          <span className="text-[11px] tabular-nums text-muted">
                            {item.itemCount}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {session && subscriptions.data && subscriptions.data.subscriptions.length > 0 && (
                <div className="mt-5 border-t border-subtle pt-5">
                  <div className="flex items-center justify-between px-3">
                    <h2 className="flex items-center gap-2 text-[11px] font-semibold text-muted">
                      <span className="size-1 rounded-full bg-accent/80" aria-hidden />
                      Subscriptions
                    </h2>
                    <Link
                      to="/subscriptions"
                      className="text-[11px] font-semibold text-muted transition-colors duration-150 hover:text-primary"
                    >
                      All
                    </Link>
                  </div>
                  <ul className="mt-2 flex max-h-48 flex-col gap-0.5 overflow-y-auto">
                    {subscriptions.data.subscriptions.slice(0, 12).map((channel) => (
                      <li key={channel.channelId}>
                        <Link
                          to="/channel/$id"
                          params={{ id: channel.channelId }}
                          activeProps={activeNavProps}
                          className="flex items-center gap-2 rounded-[var(--radius-control)] border border-transparent px-3 py-1.5 text-[13px] text-secondary transition-colors duration-150 hover:bg-hover hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                        >
                          <ChannelAvatar
                            name={channel.name}
                            src={channel.thumbnail}
                            size="xs"
                            className="size-5 text-[10px]"
                          />
                          <span className="min-w-0 flex-1 truncate">{channel.name}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <FriendsSidebarSection />
            </div>
          )}
        </aside>

        {/* Scrollable Route Content */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <RoomRequestAlerts />
          <main className="min-h-0 flex-1 overflow-y-auto bg-canvas">{children}</main>
        </div>
      </div>

      {/* Mobile Bottom Navigation (4 tabs; Search lives in top bar) */}
      <nav
        aria-label="Mobile navigation"
        className="z-30 grid shrink-0 grid-cols-4 border-t border-subtle bg-sidebar px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] wide:hidden"
      >
        <Link
          to="/"
          activeOptions={{ exact: true }}
          activeProps={{ className: "text-accent" }}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-secondary transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <House size={20} aria-hidden />
          <span className="text-[11px] font-semibold">Home</span>
        </Link>
        <Link
          to="/subscriptions"
          activeProps={{ className: "text-accent" }}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-secondary transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <BellSimple size={20} aria-hidden />
          <span className="text-[11px] font-semibold">Subs</span>
        </Link>
        <Link
          to="/library"
          activeProps={{ className: "text-accent" }}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-secondary transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <Books size={20} aria-hidden />
          <span className="text-[11px] font-semibold">Library</span>
        </Link>
        <Link
          to="/friends"
          activeProps={{ className: "text-accent" }}
          className="flex flex-col items-center gap-0.5 rounded-lg py-1 text-secondary transition-colors duration-150 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <UsersThree size={20} aria-hidden />
          <span className="text-[11px] font-semibold">Friends</span>
        </Link>
      </nav>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <HomeCustomizer open={customizerOpen} onClose={() => setCustomizerOpen(false)} />
    </div>
  );
}
