"use client";

import { useState, useSyncExternalStore } from "react";

import type { DateRange } from "react-day-picker";

import {
  Autocomplete,
  AutocompleteEmpty,
  AutocompleteInput,
  AutocompleteItem,
  AutocompleteList,
  AutocompletePopup,
  Calendar,
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxValue,
  Label,
  Select,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectPopup,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";

import { useFormatLocale } from "@/hooks/use-format-locale";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_CUSTOMERS, FIXTURE_PRODUCTS, type FixtureProduct } from "./design-system.fixtures";

const SELECT_SIZES = ["sm", "default", "lg"] as const;
const PICKER_SIZES = ["sm", "lg"] as const;

const STATUS_OPTIONS = [
  { value: "pending", label: "En attente" },
  { value: "confirmed", label: "Confirmée" },
  { value: "ongoing", label: "En cours" },
  { value: "completed", label: "Terminée" },
] as const;

const CUSTOMER_NAMES = FIXTURE_CUSTOMERS.map((customer) => customer.name);

// A fixed month, so the board reads the same on every visit.
const SAMPLE_MONTH = new Date(2026, 11, 1);
const SAMPLE_RANGE: DateRange = { from: new Date(2026, 11, 12), to: new Date(2026, 11, 14) };

const subscribeNever = () => () => {};

// The shared Calendar writes each day's `data-day` with toLocaleDateString()
// in the runtime locale: Node (en-US) and a French browser disagree, so the
// calendars render once hydrated, over a placeholder of their size.
const useIsHydrated = () =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

export const PickersDemo = () => {
  const isHydrated = useIsHydrated();
  const { dateFns: dateLocale } = useFormatLocale();
  const [day, setDay] = useState<Date | undefined>(new Date(2026, 11, 13));
  const [range, setRange] = useState<DateRange | undefined>(SAMPLE_RANGE);

  return (
    <DesignSystemGroup
      title="Select, Combobox, Autocomplete, Calendar"
      note="Les listes s'ouvrent dans leur portail : elles portent .theme-lagon grâce à LagonThemeRoot."
    >
      <DesignSystemSpecimen
        label="Select : sm, default, lg, désactivé, invalide"
        className="grid items-end sm:grid-cols-2 xl:grid-cols-5"
      >
        {SELECT_SIZES.map((size) => (
          <Select key={size} items={STATUS_OPTIONS} defaultValue="confirmed">
            <SelectTrigger size={size} aria-label={`Statut (${size})`}>
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectGroup>
                <SelectGroupLabel>Statut</SelectGroupLabel>
                {STATUS_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectSeparator />
              <SelectItem value="all">Tous les statuts</SelectItem>
            </SelectPopup>
          </Select>
        ))}
        <Select items={STATUS_OPTIONS} defaultValue="pending" disabled>
          <SelectTrigger aria-label="Statut désactivé">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Select items={STATUS_OPTIONS}>
          <SelectTrigger aria-label="Statut invalide" aria-invalid>
            <SelectValue placeholder="Choisir un statut" />
          </SelectTrigger>
          <SelectPopup>
            {STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Combobox : un choix, plusieurs (chips)"
        className="grid items-start sm:grid-cols-2"
      >
        <div className="flex flex-col gap-m">
          <Label>Produit</Label>
          <Combobox
            items={FIXTURE_PRODUCTS}
            defaultValue={FIXTURE_PRODUCTS[1]}
            itemToStringLabel={(product: FixtureProduct) => product.name}
          >
            <ComboboxInput aria-label="Produit" placeholder="Rechercher un produit" showClear />
            <ComboboxPopup>
              <ComboboxEmpty>Aucun produit ne correspond.</ComboboxEmpty>
              <ComboboxList>
                {(product: FixtureProduct) => (
                  <ComboboxItem key={product.id} value={product}>
                    {product.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
        </div>
        <div className="flex flex-col gap-m">
          <Label>Accessoires</Label>
          <Combobox
            items={FIXTURE_PRODUCTS}
            multiple
            defaultValue={[FIXTURE_PRODUCTS[3], FIXTURE_PRODUCTS[4]]}
            itemToStringLabel={(product: FixtureProduct) => product.name}
          >
            <ComboboxChips showTrigger triggerLabel="Accessoires">
              <ComboboxValue>
                {(value: FixtureProduct[]) => (
                  <>
                    {value.map((product) => (
                      <ComboboxChip key={product.id} removeLabel={`Retirer ${product.name}`}>
                        {product.name}
                      </ComboboxChip>
                    ))}
                    <ComboboxChipsInput aria-label="Accessoires" className="w-12" />
                  </>
                )}
              </ComboboxValue>
            </ComboboxChips>
            <ComboboxPopup>
              <ComboboxEmpty>Aucun produit ne correspond.</ComboboxEmpty>
              <ComboboxList>
                {(product: FixtureProduct) => (
                  <ComboboxItem key={product.id} value={product}>
                    {product.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
        </div>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen label="Autocomplete : client" className="max-w-md">
        <Autocomplete items={CUSTOMER_NAMES}>
          <AutocompleteInput aria-label="Client" placeholder="Nom du client" />
          <AutocompletePopup>
            <AutocompleteEmpty>Aucun client trouvé.</AutocompleteEmpty>
            <AutocompleteList>
              {(name: string) => (
                <AutocompleteItem key={name} value={name}>
                  {name}
                </AutocompleteItem>
              )}
            </AutocompleteList>
          </AutocompletePopup>
        </Autocomplete>
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Tailles : Combobox et Autocomplete en sm, lg"
        className="grid items-end sm:grid-cols-2 xl:grid-cols-4"
      >
        {PICKER_SIZES.map((size) => (
          <Combobox
            key={`combobox-${size}`}
            items={FIXTURE_PRODUCTS}
            itemToStringLabel={(product: FixtureProduct) => product.name}
          >
            <ComboboxInput
              size={size}
              aria-label={`Produit (${size})`}
              placeholder={`Combobox ${size}`}
            />
            <ComboboxPopup>
              <ComboboxEmpty>Aucun produit ne correspond.</ComboboxEmpty>
              <ComboboxList>
                {(product: FixtureProduct) => (
                  <ComboboxItem key={product.id} value={product}>
                    {product.name}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxPopup>
          </Combobox>
        ))}
        {PICKER_SIZES.map((size) => (
          <Autocomplete key={`autocomplete-${size}`} items={CUSTOMER_NAMES}>
            <AutocompleteInput
              size={size}
              aria-label={`Client (${size})`}
              placeholder={`Autocomplete ${size}`}
            />
            <AutocompletePopup>
              <AutocompleteEmpty>Aucun client trouvé.</AutocompleteEmpty>
              <AutocompleteList>
                {(name: string) => (
                  <AutocompleteItem key={name} value={name}>
                    {name}
                  </AutocompleteItem>
                )}
              </AutocompleteList>
            </AutocompletePopup>
          </Autocomplete>
        ))}
      </DesignSystemSpecimen>

      <DesignSystemSpecimen
        label="Calendar : un jour, une période (densités default et compact)"
        className="items-start"
      >
        {isHydrated ? (
          <>
            <Calendar
              mode="single"
              selected={day}
              onSelect={setDay}
              defaultMonth={SAMPLE_MONTH}
              locale={dateLocale}
            />
            <Calendar
              mode="range"
              selected={range}
              onSelect={setRange}
              defaultMonth={SAMPLE_MONTH}
              locale={dateLocale}
              density="compact"
              disabled={{ before: new Date(2026, 11, 3) }}
            />
          </>
        ) : (
          <>
            <div aria-hidden className="h-[291px] w-[248px]" />
            <div aria-hidden className="h-[235px] w-[220px]" />
          </>
        )}
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
