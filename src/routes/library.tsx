import {
  ClockCounterClockwise,
  DownloadSimple,
  GitMerge,
  Heart,
  LinkSimple,
  UsersThree,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ImportPlaylistDialog } from "../components/import-playlist-dialog";
import { MergePlaylistsDialog } from "../components/merge-playlists-dialog";
import { PageHeader } from "../components/page-header";
import { PlaylistCover } from "../components/playlist-cover";
import { Button, Skeleton, buttonClassName } from "../components/ui";
import { playlistTone, playlistsQuery } from "../lib/playlists";
import { useSession } from "../lib/session";

function LibraryPage() {
  const { data: session } = useSession();
  const playlists = useQuery({ ...playlistsQuery(), enabled: Boolean(session) });
  const [importOpen, setImportOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);

  const playlistList = playlists.data ?? [];

  return (
    <div className="mx-auto flex min-h-full w-full max-w-[1440px] flex-col px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <PageHeader
        eyebrow="Personal collection"
        title="Library"
        subtitle={
          session
            ? `${playlistList.length} playlist${playlistList.length === 1 ? "" : "s"}, likes, and watch history.`
            : "Your playlists, likes, and watch history in one studio space."
        }
        actions={
          session ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setImportOpen(true)}>
                <DownloadSimple size={15} aria-hidden />
                Import playlist
              </Button>
              {playlistList.length >= 2 && (
                <Button size="sm" variant="secondary" onClick={() => setMergeOpen(true)}>
                  <GitMerge size={15} aria-hidden />
                  Merge
                </Button>
              )}
              <Link
                to="/history"
                className={buttonClassName({ variant: "secondary", size: "sm" })}
              >
                <ClockCounterClockwise size={15} aria-hidden />
                History
              </Link>
            </>
          ) : undefined
        }
      />

      {!session && (
        <div className="flex flex-1 items-center justify-center py-12">
          <div
            className="max-w-[38ch] border border-subtle bg-surface p-6"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <h2 className="text-base font-semibold text-primary">Sign in to use your library</h2>
            <p className="mt-2 text-sm leading-6 text-secondary">
              Playlists, likes and watch history live in muse with your account. Browse and watch
              without one.
            </p>
            <Link
              to="/sign-in"
              className={buttonClassName({ variant: "primary", className: "mt-4" })}
            >
              Sign in
            </Link>
          </div>
        </div>
      )}

      {session && (
        <div className="mt-6 flex-1">
          <Link
            to="/liked"
            className="flex items-center gap-3.5 border border-subtle bg-surface/80 p-3.5 transition-colors duration-150 hover:border-strong hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            style={{ borderRadius: "var(--radius-card)" }}
          >
            <span
              aria-hidden
              className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent-subtle text-accent"
            >
              <Heart size={18} weight="fill" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-primary">Liked videos</span>
              <span className="block truncate text-[12px] text-secondary">Videos you liked</span>
            </span>
          </Link>

          <section aria-label="Playlists" className="mt-8">
            <h2 className="text-[13px] font-semibold text-secondary">Playlists</h2>

            {playlists.isPending && (
              <ul
                aria-label="Loading playlists"
                className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]"
              >
                {[0, 1, 2, 3].map((card) => (
                  <li key={card}>
                    <Skeleton className="aspect-square w-full" />
                    <Skeleton className="mt-2 h-4 w-3/4" />
                    <Skeleton className="mt-1 h-3 w-1/3" />
                  </li>
                ))}
              </ul>
            )}

            {playlists.isError && (
              <div role="alert" className="mt-3 text-sm">
                <p className="text-danger">{playlists.error.message}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => playlists.refetch()}
                  className="mt-2"
                >
                  Try again
                </Button>
              </div>
            )}

            {playlists.isSuccess && playlists.data.length === 0 && (
              <p className="mt-3 text-sm text-secondary">
                Save a video to make your first playlist.
              </p>
            )}

            {playlists.data && playlists.data.length > 0 && (
              <ul className="-mx-2 mt-2 grid grid-cols-2 gap-1 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
                {playlists.data.map((item) => (
                  <li key={item.id}>
                    <Link
                      to="/playlist/$id"
                      params={{ id: item.id }}
                      className="flex h-full flex-col rounded-xl p-2 transition-colors duration-150 hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                    >
                      <PlaylistCover
                        thumbnails={item.thumbnails}
                        color={item.color}
                        className="w-full"
                      />
                      <span className="mt-2 flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className={`h-3 w-1 shrink-0 rounded-full ${playlistTone[item.color] ?? "bg-accent"}`}
                        />
                        <span className="min-w-0 truncate text-sm font-semibold text-primary">
                          {item.name}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[12px] tabular-nums text-muted">
                        <span>
                          {item.itemCount} {item.itemCount === 1 ? "video" : "videos"}
                        </span>
                        {item.visibility === "friends" && (
                          <UsersThree size={12} aria-label="Shared with friends" />
                        )}
                        {item.visibility === "unlisted" && (
                          <LinkSimple size={12} aria-label="Anyone with link" />
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
      {session && (
        <>
          <ImportPlaylistDialog
            open={importOpen}
            onOpenChange={setImportOpen}
            existingPlaylists={playlistList}
          />
          <MergePlaylistsDialog
            open={mergeOpen}
            onOpenChange={setMergeOpen}
            playlists={playlistList}
          />
        </>
      )}
    </div>
  );
}

export const Route = createFileRoute("/library")({ component: LibraryPage });
