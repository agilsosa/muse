import { usernameClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  basePath: "/api/auth",
  plugins: [usernameClient()],
});

export function mapUsernameError(message?: string | null, code?: string | null): string | null {
  const combined = `${code ?? ""} ${message ?? ""}`.toLowerCase();
  if (combined.includes("taken") || combined.includes("username_is_already_taken")) {
    return "That username is taken.";
  }
  if (
    combined.includes("username") &&
    (combined.includes("invalid") ||
      combined.includes("short") ||
      combined.includes("long") ||
      combined.includes("length") ||
      combined.includes("character") ||
      combined.includes("pattern"))
  ) {
    return "Use 3 to 24 letters, numbers, or underscores.";
  }
  return null;
}
