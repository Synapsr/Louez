import { CalendarCheck, Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogIcon,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
  Input,
  Label,
  Sheet,
  SheetClose,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetPanel,
  SheetPopup,
  SheetTitle,
  SheetTrigger,
} from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";
import { DialogDismissDemo } from "./dialog-dismiss-demo";
import { DesignSystemSpecimen } from "./design-system-specimen";

const SHEET_SIDES = ["right", "left", "top", "bottom"] as const;

type DrawerCase = {
  id: string;
  position: "bottom" | "top" | "left" | "right";
  variant: "default" | "straight" | "inset";
  footer: "default" | "bare";
};

const DRAWER_CASES: readonly DrawerCase[] = [
  { id: "bottom", position: "bottom", variant: "default", footer: "default" },
  { id: "right", position: "right", variant: "default", footer: "default" },
  { id: "top straight", position: "top", variant: "straight", footer: "bare" },
  { id: "left inset", position: "left", variant: "inset", footer: "default" },
  { id: "bottom inset", position: "bottom", variant: "inset", footer: "bare" },
];

export const DialogsDemo = () => (
  <DesignSystemGroup
    title="Dialog, AlertDialog, Sheet, Drawer"
    note="Des déclencheurs qui ouvrent les vraies fenêtres. Sur téléphone, un Dialog devient un tiroir. Dans un pied en ligne, la sortie (Fermer, Annuler, Plus tard) part à gauche, l'action reste à droite : un *Close le fait seul, un Button simple porte data-dismiss."
  >
    <DesignSystemSpecimen label="Dialog : formulaire, Annuler en Button simple (data-dismiss), décision (DialogIcon), pied bare ; AlertDialog destructif, empilé puis en ligne">
      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Modifier le client</DialogTrigger>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Modifier le client</DialogTitle>
            <DialogDescription>
              Les coordonnées servent aux contrats et aux rappels.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="grid gap-l">
            <div className="flex flex-col gap-m">
              <Label htmlFor="ds-dialog-name">Nom</Label>
              <Input id="ds-dialog-name" defaultValue="Maëlle Le Gall" />
            </div>
            <div className="flex flex-col gap-m">
              <Label htmlFor="ds-dialog-email">E-mail</Label>
              <Input id="ds-dialog-email" type="email" defaultValue="maelle.legall@exemple.fr" />
            </div>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button variant="ghost" />}>Annuler</DialogClose>
            <DialogClose render={<Button />}>Enregistrer</DialogClose>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <DialogDismissDemo />

      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Confirmer la demande</DialogTrigger>
        <DialogPopup>
          <DialogHeader>
            <DialogIcon tone="success">
              <CalendarCheck />
            </DialogIcon>
            <DialogTitle>Confirmer la réservation R-2412 ?</DialogTitle>
            <DialogDescription>
              Maëlle Le Gall reçoit un e-mail de confirmation et le vélo est bloqué du 12 au 14
              décembre.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter variant="stacked">
            <DialogClose render={<Button variant="ghost" />}>Plus tard</DialogClose>
            <DialogClose render={<Button />}>Confirmer</DialogClose>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog>
        <DialogTrigger render={<Button variant="outline" />}>Partager la boutique</DialogTrigger>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>Partager la boutique</DialogTitle>
            <DialogDescription>Le lien ouvre la boutique sur sa page d'accueil.</DialogDescription>
          </DialogHeader>
          <DialogPanel>
            <Input
              aria-label="Lien de la boutique"
              readOnly
              defaultValue="ar-mor-location.louez.io"
            />
          </DialogPanel>
          <DialogFooter variant="bare">
            <DialogClose render={<Button />}>Fermer</DialogClose>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="destructive" />}>
          Supprimer le produit
        </AlertDialogTrigger>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogIcon tone="destructive">
              <Trash2 />
            </AlertDialogIcon>
            <AlertDialogTitle>Supprimer « Kayak biplace » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les 3 réservations à venir gardent leur ligne, mais le produit disparaît de la
              boutique.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter variant="stacked">
            <AlertDialogClose render={<Button variant="ghost" />}>Annuler</AlertDialogClose>
            <AlertDialogClose render={<Button variant="destructive" />}>Supprimer</AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>

      <AlertDialog>
        <AlertDialogTrigger render={<Button variant="outline" />}>
          Retirer le membre
        </AlertDialogTrigger>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Retirer Soizic Morvan de l'équipe ?</AlertDialogTitle>
            <AlertDialogDescription>
              Elle perd l'accès au tableau de bord. Ses réservations restent en place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Annuler</AlertDialogClose>
            <AlertDialogClose render={<Button variant="destructive" />}>Retirer</AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="Sheet : right, left, top (pied bare), bottom ; variant inset">
      {SHEET_SIDES.map((side) => (
        <Sheet key={side}>
          <SheetTrigger render={<Button variant="outline" />}>Sheet {side}</SheetTrigger>
          <SheetPopup side={side}>
            <SheetHeader>
              <SheetTitle>Filtres</SheetTitle>
              <SheetDescription>Affinez la liste des réservations.</SheetDescription>
            </SheetHeader>
            <SheetPanel className="text-body-m">
              Statut, produit, période et lieu de retrait.
            </SheetPanel>
            <SheetFooter variant={side === "top" ? "bare" : "default"}>
              <SheetClose render={<Button variant="ghost" />}>Réinitialiser</SheetClose>
              <SheetClose render={<Button />}>Afficher 12 réservations</SheetClose>
            </SheetFooter>
          </SheetPopup>
        </Sheet>
      ))}
      <Sheet>
        <SheetTrigger render={<Button variant="outline" />}>Sheet inset</SheetTrigger>
        <SheetPopup variant="inset">
          <SheetHeader>
            <SheetTitle>Détail de l'article</SheetTitle>
            <SheetDescription>Vélo électrique Moustache · unité n° 3</SheetDescription>
          </SheetHeader>
          <SheetPanel className="text-body-m">Numéro de série, état au départ, photos.</SheetPanel>
        </SheetPopup>
      </Sheet>
    </DesignSystemSpecimen>

    <DesignSystemSpecimen label="Drawer : bottom, right, top straight (pied bare), left inset, bottom inset (pied bare)">
      {DRAWER_CASES.map((drawer) => (
        <Drawer key={drawer.id} position={drawer.position}>
          <DrawerTrigger render={<Button variant="outline" />}>Drawer {drawer.id}</DrawerTrigger>
          <DrawerPopup
            position={drawer.position}
            variant={drawer.variant}
            showHandle={drawer.position === "bottom"}
          >
            <DrawerHeader>
              <DrawerTitle>Encaisser un paiement</DrawerTitle>
              <DrawerDescription>R-2408 · Soizic Morvan · reste 75,00 €</DrawerDescription>
            </DrawerHeader>
            <DrawerPanel className="text-body-m">Espèces, carte sur place ou virement.</DrawerPanel>
            <DrawerFooter variant={drawer.footer}>
              <DrawerClose render={<Button variant="ghost" />}>Annuler</DrawerClose>
              <DrawerClose render={<Button />}>Encaisser 75,00 €</DrawerClose>
            </DrawerFooter>
          </DrawerPopup>
        </Drawer>
      ))}
    </DesignSystemSpecimen>
  </DesignSystemGroup>
);
