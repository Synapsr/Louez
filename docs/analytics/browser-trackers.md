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
| Application Louez (WebView)             | oui                  | oui            | non                   | **non**                   | **non**            | Gleap         |

Sur `/demo`, seul le client PostHog dédié au parcours envoie des événements
`demo_*`. Le SDK produit, les traceurs marketing et les enregistrements restent
désactivés. Les scènes intégrées et les anciennes boutiques de démo conservent
leurs règles propres. Voir [Démo par métier](../demo-par-metier.md).

## L'application Louez ne charge aucun traceur tiers

Dans les WebViews de l'application (`apps/web/lib/native`), `clientTrackingFor` ne charge
aucun traceur marketing, la connexion ne monte pas OpenReplay (`auth-layout-content.tsx`), et
le tableau de bord ni OpenReplay ni l'identification fromHello (`dashboard-layout-content.tsx`) ; Klibon s'en exclut lui-même. Les stores demandent
de déclarer chaque traceur tiers, et les scripts de la page partagent le contexte du pont
natif. Restent PostHog (analytics produit) et Gleap (support), déclarés dans les fiches des
stores. La CSP, elle, reste celle du navigateur.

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
- **Les seules requêtes du tracker.** Chacune avec sa méthode : `POST v1/web/start`,
  `POST v1/web/i` (lots), `POST v1/web/images`, `GET v1/web/tags` et
  `GET v1/web/conditions/<projet>` (`@openreplay/tracker` 18 ; son module `v1/sdk/*` n'est pas
  activé). Tout autre chemin ou méthode : 404, sans rien envoyer. Chaque segment est vérifié (ni
  `.`, ni `..`, ni séparateur, échappement ou caractère de contrôle), l'URL reste sous le chemin du
  point d'ingestion et aucune redirection n'est suivie.
- **Ce qui part.** Le corps tel quel (lots compressés compris), 5 Mio au plus : au-delà, 413, qu'un
  `Content-Length` l'annonce (corps non lu) ou que le corps envoyé sans longueur le dépasse
  (lecture arrêtée). Et les seuls en-têtes qu'OpenReplay lit : `content-type`, `content-encoding`,
  `accept`, `user-agent`, `datatype` (type de lot), l'adresse du visiteur (`x-forwarded-for`,
  `x-real-ip`, pour la géolocalisation) et le jeton `Bearer` de la session OpenReplay. Jamais les
  cookies de l'app, son hôte, un en-tête hop-by-hop ni une autre autorisation (Basic, par exemple).
- **Un délai.** 15 secondes pour lire le corps du visiteur et obtenir la réponse du point
  d'ingestion : 408 si le corps n'arrive pas, 504 si le point d'ingestion ne répond pas.
  Injoignable : 502, journalisé.
- **Une réponse inerte.** Elle revient avec son statut (le tracker relance sa session sur un 401) et
  son corps, en `no-store`, sans cookie. Son type n'est gardé que pour du JSON, du texte ou des
  octets (`application/octet-stream` sinon : ni HTML ni SVG), avec `nosniff` et
  `content-security-policy: default-src 'none'; sandbox` : elle ne s'exécute jamais comme une page
  de l'app.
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

**Un tracker par onglet** (`apps/web/lib/openreplay/tab-tracker.ts`) : OpenReplay refuse d'en créer
un second dans une fenêtre. Le premier construit garde son projet et son profil de confidentialité :
`dashboard` (connexion et tableau de bord, ce qui est tapé est enregistré) ou `storefront` (boutique,
mode privé). Une surface du même projet et du même profil (connexion, puis tableau de bord)
poursuit le même enregistrement. Là où la boutique et le tableau de bord partagent une origine
(instance standalone), une surface d'un autre projet ou d'un autre profil, même avec la même clé
de projet, ou sans OpenReplay, l'arrête : ses pages ne sont ni enregistrées dans le
projet de l'onglet, ni avec le masquage d'une autre surface. Quitter la dernière surface pour une
page sans `OpenReplayProvider` (`/multi-store`, une boutique de démo) l'arrête aussi, 2 secondes
plus tard, un démarrage encore en cours compris : une transition de route monte la surface
suivante dans ce délai, sans couper l'enregistrement. `stop()` garde le jeton de session
d'OpenReplay, mais perd ce que le tracker n'a pas encore envoyé, et le démarrage suivant
enregistre une nouvelle page. Revenir sur une surface du tracker le relance. Une surface démontée
avant que le tracker soit prêt ne le démarre pas.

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
  refuse (chemins, méthodes, en-têtes, corps trop gros, délai, point d'ingestion absent ou
  invalide) et renvoie, jamais exécutable.
- `apps/web/lib/openreplay/tab-tracker.test.ts` : un tracker par onglet, poursuivi de la connexion
  au tableau de bord, arrêté sur un autre projet ou profil et après la dernière surface, jamais
  démarré pour une surface déjà partie.
- `apps/web/lib/openreplay/posthog-link.test.ts` : l'adresse des enregistrements et leur lien avec
  PostHog, avant et après la connexion.
- CI (`.github/workflows/docker.yml`) : l'image transmet au point d'ingestion de son conteneur, un
  bouchon qui renvoie ce qu'il a reçu, et répond 404 hors des requêtes du tracker.
- À la main : [storefront-qa.md](../testing/storefront-qa.md), « Widget sur un autre site ».

## Related

- [error-tracking.md](../architecture/error-tracking.md)
- [demo-par-metier.md](../demo-par-metier.md)
- [storefront-qa.md](../testing/storefront-qa.md)
