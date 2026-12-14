"use client";

import { useRef, useState } from "react";

import { Drawer, DrawerPopup } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { isCustomerProfileFieldKey } from "@louez/validations";

import { CustomerFieldSheetCustom } from "./customer-field-sheet-custom";
import { CustomerFieldSheetLocked } from "./customer-field-sheet-locked";
import { CustomerFieldSheetProfile } from "./customer-field-sheet-profile";
import { type BuilderSelection, useCustomerFieldsBuilder } from "./customer-fields-builder-context";
import { useCustomerFormItemLabel } from "./use-customer-form-item-label";

/**
 * The settings of the item clicked, in a wide Drawer on the right, inset from
 * the screen's edges (from the bottom on a phone): its settings in tabs, the
 * form still in view beside it. It keeps showing its item while it slides
 * away, then lets go of it. A field is created in "Ajouter un champ", not here.
 */
export const CustomerFieldSheet = () => {
  const { selection, closeSheet, items, profileSettings } = useCustomerFieldsBuilder();
  const labelOf = useCustomerFormItemLabel();
  // Inset from the screen's edges, from the right (the bottom on a phone).
  const isMobile = useIsMobile();
  const [shown, setShown] = useState<BuilderSelection>(selection);
  const popupRef = useRef<HTMLDivElement>(null);
  if (selection !== null && selection !== shown) setShown(selection);
  const current = selection ?? shown;

  const renderContent = () => {
    if (current === null) return null;
    const item = items[current.scope].find((entry) => entry.key === current.key);
    if (!item) return null;
    if (item.kind === "custom") {
      return <CustomerFieldSheetCustom key={item.key} scope={current.scope} item={item} />;
    }
    const label = labelOf(item);
    if (!item.locked && isCustomerProfileFieldKey(item.key) && profileSettings) {
      return (
        <CustomerFieldSheetProfile
          key={item.key}
          item={item}
          field={item.key}
          label={label}
          settings={profileSettings[item.key]}
        />
      );
    }
    return <CustomerFieldSheetLocked key={item.key} item={item} label={label} />;
  };

  return (
    <Drawer
      position={isMobile ? "bottom" : "right"}
      open={selection !== null}
      onOpenChange={(open) => !open && closeSheet()}
      onOpenChangeComplete={(open) => !open && setShown(null)}
    >
      <DrawerPopup
        ref={popupRef}
        variant="inset"
        showCloseButton={false}
        className="sm:max-w-2xl"
        // Focus on the Drawer itself: Tab then walks its settings from the top.
        initialFocus={popupRef}
      >
        {renderContent()}
      </DrawerPopup>
    </Drawer>
  );
};
