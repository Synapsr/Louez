# Démo par métier

## Démo dans le navigateur

Le bouton « Essayer la démo » de l’accueil ouvre `/demo?locale=fr` pour un visiteur
francophone. Il choisit le vélo, le ski, l’événementiel ou « Choisir au hasard ».
Une page métier passe directement son choix, par exemple `/demo?locale=fr&trade=velo`.
Un métier inconnu ramène au choix. Sans langue dans le lien, l’application garde celle du visiteur.

Le catalogue, la fiche produit et les vues du tableau de bord utilisent les composants
des démos de la landing. La boutique vélo propose douze produits traduits. Le ski et
l’événementiel reprennent les articles à la journée des catalogues français.
Les prix, quantités, dates et cautions du panier suivent la réservation de Camille Martin
jusqu’au planning. Le visiteur retrouve les étapes de la commande en boutique, avec des
coordonnées fictives en lecture seule. Il peut simuler le paiement, le départ et le retour.
La fiche affiche le raccourci de modification désactivé.
Le dernier essai remplace le précédent dans la fiche 1042. Un rechargement efface cet essai.

La démo ne prépare aucune boutique, n’ouvre aucune session de connexion et ne crée
aucun compte ni aucune réservation en base. L’inscription ouvre directement `/signup`.
« Quitter la démo » ouvre `/login`.

### Mesurer la démo dans PostHog

Filtrer les événements de la nouvelle démo sur `demo_version = browser`. Les boutiques
temporaires utilisent certains des mêmes noms sans cette propriété. Dans l’application,
`surface = demo` distingue les simulations des actions d’un loueur. Les scènes intégrées
dans les pages marketing restent hors de ce parcours.

| Événement | Ce qu’il mesure |
| --- | --- |
| `demo_clicked` | Le clic sur le site, avec `placement`, `ref_page` et le métier si la page le connaît. |
| `demo_picker_viewed` et `demo_trade_selected` | Le choix d’un métier depuis l’accueil ou après un changement, manuel ou aléatoire. Une page métier saute cette étape. |
| `demo_started` | L’ouverture du catalogue. `vertical` vaut `velo`, `ski` ou `evenementiel`. `selection` vaut `manual`, `random` ou `direct`. |
| `demo_step` | L’action indiquée par `step`, détaillée ci-dessous. |
| `demo_signup_clicked` | Le clic vers l’inscription, avec `screen`, `from` et `placement` (`banner`, `completed`, `create` ou `contract`). |
| `demo_exited` | Le clic explicite sur « Quitter la démo ». Fermer l’onglet ne déclenche rien. |

Les étapes permettent de distinguer les deux côtés de la réservation.

- **Boutique** — `product_viewed`, `cart_item_added`, `cart_opened`, `checkout_started`,
  `checkout_confirm`, `booking_created` après validation du paiement simulé.
  L’ajout rapide permet de sauter la fiche produit.
- **Loueur** — `dashboard_opened` depuis le bandeau ou la confirmation, `owner_view_changed`
  avec `view`, `reservation_opened`, `pickup`, `return`.
- **Décision** — `signup_prompt_shown` et `signup_prompt_dismissed` avec `prompt`
  (`create` ou `contract`), et `change_trade` au retour au choix du métier.

Pour mesurer la conversion, compter les parcours distincts par `demo_run_id` dans
l’ordre `demo_clicked` → `demo_started` → `demo_signup_clicked` → `$pageview`
sur `/signup` → `account_created`. Pour inclure les entrées directes, commencer à
`demo_started`. Garder les étapes de simulation facultatives. Un visiteur peut
ouvrir le tableau de bord ou s’inscrire à tout moment. Une nouvelle ouverture
du document démarre un autre parcours. Un changement de métier dans l’onglet
conserve le même identifiant. `demo_elapsed_seconds` mesure le temps écoulé depuis
l’ouverture, pauses comprises.

Le site transmet `demo_run_id` dans le fragment avec les identifiants PostHog.
L’application retire le fragment de suivi. Elle garde l’identité PostHog déjà connue
ou reprend celle du site. Le rapprochement par parcours fonctionne aussi quand
les deux sites ont des identifiants PostHog différents.

Un clic d’inscription pose le cookie `louez_demo_signup` sur l’hôte de l’application
pour 30 minutes. Le dernier clic de démo sur ce navigateur l’emporte. L’identification
du loueur l’efface. La page d’inscription et l’événement serveur `account_created`
reprennent `demo_run_id`, `demo_version`, `demo_vertical` et `demo_signup_placement`.
Ce rapprochement peut manquer en cas de blocage des cookies, de changement d’appareil
ou d’inscription tardive. Il laisse intacte l’attribution d’origine du site.

Pour suivre les comptes ainsi créés, utiliser ensuite la personne PostHog du loueur
et, dès sa création, le même `store_id` pour la boutique. Suivre `onboarding_step_viewed`,
`onboarding_store_info_saved` puis `onboarding_completed` (mise en ligne).
Appliquer le filtre de démo à `account_created` uniquement sur cette partie du parcours.
Pour un abonnement, distinguer `subscription_started` hors essai et `subscription_changed`
avec `change_type = trial_converted`. Pour le paiement à l’usage, suivre
`payg_fee_charged`. Voir le [cycle de vie du compte](analytics/lifecycle.md).

Le client dédié (`apps/web/lib/demo/browser-analytics.ts`) émet uniquement les
événements de démo. Il ne déclenche ni capture automatique, ni enregistrement de session,
ni événement de vente. Il reste inactif en développement, sans clé, sous Do Not Track
ou Global Privacy Control. Le refus de suivi PostHog empêche aussi l’envoi et le dépôt
du cookie d’inscription.

## Parcours historique avec une boutique temporaire

Les liens directs ci-dessous restent disponibles pour comparer les deux versions.
Leur pool est toujours alimenté par le cron, indépendamment du trafic de la nouvelle démo.

Trois métiers pour commencer : **ski** (`/demo/ski`), **vélo** (`/demo/velo`, le
catalogue « Ar Mor Location » du seed de démo) et **événementiel**
(`/demo/evenementiel`).

### Ouverture de la boutique temporaire

1. `/demo/<métier>` affiche le nom et le métier de la boutique, puis un indicateur
   de chargement. Si le visiteur est connecté à son propre compte, il choisit
   d'ouvrir la démo après avoir été prévenu de la déconnexion.
   Sinon, un script dans le HTML appelle aussitôt `POST /api/demo/start`, sans attendre
   les scripts de la page, et part vers la **boutique en ligne** dès la réponse. Un
   robot qui suit le lien n'ouvre rien : `robots.txt` de l'app lui interdit `/demo`, et
   rien ne s'ouvre sans script.
2. Le serveur prend une boutique du **pool** du métier (une mise à jour d'une ligne),
   ou, si le pool est vide, en écrit une pour ce visiteur (`lib/demo/seed-demo-store.ts`,
   quelques dixièmes de seconde). Il connecte le visiteur au compte propriétaire jetable
   de la boutique (`visiteur-…@demo.example`) : le tableau de bord est prêt, un lien plus
   loin.
3. Sur la boutique, le bandeau indique que le paiement est simulé. La carte
   « Essayer une réservation » propose deux scénarios du métier (ci-dessous),
   chacun avec la photo de son produit.
   En choisir un met ses dates dans le panier et ouvre son produit ; la carte liste alors
   les deux ou trois gestes qui restent.
4. Le visiteur réserve sous une identité inventée, déjà remplie, et le paiement est
   simulé (la page de paiement simulé des réservations test). Sa page de réservation
   porte « Voir côté loueur », qui ouvre cette réservation dans le tableau de bord. Le
   « Côté loueur » du bandeau et de la carte mène aussi à la dernière réservation
   du visiteur (`/demo/rental-side`), pas à la liste : une boutique de démo en contient
   des dizaines.
5. Le tableau de bord garde, au-dessus de tout, sa barre d'une ligne et le guide « À
   essayer » (état des lieux d'un départ, caution d'une location en cours).
   « Créer ma boutique gratuitement » (`/demo/signup`) compte le clic, déconnecte le compte
   de démo et mène à l'inscription. Sur les deux écrans, « Quitter la démo »
   (`POST /demo/exit`) déconnecte le visiteur de la démo et ouvre la connexion.
   Un compte personnel reste connecté. La boutique de démo est supprimée avec son
   compte 24 heures après sa création.

## Les scénarios

Deux par métier, au plus : d'abord le cas que seul ce métier a, puis un cas simple.
Le cas du métier passe devant : c'est lui qui montre ce que d'autres outils
ne font pas (au ski, ce que le client renseigne pour chaque skieur).
Les données sont dans `lib/demo/verticals/<métier>.ts` (`scenarios`), le guide dans
`components/storefront/shell/demo-storefront-guide.tsx`.

| Métier       | Cas du métier                                                                                                                   | Cas simple                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Ski          | deux Packs Sensation : pour chaque skieur, prénom, taille, poids, pointure et niveau, demandés au paiement                      | un Pack Découverte adulte, six jours        |
| Vélo         | un VAE trekking : la taille de cadre choisie d'après le guide des tailles de la fiche, un casque proposé, la taille du cycliste | un vélo de ville, une journée               |
| Événementiel | un mariage : tente de réception, tables rondes et chaises dans un panier, livré à l'adresse du lieu                             | un barnum 3 × 3, le week-end, retrait dépôt |

Tout est du produit réel, rien n'est simulé hors paiement :

- **Mesures par skieur, taille du cycliste** : les champs personnalisés « par article »
  (`customer_field_definitions`, portée `item`), exactement ceux des modèles « Ski et
  montagne » et « Vélos » de Louez, demandés à l'étape « Détails » du paiement pour les
  produits ciblés. Ils arrivent sur la réservation côté loueur et sur le contrat.
- **Taille de cadre** : l'axe de variante « Taille » du produit, choisi sur la fiche.
- **Casque** : l'accessoire proposé après « Ajouter au panier ».
- **Livraison** : la livraison à l'adresse de Louez, avec ses frais au kilomètre. Sur
  une boutique de démo, les adresses proposées sont une courte liste inventée près de la
  boutique et la distance se mesure à vol d'oiseau (`lib/demo/demo-addresses.ts`,
  `lib/reservations/resolve-delivery.ts`) : aucun appel Google Places ni Routes.

**Le plus parlant : le cas du métier au ski.** Un loueur de ski reconnaît tout de suite
sa vraie difficulté du samedi matin : la file au comptoir, où l'on mesure, pèse et règle
chaque skieur. Voir son client donner taille, poids, pointure et niveau pour chacun au
moment de réserver, puis retrouver ces mesures sur la réservation et le contrat, c'est
le « ça correspond vraiment à mon flow » en moins d'une minute. Le cas simple, lui,
montre que la boutique se réserve seule ; il est utile, mais n'importe quel outil le
fait.

## Décisions

### Une boutique par visiteur, supprimée au bout de 24 heures

Trois modèles étaient possibles :

| Modèle                                          | Pour                                     | Contre                                                                                                                             |
| ----------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Une boutique partagée en lecture seule          | Rien à créer, rien à nettoyer            | On ne peut rien essayer : ni réserver, ni faire un état des lieux, ni rendre une caution. Toutes les écritures à bloquer une à une |
| Une boutique partagée remise à zéro chaque nuit | Simple                                   | Les visiteurs se voient et se gênent dans la journée ; un visiteur peut tout casser pour les autres jusqu'à la nuit                |
| **Une boutique par visiteur, éphémère**         | Tout s'essaie, personne ne gêne personne | Une boutique à créer à chaque visite, à nettoyer ensuite, à limiter contre l'abus                                                  |

Retenu : **une boutique par visiteur**. Le visiteur peut tout faire, et ce qu'il fait
ne touche que lui. Le coût est maîtrisé : 40 démos par adresse IP et par heure (assez
pour une équipe derrière un même accès internet), 2 000 boutiques de démo actives au
plus (`lib/demo/constants.ts`), et la purge toutes les dix minutes des boutiques
expirées par la suppression de compte existante (`lib/demo/cleanup.ts`), qui connaît
toutes les tables d'une boutique. Revenir sur `/demo/ski` pendant 24 heures ramène à la
même boutique.

### Un pool de boutiques prêtes, par métier

Chaque métier garde 6 boutiques prêtes (`lib/demo/demo-pool.ts`) : une boutique de démo
complète, avec son compte propriétaire et son identifiant de connexion, que personne ne
voit (`stores.demo_claimed_at` vide). Le clic d'un visiteur en réclame une
(`claimPooledDemoStore`, `FOR UPDATE SKIP LOCKED` : deux visiteurs n'ont jamais la même)
et lui donne 24 heures. Une boutique du pool vit 45 minutes et n'est plus réclamée après
30 : son « aujourd'hui » (départs et retour du jour) reste à venir. Le pool se remplit
quelques secondes après chaque réclamation, sur l'intention d'ouvrir une démo
(`/api/demo/warm`) et chaque minute par le cron ; les boutiques du pool expirées sont
supprimées par la même purge.

Pool vide (une rafale de clics) : la boutique est écrite pour le visiteur, trois à la
fois par processus, les autres attendent leur tour (20 secondes au plus, puis « réessayez
dans quelques secondes », que l'écran fait seul). Jamais d'erreur 500 : une rafale ralentit,
elle ne casse pas.

### Le seed est un générateur, pas un clone

Chaque métier est une donnée (`lib/demo/verticals/*.ts`) : identité de la boutique,
catégories, produits avec paliers, saisons, cautions et unités suivies, paniers types,
saisonnalité mensuelle. Un seul générateur en tire une boutique datée par rapport à
aujourd'hui : un historique sur la dernière saison, des réservations à venir, et un
« aujourd'hui » avec des locations en cours, des départs et un retour encore à venir
dans la journée, et une demande à traiter. Ajouter un métier, c'est ajouter un fichier
de données.

Les paiements de démo sont tous enregistrés « à la main » (carte au comptoir, espèces,
virement, chèque de caution) : aucune ligne ne porte d'identifiant Stripe, donc aucun
bouton du tableau de bord ne peut appeler Stripe.

Les photos des catalogues ski et événementiel sont générées avec Gemini 3 Pro Image,
sans marque ni texte. Elles sont servies depuis `apps/web/public/demo/` : 1024 × 1024
pour un produit, 1536 × 640 pour une bannière, en WebP. Le vélo reprend les photos déjà
hébergées du seed « Ar Mor Location ». Pour qu'un nouveau métier garde le même style,
chaque photo de produit part de la même consigne, où seul le sujet change :

> Professional e-commerce product photograph for a rental shop catalog. _Sujet, décrit
> comme la fiche produit (ce qui est inclus, couleurs, pas d'accessoire vendu à part)._
> Plain light warm-grey seamless background filling the whole frame edge to edge, no
> studio lights, softboxes or equipment visible, soft natural shadow, even softbox
> lighting, sharp focus, photorealistic, realistic proportions, physically correct.
> Generic unbranded equipment: absolutely no logos, no brand names, no text, no letters,
> no numbers anywhere.

Une tente ou un barnum se photographie dehors, sur une pelouse. Une bannière est un
panorama 21:9, sans visage reconnaissable ni texte.

### Le visiteur ne laisse aucune coordonnée réelle

Le checkout d'une boutique de démo s'ouvre rempli avec une identité inventée, et le
serveur réserve avec son e-mail et son téléphone quoi que le formulaire envoie
(`lib/demo/demo-checkout.ts`). Tous les e-mails d'une boutique de démo sont dans le
domaine réservé `.example` (RFC 2606) et tous les téléphones dans les plages de
fiction de l'ARCEP.

## Garde-fous

Une boutique de démo est marquée par `stores.demo_vertical` (migration 0117). Tout ce
qui la traite à part passe par les helpers de `packages/db/src/demo-stores.ts`
(`excludeDemoStores`, `isDemoStore`, `notDemoStoreId`) : `rg "DemoStore|demoVertical"`
trouve tout.

| Rien ne sort          | Où                                                                                                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E-mails               | les dispatchers de notifications ; l'outbox (`lib/demo/outbox-policy.ts`) ; le client e-mail de l'app, qui n'envoie rien dans une requête de démo ; `@louez/email`, qui n'envoie jamais à `.example` ni `.invalid`                            |
| SMS                   | `deliverSms`                                                                                                                                                                                                                                  |
| Push, Discord         | les dispatchers ; les notifications fondateurs (`lib/discord/platform-notifications.ts`)                                                                                                                                                      |
| Stripe                | aucune ligne Stripe dans le seed ; paiement simulé ; onboarding, tableau Stripe, remboursement en ligne, abonnement, carte, recharges SMS et crédits IA refusés                                                                               |
| IA payante, téléphone | assistant du tableau de bord masqué et route refusée ; conseiller de la boutique, retouche et détourage d'image refusés ; numéro de téléphone et réglages voix refusés ; autocomplétion d'adresse (Google Places) coupée côté tableau de bord |
| Adresses, itinéraires | sur la boutique, adresses inventées et distance à vol d'oiseau, au paiement comme sur le serveur (`lib/demo/demo-addresses.ts`, `resolve-delivery`)                                                                                           |
| Intégrations          | Tulip, Google Agenda, avis Google refusés                                                                                                                                                                                                     |

| Exclu de             | Où                                                                                                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moteurs de recherche | `noindex` sur chaque page, `robots.txt` qui refuse tout, sitemap vide                                                                                                                           |
| llms.txt             | 404                                                                                                                                                                                             |
| Marketplace reeent   | flux catalogue, publication par défaut, publication par le propriétaire, réservation marketplace                                                                                                |
| KPIs et PostHog      | événements métier serveur ignorés ; aucun PostHog, OpenReplay, FromHello, Gleap ni Klibon côté navigateur ; boutiques absentes du sélecteur des admins plateforme                               |
| Facturation          | aucune date de facturation ni effet de frais ; la file de synchronisation écarte la boutique ; la porte des réservations reste ouverte ; le balayage, le heartbeat et les manifestes l'ignorent |

| Actions refusées                                                                             | Où                                               |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Inviter, retirer un membre, lien d'invitation                                                | `packages/api/src/platform/demo-store-policy.ts` |
| Créer une autre boutique, changer l'adresse de la boutique                                   | idem                                             |
| Clés API, connexions d'agent ; tout appel par clé ou jeton                                   | idem (seule la session du visiteur est acceptée) |
| Actions serveur héritées (Stripe, abonnement, recharges, voix, webhook Discord, avis Google) | `lib/demo/refuse-on-demo-store.ts`               |

## Analytics des boutiques temporaires

Trois événements PostHog, envoyés par le serveur, avec `vertical` (`ski`, `velo`,
`evenementiel`) et `demo_visitor_id` (l'id de la boutique de démo) :

| Événement             | Quand                                                                       | Propriétés                           |
| --------------------- | --------------------------------------------------------------------------- | ------------------------------------ |
| `demo_started`        | la boutique est créée                                                       |                                      |
| `demo_step`           | un pas du guide, la boutique ouverte, une réservation faite sur la boutique | `step`, `guide_step`                 |
| `demo_signup_clicked` | « Créer ma boutique gratuitement »                                          | `from` : `dashboard` ou `storefront` |

Chacun porte aussi l'attribution du site : la première visite (`first_touch_*`,
`acquisition_channel`) et la page et le bouton cliqués pour venir (`site_ref_page`,
`site_ref_cta`, `home_hero_demo` ou `sector_hero_demo` pour la démo ; voir
[analytics/lifecycle.md](analytics/lifecycle.md)).

L'événement est compté sur l'id PostHog du visiteur quand le site louez.io l'a laissé
dans son cookie, sinon sur `demo:<id de la boutique>`. Aucun profil de personne n'est
écrit (`$process_person_profile: false`).

## Exploitation

- **Désactivé en auto-hébergement** (`LOUEZ_MODE=standalone`) : `/demo` répond 404, et
  une boutique de démo ne peut jamais devenir la boutique unique d'une instance.
- **`STOREFRONT_URL_TEMPLATE`** : pour une preview dont les boutiques sont servies
  derrière un autre schéma d'hôte (un tunnel), où ouvrir une boutique dans les URL que
  le serveur construit, `{slug}` pour son slug. Vide en production.
- **Purge** : la tâche cron `demo-stores-purge`, toutes les dix minutes.
- **Pool** : la tâche cron `demo-pools-fill`, chaque minute, après la réponse du cron.

### Relancer une preview

Une preview tourne sur un build de production, pas sur `next dev` : derrière un tunnel,
les chunks de dev ne sont pas hachés et un cache les garde plusieurs heures. Il faut donc
rebuilder après chaque changement. `PREVIEW_ENV` désigne le fichier de variables de la
preview. Il pointe `DATABASE_URL` vers une base MySQL jetable (jamais la pré-prod) et
fixe `STOREFRONT_URL_TEMPLATE`. Il ne se commite pas.

Le serveur tourne sous launchd, comme la base jetable. Un serveur lancé depuis un
terminal ou un agent, même détaché (`nohup`, `setsid`, `--detach`), s'arrête avec la
session qui l'a lancé. Un agent launchd (`~/Library/LaunchAgents/<label>.plist`) le garde
en vie, et `KeepAlive` le relance s'il tombe. Son programme :

```sh
localify dev web --project rental-core-preview --env feat-demo-par-metier --replace -- \
  /bin/sh -c 'set -a; . "$HOME/<chemin>/preview.env"; set +a; exec ./node_modules/.bin/next start --hostname 127.0.0.1 --port "${PORT:-56282}"'
```

Son `WorkingDirectory` est `apps/web` du worktree. Son `PATH` doit contenir `node` et
`localify`.

```sh
export PREVIEW_ENV=/chemin/vers/preview.env
cd apps/web

# Rebuild (environ 5 minutes), puis relance
launchctl bootout gui/$(id -u)/<label>
(set -a && . "$PREVIEW_ENV" && set +a && NODE_ENV=production pnpm run build)
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/<label>.plist

# Relance sans rebuild
launchctl kickstart -k gui/$(id -u)/<label>
```

- `localify dev … --env feat-demo-par-metier` garde le domaine local de la preview. L'URL
  publique (Localify Cloud) et son mot de passe ne changent donc pas.
- L'avertissement « next start does not work with output: standalone » est sans effet.
- Pour vérifier la base utilisée :
  `lsof -nP -a -p <PID de next-server> -iTCP -sTCP:ESTABLISHED`. Il ne doit montrer que
  l'hôte et le port de la base jetable.
- Pour arrêter la preview : `launchctl bootout gui/$(id -u)/<label>`. Sinon,
  `KeepAlive` la relance.

## Limites connues

- **Packs** : Louez n'a pas de lot composé d'articles de stock. Les packs ski sont des
  produits à part entière, avec leur propre stock ; la longueur des skis et la pointure
  se choisissent au comptoir. Réserver un pack ne réserve donc pas une paire de skis
  suivie à l'unité.
- **Stock par site** : une boutique de démo n'a qu'un point de retrait ; le stock par
  site n'est pas montré.
- **Forfait saison** : un produit à prix fixe (`pricing_kind = fixed`), un seul prix
  quelles que soient les dates. Pas de date de fin de saison imposée.
- **Caution** : enregistrée à la main (chèque, carte au comptoir). L'empreinte
  bancaire Stripe ne se montre pas, faute de Stripe.
- **Langues** : le lancement, les bandeaux et les guides suivent la langue du
  visiteur dans les 13 langues de Louez. Les données des boutiques d'exemple,
  dont le catalogue et les champs personnalisés, restent en français.
- **Liens côté navigateur en preview** : avec `STOREFRONT_URL_TEMPLATE`, les liens
  construits par le serveur suivent le gabarit, pas ceux que le navigateur construit
  (le lien de la boutique dans la barre latérale).
- **Réglage des fixations (DIN)** : Louez ne le calcule pas. Le loueur lit taille, poids
  et niveau sur la réservation et le contrat, et note le réglage à l'état des lieux de
  départ (le champ « Réglage des fixations (DIN) »).
- **Quantité du scénario** : le guide met les dates dans le panier, pas la quantité ; le
  visiteur passe à deux packs lui-même.
- **Deux cyclistes de tailles différentes** : une ligne de panier par taille de cadre.
- **Unité attribuée** : la boutique réserve un pack ou une taille, pas une paire précise ;
  le loueur attribue les unités dans le tableau de bord.
- **Connexion à l'espace client de la boutique** : le code de connexion part par
  e-mail, donc n'arrive pas. Après une réservation, le visiteur arrive déjà connecté à
  sa réservation ; ensuite, « Mes locations » lui demande un code qu'il ne recevra pas.
- **Un mail « envoyé »** : dans une boutique de démo, « Envoyer un e-mail » et les
  liens de paiement répondent comme si l'envoi avait eu lieu ; rien ne part.

## Prochaines étapes

1. D'autres métiers : un fichier de données par métier (kayak et paddle, matériel de
   chantier, photo et vidéo, mobilité).
2. Mesurer le tunnel `demo_started` → `demo_step` → `demo_signup_clicked` →
   `account_created` par métier, puis décider des pas du guide.
3. Les packs comme lot d'articles suivis, quand le catalogue saura les composer.

## Related

- [docs/domain/reservation-invariants.md](domain/reservation-invariants.md) — les
  réservations test, dont la démo reprend le paiement simulé
- [docs/landing-demos.md](landing-demos.md) — les scènes animées de la page d'accueil,
  une autre démo, sans base de données
- [docs/analytics](analytics) — les autres événements produit
