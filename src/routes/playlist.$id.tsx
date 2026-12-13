import { X } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { playlistQuery, removePlaylistItem, toVideo } from "../lib/playlists";
import { usePlayer } from "../lib/player";

function PlaylistPage() {
  const { id } = Route.useParams();
  const { play } = usePlayer();
  const queryClient = useQueryClient();
  const playlist = useQuery(playlistQuery(id));
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(videoId: string, title: string) {
    setRemoving(videoId);
    setError(null);

    try {
      await removePlaylistItem(id, videoId);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["playlist", id] }),
        queryClient.invalidateQueries({ queryKey: ["playlists"] }),
      ]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not remove ${title}.`);
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="flex min-h-full flex-col px-6 py-8 sm:px-10 sm:py-10">
      <h1 className="font-serif text-4xl italic leading-tight">
        {playlist.data?.name ?? "Playlist"}
      </h1>

      {playlist.data && (
        <p className="mt-2 text-[13px] text-ink-soft">
          {playlist.data.items.length === 0
            ? "No videos yet"
            : `${playlist.data.items.length} ${playlist.data.items.length === 1 ? "video" : "videos"}`}
        </p>
      )}

      <div className="mt-8 max-w-3xl flex-1">
        {playlist.isPending && (
          <ul aria-label="Loading playlist" className="motion-safe:animate-pulse">
            {[0, 1, 2].map((row) => (
              <li key={row} className="flex gap-4 py-4">
                <div className="aspect-video w-40 shrink-0 rounded-lg bg-line" />
                <div className="flex flex-1 flex-col gap-2 py-1">
                  <div className="h-4 w-3/4 rounded bg-line" />
                  <div className="h-3 w-1/3 rounded bg-line" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {playlist.isError && (
          <div role="alert" className="text-sm">
            <p className="text-danger">{playlist.error.message}</p>
            {playlist.error.message.includes("Sign in") ? (
              <Link
                to="/sign-in"
                className="mt-3 inline-flex h-9 items-center rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Sign in
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => playlist.refetch()}
                className="mt-3 rounded-lg border border-line px-3 py-1.5 font-semibold transition-colors duration-150 hover:bg-ink/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                Try again
              </button>
            )}
          </div>
        )}

        {playlist.data && playlist.data.items.length === 0 && (
          <p className="text-ink-soft">
            This playlist is empty. Play a video, then save it from the dock.
          </p>
        )}

        {playlist.data && playlist.data.items.length > 0 && (
          <ul aria-label="Playlist videos" className="divide-y divide-line">
            {playlist.data.items.map((item) => (
              <li key={item.videoId} className="flex items-center gap-2 py-4">
                <button
                  type="button"
                  onClick={() => play(toVideo(item))}
                  className="flex min-w-0 flex-1 gap-4 text-left transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  {item.thumbnail ? (
                    <img
                      src={item.thumbnail}
                      alt=""
                      width={160}
                      height={90}
                      loading="lazy"
                      className="aspect-video w-28 shrink-0 rounded-lg bg-line object-cover sm:w-40"
                    />
                  ) : (
                    <div className="aspect-video w-28 shrink-0 rounded-lg bg-line sm:w-40" />
                  )}
                  <div className="min-w-0 self-center">
                    <p className="line-clamp-2 text-sm font-semibold">{item.title}</p>
                    <p className="mt-1 truncate text-[13px] text-ink-soft">
                      {item.channel}
                      {item.duration && <span> · {item.duration}</span>}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => remove(item.videoId, item.title)}
                  disabled={removing === item.videoId}
                  aria-label={`Remove ${item.title}`}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft transition-colors duration-150 hover:bg-ink/5 hover:text-ink disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                  <X size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && (
          <p role="alert" className="mt-3 text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

export const Route = createFileRoute("/playlist/$id")({ component: PlaylistPage });
