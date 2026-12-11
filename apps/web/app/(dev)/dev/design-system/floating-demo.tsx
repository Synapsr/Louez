"use client";

import { Fragment, useState } from "react";

import { Copy, Ellipsis, Info, Pencil, Search, Trash2 } from "lucide-react";

import {
  Button,
  Command,
  CommandCollection,
  CommandDialog,
  CommandDialogPopup,
  CommandDialogTrigger,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
  CommandPanel,
  CommandSeparator,
  CommandShortcut,
  DialogTitle,
  Menu,
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  MenuSubPopup,
  MenuSubTrigger,
  MenuTrigger,
  Popover,
  PopoverClose,
  PopoverDescription,
  PopoverPopup,
  PopoverTitle,
  PopoverTrigger,
  PreviewCard,
  PreviewCardPopup,
  PreviewCardTrigger,
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { InlineCommandDemo } from "./inline-command-demo";
import {
  FIXTURE_CUSTOMERS,
  FIXTURE_PRODUCTS,
  FIXTURE_RESERVATIONS,
} from "./design-system.fixtures";

type CommandEntry = { value: string; label: string; shortcut?: string };
type CommandGroupEntry = { value: string; items: CommandEntry[] };

const COMMAND_GROUPS: CommandGroupEntry[] = [
  {
    value: "Actions",
    items: [
      { value: "new-reservation", label: "Nouvelle réservation", shortcut: "N" },
      { value: "new-product", label: "Ajouter un produit" },
    ],
  },
  {
    value: "Réservations",
    items: FIXTURE_RESERVATIONS.map((reservation) => ({
      value: reservation.id,
      label: `${reservation.number} · ${reservation.customer}`,
    })),
  },
  {
    value: "Produits",
    items: FIXTURE_PRODUCTS.map((product) => ({ value: product.id, label: product.name })),
  },
];

export const FloatingDemo = () => {
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [instantBooking, setInstantBooking] = useState(true);
  const [sort, setSort] = useState("date");

  return (
    <DesignSystemGroup
      title="Menu, Popover, PreviewCard, Tooltip, Command"
      note="Survolez ou cliquez : chaque bulle s'ouvre dans son portail."
    >
      <DesignSystemSpecimen label="Menu : groupes, raccourcis, cases, radios, sous-menu, destructif, désactivé">
        <Menu>
          <MenuTrigger render={<Button variant="outline" />}>
            Actions
            <Ellipsis data-slot="icon" />
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuGroup>
              <MenuGroupLabel>Réservation R-2412</MenuGroupLabel>
              <MenuItem>
                <Pencil />
                Modifier
                <MenuShortcut>E</MenuShortcut>
              </MenuItem>
              <MenuItem>
                <Copy />
                Dupliquer
              </MenuItem>
              <MenuItem disabled>Générer la facture</MenuItem>
            </MenuGroup>
            <MenuSeparator />
            <MenuCheckboxItem checked={showArchived} onCheckedChange={setShowArchived}>
              Afficher les archivées
            </MenuCheckboxItem>
            <MenuCheckboxItem
              variant="switch"
              checked={instantBooking}
              onCheckedChange={setInstantBooking}
            >
              Réservation instantanée
            </MenuCheckboxItem>
            <MenuSeparator />
            <MenuGroup>
              <MenuGroupLabel>Trier par</MenuGroupLabel>
              <MenuRadioGroup value={sort} onValueChange={setSort}>
                <MenuRadioItem value="date">Date de retrait</MenuRadioItem>
                <MenuRadioItem value="amount">Montant</MenuRadioItem>
              </MenuRadioGroup>
            </MenuGroup>
            <MenuSeparator />
            <MenuSub>
              <MenuSubTrigger>Envoyer un rappel</MenuSubTrigger>
              <MenuSubPopup>
                <MenuItem>Par e-mail</MenuItem>
                <MenuItem>Par SMS</MenuItem>
              </MenuSubPopup>
            </MenuSub>
            <MenuSeparator />
            <MenuItem variant="destructive">
              <Trash2 />
              Annuler la réservation
            </MenuItem>
          </MenuPopup>
        </Menu>

        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>Popover</PopoverTrigger>
          <PopoverPopup className="w-72">
            <PopoverTitle>Caution</PopoverTitle>
            <PopoverDescription>
              300,00 € autorisés sur la carte, débités seulement en cas de dommage.
            </PopoverDescription>
            <PopoverClose render={<Button size="sm" variant="outline" className="mt-l" />}>
              Compris
            </PopoverClose>
          </PopoverPopup>
        </Popover>

        <PreviewCard>
          <PreviewCardTrigger
            render={
              <a
                href="#composants-flottants"
                className="text-body-m font-medium underline underline-offset-4"
              />
            }
          >
            {FIXTURE_CUSTOMERS[0].name}
          </PreviewCardTrigger>
          <PreviewCardPopup className="w-64">
            <p className="text-body-m font-medium">{FIXTURE_CUSTOMERS[0].name}</p>
            <p className="text-muted-foreground text-body-s">{FIXTURE_CUSTOMERS[0].email}</p>
            <p className="text-muted-foreground mt-m text-body-s">
              4 réservations · client depuis 2024
            </p>
          </PreviewCardPopup>
        </PreviewCard>

        <Tooltip>
          <TooltipTrigger
            render={<Button size="icon" variant="ghost" aria-label="Aide sur la caution" />}
          >
            <Info />
          </TooltipTrigger>
          <TooltipPopup>Rendue au retour du matériel</TooltipPopup>
        </Tooltip>

        <CommandDialog
          onOpenChange={(open) => {
            if (open) setQuery("");
          }}
        >
          <CommandDialogTrigger render={<Button variant="outline" />}>
            <Search data-slot="icon" />
            Rechercher
          </CommandDialogTrigger>
          <CommandDialogPopup>
            <DialogTitle className="sr-only">Rechercher</DialogTitle>
            <Command
              items={COMMAND_GROUPS}
              value={query}
              onValueChange={setQuery}
              itemToStringValue={(item: unknown) =>
                typeof item === "object" &&
                item !== null &&
                "label" in item &&
                typeof item.label === "string"
                  ? item.label
                  : ""
              }
            >
              <CommandInput aria-label="Rechercher" placeholder="Réservation, produit, client…" />
              <CommandPanel>
                <CommandEmpty>Aucun résultat.</CommandEmpty>
                <CommandList>
                  {(group: CommandGroupEntry, index: number) => (
                    <Fragment key={group.value}>
                      <CommandGroup items={group.items}>
                        <CommandGroupLabel>{group.value}</CommandGroupLabel>
                        <CommandCollection>
                          {(item: CommandEntry) => (
                            <CommandItem key={item.value} value={item}>
                              {item.label}
                              {item.shortcut && <CommandShortcut>{item.shortcut}</CommandShortcut>}
                            </CommandItem>
                          )}
                        </CommandCollection>
                      </CommandGroup>
                      {index < COMMAND_GROUPS.length - 1 && <CommandSeparator />}
                    </Fragment>
                  )}
                </CommandList>
              </CommandPanel>
              <CommandFooter>
                <span>Entrée pour ouvrir · Échap pour fermer</span>
              </CommandFooter>
            </Command>
          </CommandDialogPopup>
        </CommandDialog>
      </DesignSystemSpecimen>

      <InlineCommandDemo />
    </DesignSystemGroup>
  );
};
