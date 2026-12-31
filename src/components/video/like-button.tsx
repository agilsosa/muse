import { Heart } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { likeVideo, likesQuery, unlikeVideo, type LikesPage } from "../../lib/library/likes";
import type { Video } from "../../lib/search/search";
import { useSession } from "../../lib/auth/session";

export function LikeButton({ video }: { video: Video }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const like = useQuery({ ...likesQuery(video.id), enabled: Boolean(session) });
  const liked = like.data?.liked ?? false;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!session) return null;

  async function toggle() {
    setPending(true);
    setMessage(null);

    queryClient.setQueryData<LikesPage>(["likes", video.id], (current) => ({
      likes: current?.likes ?? [],
      nextOffset: current?.nextOffset ?? null,
      liked: !liked,
    }));

    try {
      if (liked) await unlikeVideo(video.id);
      else await likeVideo(video);
      await queryClient.invalidateQueries({ queryKey: ["liked-videos"] });
      await queryClient.invalidateQueries({ queryKey: ["likes", "recent"] });
    } catch (error) {
      await queryClient.invalidateQueries({ queryKey: ["likes"] });
      setMessage(error instanceof Error ? error.message : "Could not update the like.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-label={liked ? "Remove like" : "Like video"}
        aria-pressed={liked}
        className="flex h-[var(--control-h-sm)] w-fit items-center gap-2 rounded-[var(--radius-control)] border border-strong bg-surface px-2.5 text-[12px] font-semibold text-primary transition-colors duration-150 hover:bg-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:border-accent aria-pressed:bg-accent-subtle"
      >
        <Heart size={16} weight={liked ? "fill" : "regular"} aria-hidden />
        {liked ? "Liked" : "Like"}
      </button>

      {like.isError && (
        <p role="alert" className="text-[12px] text-danger">
          {like.error.message}
        </p>
      )}

      {message && (
        <p role="alert" className="text-[12px] text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
