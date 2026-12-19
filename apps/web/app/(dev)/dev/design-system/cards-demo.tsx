import {
  Button,
  Card,
  CardAction,
  CardDescription,
  CardFooter,
  CardFrame,
  CardFrameDescription,
  CardFrameFooter,
  CardFrameHeader,
  CardFrameTitle,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { FIXTURE_PRODUCTS } from "./design-system.fixtures";

const CARD_VARIANTS = [
  { variant: "default", note: "le filet (shadow-card en Lagon)" },
  { variant: "flat", note: "sans ombre ni filet" },
  { variant: "inset", note: "un puits (bg-muted)" },
  { variant: "raised", note: "shadow-card partout" },
] as const;

export const CardsDemo = () => (
  <DesignSystemGroup
    title="Card et CardFrame"
    id="composants-card"
    note="En-tête, action, contenu, pied ; un cadre qui groupe des cartes. variant : default, flat, inset, raised ; density : default (16 puis 24 px), compact (16 px)."
  >
    <div className="grid gap-l lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Prochain retrait</CardTitle>
          <CardDescription>Samedi 13 décembre, 9 h 30</CardDescription>
          <CardAction>
            <Button size="sm" variant="outline">
              Ouvrir
            </Button>
          </CardAction>
        </CardHeader>
        <CardPanel className="text-body-m">
          Maëlle Le Gall vient chercher un vélo électrique et une remorque enfant.
        </CardPanel>
        <CardFooter className="gap-m">
          <Button size="sm">Préparer le retrait</Button>
          <Button size="sm" variant="ghost">
            Reporter
          </Button>
        </CardFooter>
      </Card>

      <CardFrame>
        <CardFrameHeader>
          <CardFrameTitle>Catalogue</CardFrameTitle>
          <CardFrameDescription>Les produits les plus loués ce mois-ci</CardFrameDescription>
        </CardFrameHeader>
        {FIXTURE_PRODUCTS.slice(0, 2).map((product) => (
          <Card key={product.id}>
            <CardPanel className="flex items-center justify-between gap-l text-body-m">
              <span className="font-medium">{product.name}</span>
              <span className="text-muted-foreground font-data">{product.dailyPrice} / j</span>
            </CardPanel>
          </Card>
        ))}
        <CardFrameFooter className="text-muted-foreground text-body-s">
          Mis à jour il y a 5 minutes
        </CardFrameFooter>
      </CardFrame>
    </div>

    {/* On the page's ground, not on a card: flat and inset read against it. */}
    <div className="grid gap-l sm:grid-cols-2 xl:grid-cols-4">
      {CARD_VARIANTS.map(({ variant, note }) => (
        <Card key={variant} variant={variant}>
          <CardHeader>
            <CardTitle className="font-data text-body-s">{`variant="${variant}"`}</CardTitle>
            <CardDescription>{note}</CardDescription>
          </CardHeader>
          <CardPanel className="text-body-m">Caution de 300,00 € autorisée.</CardPanel>
        </Card>
      ))}
    </div>

    <div className="grid gap-l sm:grid-cols-2">
      {(["default", "compact"] as const).map((density) => (
        <Card key={density} density={density}>
          <CardHeader>
            <CardTitle className="font-data text-body-s">{`density="${density}"`}</CardTitle>
            <CardDescription>
              {density === "compact" ? "16 px à toutes les largeurs" : "16 px, puis 24 px dès sm"}
            </CardDescription>
          </CardHeader>
          <CardPanel className="text-body-m">Retrait samedi à 9 h 30.</CardPanel>
        </Card>
      ))}
    </div>
  </DesignSystemGroup>
);
