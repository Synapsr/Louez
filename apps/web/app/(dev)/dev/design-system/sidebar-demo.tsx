"use client";

import { useState } from "react";

import { Ellipsis, Plus } from "lucide-react";

import {
  Button,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarSeparator,
} from "@louez/ui";
import {
  CustomersLineIcon,
  HomeLineIcon,
  ProductLineIcon,
  ReservationsLineIcon,
  SettingsLineIcon,
} from "@louez/ui/icons";

import { DesignSystemSpecimen } from "./design-system-specimen";

const SIDEBAR_ITEMS = [
  { id: "home", label: "Accueil", icon: HomeLineIcon },
  { id: "reservations", label: "Réservations", icon: ReservationsLineIcon, count: 3 },
  { id: "products", label: "Produits", icon: ProductLineIcon },
  { id: "customers", label: "Clients", icon: CustomersLineIcon },
];

const SETTINGS_PAGES = [
  { id: "store", label: "Boutique", size: "md" },
  { id: "payments", label: "Paiements", size: "md" },
  { id: "legal", label: "Mentions légales", size: "sm" },
] as const;

const SKELETON_ROWS = ["first", "second", "third"] as const;

const keepOpen = () => {};

/**
 * Every part of the sidebar, on the dashboard's stone ground (`dashboard
 * sky-ground`) as the back office lays it.
 */
export const SidebarDemo = () => {
  const [activeItem, setActiveItem] = useState("reservations");
  const [activePage, setActivePage] = useState("payments");
  const [isLoading, setIsLoading] = useState(false);

  return (
    <DesignSystemSpecimen
      label={`Sidebar collapsible="none" sur sky-ground : en-tête, recherche, action de groupe, entrée active, compteur, action d'entrée, sous-menu (md, sm), séparateur, chargement, pied (outline lg, sm)`}
      className="block p-zero"
    >
      <div className="dashboard sky-ground overflow-hidden corner-l">
        <SidebarProvider open onOpenChange={keepOpen} className="min-h-0">
          <Sidebar collapsible="none" className="bg-transparent">
            <SidebarHeader>
              <SidebarInput aria-label="Rechercher dans le menu" placeholder="Rechercher" />
            </SidebarHeader>
            <SidebarContent>
              <SidebarGroup>
                <SidebarGroupLabel>Ar Mor Location</SidebarGroupLabel>
                <SidebarGroupAction aria-label="Nouvelle réservation">
                  <Plus />
                </SidebarGroupAction>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {SIDEBAR_ITEMS.map((item) => (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={activeItem === item.id}
                          onClick={() => setActiveItem(item.id)}
                        >
                          <item.icon />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                        {item.count ? (
                          <SidebarMenuBadge>{item.count}</SidebarMenuBadge>
                        ) : (
                          <SidebarMenuAction showOnHover aria-label={`Options de ${item.label}`}>
                            <Ellipsis />
                          </SidebarMenuAction>
                        )}
                      </SidebarMenuItem>
                    ))}
                    <SidebarMenuItem>
                      <SidebarMenuButton>
                        <SettingsLineIcon />
                        <span>Réglages</span>
                      </SidebarMenuButton>
                      <SidebarMenuSub>
                        {SETTINGS_PAGES.map((page) => (
                          <SidebarMenuSubItem key={page.id}>
                            <SidebarMenuSubButton
                              render={<button type="button" />}
                              size={page.size}
                              isActive={activePage === page.id}
                              onClick={() => setActivePage(page.id)}
                            >
                              <span>
                                {page.label} ({page.size})
                              </span>
                            </SidebarMenuSubButton>
                          </SidebarMenuSubItem>
                        ))}
                      </SidebarMenuSub>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
              <SidebarSeparator />
              <SidebarGroup>
                <SidebarGroupLabel>Boutiques récentes</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {isLoading ? (
                      SKELETON_ROWS.map((row) => (
                        <SidebarMenuItem key={row}>
                          <SidebarMenuSkeleton showIcon />
                        </SidebarMenuItem>
                      ))
                    ) : (
                      <SidebarMenuItem>
                        <SidebarMenuButton size="sm">
                          <span>Kayak Plouguerneau</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )}
                  </SidebarMenu>
                  {/* SidebarMenuSkeleton draws a random width: shown on demand, never on the server. */}
                  <Button
                    variant="link"
                    size="sm"
                    className="px-l"
                    onClick={() => setIsLoading((current) => !current)}
                  >
                    {isLoading ? "Fin du chargement" : "Montrer le chargement"}
                  </Button>
                </SidebarGroupContent>
              </SidebarGroup>
            </SidebarContent>
            <SidebarFooter>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton variant="outline" size="lg">
                    <span className="bg-muted flex size-8 shrink-0 items-center justify-center corner-full text-body-s font-medium">
                      AM
                    </span>
                    <span>Ar Mor Location (outline, lg)</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton size="sm">
                    <span>Aide et contact (sm)</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarFooter>
          </Sidebar>
        </SidebarProvider>
      </div>
    </DesignSystemSpecimen>
  );
};
