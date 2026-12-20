import { createRootRoute, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "../components/app-shell";
import { PersistentPlayerHost } from "../components/persistent-player-host";
import { PlayerSessionProvider } from "../lib/player-session";
import { RoomSessionProvider } from "../lib/room-session";
import { useSession } from "../lib/session";

function RootContent() {
  const { data: session, isPending } = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (isPending) {
    return (
      <div className="grid min-h-dvh place-items-center bg-canvas text-primary">
        <p className="text-sm text-secondary">Loading muse…</p>
      </div>
    );
  }

  if (pathname === "/sign-in") {
    return session ? <Navigate to="/" /> : <Outlet />;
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

export const Route = createRootRoute({ component: RootLayout });
