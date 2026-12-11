import { AiMascot, AiOrbMark } from "@/components/dashboard/ai-mascot/ai-mascot";
import { Ciel } from "@/components/shared/ciel";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSection } from "./design-system-section";
import { COLLECTION_CIELS, STATUS_CIELS } from "./design-system.constants";
import { CielTiles } from "./ciel-tiles";

/** The label a specimen wears on its sky: a white card, its name and its code. */
const SkyLabel = ({ name, code }: { name: string; code: string }) => (
  <p className="bg-card/90 inline-block corner-m px-s py-xxs">
    <span className="block text-body-s font-medium">{name}</span>
    <span className="text-muted-foreground block font-data text-body-xxs">{code}</span>
  </p>
);

export const CielsSection = () => (
  <DesignSystemSection
    id="ciels"
    title="Ciels"
    description="Les ciels de la marque : les treize Ciels de Matière (lib/matieres/ciels.ts ; globals.css « Ciels » ; DA.md). Fixes partout où plusieurs se côtoient, vivants en tête d'une vue (dialogues, bannières, Mise en route, Nouveautés). Toujours sous le grain."
  >
    <DesignSystemGroup
      title="La collection"
      note="Chacun figé : sky-ciel-* peint la première image du ciel (textures/ciels/*.webp) sous le grain, sans WebGL. Nouveautés, avatars, couvertures d'état. <Ciel name> rend la même chose ; CIEL_SKY_CLASS donne la classe par nom."
    >
      <CielTiles ciels={COLLECTION_CIELS} />
    </DesignSystemGroup>
    <DesignSystemGroup
      title="Fixe ou vivant"
      note="<Ciel name animated> : le runtime Matière dessine le ciel sous le voile et le grain de .sky, sur sa première image qui reste l'affiche (serveur, mouvement réduit, sans WebGL). Un seul bouge par vue : le dernier venu (l'en-tête d'un dialogue sur la page, le héros d'une page sur la carte Mise en route) ; les autres tiennent leur image."
    >
      <div className="grid gap-l md:grid-cols-2">
        <Ciel className="flex h-48 items-end corner-l p-l shadow-card" name="lagon">
          <SkyLabel code={'<Ciel name="lagon">'} name="Lagon, fixe" />
        </Ciel>
        <Ciel animated className="flex h-48 items-end corner-l p-l shadow-card" name="lagon">
          <SkyLabel code={'<Ciel name="lagon" animated>'} name="Lagon, vivant, grainé" />
        </Ciel>
      </div>
    </DesignSystemGroup>
    <DesignSystemGroup
      title="Mots sur un Ciel"
      note="Un texte ne se pose sur un ciel que sous un voile (veil, sous le grain), mesuré au pire pixel : ici des mots blancs sur Terre cuite sous un voile terre d'ombre, comme la carte Mise en route. Sinon, une pilule ou une carte blanche."
    >
      <Ciel
        className="flex max-w-sm flex-col gap-xxs corner-xl p-l text-white shadow-card"
        name="terreCuite"
        veil="oklch(0.22 0.04 45 / 72%)"
      >
        <span className="text-body-m font-heavy">Mise en route 2/6</span>
        <span className="text-body-s text-white/75">Ajoutez votre premier produit</span>
      </Ciel>
    </DesignSystemGroup>
    <DesignSystemGroup
      title="Le sol (sky-ground)"
      note="La pierre plate du tableau de bord, sans ciel : la navigation et le cadre posés dessus, la page en feuille blanche."
    >
      <div className="sky-ground flex h-40 gap-l corner-l p-l shadow-card">
        <div className="text-muted-foreground w-32 shrink-0 space-y-s p-s text-body-s">
          <p>Accueil</p>
          <p>Réservations</p>
          <p>Produits</p>
        </div>
        <div className="bg-background shadow-card flex-1 corner-xl p-l text-body-m">
          La feuille de la page
        </div>
      </div>
    </DesignSystemGroup>
    <DesignSystemGroup
      title="Couvertures d'état"
      note={
        <>
          La bande en tête de la carte d'état d'une réservation (StatusCover), un Ciel par statut ;
          un paiement en cours garde le Bleu. La span porte data-status-cover, que les palettes de
          développement emploient pour changer de Ciel :{" "}
          <a className="text-foreground underline underline-offset-2" href="#statuts-palettes">
            Palettes de statuts
          </a>
          .
        </>
      }
    >
      <CielTiles ciels={STATUS_CIELS} />
    </DesignSystemGroup>
    <DesignSystemGroup
      title="L'orbe « Minuit »"
      note="Un disque d'encre où tourne une lumière de la marque. Au repos, il réfléchit, il parle, il dort ; la marque fixe d'une réponse passée."
    >
      <div className="bg-card shadow-card flex flex-wrap items-end gap-xxl corner-l p-xl">
        <figure className="flex flex-col items-center gap-s">
          <AiMascot state="idle" size={96} />
          <figcaption className="font-data text-body-xs">idle · 96</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-s">
          <AiMascot state="think" size={64} />
          <figcaption className="font-data text-body-xs">think · 64</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-s">
          <AiMascot state="speak" size={48} />
          <figcaption className="font-data text-body-xs">speak · 48</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-s">
          <AiMascot state="sleep" size={48} />
          <figcaption className="font-data text-body-xs">sleep · 48</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-s">
          <AiMascot state="idle" size={20} />
          <figcaption className="font-data text-body-xs">nav · 20</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-s">
          <AiOrbMark />
          <figcaption className="font-data text-body-xs">AiOrbMark</figcaption>
        </figure>
      </div>
    </DesignSystemGroup>
  </DesignSystemSection>
);
