import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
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

function CompactCard({ video }: { video: ReturnType<typeof toVideo> }) {
  const { play } = usePlayer();

  return (
    <li className="w-60 shrink-0">
      <button
        type="button"
        onClick={() => play(video)}
        aria-label={`Play ${video.title}`}
        className="flex h-full w-full cursor-pointer flex-col rounded-lg p-2 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink"
      >
        {video.thumbnail ? (
          <img
            src={video.thumbnail}
            alt=""
            width={224}
            height={126}
            loading="lazy"
            className="aspect-video w-full rounded-lg bg-line object-cover"
          />
        ) : (
          <span className="block aspect-video w-full rounded-lg bg-line" />
        )}
        <span className="mt-2 line-clamp-2 w-full text-[13px] font-semibold">{video.title}</span>
        <span className="mt-1 w-full truncate text-[12px] text-ink-soft">
          {video.channel}
          {video.duration && <span> · {video.duration}</span>}
        </span>
      </button>
    </li>
  );
}

function Home() {
  const { data: session } = useSession();
  const { play } = usePlayer();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const likes = useQuery({ ...recentLikesQuery(), enabled: Boolean(session) });
  const latest = useQuery({ ...latestHistoryQuery(), enabled: Boolean(session) });
  const [watch] = useState(readWatchProgress);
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

  const showEmpty = session
    ? !resumable && playlists.data?.length === 0 && recent.length === 0 && channels.length === 0
    : !resumable;

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">Home</h1>

      {resumable && (
        <section aria-label="Continue watching" className="mt-8 max-w-3xl">
          <h2 className="text-[12px] font-semibold text-ink-soft">Continue watching</h2>
          <button
            type="button"
            onClick={() => play(resumable.video, resumable.positionSeconds)}
            aria-label={`Continue watching ${resumable.video.title}`}
            className="mt-2 flex w-full cursor-pointer items-center gap-4 rounded-lg py-3 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {resumable.video.thumbnail ? (
              <img
                src={resumable.video.thumbnail}
                alt=""
                width={160}
                height={90}
                className="aspect-video w-28 shrink-0 rounded-lg bg-line object-cover sm:w-40"
              />
            ) : (
              <div className="aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
            )}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold">{resumable.video.title}</p>
              <p className="mt-1 truncate text-[13px] text-ink-soft">{resumable.video.channel}</p>
              <progress
                aria-label="Watch progress"
                value={resumable.positionSeconds}
                max={resumable.durationSeconds}
                className="mt-2 h-1 w-full accent-ink"
              />
              <p className="mt-1 text-[12px] tabular-nums text-ink-soft">
                {clock(resumable.positionSeconds)} of {clock(resumable.durationSeconds)}
              </p>
            </div>
          </button>
        </section>
      )}

      {session && (likes.isPending || likes.isError || recent.length > 0) && (
        <section aria-label="Recently liked" className="mt-8 max-w-3xl">
          <h2 className="text-[12px] font-semibold text-ink-soft">Recently liked</h2>

          {likes.isPending && (
            <ul aria-label="Loading liked videos" className="mt-2 flex gap-3 motion-safe:animate-pulse">
              {[0, 1].map((card) => (
                <li key={card} className="w-56 shrink-0">
                  <div className="aspect-video w-full rounded-lg bg-line" />
                  <div className="mt-2 h-4 w-3/4 rounded bg-line" />
                  <div className="mt-1 h-3 w-1/3 rounded bg-line" />
                </li>
              ))}
            </ul>
          )}

          {likes.isError && (
            <div role="alert" className="mt-2 text-sm">
              <p className="text-danger">{likes.error.message}</p>
              <button
                type="button"
                onClick={() => likes.refetch()}
                className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Try again
              </button>
            </div>
          )}

          {recent.length > 0 && (
            <ul aria-label="Recently liked videos" className="-mx-2 mt-2 flex overflow-x-auto pb-1">
              {recent.map((video) => (
                <CompactCard key={video.videoId} video={toVideo(video)} />
              ))}
            </ul>
          )}
        </section>
      )}

      {session && channels.length > 0 && (
        <section aria-label="Channels you like" className="mt-8 max-w-3xl">
          <h2 className="text-[12px] font-semibold text-ink-soft">Channels you like</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {channels.map((channel) => (
              <li key={channel.channelId}>
                <Link
                  to="/channel/$id"
                  params={{ id: channel.channelId }}
                  className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-sm transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <span
                    aria-hidden
                    className="grid size-6 place-items-center rounded-full bg-frame text-[11px] font-semibold"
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
        <ul aria-label="Loading playlists" className="mt-8 max-w-3xl motion-safe:animate-pulse">
          {[0, 1].map((row) => (
            <li key={row} className="flex items-center gap-3 py-3">
              <div className="h-4 w-1 rounded-full bg-line" />
              <div className="h-4 w-48 rounded bg-line" />
            </li>
          ))}
        </ul>
      )}

      {session && playlists.isError && (
        <div role="alert" className="mt-8 max-w-3xl text-sm">
          <p className="text-danger">{playlists.error.message}</p>
          <button
            type="button"
            onClick={() => playlists.refetch()}
            className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            Try again
          </button>
        </div>
      )}

      {session && playlists.data && playlists.data.length > 0 && (
        <section aria-label="Your playlists" className="mt-8 max-w-3xl">
          <h2 className="text-[12px] font-semibold text-ink-soft">Your playlists</h2>
          <ul className="mt-2 divide-y divide-line">
            {playlists.data.map((item) => (
              <li key={item.id}>
                <Link
                  to="/playlist/$id"
                  params={{ id: item.id }}
                  className="flex items-center gap-3 py-3 text-sm transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <span
                    aria-hidden
                    className={`h-4 w-1 shrink-0 rounded-full ring-1 ring-ink/25 ring-inset ${playlistTone[item.color] ?? "bg-frame"}`}
                  />
                  <span className="min-w-0 flex-1 truncate font-semibold">{item.name}</span>
                  <span className="text-[12px] tabular-nums text-ink-soft">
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
          <div className="max-w-[38ch]">
            <h2 className="text-base font-semibold">
              {session ? "Your library is empty" : "Nothing saved yet"}
            </h2>
            <p className="mt-2 text-ink-soft">
              {session
                ? "Search to find something to watch, then save it to a playlist. Your playlists show up on this page."
                : "Browse and watch without an account. Sign in when you want to like videos and build playlists."}
            </p>
            {!session && (
              <Link
                to="/sign-in"
                className="mt-4 inline-flex h-9 items-center rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
                    className="inline-flex h-9 items-center rounded-lg border border-line px-3 text-sm transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
