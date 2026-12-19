"use client";

import { type MouseEvent, useState } from "react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  ToggleGroup,
  ToggleGroupItem,
} from "@louez/ui";
import { HomeLineIcon, ProductLineIcon, ReservationsLineIcon } from "@louez/ui/icons";

import { DesignSystemSpecimen } from "./design-system-specimen";

const VARIANTS = ["sidebar", "floating", "inset"] as const;
const SIDES = ["left", "right"] as const;

type SidebarVariant = (typeof VARIANTS)[number];
type SidebarSide = (typeof SIDES)[number];

const SHELL_ITEMS = [
  { id: "home", label: "Accueil", icon: HomeLineIcon },
  { id: "reservations", label: "Réservations", icon: ReservationsLineIcon },
  { id: "products", label: "Produits", icon: ProductLineIcon },
];

const TOGGLES = '[data-sidebar="trigger"], [data-sidebar="rail"]';
const PHONE_QUERY = "(max-width: 767px)";

/**
 * The collapsible sidebar in a frame: `transform-gpu` makes the frame the
 * containing block of the sidebar's `fixed` column, so it lays out inside the
 * specimen instead of the window. The dashboard's real shell is inset + icon.
 */
export const SidebarShellDemo = () => {
  const [variant, setVariant] = useState<SidebarVariant>("inset");
  const [side, setSide] = useState<SidebarSide>("left");
  const [open, setOpen] = useState(true);

  // The provider saves its state in the dashboard's own cookie: on a computer
  // the board answers the trigger and the rail itself. A phone opens the sheet.
  const handleToggleCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element) || !event.target.closest(TOGGLES)) return;
    if (window.matchMedia(PHONE_QUERY).matches) return;
    event.stopPropagation();
    setOpen((current) => !current);
  };

  return (
    <DesignSystemSpecimen
      label='Sidebar collapsible="icon" : variant sidebar | floating | inset, side left | right, SidebarTrigger, SidebarRail, SidebarInset'
      className="block space-y-l"
    >
      <div className="flex flex-wrap gap-m">
        <ToggleGroup
          aria-label="Variante"
          variant="outline"
          size="sm"
          value={[variant]}
          onValueChange={(next) => {
            const choice = VARIANTS.find((option) => next.includes(option));
            if (choice) setVariant(choice);
          }}
        >
          {VARIANTS.map((option) => (
            <ToggleGroupItem key={option} value={option}>
              {option}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ToggleGroup
          aria-label="Côté"
          variant="outline"
          size="sm"
          value={[side]}
          onValueChange={(next) => {
            const choice = SIDES.find((option) => next.includes(option));
            if (choice) setSide(choice);
          }}
        >
          {SIDES.map((option) => (
            <ToggleGroupItem key={option} value={option}>
              {option}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div
        className="dashboard h-80 transform-gpu overflow-hidden corner-l shadow-card"
        onClickCapture={handleToggleCapture}
      >
        <SidebarProvider open={open} onOpenChange={setOpen} className="sky-ground h-full min-h-0">
          <Sidebar variant={variant} side={side} collapsible="icon" className="h-full">
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>Ar Mor Location</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {SHELL_ITEMS.map((item) => (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={item.id === "reservations"}
                          tooltip={item.label}
                        >
                          <item.icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
            <SidebarRail />
          </Sidebar>
          <SidebarInset className="min-h-0 min-w-0">
            <header className="flex h-12 items-center gap-m edge-b-s px-l">
              <SidebarTrigger />
              <p className="text-body-m font-medium">Réservations</p>
            </header>
            <p className="text-muted-foreground p-l text-body-m">
              La feuille de la page. Le bouton de l'en-tête ou le rail replient la barre en icônes.
            </p>
          </SidebarInset>
        </SidebarProvider>
      </div>
    </DesignSystemSpecimen>
  );
};
