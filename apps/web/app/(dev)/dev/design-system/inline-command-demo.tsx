"use client";

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
} from "@louez/ui";

import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_PRODUCTS, type FixtureProduct } from "./design-system.fixtures";

// Command types its items as unknown: find the fixture back to read its name.
const readProductName = (item: unknown) =>
  FIXTURE_PRODUCTS.find((product) => product === item)?.name ?? "";

/** Command laid in a popover or a card, as the product and category pickers use it. */
export const InlineCommandDemo = () => (
  <DesignSystemSpecimen
    label="Command en ligne, hors dialogue (product-add-combobox)"
    className="block"
  >
    <div className="bg-card shadow-raised max-w-sm overflow-hidden corner-l">
      <Command items={FIXTURE_PRODUCTS} itemToStringValue={readProductName}>
        {/* Off by default here: the board must not steal the focus on load. */}
        <CommandInput
          autoFocus={false}
          aria-label="Ajouter un produit"
          placeholder="Ajouter un produit"
        />
        <CommandPanel>
          <CommandEmpty>Aucun produit ne correspond.</CommandEmpty>
          <CommandList>
            {(product: FixtureProduct) => (
              <CommandItem key={product.id} value={product}>
                <span className="flex-1">{product.name}</span>
                <span className="text-muted-foreground font-data text-body-s">
                  {product.dailyPrice}
                </span>
              </CommandItem>
            )}
          </CommandList>
        </CommandPanel>
      </Command>
    </div>
  </DesignSystemSpecimen>
);
