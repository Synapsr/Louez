import Image from "next/image";

import { Images, Tag } from "lucide-react";

import { Badge, badgeVariants } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_PHOTOS } from "./design-system.fixtures";

type BadgeVariant = NonNullable<Parameters<typeof badgeVariants>[0]>["variant"];

const BADGE_VARIANTS = [
  { variant: "default", label: "Nouveau" },
  { variant: "secondary", label: "Vélos" },
  { variant: "outline", label: "6 en stock" },
  { variant: "tertiary", label: "Test" },
  { variant: "pending", label: "En attente" },
  { variant: "review", label: "À vérifier" },
  { variant: "submitted", label: "Devis" },
  { variant: "progress", label: "En cours" },
  { variant: "success", label: "Confirmée" },
  { variant: "expired", label: "Terminée" },
  { variant: "failed", label: "Annulée" },
  { variant: "warning", label: "Caution à encaisser" },
  { variant: "error", label: "Paiement refusé" },
  { variant: "info", label: "Livraison" },
  { variant: "destructive", label: "Supprimé" },
  { variant: "promo", label: "-20 %" },
  { variant: "overlay", label: "3 photos" },
  { variant: "notification", label: "Nouveau" },
] as const satisfies readonly { variant: BadgeVariant; label: string }[];

const BADGE_SIZES = ["xs", "sm", "default", "lg"] as const;

export const BadgesDemo = () => (
  <DesignSystemGroup
    title="Badge"
    id="composants-badge"
    note="Dans le back-office, un statut est une pilule de pierre avec un point (data-tone=status), un fait garde son icône, une alerte son lavis. Les tailles xs et count n'ont ni pilule ni point d'état."
  >
    {BADGE_SIZES.map((size) => (
      <DesignSystemSpecimen key={size} label={`size="${size}"`}>
        {BADGE_VARIANTS.map(({ variant, label }) => (
          <Badge key={variant} variant={variant} size={size}>
            {label}
          </Badge>
        ))}
      </DesignSystemSpecimen>
    ))}
    <DesignSystemSpecimen label="Avec icône, comme lien, sans variante">
      <Badge variant="secondary">
        <Tag />
        Code promo
      </Badge>
      <Badge variant="outline" render={<a href="#composants-actions" />}>
        Voir le produit
      </Badge>
      <Badge>Par défaut</Badge>
    </DesignSystemSpecimen>
    <DesignSystemSpecimen
      label={`size="count" : compteurs ; dot : le point seul, son texte pour les lecteurs d'écran`}
    >
      <Badge size="count" variant="notification">
        3
      </Badge>
      <Badge size="count" variant="notification">
        12
      </Badge>
      <Badge size="count" variant="secondary">
        99+
      </Badge>
      <Badge size="count" variant="default">
        2
      </Badge>
      <Badge size="count" variant="notification" dot>
        Nouvelles demandes
      </Badge>
      <Badge size="count" variant="error" dot>
        Paiement en échec
      </Badge>
    </DesignSystemSpecimen>
    <DesignSystemSpecimen
      label='variant="overlay" sur une photo'
      className="bg-photo-ground relative min-h-40 overflow-hidden"
    >
      <Image
        src={FIXTURE_PHOTOS[1].src}
        alt={FIXTURE_PHOTOS[1].alt}
        fill
        sizes="(min-width: 1024px) 60vw, 100vw"
        className="object-cover"
      />
      <span className="relative flex flex-wrap gap-s">
        <Badge variant="overlay">
          <Images />3 photos
        </Badge>
        <Badge variant="overlay" size="sm">
          12 km
        </Badge>
        <Badge variant="overlay" size="xs">
          Photo IA
        </Badge>
      </span>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
