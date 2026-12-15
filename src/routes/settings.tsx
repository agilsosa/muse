import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SettingsDialog, settingsTabIds, type SettingsTab } from "../components/settings-dialog";

function SettingsRoute() {
  const navigate = useNavigate();
  const { tab } = Route.useSearch();

  return (
    <SettingsDialog
      open
      initialTab={tab}
      onClose={() => navigate({ to: "/", replace: true })}
    />
  );
}

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: settingsTabIds.includes(search.tab as SettingsTab)
      ? (search.tab as SettingsTab)
      : undefined,
  }),
  component: SettingsRoute,
});
