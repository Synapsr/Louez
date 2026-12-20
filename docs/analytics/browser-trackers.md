# Traceurs du navigateur : ce qui se charge où

Ce que le navigateur charge pour mesurer, enregistrer ou suivre, selon la surface. Côté
serveur, les événements PostHog et le suivi des erreurs
([error-tracking.md](../architecture/error-tracking.md)) ne dépendent pas de la surface.

## Les traceurs

| Traceur                         | Rôle                                                                                                              | Où il est chargé                                                                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| PostHog                         | analytics produit ; erreurs du navigateur, si le projet les capture                                               | SDK : `PostHogBootstrap` (layout racine). Pages vues : `PostHogProvider` (layouts de chaque surface) |
| Journal client (evlog)          | logs du navigateur, envoyés à l'app elle-même (`/api/evlog/ingest`)                                               | `EvlogProvider`, layout racine                                                                       |
| Statistiques de la boutique     | visites et provenances, pour le loueur (`/api/track`)                                                             | `AnalyticsProvider`, providers du storefront                                                         |
| OpenReplay                      | enregistrement de session, envoyé à l'app (`/api/openreplay`) ; projet storefront en mode privé sur les boutiques | `OpenReplayProvider`, connexion, tableau de bord et providers du storefront                          |
| Umami, fromHello (`t.js`)       | traceurs marketing de l'instance ; Umami en production seulement                                                  | `MarketingTrackers` (`apps/web/components/marketing-trackers.tsx`), layout racine                    |
| Klibon                          | tag d'affiliation (Louez Cloud)                                                                                   | `KlibonTag`, connexion et tableau de bord                                                            |
| Identification fromHello, Gleap | profil du loueur, support                                                                                         | tableau de bord                                                                                      |

## Par surface

| Surface                                 | PostHog              | Journal client | Statistiques boutique | OpenReplay                | Traceurs marketing | Klibon, Gleap |
| --------------------------------------- | -------------------- | -------------- | --------------------- | ------------------------- | ------------------ | ------------- |
| Tableau de bord, onboarding             | oui                  | oui            | non                   | oui                       | oui                | oui           |
| Connexion                               | oui                  | oui            | non                   | oui, identifiants masqués | oui                | Klibon        |
| Boutique, y compris par la marketplace  | oui                  | oui            | oui                   | oui                       | oui                | non           |
| Widget de la boutique (`/[slug]/embed`) | oui, sans pages vues | oui            | non                   | non                       | **non**            | non           |
| Handoffs, espace partenaire             | non                  | non            | non                   | non                       | non                | non           |

Sur `/demo`, seul le client PostHog dédié au parcours envoie des événements
`demo_*`. Le SDK produit, les traceurs marketing et les enregistrements restent
désactivés. Les scènes intégrées et les anciennes boutiques de démo conservent
leurs règles propres. Voir [Démo par métier](../demo-par-metier.md).

## Le widget ne charge aucun traceur marketing

Le widget vit dans une iframe sur le site du loueur. Les visiteurs de ce site n'ont pas consenti
aux traceurs de l'instance, et ce que ceux-ci y collecteraient ne sert ni la boutique ni l'instance.
Il garde PostHog, qui remonte ses erreurs, et le journal client.

- **Une seule règle.** `clientTrackingFor` (`apps/web/lib/util.client-tracking.ts`) décide, pour le
  layout racine, ce qui se charge : PostHog et le journal client hors handoffs et démos ; les
  traceurs marketing en plus hors widget. Le widget est reconnu à l'en-tête `x-embed-mode`, que le
  proxy recalcule pour chaque requête : `/embed` sur un hôte de boutique réécrit,
  `/<slug>/embed` sur une URL directe, jamais une route fixe de l'application. Toute valeur
  fournie par le visiteur est retirée. Le prédicat `isEmbedPath` de `apps/web/proxy.ts`
  décide à la fois de cet en-tête et de la CSP
  (`apps/web/lib/embed/util.embed-request.ts`).
- **Un seul endroit.** Un traceur marketing ou un pixel publicitaire tiers s'ajoute dans
  `MarketingTrackers`, jamais ailleurs : il est alors exclu du widget sans autre changement.
- **Un filet.** La CSP du widget (`buildEmbedSecurityHeaders`, `apps/web/lib/util.security-headers.ts`)
  n'est construite qu'à partir des réglages propres à l'instance (son domaine) : l'origine d'aucun
  traceur n'y entre, ni fromHello, ni Umami (même configuré), ni Klibon, ni un traceur ajouté plus tard. Le
  navigateur refuserait un traceur qui atteindrait la page. OpenReplay, lui, envoie à l'origine
  de la page (section suivante) : la CSP ne peut pas le refuser, ce sont les providers qui le
  tiennent hors du widget.
- **Dans l'iframe.** Les providers du storefront en variante `bare` n'ont ni OpenReplay, ni pages
  vues PostHog, ni statistiques de la boutique (`components/storefront/shell/storefront-providers.tsx`).

Le code que les loueurs collent sur leur site ne change pas : iframe, redimensionnement et lien vers
le catalogue restent les mêmes.

## OpenReplay passe par l'app

Le tracker n'appelle jamais OpenReplay directement : il envoie à l'origine de la page,
`<origine>/api/openreplay/...`, que l'app transmet au point d'ingestion configuré. Un bloqueur
qui écarte les traceurs tiers laisse passer ces requêtes, et la CSP n'a besoin que de `'self'`.

- **Aucune variable de plus.** La route (`apps/web/app/api/openreplay/[...path]/route.ts`) lit
  `NEXT_PUBLIC_OPENREPLAY_INGEST_POINT` au démarrage du conteneur, pas au build. Non renseigné, ou
  autre chose qu'une URL `http(s)` sans identifiants ni paramètres : 404, et le tracker ne démarre pas.
- **Ce qui part.** Le corps tel quel (lots compressés compris) et les seuls en-têtes qu'OpenReplay
  lit : `content-type`, `content-encoding`, `accept`, `user-agent`, `datatype` (type de lot),
  l'adresse du visiteur (`x-forwarded-for`, `x-real-ip`, pour la géolocalisation) et le jeton
  `Bearer` de la session OpenReplay. Jamais les cookies de l'app, son hôte, un en-tête hop-by-hop
  ni une autre autorisation (Basic, par exemple). La réponse revient avec son statut (le tracker
  relance sa session sur un 401) et son seul `content-type`, en `no-store`.
- **Rien d'autre.** Chaque segment du chemin est vérifié (ni `.`, ni `..`, ni séparateur, échappement
  ou caractère de contrôle) et l'URL reste sous le chemin du point d'ingestion ; aucune redirection
  n'est suivie. Injoignable : 502, journalisé.
- **Partout.** `/api` échappe au proxy de routage (`apps/web/proxy.ts`) : la route répond telle
  quelle sur `app.*`, sur chaque sous-domaine de boutique et en mode standalone.

**Connexion.** Les pages de connexion, d'inscription et de mot de passe (`(auth)`) enregistrent
dans le projet du tableau de bord, avec ses réglages : une inscription reste un seul
enregistrement jusqu'à l'onboarding et au tableau de bord. Ce que l'on tape y est enregistré, sauf
les identifiants. Le tracker ne masque qu'un champ `type="password"` ; un mot de passe affiché en
clair ou un code serait enregistré. `FormPassword` et `FormOtp` (`apps/web/components/form/`)
portent donc `data-openreplay-obscured`, sur le champ et sur les cases du code : partout où ils
servent, tableau de bord compris. Le lien avec PostHog est décrit dans
[README.md](README.md#lien-avec-openreplay).

## Tests

- `apps/web/proxy.routing.test.ts` : en-têtes transmis, CSP et politique de traceurs concordent
  sur les URLs directes, les sous-domaines de boutique, les previews et le mode standalone ;
  les en-têtes forgés ne changent ni la boutique attribuée, ni le mode du widget.

- `apps/web/app/layout.render.test.tsx` : le layout racine d'une page de boutique charge les traceurs
  marketing et PostHog ; celui du widget, PostHog seul ; handoff et boutique de démo, aucun.
- `apps/web/components/storefront/shell/storefront-providers.render.test.tsx` : aucun OpenReplay, ni
  page vue, ni statistique de la boutique dans l'iframe.
- `apps/web/lib/util.security-headers.test.ts` : la CSP du widget n'autorise aucun traceur marketing
  et garde PostHog.
- `apps/web/app/api/openreplay/[...path]/handler.test.ts` : ce que le proxy d'OpenReplay transmet,
  refuse (chemins, en-têtes, point d'ingestion absent ou invalide) et renvoie.
- `apps/web/lib/openreplay/posthog-link.test.ts` : l'adresse des enregistrements et leur lien avec
  PostHog, avant et après la connexion.
- À la main : [storefront-qa.md](../testing/storefront-qa.md), « Widget sur un autre site ».

## Related

- [error-tracking.md](../architecture/error-tracking.md)
- [demo-par-metier.md](../demo-par-metier.md)
- [storefront-qa.md](../testing/storefront-qa.md)
