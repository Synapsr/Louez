import type { ComponentType } from "react";

import { GroupedListRow } from "@/components/dashboard/shared/grouped-list-row";

/**
 * A nudge (install the app, turn push on) as a Menu row, as the sidebar
 * shows it: the attention dot on its icon, the dialog it opens says the rest
 * and puts it away (« Plus tard »).
 */
export const MenuPromptRow = ({
  icon: Icon,
  label,
  onOpen,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  onOpen: () => void;
}) => (
  <GroupedListRow
    render={<button type="button" onClick={onOpen} />}
    leading={
      <span className="relative flex shrink-0">
        <Icon className="text-muted-foreground size-5" />
        <span
          aria-hidden
          className="bg-primary ring-card pointer-events-none absolute -top-0.5 -right-0.5 size-2 corner-full ring-2"
        />
      </span>
    }
    className="w-full text-left"
  >
    <span className="truncate">{label}</span>
  </GroupedListRow>
);
