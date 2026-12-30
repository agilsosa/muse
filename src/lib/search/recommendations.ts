import { infiniteQueryOptions, type QueryClient } from "@tanstack/react-query";
import type {
  RecommendationsResponse,
  RecommendationTopic,
} from "../../../worker/recommendations";
import { request } from "../api";

export type { RecommendationsResponse, RecommendationTopic };

export const homeTopics: { id: RecommendationTopic; label: string }[] = [
  { id: "for-you", label: "For you" },
  { id: "music", label: "Music" },
  { id: "tech", label: "Tech" },
  { id: "gaming", label: "Gaming" },
  { id: "podcasts", label: "Podcasts" },
  { id: "documentaries", label: "Documentaries" },
  { id: "live", label: "Live" },
  { id: "lofi", label: "Lofi" },
];

export function recommendationsInfiniteQuery({
  topic,
  rotate,
  seed,
  term,
}: {
  topic: RecommendationTopic;
  rotate: number;
  seed?: string;
  term?: string;
}) {
  return infiniteQueryOptions({
    queryKey: ["home-recommendations", topic, rotate, seed ?? "", term ?? ""] as const,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({
        topic,
        rotate: String(rotate),
        page: String(pageParam),
      });
      if (seed) params.set("seed", seed);
      if (term) params.set("term", term);
      return request<RecommendationsResponse>(`/home/recommendations?${params.toString()}`, {
        signal,
      });
    },
    getNextPageParam: (last) => last.nextPage ?? undefined,
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export async function resetRecommendations(queryClient?: QueryClient): Promise<void> {
  await request<{ ok: true; resetAt: number }>("/home/recommendations/reset", {
    method: "POST",
  });
  await queryClient?.invalidateQueries({ queryKey: ["home-recommendations"] });
}
