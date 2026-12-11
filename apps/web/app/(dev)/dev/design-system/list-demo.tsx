import { Bike, Sailboat, Shirt } from "lucide-react";

import { Badge } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import {
  List,
  ListItem,
  ListItemChevron,
  ListItemContent,
  ListItemDescription,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
} from "@louez/ui/components/list";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const ROWS = [
  {
    id: "velo",
    icon: Bike,
    title: "Vélo électrique Moustache",
    detail: "6 en stock",
    amount: "45,00 €",
  },
  { id: "kayak", icon: Sailboat, title: "Kayak biplace", detail: "4 en stock", amount: "38,00 €" },
  {
    id: "combi",
    icon: Shirt,
    title: "Combinaison néoprène 4/3",
    detail: "15 en stock",
    amount: "12,00 €",
  },
] as const;

const VARIANTS = ["divided", "spaced", "plain"] as const;
const DENSITIES = ["default", "compact", "none"] as const;

export const ListDemo = () => (
  <DesignSystemGroup
    id="composants-list"
    title="List, ListItem"
    note="Les lignes des listes : vignette, titre, description, valeur en fin, chevron. variant : divided, spaced, plain ; density : default, compact, none ; interactive pour une ligne qui mène quelque part (survol, focus). DashboardListRow et SettingsRow sont posés dessus (voir « Lignes et réglages »)."
  >
    <div className="grid gap-l lg:grid-cols-3">
      {VARIANTS.map((variant) => (
        <DesignSystemSpecimen
          key={variant}
          label={`variant="${variant}", interactive`}
          className="block p-s"
        >
          {/* Interactive rows are links here: the list renders a div so they are valid children. */}
          <List variant={variant} render={<div />}>
            {ROWS.map((row) => (
              <ListItem key={row.id} interactive render={<a href="#composants-list" />}>
                <ListItemLeading>
                  <IconTile size="sm">
                    <row.icon />
                  </IconTile>
                </ListItemLeading>
                <ListItemContent>
                  <ListItemTitle>{row.title}</ListItemTitle>
                  <ListItemDescription>{row.detail}</ListItemDescription>
                </ListItemContent>
                <ListItemTrailing>{row.amount}</ListItemTrailing>
                <ListItemChevron />
              </ListItem>
            ))}
          </List>
        </DesignSystemSpecimen>
      ))}
    </div>

    <div className="grid gap-l lg:grid-cols-3">
      {DENSITIES.map((density) => (
        <DesignSystemSpecimen
          key={density}
          label={`density="${density}", divided`}
          className="block"
        >
          <List variant="divided">
            {ROWS.slice(0, 2).map((row) => (
              <ListItem key={row.id} density={density}>
                <ListItemContent>
                  <ListItemTitle>
                    {row.title}
                    {row.id === "velo" && (
                      <Badge variant="secondary" size="xs">
                        Populaire
                      </Badge>
                    )}
                  </ListItemTitle>
                  <ListItemDescription>{row.detail}</ListItemDescription>
                </ListItemContent>
                <ListItemTrailing>{row.amount}</ListItemTrailing>
              </ListItem>
            ))}
          </List>
        </DesignSystemSpecimen>
      ))}
    </div>
  </DesignSystemGroup>
);
