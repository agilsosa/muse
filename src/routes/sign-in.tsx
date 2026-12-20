import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { frameSurface } from "../components/app-shell";
import { authClient, mapUsernameError } from "../lib/auth";

function SignIn() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "");
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "");
    const username = String(form.get("username") ?? "").trim();

    setPending(true);
    setError(null);

    const result = creating
      ? await authClient.signUp.email({
          name,
          email,
          password,
          username,
          displayUsername: username,
        })
      : await authClient.signIn.email({ email, password });

    setPending(false);

    if (result.error) {
      setError(
        mapUsernameError(result.error.message, result.error.code) ??
          result.error.message ??
          "Something went wrong. Try again.",
      );
      return;
    }

    await queryClient.invalidateQueries({ queryKey: ["session"] });
    navigate({ to: "/" });
  }

  const field =
    "h-10 rounded-lg border border-line bg-transparent px-3 text-sm font-normal transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <div className={frameSurface}>
      <div className="p-2">
        <main className="flex min-h-[calc(100dvh-1rem)] flex-col rounded-xl bg-panel px-6 py-8 sm:px-10">
          <p className="font-serif text-2xl italic leading-none">muse</p>

          <div className="mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center pb-12">
            <h1 className="font-serif text-4xl italic leading-tight">
              {creating ? "Make an account" : "Welcome back"}
            </h1>
            <p className="mt-3 text-ink-soft">
              {creating ? "Keep your playlists and likes in one quiet place." : "Sign in to your library."}
            </p>

            <form className="mt-8 flex flex-col gap-4" onSubmit={submit}>
              {creating && (
                <>
                  <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                    Name
                    <input className={field} type="text" name="name" autoComplete="name" required />
                  </label>

                  <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                    Username
                    <input
                      className={field}
                      type="text"
                      name="username"
                      autoComplete="username"
                      minLength={3}
                      maxLength={24}
                      pattern="[A-Za-z0-9_]{3,24}"
                      title="Use 3 to 24 letters, numbers, or underscores."
                      required
                    />
                  </label>
                </>
              )}

              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                Email
                <input className={field} type="email" name="email" autoComplete="email" required />
              </label>

              <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                Password
                <input
                  className={field}
                  type="password"
                  name="password"
                  autoComplete={creating ? "new-password" : "current-password"}
                  minLength={8}
                  required
                />
              </label>

              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={pending}
                className="mt-2 h-10 rounded-lg bg-frame px-4 text-sm font-semibold transition-[filter] duration-150 hover:brightness-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {pending ? "Working" : creating ? "Create account" : "Sign in"}
              </button>
            </form>

            <p className="mt-6 text-sm text-ink-soft">
              {creating ? "Already have an account?" : "New here?"}{" "}
              <button
                type="button"
                onClick={() => {
                  setCreating(!creating);
                  setError(null);
                }}
                className="rounded-sm font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                {creating ? "Sign in" : "Create an account"}
              </button>
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/sign-in")({ component: SignIn });
