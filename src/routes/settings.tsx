import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SettingsDialog, type SettingsTab } from "../components/settings-dialog";

const tabs = ["profile", "appearance", "sessions", "account"] as const;

function SettingsRoute() {
  const navigate = useNavigate();
  const { tab } = Route.useSearch();

  return (
    <SettingsDialog open initialTab={tab} onClose={() => navigate({ to: "/" })} />
  );
}

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: tabs.includes(search.tab as SettingsTab) ? (search.tab as SettingsTab) : undefined,
  }),
  component: SettingsRoute,
});
