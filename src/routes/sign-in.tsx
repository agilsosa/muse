import { Play } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Button, Input } from "../components/ui";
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

  return (
    <div className="flex min-h-dvh flex-col bg-canvas px-6 py-8 text-primary sm:px-10">
      <Link
        to="/"
        className="flex w-fit items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-md bg-accent text-accent-fg"
        >
          <Play size={12} weight="fill" />
        </span>
        <span className="text-[19px] font-bold tracking-[-0.04em] leading-none">muse</span>
      </Link>

      <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center pb-12">
        <div className="rounded-xl border border-subtle bg-surface p-6 sm:p-7">
          <h1 className="text-2xl font-semibold tracking-[-0.025em] text-primary">
            {creating ? "Create an account" : "Welcome back"}
          </h1>
          <p className="mt-1.5 text-sm text-secondary">
            {creating
              ? "Keep your playlists, likes, and watch rooms in one place."
              : "Sign in to your library and friends."}
          </p>

          <form className="mt-6 flex flex-col gap-4" onSubmit={submit}>
            {creating && (
              <>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Name
                  <Input type="text" name="name" autoComplete="name" required />
                </label>

                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Username
                  <Input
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
              <Input type="email" name="email" autoComplete="email" required />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
              Password
              <Input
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

            <Button type="submit" variant="primary" size="lg" disabled={pending} className="mt-1 w-full">
              {pending ? "Working…" : creating ? "Create account" : "Sign in"}
            </Button>
          </form>

          <p className="mt-5 text-sm text-secondary">
            {creating ? "Already have an account?" : "New here?"}{" "}
            <button
              type="button"
              onClick={() => {
                setCreating(!creating);
                setError(null);
              }}
              className="font-semibold text-primary underline decoration-strong underline-offset-4 hover:decoration-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {creating ? "Sign in" : "Create an account"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/sign-in")({ component: SignIn });
