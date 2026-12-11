# Analytics — Passage sur son propre compte Stripe

Une boutique sur un compte Stripe que la plateforme gère (Express, Custom, ou tout compte dont
la plateforme porte les pertes, `controller.losses.payments: application`) passe sur un compte
Standard à elle, sans interruption : son compte actif encaisse pendant l'inscription, et le
nouveau compte prend le relais en une transaction dès que Stripe active ses paiements
(`packages/api/src/services/stripe-connect.ts`). Ce document décrit l'entonnoir de ce passage.

## Où l'offre apparaît

L'offre n'est montrée que si l'instance a Stripe Connect (`isConnectConfigured()`), que le
compte actif de la boutique est géré par la plateforme (`isPlatformManagedConnectAccount`, lu
chez Stripe) et que le membre a le droit `manage_settings`. Jamais sur la boutique en ligne,
jamais à une boutique déjà sur son compte Standard, ni à une boutique dont Stripe a retiré à la
plateforme l'accès au compte actif (une nouvelle inscription le remplace, Stripe n'est pas
interrogé). Si Stripe ne répond pas, rien ne s'affiche
(`apps/web/lib/stripe/account-migration-core.ts`).

| `surface`          | Où                                                                                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings`         | La carte en haut de Réglages → Paiements, toujours visible tant que le compte est géré par la plateforme (`stripe-account-migration-card.tsx`)                                    |
| `dashboard_banner` | Le bandeau de l'accueil, rendu sous `Suspense` ; fermé, il disparaît 30 jours pour toute la boutique (`stores.stripe_migration_banner_dismissed_at`), la carte des réglages reste |
| `refund_block`     | Le lien vers Réglages → Paiements dans le dialogue d'un remboursement bloqué au-delà du solde Stripe, pour un paiement du compte actif                                            |

## Événements

Propriétés de base : `analytics_area: core_product`, `analytics_version: 1`,
`feature: stripe_account_migration`, `store_id` et le groupe `store`, sur les sept événements :
`completed`, envoyé comme étape de la vie de la boutique ([lifecycle.md](lifecycle.md)), porte
lui aussi `feature: stripe_account_migration` (et `surface: server`), si bien qu'un filtre sur
`feature` compte les bascules réussies. Des codes seulement : aucune donnée de personne, aucun
montant.

| Événement                                   | Côté             | Quand                                                                                                                                                                  | Propriétés propres                      |
| ------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `stripe_account_migration_prompt_viewed`    | navigateur       | L'offre s'affiche : une fois par affichage de la carte ou du bandeau, une fois par ouverture du dialogue de remboursement                                              | `surface`                               |
| `stripe_account_migration_prompt_dismissed` | serveur          | Le bandeau de l'accueil est fermé                                                                                                                                      | `surface` (`dashboard_banner`)          |
| `stripe_account_migration_started`          | serveur          | Le membre part vers l'inscription Stripe d'un nouveau compte                                                                                                           | `surface`                               |
| `stripe_account_migration_resumed`          | serveur          | Le membre reprend une inscription déjà commencée                                                                                                                       | `surface`                               |
| `stripe_account_migration_canceled`         | serveur          | Le membre annule l'inscription affichée (Réglages → Paiements) et elle est abandonnée : pas quand la bascule l'a précédée, ni quand elle n'était plus en cours         |                                         |
| `stripe_account_migration_completed`        | serveur (outbox) | Le nouveau compte devient le compte actif : une seule fois, que le retour de Stripe ou le webhook `account.updated` fasse le changement ([lifecycle.md](lifecycle.md)) | `days_since_started`, `payouts_enabled` |
| `stripe_account_migration_switch_failed`    | serveur          | Le changement de compte échoue de façon inattendue (retour de Stripe ou webhook) : rien n'est écrit, le compte actif encaisse toujours                                 | `surface` (`server`), `reason_code`     |

- `started` / `resumed` sont comptés par l'action serveur, sur le membre qui clique, selon la
  réponse du serveur : `resumed` quand une inscription était déjà en cours.
- `days_since_started` : jours entiers entre le début de l'inscription et le changement.
  `payouts_enabled` : Stripe verse déjà sur le nouveau compte, sinon il doit encore valider le
  compte bancaire.
- `reason_code` : le code de l'erreur (code d'erreur de l'API, code de la base comme
  `ER_LOCK_DEADLOCK`), sinon `unexpected`. Jamais le message.
- Le même changement envoie, une seule fois aussi, l'e-mail du propriétaire
  (`apps/web/lib/stores/stripe-account-migration-effects.ts`).

Dans `stripe_refund_balance_blocked` ([reservations.md](reservations.md)), `outcome` vaut
`account_migration_opened` quand la personne a suivi le lien vers Réglages → Paiements.

Sans `NEXT_PUBLIC_POSTHOG_KEY`, rien ne part.

## Analyses visées

- Entonnoir `stripe_account_migration_prompt_viewed` → `stripe_account_migration_started` →
  `stripe_account_migration_completed`, par `surface`.
- Inscriptions abandonnées : `started` sans `completed`, `canceled`, puis `resumed`.
- Délai d'inscription : distribution de `days_since_started` ; part de `payouts_enabled: false`.
- Surveillance : tout `stripe_account_migration_switch_failed`, par `reason_code`.

## Tests

- `packages/api/src/services/stripe-connect-migration.db.test.ts` : `completed` et l'e-mail
  ajoutés une seule fois, même en course et répétés.
- `apps/web/lib/stripe/account-migration-core.test.ts` : qui voit l'offre, le bandeau fermé 30
  jours, le retour de Stripe.
- `apps/web/lib/product-analytics/stripe-account-migration.test.ts` : les événements serveur.

## Related

- [lifecycle.md](lifecycle.md) — `stripe_account_migration_completed` parmi les étapes d'une boutique.
- [reservations.md](reservations.md) — le dialogue de remboursement et `stripe_refund_balance_blocked`.
- [home.md](home.md) — l'accueil du dashboard.
