"use client";

import { useState } from "react";

import {
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
} from "@louez/ui";

/**
 * A cancel that is a plain Button (it runs its own close) opts into the
 * footer's leading slot with `data-dismiss`, the way a Close part does on its
 * own.
 */
export const DialogDismissDemo = () => {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>Ajouter une fermeture</DialogTrigger>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>Ajouter une fermeture</DialogTitle>
          <DialogDescription>La boutique refuse les réservations sur ces dates.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col gap-m">
            <Label htmlFor="ds-dismiss-name">Nom</Label>
            <Input id="ds-dismiss-name" defaultValue="Congés d'hiver" />
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button data-dismiss variant="outline" onClick={() => setOpen(false)}>
            Annuler
          </Button>
          <Button onClick={() => setOpen(false)}>Ajouter</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};
