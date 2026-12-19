import Image from "next/image";

import {
  ArrowRight,
  CalendarPlus,
  Check,
  Expand,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import { Button, type ButtonProps } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { FIXTURE_PHOTOS } from "./design-system.fixtures";

const VARIANTS = [
  "default",
  "secondary",
  "outline",
  "tertiary",
  "ghost",
  "destructive",
  "destructive-ghost",
  "link",
  "link-muted",
  "inverse",
  "overlay",
] as const satisfies readonly NonNullable<ButtonProps["variant"]>[];

const SIZES = ["xs", "sm", "default", "lg", "xl"] as const satisfies readonly NonNullable<
  ButtonProps["size"]
>[];

const ICON_SIZES = [
  "icon-xs",
  "icon-sm",
  "icon",
  "icon-lg",
  "icon-xl",
] as const satisfies readonly NonNullable<ButtonProps["size"]>[];

const HEAD_CLASS = "text-muted-foreground text-left font-data text-body-xs font-regular";

export const ButtonsDemo = () => (
  <DesignSystemGroup
    title="Button"
    id="composants-button"
    note="Chaque variante × chaque taille. Survol et appui au pointeur ; Tab montre l'anneau de focus (focus-visible). inverse et overlay se lisent mieux sur une photo, plus bas."
  >
    {/* Two tables, text sizes then icon sizes: one table of both outgrows the board beside the editor. */}
    <div className="bg-card shadow-card overflow-x-auto corner-l p-xl">
      <table className="border-separate border-spacing-x-l border-spacing-y-m">
        <thead>
          <tr>
            <th className={HEAD_CLASS}>variant</th>
            {SIZES.map((size) => (
              <th key={size} className={HEAD_CLASS}>
                {size}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {VARIANTS.map((variant) => (
            <tr key={variant}>
              <td className="font-data text-body-xs whitespace-nowrap">{variant}</td>
              {SIZES.map((size) => (
                <td key={size}>
                  <Button variant={variant} size={size}>
                    Réserver
                  </Button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <div className="bg-card shadow-card overflow-x-auto corner-l p-xl">
      <table className="border-separate border-spacing-x-l border-spacing-y-m">
        <thead>
          <tr>
            <th className={HEAD_CLASS}>variant</th>
            {ICON_SIZES.map((size) => (
              <th key={size} className={HEAD_CLASS}>
                {size}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {VARIANTS.map((variant) => (
            <tr key={variant}>
              <td className="font-data text-body-xs whitespace-nowrap">{variant}</td>
              {ICON_SIZES.map((size) => (
                <td key={size}>
                  <Button
                    variant={variant}
                    size={size}
                    aria-label={`Ajouter (${variant}, ${size})`}
                  >
                    <Plus />
                  </Button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>

    <DesignSystemSpecimen label="États : icône, désactivé, en cours (isPending), invalide (aria-invalid)">
      <Button>
        <CalendarPlus data-slot="icon" />
        Nouvelle réservation
      </Button>
      <Button variant="outline">
        Confirmer
        <Check data-slot="icon" />
      </Button>
      <Button disabled>Désactivé</Button>
      <Button variant="outline" disabled>
        Désactivé
      </Button>
      <Button isPending>Enregistrement</Button>
      <Button variant="secondary" isPending pendingContent="Envoi…">
        Envoyer le devis
      </Button>
      <Button variant="outline" aria-invalid>
        Invalide
      </Button>
      <Button variant="destructive">
        <Trash2 data-slot="icon" />
        Supprimer le produit
      </Button>
      <Button size="icon" variant="ghost" isPending aria-label="Chargement" />
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label='size="inline" : un lien dans une phrase ; size="fab" : le bouton flottant'>
      <p className="text-body-m">
        Caution de 300,00 € non autorisée.{" "}
        <Button variant="link" size="inline">
          Relancer le client
          <ArrowRight data-slot="icon" />
        </Button>
      </p>
      <Button variant="link-muted" size="inline">
        Voir l'historique
      </Button>
      <Button size="fab" aria-label="Écrire au conseiller (fab)">
        <MessageCircle />
      </Button>
      <Button size="fab" variant="outline" aria-label="Nouvelle réservation (fab, outline)">
        <Plus />
      </Button>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="inverse et overlay sur une photo (vignette, carte, bandeau de démo)">
      <div className="bg-photo-ground relative aspect-[4/3] w-full max-w-sm overflow-hidden corner-l">
        <Image
          src={FIXTURE_PHOTOS[0].src}
          alt={FIXTURE_PHOTOS[0].alt}
          fill
          sizes="384px"
          className="object-cover"
        />
        <div className="absolute inset-x-0 top-0 flex justify-end gap-s p-m">
          <Button size="icon-sm" variant="overlay" aria-label="Agrandir (overlay)">
            <Expand />
          </Button>
          <Button size="icon-sm" variant="overlay" aria-label="Retirer (overlay)">
            <X />
          </Button>
        </div>
        <div className="absolute inset-x-0 bottom-0 flex gap-s p-m">
          <Button size="sm" variant="overlay">
            Voir les photos
          </Button>
          <Button size="sm" variant="inverse">
            Réserver
          </Button>
        </div>
      </div>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label='touch et touch="lg" : 44 px et 48 px au doigt (pointer-coarse), inchangés à la souris'>
      <Button size="sm" touch>
        sm touch
      </Button>
      <Button touch>default touch</Button>
      <Button size="lg" touch="lg">
        {`lg touch="lg"`}
      </Button>
      <Button size="icon-sm" variant="outline" touch aria-label="Ajouter (icon-sm touch)">
        <Plus />
      </Button>
      <Button size="icon" variant="outline" touch="lg" aria-label="Ajouter (icon touch lg)">
        <Plus />
      </Button>
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
