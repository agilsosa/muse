import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { SettingsDialog, settingsTabIds, type SettingsTab } from "../components/settings/settings-dialog";

function SettingsRoute() {
  const navigate = useNavigate();
  const router = useRouter();
  const { tab } = Route.useSearch();

  function handleClose() {
    if (window.history.length > 1) {
      router.history.back();
    } else {
      void navigate({ to: "/", replace: true });
    }
  }

  return <SettingsDialog open initialTab={tab} onClose={handleClose} />;
}

export const Route = createFileRoute("/settings")({
  validateSearch: (search: Record<string, unknown>): { tab?: SettingsTab } => ({
    tab: settingsTabIds.includes(search.tab as SettingsTab)
      ? (search.tab as SettingsTab)
      : undefined,
  }),
  component: SettingsRoute,
});
