import { queryOptions, useQuery } from "@tanstack/react-query";
import { authClient } from "./auth";

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async () => (await authClient.getSession()).data ?? null,
  staleTime: 30_000,
});

export const useSession = () => useQuery(sessionQuery);
