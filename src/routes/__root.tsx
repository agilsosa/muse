import { createRootRoute, Navigate, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell, frameSurface } from "../components/app-shell";
import { useSession } from "../lib/session";

function RootLayout() {
  const { data: session, isPending } = useSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  if (isPending) {
    return (
      <div className={`${frameSurface} grid place-items-center`}>
        <p className="text-sm text-ink-soft">Loading your library</p>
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

export const Route = createRootRoute({ component: RootLayout });
