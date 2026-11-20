"use client";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button, Popover, PopoverContent, PopoverTrigger } from "@louez/ui";

import {
  CustomersMoreFiltersFields,
  type CustomersMoreFiltersValue,
} from "./customers-more-filters-fields";

interface CustomersMoreFiltersProps {
  value: CustomersMoreFiltersValue;
  onChange: (changes: Partial<CustomersMoreFiltersValue>) => void;
}

/** The filters used now and then, kept one click away so the list header stays short. */
export const CustomersMoreFilters = ({ value, onChange }: CustomersMoreFiltersProps) => {
  const t = useTranslations("dashboard.customers");
  const activeCount = Object.values(value).filter(Boolean).length;

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" className="w-full sm:w-auto" />}>
        <SlidersHorizontal className="size-4" />
        {t("filter.more")}
        {activeCount > 0 && (
          <Badge variant="secondary" size="sm">
            {activeCount}
          </Badge>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-4">
        <CustomersMoreFiltersFields value={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
};
