import { Heart } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { likeVideo, likesQuery, unlikeVideo, type LikedVideo } from "../lib/likes";
import type { Video } from "../lib/search";
import { useSession } from "../lib/session";

export function LikeButton({ video }: { video: Video }) {
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const likes = useQuery({ ...likesQuery(), enabled: Boolean(session) });
  const liked = likes.data?.some((item) => item.videoId === video.id) ?? false;
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!session) return null;

  async function toggle() {
    setPending(true);
    setMessage(null);

    queryClient.setQueryData<LikedVideo[]>(["likes"], (current = []) =>
      liked
        ? current.filter((item) => item.videoId !== video.id)
        : [
            {
              videoId: video.id,
              title: video.title,
              channel: video.channel,
              thumbnail: video.thumbnail ?? null,
              duration: video.duration ?? null,
            },
            ...current,
          ],
    );

    try {
      if (liked) await unlikeVideo(video.id);
      else await likeVideo(video);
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
        className="flex h-8 w-fit items-center gap-2 rounded-lg border border-line px-2.5 text-[13px] font-semibold transition-colors duration-150 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink aria-pressed:border-ink/30 aria-pressed:bg-ink/5"
      >
        <Heart size={16} weight={liked ? "fill" : "regular"} aria-hidden />
        {liked ? "Liked" : "Like"}
      </button>

      {likes.isError && (
        <p role="alert" className="text-[12px] text-danger">
          {likes.error.message}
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
