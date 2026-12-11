"use client";

import { useId } from "react";

import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Badge,
  Button,
  Drawer,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroupItem,
  ToggleGroup,
} from "@louez/ui";

import {
  CustomersMoreFiltersFields,
  type CustomersMoreFiltersValue,
} from "./customers-more-filters-fields";

interface FilterOption {
  value: string;
  label: string;
}

interface CustomersFiltersSheetProps {
  typeOptions: FilterOption[];
  type: string;
  onTypeChange: (value: string) => void;
  sortOptions: FilterOption[];
  sort: string;
  onSortChange: (value: string) => void;
  /** Absent in the landing demos, which keep to type and sort. */
  moreFilters?: {
    value: CustomersMoreFiltersValue;
    onChange: (changes: Partial<CustomersMoreFiltersValue>) => void;
  };
  /** How many filters narrow the list, worn by the trigger. */
  activeCount: number;
  onReset: () => void;
  readOnly?: boolean;
}

/**
 * On a phone, everything that narrows or orders the list sits in one bottom
 * sheet behind "Filtres", so the first customer shows right under the search.
 * Choices apply at once, like the controls they replace.
 */
export const CustomersFiltersSheet = ({
  typeOptions,
  type,
  onTypeChange,
  sortOptions,
  sort,
  onSortChange,
  moreFilters,
  activeCount,
  onReset,
  readOnly = false,
}: CustomersFiltersSheetProps) => {
  const t = useTranslations("dashboard.customers");
  const id = useId();

  return (
    <Drawer position="bottom">
      <DrawerTrigger
        disabled={readOnly}
        render={<Button variant="outline" className="h-11 shrink-0 px-l" />}
      >
        <SlidersHorizontal className="size-4" />
        {t("filter.more")}
        {activeCount > 0 && (
          <Badge variant="secondary" size="sm">
            {activeCount}
          </Badge>
        )}
      </DrawerTrigger>
      <DrawerPopup showCloseButton>
        <DrawerHeader>
          <DrawerTitle>{t("filter.more")}</DrawerTitle>
        </DrawerHeader>
        <DrawerPanel className="space-y-xxl">
          <div className="space-y-m">
            <Label id={`${id}-type`}>{t("filter.type")}</Label>
            <ToggleGroup
              aria-labelledby={`${id}-type`}
              value={[type]}
              // Pressing the current type again would leave none: only a change counts.
              onValueChange={(next) => {
                const picked = next.find((value) => value !== type);
                if (picked) onTypeChange(picked);
              }}
              className="bg-muted w-full corner-m p-xxs"
            >
              {typeOptions.map((option) => (
                <ToggleGroupItem
                  key={option.value}
                  value={option.value}
                  className="text-muted-foreground data-pressed:bg-background data-pressed:text-foreground h-10 flex-1 border-transparent px-m text-body-m data-pressed:shadow-hairline"
                >
                  {option.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="space-y-m">
            <Label htmlFor={`${id}-sort`}>{t("sort.sortBy")}</Label>
            <Select
              items={sortOptions}
              value={sort}
              onValueChange={(next) => next !== null && onSortChange(next)}
            >
              <SelectTrigger id={`${id}-sort`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sortOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value} label={option.label}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {moreFilters && (
            <CustomersMoreFiltersFields value={moreFilters.value} onChange={moreFilters.onChange} />
          )}
        </DrawerPanel>
        <DrawerFooter>
          <Button variant="outline" className="h-11" onClick={onReset}>
            {t("filter.reset")}
          </Button>
        </DrawerFooter>
      </DrawerPopup>
    </Drawer>
  );
};
