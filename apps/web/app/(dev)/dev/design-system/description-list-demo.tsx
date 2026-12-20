import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";

import { DesignSystemGroup } from "./design-system-group";
import { DesignSystemSpecimen } from "./design-system-specimen";

const FACTS = [
  { term: "Client", details: "Maëlle Le Gall" },
  { term: "Retrait", details: "Samedi 13 déc., 9 h 30" },
  { term: "Retour", details: "Lundi 15 déc., 18 h" },
  { term: "Lieu", details: "Portsall" },
  { term: "Caution", details: "300,00 €" },
  { term: "Paiement", details: "En ligne" },
] as const;

export const DescriptionListDemo = () => (
  <DesignSystemGroup
    id="composants-description-list"
    title="DescriptionList, DescriptionItem, DescriptionTerm, DescriptionDetails"
    note="Les listes clé-valeur (dl). layout : inline (valeur en fin de ligne, chiffres tabulaires), stacked (la valeur sous son libellé), grid (2 colonnes dès sm, 3 dès lg avec columns={3}). emphasis=total pour la ligne de total."
  >
    <div className="grid gap-l lg:grid-cols-2">
      <DesignSystemSpecimen label='layout="inline" ; emphasis="total"' className="block">
        <DescriptionList>
          <DescriptionItem>
            <DescriptionTerm>Vélo électrique × 2 jours</DescriptionTerm>
            <DescriptionDetails>90,00 €</DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem>
            <DescriptionTerm>Remorque enfant × 2 jours</DescriptionTerm>
            <DescriptionDetails>36,00 €</DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem>
            <DescriptionTerm>Livraison</DescriptionTerm>
            <DescriptionDetails>9,00 €</DescriptionDetails>
          </DescriptionItem>
          <DescriptionItem emphasis="total">
            <DescriptionTerm>Total</DescriptionTerm>
            <DescriptionDetails>135,00 €</DescriptionDetails>
          </DescriptionItem>
        </DescriptionList>
      </DesignSystemSpecimen>
      <DesignSystemSpecimen label='layout="stacked"' className="block">
        <DescriptionList layout="stacked">
          {FACTS.slice(0, 3).map((fact) => (
            <DescriptionItem key={fact.term}>
              <DescriptionTerm>{fact.term}</DescriptionTerm>
              <DescriptionDetails>{fact.details}</DescriptionDetails>
            </DescriptionItem>
          ))}
        </DescriptionList>
      </DesignSystemSpecimen>
    </div>
    {([2, 3] as const).map((columns) => (
      <DesignSystemSpecimen
        key={columns}
        label={`layout="grid" columns={${columns}}`}
        className="block"
      >
        <DescriptionList layout="grid" columns={columns}>
          {FACTS.map((fact) => (
            <DescriptionItem key={fact.term}>
              <DescriptionTerm>{fact.term}</DescriptionTerm>
              <DescriptionDetails>{fact.details}</DescriptionDetails>
            </DescriptionItem>
          ))}
        </DescriptionList>
      </DesignSystemSpecimen>
    ))}
  </DesignSystemGroup>
);
