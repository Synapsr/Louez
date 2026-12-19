# Démo par métier

## Démo dans le navigateur

Le bouton « Essayer la démo » de l’accueil ouvre `/demo?locale=fr` pour un visiteur
francophone. Il choisit le vélo, le ski, l’événementiel ou « Choisir au hasard ».
Une page métier passe directement son choix, par exemple `/demo?locale=fr&trade=velo`.
Un métier inconnu ramène au choix. Si la langue du lien est absente ou inconnue, la démo
reprend la préférence du visiteur, puis la langue du navigateur, puis le français.

Le catalogue, la fiche produit et les vues du tableau de bord utilisent les composants
des démos de la landing. La boutique vélo propose douze produits traduits. Le ski et
l’événementiel reprennent les articles à la journée des catalogues français.
Les prix, quantités, dates et cautions du panier suivent la réservation de Camille Martin
jusqu’au planning. Le visiteur retrouve les étapes de la commande en boutique, avec des
coordonnées fictives en lecture seule. Il peut simuler le paiement, le départ et le retour.
La fiche affiche le raccourci de modification désactivé.
Le dernier essai remplace le précédent dans la fiche 1042. Un rechargement efface cet essai.

La démo ne prépare aucune boutique, n’ouvre aucune session de connexion et ne crée
aucun compte ni aucune réservation en base. L’inscription et la sortie transmettent la langue
affichée. En allemand, elles ouvrent respectivement `/signup?locale=de` et `/login?locale=de`.

### Mesurer la démo dans PostHog

Filtrer les événements de la nouvelle démo sur `demo_version = browser`. Les boutiques
temporaires utilisent certains des mêmes noms sans cette propriété. Dans l’application,
`surface = demo` distingue les simulations des actions d’un loueur. Les scènes intégrées
dans les pages marketing restent hors de ce parcours.

| Événement                                     | Ce qu’il mesure                                                                                                             |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `demo_clicked`                                | Le clic sur le site, avec `placement`, `ref_page` et le métier si la page le connaît.                                       |
| `demo_picker_viewed` et `demo_trade_selected` | Le choix d’un métier depuis l’accueil ou après un changement, manuel ou aléatoire. Une page métier saute cette étape.       |
| `demo_started`                                | L’ouverture du catalogue. `vertical` vaut `velo`, `ski` ou `evenementiel`. `selection` vaut `manual`, `random` ou `direct`. |
| `demo_step`                                   | L’action indiquée par `step`, détaillée ci-dessous.                                                                         |
| `demo_signup_clicked`                         | Le clic vers l’inscription, avec `screen`, `from` et `placement` (`banner`, `completed`, `create` ou `contract`).           |
| `demo_exited`                                 | Le clic explicite sur « Quitter la démo ». Fermer l’onglet ne déclenche rien.                                               |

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

## Anciens liens et sessions en cours

Les liens /demo/ski, /demo/velo et /demo/evenementiel redirigent vers /demo
avec le métier du chemin et les paramètres de langue et de campagne. La démo
ne crée ni compte ni boutique et ne remplace aucune session.

Le remplissage des boutiques temporaires est arrêté. Les anciennes sessions
gardent leur sortie et les protections contre les envois et paiements réels.
Toutes les dix minutes, le cron traite les boutiques expirées et les comptes
orphelins par lots de 25. Après la dernière expiration (24 h au maximum après
la dernière ouverture), vérifier que le stock et les échecs de purge sont à zéro
avant de retirer les protections et la purge.
