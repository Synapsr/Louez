# Analytics — Création de réservation

Instrumentation PostHog des deux flows de création de réservation (juillet 2026).
Dashboard PostHog : [Louez Reservations](https://eu.posthog.com/project/118395/dashboard/846337).

Tous les événements portent les propriétés de base `analytics_area: core_product` et
`analytics_version: 1` (voir `apps/web/lib/product-analytics/analytics-events.ts`), plus
`feature` / `surface` propres à chaque flow.

## Flow dashboard — création manuelle (page unique)

Depuis juillet 2026, la création manuelle est une **page unique sans stepper** (sections
client / période / produits / livraison / notes + panneau récapitulatif sticky), alignée sur
le flow de création de produit. La validation se joue au submit : les événements de
validation portent une propriété `step` qui désigne la **section** en échec.

Émis côté client dans `apps/web/app/(dashboard)/dashboard/reservations/new/new-reservation-form.tsx`
(`feature: reservation_creation`, `surface: dashboard`). Le distinct_id est l'utilisateur
identifié (`user.id`), le même que l'événement serveur `dashboard_reservation_created`
(`store.userId`) : le funnel client → serveur se raccorde.

| Événement                                              | Quand                                                             | Propriétés clés                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `dashboard_reservation_creation_started`               | Montage de la page                                                | `source` (header, quick_action, calendrier…)                            |
| `dashboard_reservation_step_validation_failed`         | Section invalide au submit                                        | `step` (customer/period/products/delivery), `failed_fields[]`, `source` |
| `dashboard_reservation_capacity_blocked`               | Le serveur refuse pour capacité insuffisante (dialog overbooking) | `shortfall_count`, `shortfall_product_ids[]`, `source`                  |
| `dashboard_reservation_overbooking_confirmed`          | L'admin force la création malgré l'alerte                         | `shortfall_count`, `source`                                             |
| `dashboard_reservation_creation_failed`                | Erreur serveur à la soumission                                    | `error_code`, `source`                                                  |
| `dashboard_reservation_created` (serveur, préexistant) | Réservation créée                                                 | voir `reservations/actions.ts`                                          |

La page de modification d'une réservation
(`apps/web/app/(dashboard)/dashboard/reservations/[id]/edit/edit-reservation-form.tsx`) émet les
deux mêmes événements de capacité quand le serveur refuse une modification faute de stock, puis
quand l'admin l'enregistre quand même. Ils portent alors `feature: reservation_management`,
`reservation_id` et `source: reservation_edit`.

La confirmation d'une demande ou d'un devis (liste des réservations, réservations d'un produit,
page de la réservation) émet `dashboard_reservation_overbooking_confirmed` quand l'admin confirme
au-delà du stock, et `dashboard_reservation_turnover_buffer_overridden` quand il confirme malgré la
marge de rotation. Les deux portent `feature: reservation_management`, `reservation_id`,
`shortfall_count`, `source: reservation_confirmation` et `entry_point` (`reservations_list` ou
`reservation_detail`).

> `dashboard_reservation_step_viewed` a existé brièvement (wizard à étapes, jamais déployé)
> et a été retiré avec le passage en page unique. L'insight PostHog « Funnel creation
> reservation (dashboard) » doit être redéfini en `creation_started` → `created`.

## Flow storefront — checkout client

Émis côté client dans `apps/web/app/(storefront)/[slug]/checkout/checkout-form.tsx`
(`feature: checkout`, `surface: storefront`). Attention : l'événement serveur
`checkout_reservation_created` est attribué au `customerId` (id BDD), pas au distinct_id
anonyme du navigateur — d'où l'événement client `checkout_completed` qui sert de dernière
étape aux funnels. `checkout_reservation_created` et `checkout_payment_completed` portent aussi
`merchant_distinct_id`, le distinct_id du propriétaire de la boutique, et, comme tout événement
serveur avec un `store_id`, le groupe PostHog `store` (voir [lifecycle.md](lifecycle.md)).

| Événement                                                                     | Quand                                                                                               | Propriétés clés                                                                                               |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `checkout_step_viewed`                                                        | Changement d'étape visible                                                                          | `step` (contact/delivery/confirm), `step_index`, `steps_total`, `direction`, `store_id`                       |
| `checkout_step_validation_failed`                                             | Blocage par la validation client, y compris un délai de prévenance devenu invalide avant l'envoi    | `step`, `failed_fields[]`, `error_code`, `validation_type`, `store_id`                                        |
| `checkout_submit_failed`                                                      | Échec pendant la soumission ; `failure_source` distingue une précondition client d'un refus serveur | `error_code`, `failure_source`, `store_id`                                                                    |
| `checkout_completed`                                                          | Réservation soumise avec succès (avant redirect Stripe éventuel)                                    | `reservation_id`, `reservation_mode`, `item_count`, `subtotal_amount_cents`, `total_amount_cents`, `store_id` |
| `checkout_reservation_created` / `checkout_payment_*` (serveur, préexistants) | Création + paiement                                                                                 | voir `reservations/post-creation-effects.ts` et `reservations/complete-checkout-payment.ts`                   |

## Canal de vente — réservations venues de reeent

reeent envoie ses visiteurs sur la boutique avec `?channel=marketplace`. Le proxy pose alors le
cookie httpOnly `louez_channel=marketplace` (retiré par `?channel=direct`) ; l'action serveur du
checkout le lit et écrit `reservations.sales_channel = "marketplace"`. La réservation reste
`source: "online"` : la commission marketplace (1 €) ne suit que `source`. Une réservation de la
Booking API de reeent porte `source: "marketplace"` et `sales_channel: "marketplace"`.
`sales_channel` est null partout ailleurs, et sur les lignes antérieures à la colonne (migration
0111, sans rattrapage).

`checkout_reservation_created` et `checkout_payment_completed` portent :

| Propriété            | Valeur                                                       |
| -------------------- | ------------------------------------------------------------ |
| `reservation_source` | la colonne `source` (`online`, `marketplace`, `phone`)       |
| `sales_channel`      | `marketplace` ou `null`                                      |
| `marketplace`        | `reeent`, seulement quand `sales_channel` vaut `marketplace` |

Une réservation de la Booking API émet aussi `checkout_reservation_created` (le reste de sa
création reste silencieux), avec `surface: marketplace` et `source: marketplace_booking_api` :
les funnels filtrés sur `surface: storefront` ne la comptent pas. Pour compter les réservations
venues de reeent : `sales_channel = marketplace`.

## Remboursement d'un paiement en ligne depuis l'historique des paiements

Émis côté client depuis le dialogue de remboursement d'un paiement Stripe
(`apps/web/app/(dashboard)/dashboard/reservations/[id]/`, `feature: reservation_management`,
`surface: dashboard`).

| Événement                       | Quand                                                                                                            | Propriétés clés                                                                                                                                                                                                 |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `stripe_refund_requested`       | Réponse à chaque remboursement envoyé (`stripe-refund-form.tsx`)                                                 | `outcome` (`succeeded`, `pending`, `failed`, `refused_balance`, ou le code du refus : `PAYMENT_DISPUTED`, `REFUND_EXCEEDS_REFUNDABLE`…), `refund_scope` (`full` / `partial`), `refund_reason`, `reservation_id` |
| `stripe_refund_balance_blocked` | Fermeture d'un dialogue qui a bloqué un montant au-delà du solde Stripe (`use-stripe-refund-balance-blocked.ts`) | `currency`, `requested_minor`, `available_minor`, `outcome` (`partial_refund`, `account_migration_opened`, `closed`), `reservation_id`                                                                          |

`refused_balance` : le serveur a refusé un remboursement plus grand que ce que couvre le solde
Stripe d'un compte dont la plateforme avancerait le solde négatif (refus
`REFUND_EXCEEDS_AVAILABLE_BALANCE`, comptes Express ou Custom) : appel API ou agent, ou envoi du
dialogue quand le solde a baissé depuis son ouverture (un autre onglet, un autre remboursement).

`stripe_refund_balance_blocked` : le dialogue a bloqué l'envoi parce que le montant dépassait le
solde d'un tel compte. Un seul événement par ouverture du dialogue, émis quand il se ferme, quel que
soit le nombre de montants saisis : `requested_minor` et `available_minor` (unités mineures de
`currency`) sont ceux du premier blocage. `outcome` vaut `partial_refund` si la personne a cliqué
« Rembourser {solde} maintenant », sinon `account_migration_opened` si elle a suivi le lien
« Passer sur mon propre compte Stripe » vers Réglages → Paiements (montré au membre qui a le droit
`manage_settings`, pour un paiement du compte actif ; voir
[stripe-account-migration.md](stripe-account-migration.md)), sinon `closed`. Aucun événement pour
un compte Standard, un montant couvert par le solde, ou un solde que Stripe n'a pas indiqué.

Aucune donnée du client ni de l'équipe : `stripe_refund_balance_blocked` ne porte que les montants du blocage.

## Notes

- Le tracking préexistant n'est pas touché : OpenReplay (wizard dashboard) et `/api/track`
  (storefront) continuent d'émettre en parallèle.
- Les insights du dashboard PostHog sont vides tant que cette instrumentation n'est pas
  déployée ; seuls `dashboard_reservation_created` / `checkout_reservation_created` ont
  déjà des données.
