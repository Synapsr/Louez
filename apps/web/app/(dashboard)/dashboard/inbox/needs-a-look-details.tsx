"use client";

import { ArrowUpRight } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Drawer,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
} from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";

import type { NeedsALookItem } from "@/lib/inbox/needs-a-look";
import type { NeedsALookAction, NeedsALookDisplay } from "@/lib/inbox/needs-a-look-display";

import { NeedsALookHandleDialog } from "./needs-a-look-handle-dialog";

interface NeedsALookDetailsProps {
  /** The item open, null when the drawer is closed. */
  selected: { item: NeedsALookItem; display: NeedsALookDisplay } | null;
  onClose: () => void;
  canAcknowledge: boolean;
  pending: boolean;
  onAcknowledge: (item: NeedsALookItem) => Promise<unknown>;
}

/** Where it is fixed: another page of the dashboard, in a new tab, so the list stays. */
const ActionLink = ({
  action,
  variant,
}: {
  action: NeedsALookAction;
  variant: "default" | "ghost";
}) => {
  const t = useTranslations("dashboard.needsALook");
  return (
    <Button
      variant={variant}
      render={<a href={action.href} target="_blank" rel="noopener noreferrer" />}
    >
      {t(action.label)}
      <ArrowUpRight />
    </Button>
  );
};

/**
 * An item, read in the drawer: its title and line, what happened and what to
 * do, the references, then where it is fixed (a new tab) and « Mark as
 * handled ». An item marked leaves the list, and the drawer closes with it.
 */
export const NeedsALookDetails = ({
  selected,
  onClose,
  canAcknowledge,
  pending,
  onAcknowledge,
}: NeedsALookDetailsProps) => {
  const t = useTranslations("dashboard.needsALook");
  const isMobile = useIsMobile();
  const display = selected?.display;

  return (
    <Drawer
      position={isMobile ? "bottom" : "right"}
      open={selected !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DrawerPopup
        className={isMobile ? "max-h-[85dvh]" : "max-w-lg"}
        showCloseButton
        variant={isMobile ? "default" : "inset"}
      >
        {selected && display && (
          <>
            <DrawerHeader>
              <div className="flex flex-wrap items-center gap-s">
                <DrawerTitle>{t(display.title.key, display.title.values)}</DrawerTitle>
                {selected.item.severity === "critical" && (
                  <Badge variant="failed" size="sm">
                    {t("urgent")}
                  </Badge>
                )}
              </div>
              {display.line.length > 0 && (
                <DrawerDescription>{display.line.join(" · ")}</DrawerDescription>
              )}
            </DrawerHeader>
            <DrawerPanel>
              <div className="space-y-xl text-body-m">
                <div className="space-y-m">
                  {display.sentences.map((sentence) => (
                    <p key={sentence.key} className="text-pretty">
                      {t(sentence.key, sentence.values)}
                    </p>
                  ))}
                </div>
                {display.facts.length > 0 && (
                  <DescriptionList className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-xl gap-y-s edge-t-s border-border/70 pt-l">
                    {display.facts.map((fact) => (
                      <DescriptionItem key={fact.label} className="contents">
                        <DescriptionTerm>{t(fact.label)}</DescriptionTerm>
                        <DescriptionDetails className="truncate text-start font-data text-body-s font-regular select-all">
                          {fact.value}
                        </DescriptionDetails>
                      </DescriptionItem>
                    ))}
                  </DescriptionList>
                )}
              </div>
            </DrawerPanel>
            {(display.action || display.secondary || canAcknowledge) && (
              <DrawerFooter>
                {canAcknowledge && (
                  <NeedsALookHandleDialog
                    heldBack={display.heldBack}
                    pending={pending}
                    onConfirm={() => onAcknowledge(selected.item)}
                  />
                )}
                <div className="flex flex-wrap items-center gap-s sm:ms-auto">
                  {display.secondary && <ActionLink action={display.secondary} variant="ghost" />}
                  {display.action && <ActionLink action={display.action} variant="default" />}
                </div>
              </DrawerFooter>
            )}
          </>
        )}
      </DrawerPopup>
    </Drawer>
  );
};
