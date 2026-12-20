import { Play, UsersThree } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Badge, Button, Skeleton, buttonClassName } from "../components/ui";
import { sendRoomRequest, useFriendsQuery } from "../lib/friends";
import { historyToVideo, latestHistoryQuery } from "../lib/history";
import { favouriteChannels, recentLikesQuery } from "../lib/home";
import { toVideo, type LikedVideo } from "../lib/likes";
import { usePlayer } from "../lib/player";
import { playlistTone, playlistsQuery } from "../lib/playlists";
import { useSession } from "../lib/session";
import { readWatchProgress } from "../lib/watch-progress";

const searchIdeas = ["lofi", "live sets", "documentaries", "piano"];

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
}

function VideoGridCard({ video }: { video: ReturnType<typeof toVideo> }) {
  const { play } = usePlayer();

  return (
    <li>
      <button
        type="button"
        onClick={() => play(video)}
        aria-label={`Play ${video.title}`}
        className="group flex h-full w-full cursor-pointer flex-col rounded-xl p-1.5 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-hover">
          {video.thumbnail && (
            <img
              src={video.thumbnail}
              alt=""
              width={320}
              height={180}
              loading="lazy"
              className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02] motion-reduce:transition-none"
            />
          )}
          {video.duration && (
            <span className="absolute bottom-1.5 right-1.5 rounded bg-player/85 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-player-fg">
              {video.duration}
            </span>
          )}
        </div>
        <span className="mt-2 line-clamp-2 w-full text-[13px] font-semibold leading-snug text-primary">
          {video.title}
        </span>
        {video.channel && (
          <span className="mt-1 w-full truncate text-[12px] text-secondary">{video.channel}</span>
        )}
      </button>
    </li>
  );
}

function Home() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const { play } = usePlayer();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const likes = useQuery({ ...recentLikesQuery(), enabled: Boolean(session) });
  const latest = useQuery({ ...latestHistoryQuery(), enabled: Boolean(session) });
  const friends = useFriendsQuery();
  const [watch] = useState(readWatchProgress);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [invitedIds, setInvitedIds] = useState<string[]>([]);

  const latestItem = latest.data?.items[0];
  const serverResumable =
    session && latestItem && latestItem.positionSeconds < latestItem.durationSeconds - 10
      ? {
          video: historyToVideo(latestItem),
          positionSeconds: latestItem.positionSeconds,
          durationSeconds: latestItem.durationSeconds,
          updatedAt: latestItem.updatedAt,
        }
      : null;
  const guestResumable =
    watch && watch.durationSeconds > 0 && watch.positionSeconds < watch.durationSeconds - 10
      ? watch
      : null;
  const resumable = session ? serverResumable : guestResumable;
  const recent: LikedVideo[] = (likes.data?.likes ?? []).slice(0, 6);
  const channels = favouriteChannels(likes.data?.likes ?? []);
  const friendsWatching = (friends.data?.friends ?? []).filter((f) => f.online && f.video);

  const showEmpty = session
    ? !resumable &&
      friendsWatching.length === 0 &&
      playlists.data?.length === 0 &&
      recent.length === 0 &&
      channels.length === 0
    : !resumable;

  async function inviteFriend(friendId: string) {
    setInvitingId(friendId);
    try {
      await sendRoomRequest(friendId, "accepter");
      setInvitedIds((prev) => (prev.includes(friendId) ? prev : [...prev, friendId]));
      await queryClient.invalidateQueries({ queryKey: ["friends"] });
    } finally {
      setInvitingId(null);
    }
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">Home</h1>

      {resumable && (
        <section aria-label="Continue watching" className="mt-6">
          <h2 className="text-[13px] font-semibold text-secondary">Continue watching</h2>
          <button
            type="button"
            onClick={() => play(resumable.video, resumable.positionSeconds)}
            aria-label={`Continue watching ${resumable.video.title}`}
            className="mt-2.5 flex w-full cursor-pointer items-center gap-4 rounded-xl border border-subtle bg-surface p-3 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-hover sm:w-48">
              {resumable.video.thumbnail && (
                <img
                  src={resumable.video.thumbnail}
                  alt=""
                  width={192}
                  height={108}
                  className="size-full object-cover"
                />
              )}
              <span
                aria-hidden
                className="absolute bottom-2 left-2 grid size-7 place-items-center rounded-full bg-accent text-accent-fg"
              >
                <Play size={12} weight="fill" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold text-primary">
                {resumable.video.title}
              </p>
              <p className="mt-1 truncate text-[13px] text-secondary">{resumable.video.channel}</p>
              <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-hover">
                <div
                  className="h-full rounded-full bg-accent"
                  style={{
                    width: `${Math.min(100, Math.round((resumable.positionSeconds / resumable.durationSeconds) * 100))}%`,
                  }}
                />
              </div>
              <p className="mt-1.5 text-[12px] tabular-nums text-muted">
                {clock(resumable.positionSeconds)} of {clock(resumable.durationSeconds)}
              </p>
            </div>
          </button>
        </section>
      )}

      {session && friendsWatching.length > 0 && (
        <section aria-label="Friends watching now" className="mt-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-secondary">Friends watching now</h2>
            <Link to="/friends" className="text-[12px] font-semibold text-accent hover:underline">
              All friends
            </Link>
          </div>
          <ul className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {friendsWatching.slice(0, 3).map((friend) => {
              const video = friend.video!;
              const invited = invitedIds.includes(friend.id);
              return (
                <li
                  key={friend.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-subtle bg-surface p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="relative grid size-7 shrink-0 place-items-center rounded-full bg-accent-subtle text-[11px] font-semibold text-primary">
                      {(friend.name || friend.username || "?").slice(0, 1).toUpperCase()}
                      <span
                        aria-hidden
                        className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-online ring-2 ring-surface"
                      />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-primary">
                      {friend.name}
                    </span>
                    <Badge variant="online">Live</Badge>
                  </div>

                  <button
                    type="button"
                    onClick={() => play(video)}
                    className="flex items-center gap-2.5 rounded-lg p-1 text-left transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {video.thumbnail ? (
                      <img
                        src={video.thumbnail}
                        alt=""
                        width={88}
                        height={50}
                        loading="lazy"
                        className="aspect-video w-20 shrink-0 rounded-md bg-hover object-cover"
                      />
                    ) : (
                      <span className="aspect-video w-20 shrink-0 rounded-md bg-hover" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 block text-[12px] font-semibold leading-4 text-primary">
                        {video.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-secondary">
                        {video.channel}
                      </span>
                    </span>
                  </button>

                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={invitingId !== null || invited}
                    onClick={() => inviteFriend(friend.id)}
                    className="w-full"
                  >
                    <UsersThree size={13} aria-hidden />
                    {invited ? "Invite sent" : invitingId === friend.id ? "Inviting…" : "Watch together"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {session && (likes.isPending || likes.isError || recent.length > 0) && (
        <section aria-label="Recently liked" className="mt-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-secondary">Recently liked</h2>
            {recent.length > 0 && (
              <Link to="/liked" className="text-[12px] font-semibold text-accent hover:underline">
                View all
              </Link>
            )}
          </div>

          {likes.isPending && (
            <ul
              aria-label="Loading liked videos"
              className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              {[0, 1, 2].map((card) => (
                <li key={card}>
                  <Skeleton className="aspect-video w-full" />
                  <Skeleton className="mt-2 h-4 w-3/4" />
                  <Skeleton className="mt-1 h-3 w-1/3" />
                </li>
              ))}
            </ul>
          )}

          {likes.isError && (
            <div role="alert" className="mt-2.5 text-sm">
              <p className="text-danger">{likes.error.message}</p>
              <Button size="sm" variant="secondary" onClick={() => likes.refetch()} className="mt-2">
                Try again
              </Button>
            </div>
          )}

          {recent.length > 0 && (
            <ul
              aria-label="Recently liked videos"
              className="-mx-1.5 mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
            >
              {recent.map((video) => (
                <VideoGridCard key={video.videoId} video={toVideo(video)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {session && channels.length > 0 && (
        <section aria-label="Channels you like" className="mt-8">
          <h2 className="text-[13px] font-semibold text-secondary">Channels you like</h2>
          <ul className="mt-2.5 flex flex-wrap gap-2">
            {channels.map((channel) => (
              <li key={channel.channelId}>
                <Link
                  to="/channel/$id"
                  params={{ id: channel.channelId }}
                  className="flex items-center gap-2 rounded-lg border border-subtle bg-surface px-3 py-1.5 text-[13px] font-semibold text-primary transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span
                    aria-hidden
                    className="grid size-6 place-items-center rounded-full bg-accent-subtle text-[11px] font-semibold text-primary"
                  >
                    {channel.channel.charAt(0)}
                  </span>
                  <span className="max-w-40 truncate">{channel.channel}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {session && playlists.isPending && (
        <ul aria-label="Loading playlists" className="mt-8 flex flex-col gap-2.5">
          {[0, 1].map((row) => (
            <li key={row} className="flex items-center gap-3 py-2">
              <Skeleton className="h-4 w-1 rounded-full" />
              <Skeleton className="h-4 w-48" />
            </li>
          ))}
        </ul>
      )}

      {session && playlists.isError && (
        <div role="alert" className="mt-8 text-sm">
          <p className="text-danger">{playlists.error.message}</p>
          <Button size="sm" variant="secondary" onClick={() => playlists.refetch()} className="mt-2">
            Try again
          </Button>
        </div>
      )}

      {session && playlists.data && playlists.data.length > 0 && (
        <section aria-label="Your playlists" className="mt-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[13px] font-semibold text-secondary">Your playlists</h2>
            <Link to="/library" className="text-[12px] font-semibold text-accent hover:underline">
              Open library
            </Link>
          </div>
          <ul className="mt-2.5 divide-y divide-subtle overflow-hidden rounded-xl border border-subtle bg-surface">
            {playlists.data.map((item) => (
              <li key={item.id}>
                <Link
                  to="/playlist/$id"
                  params={{ id: item.id }}
                  className="flex items-center gap-3 px-4 py-3 text-sm transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span
                    aria-hidden
                    className={`h-4 w-1 shrink-0 rounded-full ${playlistTone[item.color] ?? "bg-accent"}`}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold text-primary">
                    {item.name}
                  </span>
                  <span className="text-[12px] tabular-nums text-muted">
                    {item.itemCount} {item.itemCount === 1 ? "video" : "videos"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {showEmpty && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="max-w-[40ch] rounded-xl border border-subtle bg-surface p-6">
            <h2 className="text-base font-semibold text-primary">
              {session ? "Your library is empty" : "Welcome to muse"}
            </h2>
            <p className="mt-2 text-sm leading-6 text-secondary">
              {session
                ? "Search to find something to watch, save videos to playlists, or invite a friend to watch together."
                : "Browse and watch without an account. Sign in when you want playlists, likes, watch history, and rooms."}
            </p>
            {!session && (
              <Link
                to="/sign-in"
                className={buttonClassName({ variant: "primary", className: "mt-4" })}
              >
                Sign in
              </Link>
            )}
            <ul aria-label="Search ideas" className="mt-4 flex flex-wrap gap-2">
              {searchIdeas.map((term) => (
                <li key={term}>
                  <Link
                    to="/search"
                    search={{ q: term }}
                    className={buttonClassName({ variant: "secondary", size: "sm" })}
                  >
                    {term}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
