"use client";

import { useRef } from "react";

import { useTranslations } from "next-intl";

import { Button, anchoredToastManager, toastManager } from "@louez/ui";

import { showNewVersionToast } from "@/components/shared/new-version-notice";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const TOASTS = [
  { type: undefined, label: "Neutre", title: "Brouillon enregistré" },
  {
    type: "success",
    label: "Succès",
    title: "Réservation confirmée",
    description: "Maëlle Le Gall a reçu l'e-mail.",
  },
  {
    type: "info",
    label: "Info",
    title: "Nouvelle demande",
    description: "R-2413 · Kayak biplace, 20 → 21 déc.",
  },
  {
    type: "warning",
    label: "Attention",
    title: "Caution non encaissée",
    description: "Pensez-y au retrait.",
  },
  {
    type: "error",
    label: "Erreur",
    title: "Paiement refusé",
    description: "La carte de Yann Kerbrat a été refusée.",
  },
  { type: "loading", label: "Chargement", title: "Génération du contrat…" },
] as const;

const NEW_VERSION_NOTICES = [
  { state: "available", audience: "dashboard", label: "Nouvelle version" },
  { state: "stale", audience: "dashboard", label: "Action refusée" },
  { state: "available", audience: "storefront", label: "Boutique · nouvelle version" },
  { state: "stale", audience: "storefront", label: "Boutique · action refusée" },
] as const;

export const ToastsDemo = () => {
  const anchorRef = useRef<HTMLButtonElement>(null);
  const tNewVersion = useTranslations("common.newVersion");

  return (
    <DesignSystemGroup
      title="Toast"
      note="Le gestionnaire de l'app (toastManager), en haut au centre, et sa variante ancrée."
    >
      <DesignSystemSpecimen label="toastManager.add({ type }) ; avec action ; ancré">
        {TOASTS.map((toast) => (
          <Button
            key={toast.label}
            variant="outline"
            onClick={() =>
              toastManager.add({
                type: toast.type,
                title: toast.title,
                description: "description" in toast ? toast.description : undefined,
              })
            }
          >
            {toast.label}
          </Button>
        ))}
        <Button
          variant="outline"
          onClick={() =>
            toastManager.add({
              title: "Produit archivé",
              actionProps: {
                children: "Annuler",
                onClick: () => toastManager.add({ title: "Produit restauré" }),
              },
            })
          }
        >
          Avec action
        </Button>
        <Button
          ref={anchorRef}
          variant="outline"
          onClick={() =>
            anchoredToastManager.add({
              title: "Lien copié",
              positionerProps: { anchor: anchorRef.current },
              data: { tooltipStyle: true },
              timeout: 1500,
            })
          }
        >
          Ancré
        </Button>
      </DesignSystemSpecimen>
      <DesignSystemSpecimen label="NewVersionNotice : Louez redéployé, onglet ouvert avant">
        {NEW_VERSION_NOTICES.map((notice) => (
          <Button
            key={notice.label}
            variant="outline"
            onClick={() => showNewVersionToast(notice.state, notice.audience, tNewVersion)}
          >
            {notice.label}
          </Button>
        ))}
      </DesignSystemSpecimen>
    </DesignSystemGroup>
  );
};
