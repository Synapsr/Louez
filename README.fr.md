<div align="right">

[English](README.md) · **Français**

</div>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.png">
  <img src=".github/assets/logo.png" alt="" width="72" height="72">
</picture>

# Louez

**Le logiciel de location qui s'adapte à votre métier.**

À l'heure, à la journée ou au week-end, vous fixez vos tarifs.<br>
Louez réunit vos réservations en ligne et au comptoir dans un seul planning.

Open source : utilisez-le sur [Louez Cloud](https://louez.io/fr) ou installez-le sur votre serveur.

[![Dernière version](https://img.shields.io/github/v/release/Synapsr/Louez?label=version&color=100E0B)](CHANGELOG.md)
[![Téléchargements Docker](https://img.shields.io/docker/pulls/synapsr/louez?color=100E0B&logo=docker&logoColor=white)](https://hub.docker.com/r/synapsr/louez)
[![Licence : AGPL-3.0](https://img.shields.io/badge/licence-AGPL--3.0-100E0B)](LICENSE)

[Explorer la démo](https://app.louez.io/demo?locale=fr) · [Louez Cloud](https://louez.io/fr) · [Auto-hébergement](#auto-hébergez-en-une-commande) · [Changelog](CHANGELOG.md)

</div>

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/home.dark.webp">
  <img src=".github/assets/screens/home.light.webp" alt="L'accueil du tableau de bord de Louez : demandes en attente, retraits et retours du jour, encaissements, réservations et nouveaux clients du mois" width="100%">
</picture>

<p align="center"><sub>Votre journée d'un coup d'œil : les demandes à traiter, les retraits et retours du jour, les chiffres du mois</sub></p>

## Ce qu'est Louez

Louez est un logiciel de location de matériel pour les loueurs indépendants : vélos, ski et outdoor, événementiel, audiovisuel, outillage, nautisme, puériculture. Il réunit la boutique en ligne, les réservations, le stock, les paiements, les cautions et les contrats.

Louez a été lancé en 2024 par une équipe installée à Brest qui gère sa propre activité de location. Le code est open source, et Louez Cloud héberge ses données en France et dans l'Union européenne.

https://github.com/user-attachments/assets/8b1fb027-9589-4321-a704-fbc754735397

<p align="center"><sub>Louez en 28 secondes (avec son)</sub></p>

<details>
<summary>Voir la démo produit de 55 secondes (de la boutique en ligne au planning, en anglais, sans son)</summary>

https://github.com/user-attachments/assets/63f9c135-230a-4fe5-9b5c-caf980742ca2

<p align="center"><sub>Une réservation, de la boutique en ligne au planning, en 55 secondes (en anglais, sans son)</sub></p>

</details>

<table>
  <tr>
    <td width="50%" align="center"><a href=".github/assets/screens/storefront.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/storefront.dark.webp"><img src=".github/assets/screens/storefront.light.webp" alt="La boutique en ligne d'un loueur : les dates à choisir, puis le catalogue"></picture></a><br><sub>Votre boutique en ligne</sub></td>
    <td width="50%" align="center"><a href=".github/assets/screens/planning.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/planning.dark.webp"><img src=".github/assets/screens/planning.light.webp" alt="Le planning : les réservations de chaque unité sur la semaine"></picture></a><br><sub>Planning par unité</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><a href=".github/assets/screens/reservations.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/reservations.dark.webp"><img src=".github/assets/screens/reservations.light.webp" alt="La liste des réservations avec leurs statuts, paiements et contrats signés"></picture></a><br><sub>Réservations</sub></td>
    <td width="50%" align="center"><a href=".github/assets/screens/reservation.light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/screens/reservation.dark.webp"><img src=".github/assets/screens/reservation.light.webp" alt="Un dossier de réservation avec ses articles, le paiement, la caution, la facture et le contrat"></picture></a><br><sub>Un dossier de réservation</sub></td>
  </tr>
</table>

<p align="center"><a href="https://app.louez.io/demo?locale=fr">Explorez la démo</a> dans votre navigateur, sans compte</p>

## Pourquoi Louez

- **Un dossier par location.** Paiement, caution et contrat restent sur la même réservation, de la commande au retour.
- **Le stock en direct.** Chaque unité est suivie : le même vélo ou la même paire de skis ne peut pas être réservé deux fois.
- **Vos tarifs, à votre façon.** Tarifs dégressifs, saisons, codes promo et une caution par produit.
- **Un code ouvert.** Vous pouvez vérifier ce que le logiciel fait de vos clients, de vos réservations et de vos contrats, exporter vos données ou passer sur votre propre serveur. Votre outil ne peut pas disparaître du jour au lendemain.
- **13 langues.** Français, anglais, allemand, espagnol, italien, néerlandais, polonais, portugais, chinois, japonais, russe, indonésien et coréen.

## Cloud ou auto-hébergé

Le même logiciel dans les trois cas, avec toutes les fonctionnalités. Ce qui change, c'est qui gère l'infrastructure.

|                           | Louez Cloud                                   | Auto-hébergé                                      | Accompagné                                           |
| ------------------------- | --------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| Qui le gère               | Notre équipe                                  | Vous                                              | Notre équipe, sur vos serveurs                       |
| Hébergement               | France et Union européenne                    | Votre serveur                                     | Votre infrastructure                                 |
| Installation              | En ligne en 2 minutes, rien à installer       | `docker compose up -d`                            | Installé et configuré par notre équipe               |
| Mises à jour, sauvegardes | Automatiques                                  | Par vous                                          | Par notre équipe                                     |
| Emails                    | Inclus                                        | Votre serveur SMTP                                | Configurés pour vous                                 |
| Coût                      | [Voir les tarifs](https://louez.io/fr/tarifs) | 0 €, plus un serveur (5 à 10 € par mois)          | Sur devis                                            |
|                           | **[Ouvrir ma boutique](https://louez.io/fr)** | **[L'installer](#auto-hébergez-en-une-commande)** | **[Parler à l'équipe](https://louez.io/fr/contact)** |

La formule accompagnée s'adresse aux collectivités, aux réseaux et aux exigences de souveraineté. Sur votre propre serveur, les SMS, l'IA et la téléphonie passent aussi par des fournisseurs que vous branchez vous-même.

<a name="-auto-hébergez-en-une-commande"></a>

## Auto-hébergez en une commande

```bash
git clone https://github.com/Synapsr/Louez.git
cd Louez
docker compose up -d
```

Ouvrez [http://localhost:3000](http://localhost:3000), créez votre compte et configurez votre boutique. La boutique en ligne est servie à la racine du site et le tableau de bord sous `/dashboard`.

Le [docker-compose.yml](docker-compose.yml) fourni fait tourner tout ce dont Louez a besoin :

- **MySQL 8.4.** Le schéma s'installe tout seul au premier démarrage, et les migrations passent à chaque démarrage.
- **Stockage des images.** Un bucket MinIO privé, servi par l'application sous `/files` : pas de port en plus, pas de CDN.
- **Détourage.** Un service privé construit sur `rembg` (licence MIT) détoure les photos produit sans clé d'API.
- **Aucun secret à générer.** Un secret d'authentification est créé au premier démarrage et conservé dans le volume `louez_data`.
- **Aucun serveur email requis.** Connectez-vous par mot de passe, et ajoutez un fournisseur SMTP plus tard pour envoyer des emails.
- **Mode boutique unique.** L'instance héberge votre boutique.

Prévoyez au moins 2 Go de RAM pour l'ensemble, 4 Go pour être à l'aise en production. Le service de détourage occupe environ 450 Mo une fois chargé.

### Mettre à jour

```bash
docker compose pull
docker compose up -d
```

Les migrations s'appliquent au démarrage de l'application. Les images sont publiées par version (`3.0.0`, `3.0`, `3`) et en `latest`. Pour rester sur une version majeure, définissez `LOUEZ_IMAGE_TAG=3` dans un fichier `.env` à côté du compose. Chaque version indique dans le [changelog](CHANGELOG.md) ce que les auto-hébergeurs doivent savoir.

### Votre propre domaine

Placez un reverse proxy avec TLS (Caddy, Nginx, Traefik) devant le port 3000 et définissez deux variables dans le fichier `.env` :

```bash
NEXT_PUBLIC_APP_URL="https://locations.exemple.fr"
AUTH_URL="https://locations.exemple.fr"
```

### Panneaux d'hébergement et déploiement en un clic

Le Compose fourni s'importe dans **EasyPanel, Dokploy, Coolify, CapRover ou Portainer** et déploie ensemble l'application, MySQL, MinIO et le service de détourage. L'image publiée `synapsr/louez` tourne aussi seule en mode boutique unique avec une base MySQL ; le détourage demande alors le service compagnon `synapsr/louez-background-removal`.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Synapsr/Louez)
[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy?template=https://github.com/Synapsr/Louez)

Le blueprint Render déploie l'application, MySQL et un stockage MinIO privé. Sur Heroku, l'envoi d'images reste désactivé tant que vous n'avez pas configuré votre propre bucket S3. Aucun des deux n'inclut le service de détourage.

### Plusieurs boutiques sur une instance

Louez peut aussi faire tourner plusieurs boutiques, comme [louez.io](https://louez.io/fr) : un sous-domaine pour le tableau de bord et un par boutique. Définissez `LOUEZ_MODE=platform` et les variables de domaine documentées dans [.env.example](.env.example). Les images démarrent en mode boutique unique : une instance multi-boutiques existante a besoin de `LOUEZ_MODE=platform` pour garder ses sous-domaines.

<details>
<summary><strong>Variables d'environnement</strong></summary>

<br>

Le Compose fourni définit toutes les variables requises. Pour un déploiement personnalisé :

| Variable                                | Requise | Description                                                                             |
| --------------------------------------- | :-----: | --------------------------------------------------------------------------------------- |
| `DATABASE_URL`                          |   Oui   | Chaîne de connexion MySQL                                                               |
| `NEXT_PUBLIC_APP_URL`                   |   Oui   | URL publique de votre application                                                       |
| `NEXT_PUBLIC_APP_DOMAIN`                |   Oui   | Domaine public de votre application                                                     |
| `AUTH_URL`                              |   Oui   | URL de connexion (généralement l'URL de l'application)                                  |
| `AUTH_SECRET`                           |         | Secret aléatoire (généré par le déploiement Compose)                                    |
| `S3_*`                                  |         | Stockage S3-compatible pour les images (MinIO dans le déploiement Compose)              |
| `LOUEZ_MODE`                            |         | `standalone` (défaut) ou `platform` (plusieurs boutiques, routage par sous-domaine)     |
| `LOUEZ_BILLING`                         |         | `off` (défaut) : l'instance ne facture aucune boutique                                  |
| `LOUEZ_SEARCH_INDEXING`                 |         | `on` (défaut) : boutiques indexables. `off` cache une instance de préproduction         |
| `LOUEZ_INSTANCE_NAME`                   |         | Votre nom dans les titres du navigateur et l'app installée (`Louez` par défaut)         |
| `LOUEZ_IMAGE_TAG`                       |         | Tag d'image utilisé par le Compose (`latest` par défaut)                                |
| `BACKGROUND_REMOVAL_API_TOKEN`          |         | Jeton Bearer partagé quand le service de détourage est joignable publiquement           |
| `AI_IMAGE_OPENAI_API_KEY`               |         | Amélioration GPT Image optionnelle ; le détourage local est inclus                      |
| `SMTP_*`                                |         | Emails sortants. Optionnel : sans lui, les fonctions email se désactivent               |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` |         | Connexion Google. Optionnel                                                             |
| `STRIPE_*`                              |         | Paiements en ligne. Optionnel : sans lui, la boutique prend des demandes de réservation |

Ouvrez le tableau de bord sur `NEXT_PUBLIC_APP_URL` (ou `AUTH_URL`) ou sur une origine listée dans `BETTER_AUTH_TRUSTED_ORIGINS` (séparées par des virgules). L'assistant intégré refuse les requêtes venues d'une autre origine, et le serveur journalise l'origine refusée.

Les fournisseurs d'IA, la téléphonie, les SMS, les analytics et la synchronisation des calendriers sont documentés dans [.env.example](.env.example) et [apps/web/.env.example](apps/web/.env.example).

</details>

## Fonctionnalités

**Boutique en ligne.** Votre catalogue avec la disponibilité en direct, un panier avec dates et quantités, et une commande avec paiement en ligne ou demande de réservation. Votre logo et vos couleurs, en clair et en sombre. Un widget de réservation pour le site que vous avez déjà. Un espace client où vos clients suivent, paient et prolongent leurs locations.

**Réservations et stock.** Un accueil qui s'ouvre sur les départs et les retours du jour et regroupe ceux restés en attente des jours précédents. Un calendrier et un planning. Variantes, accessoires et consommables. Livraison, et plusieurs lieux de retrait. États des lieux au départ et au retour avec photos, comparés côte à côte.

**Paiements et documents.** Paiement en ligne et empreinte de caution avec Stripe, ou paiement sur place en espèces, par carte, virement ou chèque. Contrats générés en PDF et signés par le client. Fiches de préparation à imprimer.

**Clients et équipe.** Fiches clients avec leur historique, et collaborateurs invités avec des permissions par rôle. Notifications par email, SMS, Discord et push. Statistiques de chiffre d'affaires et d'occupation.

**Louez IA.** Un conseiller en ligne sur votre boutique recommande le matériel de votre catalogue en direct et vérifie la disponibilité aux dates du client. Un agent téléphonique IA répond à votre ligne en 8 langues, prend des demandes de réservation que vous validez, et peut passer la main à une personne. Un assistant s'ouvre à côté de n'importe quelle page du tableau de bord avec ⌘J. En auto-hébergement, vous branchez vos propres fournisseurs d'IA et de téléphonie.

**Pour les développeurs.** Une [API REST](https://app.louez.io/api/v1/docs) (`/api/v1`), un serveur MCP (`/api/mcp`) pour Claude, ChatGPT et d'autres agents, et un client en ligne de commande dans [packages/cli](packages/cli/README.md). Synchronisation Google Agenda et ICS, et assurance Tulip.

**Sur tous les écrans.** Une version téléphone avec une barre en bas de l'écran, une application installable, la connexion par clé d'accès (passkey), et un contraste et une navigation au clavier qui suivent les WCAG.

## Développement

Il vous faut Node.js 22 ou plus récent, pnpm 10 et une base MySQL 8.

```bash
git clone https://github.com/Synapsr/Louez.git
cd Louez
pnpm install

cp .env.example .env.local
cp apps/web/.env.example apps/web/.env.local
cp packages/db/.env.example packages/db/.env   # DATABASE_URL pour les outils de schéma

pnpm db:migrate:run   # créer le schéma
pnpm dev:web          # http://localhost:3000
```

<details>
<summary><strong>Structure du projet</strong></summary>

```
louez/
├── apps/
│   ├── web/                 # Application Next.js : tableau de bord, boutiques, API, MCP
│   ├── voice-relay/         # Pont vocal en streaming pour l'agent téléphonique IA
│   └── background-removal/  # Service de détourage (rembg)
├── packages/
│   ├── api/                 # Routeurs et services oRPC
│   ├── auth/                # Configuration better-auth
│   ├── db/                  # Schéma et migrations Drizzle (MySQL)
│   ├── cli/                 # Client en ligne de commande de l'API REST
│   ├── mcp/                 # Serveur MCP
│   ├── voice/               # Transport vocal partagé de l'agent téléphonique
│   ├── email/  pdf/  ui/    # Emails, contrats, composants partagés
│   └── ...                  # config, types, utils, validations
└── docker/                  # Dockerfiles de production et entrypoint
```

</details>

<details>
<summary><strong>Scripts</strong></summary>

```bash
pnpm dev:web        # Lancer l'application web en développement
pnpm build          # Build de production
pnpm check          # Lint, audit des doublons et vérification des types
pnpm format:check   # Vérifier le formatage
pnpm test           # Toutes les suites de tests
pnpm db:migrate:run # Appliquer les migrations en attente
pnpm db:generate    # Générer une migration depuis le schéma
pnpm db:studio      # Ouvrir Drizzle Studio
```

</details>

**Stack :** Next.js 16, TypeScript, Tailwind CSS 4, Base UI, oRPC, Drizzle ORM avec MySQL, better-auth, React Email, React PDF, next-intl, dans un monorepo pnpm et Turborepo.

Pour aller plus loin : [architecture de l'API et des agents](docs/architecture/api-and-agents.md), [agent téléphonique IA](docs/ai-phone-receptionist.md), [ajouter une intégration](docs/integrations/adding-an-integration.md) (en anglais).

## Contribuer

Les signalements de bugs, traductions, corrections de documentation et fonctionnalités sont les bienvenus. Lisez d'abord [CONTRIBUTING.md](CONTRIBUTING.md). En bref :

- Ouvrez une issue avant tout ce qui dépasse la correction d'un bug.
- Signez chaque commit (`git commit -s`), selon le [DCO](DCO).
- Lancez `pnpm check`, `pnpm format:check` et `pnpm test` avant d'ouvrir une pull request.

Pour signaler une vulnérabilité, écrivez à [security@louez.io](mailto:security@louez.io) plutôt que d'ouvrir une issue. Voir [SECURITY.md](SECURITY.md).

## Licence

Louez est sous licence **GNU AGPLv3** ([LICENSE](LICENSE)). Vous pouvez l'utiliser, y compris commercialement, le modifier et l'héberger. Si vous modifiez Louez et le proposez à des tiers via un réseau, vous partagez vos modifications sous la même licence.

« Louez » et le logo Louez sont des marques de Synapsr. La licence couvre le code, pas la marque.

**Ressources tierces.** Le tableau de bord utilise des icônes [Nucleo](https://nucleoapp.com) © Nucleo. Elles ne sont pas couvertes par la licence de ce dépôt et nécessitent une [licence Nucleo](https://nucleoapp.com/license) valide. Les icônes ne sont pas incluses dans le dépôt : elles proviennent des packages npm officiels [`nucleo-glass`](https://www.npmjs.com/package/nucleo-glass) et [`nucleo-ui-outline-18`](https://www.npmjs.com/package/nucleo-ui-outline-18) à l'installation. Ne les extrayez pas et ne les réutilisez pas hors de l'application. Les contributeurs gardent le total sous 100, avec un usage centralisé dans `packages/ui/src/icons/`, et chaque personne qui auto-héberge Louez reste responsable de la conformité de son usage. L'image de détourage inclut [`rembg`](https://github.com/danielgatis/rembg) sous licence MIT et le [modèle `isnet-general-use` de DIS/IS-Net](https://github.com/xuebinqin/DIS) sous licence Apache 2.0. Leurs attributions figurent dans [NOTICE](NOTICE).

<br>

<div align="center">

Fait à Brest par [Synapsr](https://github.com/Synapsr) · [louez.io](https://louez.io/fr) · [Signaler un bug](https://github.com/Synapsr/Louez/issues) · [Proposer une fonctionnalité](https://github.com/Synapsr/Louez/discussions)

</div>
