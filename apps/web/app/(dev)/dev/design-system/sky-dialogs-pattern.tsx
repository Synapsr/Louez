import {
  Button,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
  type DialogSky,
} from "@louez/ui";
import { AiFillIcon, BillingFillIcon, LinkFillIcon } from "@louez/ui/icons/fill";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";
import { HeroDialogsDemo } from "./hero-dialogs-demo";

const SKY_DIALOGS = [
  {
    sky: "lagon",
    icon: LinkFillIcon,
    trigger: "Lagon : la boutique",
    title: "Votre boutique est en ligne",
    description: "Partagez son lien : vos clients réservent et paient sans vous appeler.",
    action: "Copier le lien",
  },
  {
    sky: "ambre",
    icon: BillingFillIcon,
    trigger: "Ambre : l'argent",
    title: "Passez au forfait Pro",
    description: "Paiements en ligne, cautions par empreinte bancaire et contrats signés.",
    action: "Voir les offres",
  },
  {
    sky: "prune",
    icon: AiFillIcon,
    trigger: "Prune : l'IA",
    title: "L'assistant répond à vos clients",
    description: "Il connaît vos produits, vos prix et vos disponibilités, jour et nuit.",
    action: "Activer l'assistant",
  },
] as const satisfies readonly {
  sky: DialogSky;
  icon: typeof LinkFillIcon;
  trigger: string;
  title: string;
  description: string;
  action: string;
}[];

export const SkyDialogsPattern = () => (
  <DesignSystemGroup
    id="motifs-dialogues"
    title="En-tête de dialogue Ciel"
    note="<DialogHeader sky> en héros (layout hero, heroKey) : le Ciel, vivant (DialogCielProvider), occupe tout le haut du dialogue, bord à bord, la clé de verre (heroKey) centrée dessus, son motif une icône Nucleo UI Fill 18 (@louez/ui/icons/fill), puis titre et texte alignés au début. C'est l'en-tête de tout dialogue qui porte un Ciel ; son pied est le pied standard en ligne (la sortie à gauche, l'action à droite), empilé pleine largeur seulement dans le tiroir du téléphone. Sans fournisseur, le ciel est fixe."
  >
    <DesignSystemSpecimen label='sky="lagon" | "ambre" | "prune", layout="hero"'>
      {SKY_DIALOGS.map(({ sky, icon: Icon, trigger, title, description, action }) => (
        <Dialog key={sky}>
          <DialogTrigger render={<Button variant="outline" />}>{trigger}</DialogTrigger>
          <DialogPopup className="sm:max-w-md">
            <DialogHeader sky={sky} layout="hero" heroKey={<Icon />}>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose render={<Button variant="ghost" />}>Plus tard</DialogClose>
              <DialogClose render={<Button />}>{action}</DialogClose>
            </DialogFooter>
          </DialogPopup>
        </Dialog>
      ))}
    </DesignSystemSpecimen>
    <HeroDialogsDemo />
  </DesignSystemGroup>
);
