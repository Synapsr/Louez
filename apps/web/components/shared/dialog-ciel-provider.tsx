"use client";

import type { ReactNode } from "react";

import { type DialogSky, type DialogSkyBand, DialogSkyProvider } from "@louez/ui";

import { Ciel } from "@/components/shared/ciel";
import type { Ciel as CielName } from "@/lib/matieres/ciels";

const DIALOG_CIEL: Record<DialogSky, CielName> = {
  braise: "braise",
  prune: "prune",
  jade: "jade",
  violet: "violet",
  mousse: "mousse",
  outremer: "outremer",
  bleu: "bleu",
  lagon: "lagon",
  ambre: "ambre",
  "terre-cuite": "terreCuite",
  corail: "corail",
  grenat: "grenat",
  ardoise: "ardoise",
  nuit: "nuit",
};

/* A dialog's head is the view's newest sky: it moves while the dialog is open (the page's own
   live sky holds its frame meanwhile), still under reduced motion. */
const CielBand: DialogSkyBand = ({ sky, className }) => (
  <Ciel animated className={className} name={DIALOG_CIEL[sky]} />
);

/** Every `<DialogHeader sky>` below draws its band as a live Matière Ciel. */
export const DialogCielProvider = ({ children }: { children: ReactNode }) => (
  <DialogSkyProvider band={CielBand}>{children}</DialogSkyProvider>
);
