"use client";

import { useTranslations } from "next-intl";

import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { MobileIcon, MonitorIcon } from "@louez/ui/icons";

import type { OnlineStoreDevice } from "../online-store.constants";

interface OnlineStoreDeviceToggleProps {
  value: OnlineStoreDevice;
  onChange: (next: OnlineStoreDevice) => void;
  className?: string;
}

const DEVICES: { id: OnlineStoreDevice; icon: typeof MonitorIcon }[] = [
  { id: "desktop", icon: MonitorIcon },
  { id: "phone", icon: MobileIcon },
];

/** Desktop or phone: which viewport the sketch draws. */
export const OnlineStoreDeviceToggle = ({
  value,
  onChange,
  className,
}: OnlineStoreDeviceToggleProps) => {
  const t = useTranslations("dashboard.onlineStore.device");

  return (
    <SegmentedControl
      aria-label={t("label")}
      value={value}
      onValueChange={onChange}
      className={className}
    >
      {DEVICES.map(({ id, icon: Icon }) => (
        <SegmentedControlItem key={id} value={id}>
          <Icon aria-hidden />
          {/* An element, not text: the segment keeps it whole. Read aloud
              below xl, where only the icon shows. */}
          <span className="max-xl:sr-only">{t(id)}</span>
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
};
