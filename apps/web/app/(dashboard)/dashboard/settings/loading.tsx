import { SettingsPageSkeleton } from "@/components/dashboard/shared/page-skeletons";

/**
 * A settings page while it loads, in the settings' frame: the menu stays,
 * the page's column shows its title and its sections.
 */
export default function SettingsLoading() {
  return <SettingsPageSkeleton />;
}
