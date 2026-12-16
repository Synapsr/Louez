"use client";

import * as React from "react";

import { Check, ChevronsUpDown, Search, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import {
  Command,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@louez/ui";
import {
  Drawer,
  DrawerFooter,
  DrawerHeader,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
} from "@louez/ui";
import { Popover, PopoverContent, PopoverTrigger } from "@louez/ui";
import { Avatar, AvatarFallback } from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { cn } from "@louez/utils";
import { customerMatchesSearch, parseCustomerSearch } from "@louez/validations";

import type { DashboardCustomer } from "./customer.types";
import { getCustomerDisplayName } from "./util.customer-display-name";

/**
 * How many customers the list draws at once. A store's whole file (hundreds)
 * drawn on every opening made the list slow to open; the search finds the rest.
 */
const VISIBLE_CUSTOMERS = 40;

/** Avatar, then the company (person second) or the person (email second). */
export function CustomerIdentity({ customer }: { customer: DashboardCustomer }) {
  const personName = `${customer.firstName} ${customer.lastName}`.trim();
  const company = customer.customerType === "business" ? customer.companyName?.trim() : null;
  const title = getCustomerDisplayName(customer);
  const initials = company
    ? company
        .split(/\s+/)
        .slice(0, 2)
        .map((word) => word.charAt(0))
        .join("")
    : `${customer.firstName.charAt(0)}${customer.lastName.charAt(0)}`;

  return (
    <>
      <Avatar className="h-8 w-8 shrink-0">
        <AvatarFallback className="bg-muted text-foreground text-body-s">
          {initials.toUpperCase()}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate font-medium">{title}</p>
        <p className="text-muted-foreground truncate text-body-s font-regular">
          {company ? `${personName} · ${customer.email}` : customer.email}
        </p>
      </div>
    </>
  );
}

interface CustomerComboboxProps {
  customers: DashboardCustomer[];
  value: string;
  onValueChange: (value: string) => void;
  /** When provided, a create action is pinned under the list and receives the current search. */
  onCreateRequest?: (query: string) => void;
  disabled?: boolean;
  className?: string;
}

export function CustomerCombobox({
  customers,
  value,
  onValueChange,
  onCreateRequest,
  disabled = false,
  className,
}: CustomerComboboxProps) {
  const t = useTranslations("common.customerSearch");
  const isMobile = useIsMobile();
  const [open, setOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const scrollPositionRef = React.useRef<{ x: number; y: number } | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  // Set while closing to hand over to a dialog, so the popover doesn't steal focus back.
  const skipFinalFocusRef = React.useRef(false);

  const selectedCustomer = customers.find((customer) => customer.id === value);

  // The customer list's search rule: name in any order, phone however typed.
  const filteredCustomers = React.useMemo(() => {
    if (!searchQuery.trim()) return customers;

    const terms = parseCustomerSearch(searchQuery);
    return customers.filter((customer) => customerMatchesSearch(customer, terms));
  }, [customers, searchQuery]);
  const visibleCustomers = React.useMemo(
    () => filteredCustomers.slice(0, VISIBLE_CUSTOMERS),
    [filteredCustomers],
  );
  const hiddenCount = filteredCustomers.length - visibleCustomers.length;

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      // Anchoring the popover can scroll the page to the popup; snapping back
      // on the next frame keeps the form where it was. The sheet is anchored to
      // nothing and locks the page anyway, so it never needs the correction.
      if (nextOpen && !isMobile) {
        scrollPositionRef.current = { x: window.scrollX, y: window.scrollY };
        window.requestAnimationFrame(() => {
          const scrollPosition = scrollPositionRef.current;

          if (!scrollPosition) return;

          window.scrollTo(scrollPosition.x, scrollPosition.y);
        });
      } else {
        scrollPositionRef.current = null;
      }

      setOpen(nextOpen);
    },
    [isMobile],
  );

  const handleCreateRequest = () => {
    if (!onCreateRequest) return;

    skipFinalFocusRef.current = true;
    setOpen(false);
    onCreateRequest(searchQuery);
    setSearchQuery("");
  };

  const trigger = (
    <Button
      variant="outline"
      role="combobox"
      aria-expanded={open}
      // A combobox takes no name from its content: the selected customer stays its value.
      aria-label={t("selectCustomer")}
      className={cn(
        "h-auto min-h-[44px] w-full min-w-0 justify-between py-m *:w-full",
        !value && "text-muted-foreground",
        className,
      )}
      disabled={disabled}
    />
  );

  const triggerChildren = (
    <>
      {selectedCustomer ? (
        <div className="flex min-w-0 items-center gap-l w-full">
          <CustomerIdentity customer={selectedCustomer} />
        </div>
      ) : (
        <div className="flex items-center gap-m w-full">
          <Search className="h-4 w-4" />
          <span>{t("selectCustomer")}</span>
        </div>
      )}
      <ChevronsUpDown className="ml-m h-4 w-4 shrink-0 opacity-50" />
    </>
  );

  const createLabel = searchQuery.trim()
    ? t("createNamed", { query: searchQuery.trim() })
    : t("createCustomer");

  // Handing over to the create dialog: neither shell may pull focus back to the
  // trigger, or the dialog opens behind a focused combobox.
  const finalFocus = () => {
    if (!skipFinalFocusRef.current) return true;

    skipFinalFocusRef.current = false;
    return false;
  };

  const command = (
    // Already filtered by the search rule: the autocomplete's own text filter
    // would call a phone or a reversed name "not found" above its results.
    <Command open items={visibleCustomers} filter={null}>
      <CommandInput
        ref={searchInputRef}
        autoFocus={false}
        placeholder={t("placeholder")}
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
      />
      <CommandEmpty>{t("noResults")}</CommandEmpty>
      {/* The list owns the scrolling in both shells, so the sheet never stacks
          its own scroll container on top of this one. */}
      <CommandList
        className={cn(
          "max-h-[min(calc(var(--available-height,100vh)-8rem),22rem)]",
          isMobile && "max-h-[50vh]",
        )}
      >
        <CommandGroup>
          {visibleCustomers.map((customer) => (
            <CommandItem
              key={customer.id}
              value={customer.id}
              onClick={() => {
                onValueChange(customer.id === value ? "" : customer.id);
                setOpen(false);
                setSearchQuery("");
              }}
              className="flex items-center gap-l py-l"
            >
              <CustomerIdentity customer={customer} />
              {customer.phone && (
                <span className="text-muted-foreground max-w-24 truncate text-body-s">
                  {customer.phone}
                </span>
              )}
              <Check
                className={cn(
                  "h-4 w-4 shrink-0",
                  value === customer.id ? "opacity-100" : "opacity-0",
                )}
              />
            </CommandItem>
          ))}
        </CommandGroup>
        {hiddenCount > 0 && (
          <p className="text-muted-foreground px-l py-m text-body-s">
            {t("moreHint", { count: hiddenCount })}
          </p>
        )}
      </CommandList>
      {/* On the phone the create action is a real sheet action instead of a
          row pinned under the list — see the drawer footer below. */}
      {onCreateRequest && !isMobile && (
        <CommandFooter className="p-m">
          <Button
            type="button"
            variant="ghost"
            className="w-full justify-start gap-m text-body-m"
            onClick={handleCreateRequest}
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            <span className="truncate">{createLabel}</span>
          </Button>
        </CommandFooter>
      )}
    </Command>
  );

  if (isMobile) {
    // A 400px list anchored to a full-width trigger has nowhere to go on a
    // phone — a sheet gets the width and a list that can breathe.
    return (
      <Drawer open={open} onOpenChange={handleOpenChange} position="bottom">
        <DrawerTrigger render={trigger}>{triggerChildren}</DrawerTrigger>
        {/* The search takes the first keystroke: the sheet would focus its close button. */}
        <DrawerPopup showCloseButton initialFocus={searchInputRef} finalFocus={finalFocus}>
          <DrawerHeader className="pb-m">
            <DrawerTitle>{t("selectCustomer")}</DrawerTitle>
          </DrawerHeader>
          {/* touch-auto, as DrawerPanel does: the popup is touch-none so it can
              be swiped away, which would otherwise eat the list's scroll. */}
          <div
            className={cn(
              "flex min-h-0 touch-auto flex-col px-m",
              // Without a footer this is the last thing in the sheet, so it
              // owns the bottom inset itself.
              !onCreateRequest && "pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))]",
            )}
          >
            {command}
          </div>
          {onCreateRequest && (
            <DrawerFooter>
              <Button type="button" onClick={handleCreateRequest}>
                <UserPlus className="h-4 w-4 shrink-0" />
                <span className="truncate">{createLabel}</span>
              </Button>
            </DrawerFooter>
          )}
        </DrawerPopup>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger render={trigger}>{triggerChildren}</PopoverTrigger>
      <PopoverContent
        className="max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-(--available-width) p-zero pt-m *:p-zero sm:w-[max(var(--anchor-width),25rem)]"
        align="start"
        // A list that drops from its field: under it, or above when the room is
        // there, never beside it. The list shortens to the room it has.
        collisionAvoidance={{ side: "flip", align: "shift", fallbackAxisSide: "none" }}
        finalFocus={finalFocus}
      >
        {command}
      </PopoverContent>
    </Popover>
  );
}
