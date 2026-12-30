import { House } from "@phosphor-icons/react";
import { createRootRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "../components/layout/app-shell";
import { PersistentPlayerHost } from "../components/player/persistent-player-host";
import { Badge, buttonClassName } from "../components/ui";
import { PlayerSessionProvider } from "../lib/player/player-session";
import { RoomSessionProvider } from "../lib/rooms/room-session";
import { useSession } from "../lib/auth/session";

const standaloneAuthRoutes = new Set(["/sign-in", "/link", "/device", "/recover"]);

function NotFoundPage() {
  return (
    <div className="grid min-h-full place-items-center px-[var(--space-page-x)] py-[var(--space-page-y)]">
      <div className="w-full max-w-md text-center">
        <Badge variant="accent" className="tabular-nums">
          404
        </Badge>
        <h1 className="mt-3 text-[24px] font-semibold leading-tight tracking-[-0.025em] text-primary">
          Page not found
        </h1>
        <p className="mt-2 text-sm leading-6 text-secondary">
          This page doesn’t exist or may have moved.
        </p>
        <div className="mt-6 flex items-center justify-center">
          <Link to="/" className={buttonClassName({ variant: "primary", size: "md" })}>
            <House size={15} aria-hidden />
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function RootContent() {
  const { isPending } = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas text-primary">
        <p className="text-sm text-secondary">Loading muse…</p>
      </div>
    );
  }

  if (standaloneAuthRoutes.has(pathname)) {
    return <Outlet />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function RootLayout() {
  return (
    <RoomSessionProvider>
      <PlayerSessionProvider>
        <RootContent />
        <PersistentPlayerHost />
      </PlayerSessionProvider>
    </RoomSessionProvider>
  );
}

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFoundPage,
});
