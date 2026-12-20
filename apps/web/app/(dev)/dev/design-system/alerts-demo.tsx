import {
  CircleAlert,
  CircleCheck,
  FlaskConical,
  Info,
  RefreshCw,
  Sparkles,
  TriangleAlert,
} from "lucide-react";

import { Alert, AlertAction, AlertDescription, AlertTitle, Button } from "@louez/ui";

import { DesignSystemGroup } from "./design-system-group";

export const AlertsDemo = () => (
  <DesignSystemGroup
    title="Alert"
    id="composants-alert"
    note="La carte blanche et son filet, l'icône à l'encre du ton, le titre et la description, l'action à droite. Le ton arrive par la droite en dégradé, sous de fines rayures (le rouge est celui du bouton danger). info, success, warning, destructive (= error), neutral ; default sans ton ; primary, la forte. role : alert par défaut, status pour une note statique, null pour aucun. layout=banner : le bandeau pleine largeur, texte centré, le ton aux deux bouts."
  >
    <div className="grid gap-l md:grid-cols-2">
      <Alert variant="info" role="status">
        <Info />
        <AlertTitle>Retrait à Portsall</AlertTitle>
        <AlertDescription>Le client a choisi le second lieu de retrait.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Voir le lieu
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="success" role="status">
        <CircleCheck />
        <AlertTitle>Paiement reçu</AlertTitle>
        <AlertDescription>135,00 € réglés en ligne par Maëlle Le Gall.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Reçu
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="warning">
        <TriangleAlert />
        <AlertTitle>Stock bientôt épuisé</AlertTitle>
        <AlertDescription>Plus que 2 remorques enfant disponibles ce week-end.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Voir le planning
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>La caution n'a pas pu être autorisée</AlertTitle>
        <AlertDescription>La banque de Yann Kerbrat a refusé l'empreinte.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Relancer
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="neutral" role="status">
        <Info />
        <AlertTitle>Note de l'équipe (neutral)</AlertTitle>
        <AlertDescription>Vérifier la pression des pneus avant chaque retrait.</AlertDescription>
      </Alert>
      <Alert role="status">
        <Info />
        <AlertTitle>Horaires d'hiver (default, sans ton)</AlertTitle>
        <AlertDescription>La boutique ouvre de 10 h à 17 h jusqu'au 31 mars.</AlertDescription>
      </Alert>
      <Alert variant="error" className="md:col-span-2">
        <CircleAlert />
        <AlertTitle>La caution n'a pas pu être autorisée (deux actions)</AlertTitle>
        <AlertDescription>
          La banque de Yann Kerbrat a refusé l'empreinte de 300,00 €. Le client peut en poser une
          nouvelle depuis le lien de sa réservation, ou vous pouvez encaisser la caution sur place.
        </AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Relancer le client
          </Button>
          <Button size="sm">Encaisser sur place</Button>
        </AlertAction>
      </Alert>
      <Alert variant="error">
        <TriangleAlert />
        <AlertDescription>Impossible de charger cette page.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            <RefreshCw />
            Réessayer
          </Button>
        </AlertAction>
      </Alert>
      <Alert variant="warning" role="status">
        <TriangleAlert />
        <AlertTitle>Ces nouvelles informations n'ont pas encore été vérifiées.</AlertTitle>
      </Alert>
      <Alert variant="primary" role="status" className="md:col-span-2">
        <Sparkles />
        <AlertTitle>L'assistant peut répondre à vos clients (primary)</AlertTitle>
        <AlertDescription>Il connaît vos horaires, vos tarifs et vos stocks.</AlertDescription>
        <AlertAction>
          <Button size="sm" variant="inverse">
            Essayer
          </Button>
        </AlertAction>
      </Alert>
    </div>
    <div className="bg-card shadow-card space-y-l overflow-hidden corner-l pb-l">
      <Alert variant="warning" layout="banner" role="status">
        <FlaskConical />
        <AlertDescription>
          Mode test : les paiements ne sont pas encaissés.{" "}
          <Button variant="link" size="inline">
            Passer en production
          </Button>
        </AlertDescription>
      </Alert>
      <Alert variant="primary" layout="banner" role={null}>
        <AlertDescription>Livraison offerte dès 80 € jusqu'au 31 décembre.</AlertDescription>
      </Alert>
      <Alert variant="neutral" layout="banner" role="status">
        <Info />
        <AlertDescription>Vous consultez la boutique de démonstration.</AlertDescription>
        <AlertAction>
          <Button size="xs" variant="outline">
            Créer ma boutique
          </Button>
        </AlertAction>
      </Alert>
      <p className="text-muted-foreground px-xl font-data text-body-xs">
        {`layout="banner" : warning, primary (role={null}), neutral avec action`}
      </p>
    </div>
  </DesignSystemGroup>
);
