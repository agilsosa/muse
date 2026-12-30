import { queryOptions } from "@tanstack/react-query";
import { request } from "../api";

export type MyAvatarResponse = {
  avatarData: string | null;
  avatarVersion: number;
  avatarHash: string | null;
  url: string;
};

export function userAvatarUrl(userId: string, version?: number | null): string {
  const v = typeof version === "number" && version > 0 ? version : 0;
  return `/api/avatars/${encodeURIComponent(userId)}?v=${v}`;
}

export function myAvatarQuery() {
  return queryOptions({
    queryKey: ["my-avatar"],
    queryFn: () => request<MyAvatarResponse>("/avatars/me"),
    staleTime: 60_000,
  });
}

export class AvatarConflictError extends Error {
  latest: { avatarData: string | null; avatarVersion: number; avatarHash: string | null };

  constructor(
    message: string,
    latest: { avatarData: string | null; avatarVersion: number; avatarHash: string | null },
  ) {
    super(message);
    this.latest = latest;
  }
}

export async function saveMyAvatar(
  avatarData: string,
  expectedVersion?: number,
): Promise<MyAvatarResponse> {
  const response = await fetch("/api/avatars/me", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      expectedVersion !== undefined ? { avatarData, expectedVersion } : { avatarData },
    ),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<MyAvatarResponse> & {
    error?: string;
  };

  if (response.status === 409) {
    throw new AvatarConflictError(
      data.error ?? "Your avatar was updated in another tab.",
      {
        avatarData: data.avatarData ?? null,
        avatarVersion: data.avatarVersion ?? 0,
        avatarHash: data.avatarHash ?? null,
      },
    );
  }

  if (!response.ok) {
    throw new Error(data.error ?? "Could not save avatar.");
  }

  return data as MyAvatarResponse;
}

export async function resetMyAvatar(): Promise<MyAvatarResponse> {
  return request<MyAvatarResponse>("/avatars/me", { method: "DELETE" });
}
