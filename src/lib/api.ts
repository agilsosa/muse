export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as { error?: string };

  if (!response.ok) throw new Error(body.error ?? "Something went wrong. Try again.");

  return body as T;
}
