import { createRootRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "../components/app-shell";
import { PersistentPlayerHost } from "../components/persistent-player-host";
import { PlayerSessionProvider } from "../lib/player-session";
import { RoomSessionProvider } from "../lib/room-session";
import { useSession } from "../lib/session";

const standaloneAuthRoutes = new Set(["/sign-in", "/link", "/device", "/recover"]);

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

export const Route = createRootRoute({ component: RootLayout });
