import Link from "next/link";
import { notFound } from "next/navigation";

import { DEV_STATES_ENABLED } from "@/components/dashboard/shared/util.dev-states";

import { SKELETON_SCREENS } from "./skeleton-screens";

/**
 * Development only: the dashboard's loading screens, each beside its real
 * screen, to compare them. Never served in production. The labels are
 * dev-only.
 */
export default function DevSkeletonsPage() {
  if (!DEV_STATES_ENABLED) notFound();
  return (
    <div className="space-y-xl">
      <h1 className="text-body-xxl font-heavy">Squelettes de chargement</h1>
      <ul className="divide-y divide-border/70">
        {Object.entries(SKELETON_SCREENS).map(([key, entry]) => (
          <li key={key} className="flex items-center gap-l py-m">
            <span className="min-w-0 flex-1 font-medium">{entry.label}</span>
            <Link className="underline" href={`/dashboard/dev-skeletons/${key}`}>
              Squelette
            </Link>
            <Link className="text-muted-foreground underline" href={entry.real}>
              Écran réel
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
