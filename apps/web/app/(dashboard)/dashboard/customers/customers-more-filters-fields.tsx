"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { CUSTOMER_ACQUISITION_SOURCES, CUSTOMER_CREATED_VIA } from "@louez/types";
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";

export interface CustomersMoreFiltersValue {
  source: string;
  channel: string;
  createdFrom: string;
  createdTo: string;
}

interface CustomersMoreFiltersFieldsProps {
  value: CustomersMoreFiltersValue;
  onChange: (changes: Partial<CustomersMoreFiltersValue>) => void;
}

const ALL = "all";

/** Creation date, origin and channel: in the "Filtres" popover on a computer, in the sheet on a phone. */
export const CustomersMoreFiltersFields = ({
  value,
  onChange,
}: CustomersMoreFiltersFieldsProps) => {
  const t = useTranslations("dashboard.customers");
  const id = useId();

  const sourceOptions = [
    { value: ALL, label: t("filter.allSources") },
    ...CUSTOMER_ACQUISITION_SOURCES.map((source) => ({
      value: source,
      label: t(`sources.${source}`),
    })),
  ];
  const channelOptions = [
    { value: ALL, label: t("filter.allChannels") },
    ...CUSTOMER_CREATED_VIA.map((channel) => ({ value: channel, label: t(`channels.${channel}`) })),
  ];

  return (
    <>
      <div className="space-y-2">
        <Label>{t("filter.created")}</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            aria-label={t("filter.createdFrom")}
            value={value.createdFrom}
            max={value.createdTo || undefined}
            onChange={(event) => onChange({ createdFrom: event.target.value })}
          />
          <Input
            type="date"
            aria-label={t("filter.createdTo")}
            value={value.createdTo}
            min={value.createdFrom || undefined}
            onChange={(event) => onChange({ createdTo: event.target.value })}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-source`}>{t("filter.source")}</Label>
        <Select
          items={sourceOptions}
          value={value.source || ALL}
          onValueChange={(next) => onChange({ source: !next || next === ALL ? "" : next })}
        >
          <SelectTrigger id={`${id}-source`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sourceOptions.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-channel`}>{t("filter.channel")}</Label>
        <Select
          items={channelOptions}
          value={value.channel || ALL}
          onValueChange={(next) => onChange({ channel: !next || next === ALL ? "" : next })}
        >
          <SelectTrigger id={`${id}-channel`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {channelOptions.map((option) => (
              <SelectItem key={option.value} value={option.value} label={option.label}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
};
