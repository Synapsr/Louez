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

## Actions sur une réservation : `reservation_action_*`

Émis par la fiche d'une réservation (`apps/web/lib/product-analytics/reservation-analytics-client.ts`,
`feature: reservation_management`) et, pour certaines actions, par le serveur
(`apps/web/lib/product-analytics/analytics.ts`, `source: server_mutation`). Propriétés communes :
`action`, `reservation_id`, `reservation_status`, `source`.

| Propriété                                      | Événements                                                                        | Valeur                                                                                                                                                                                                                                                                 |
| ---------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `duration_ms`                                  | `succeeded`, `failed` (navigateur)                                                | Temps entre le clic et la réponse. Absent pour les actions qui ne le mesurent pas encore                                                                                                                                                                               |
| `error_code`                                   | `failed`                                                                          | La clé d'erreur du serveur (`errors.stripe.authorizationFailed`, `errors.testReservationRefused`…), `exception:<code ou nom>` pour une erreur sans clé (`exception:FORBIDDEN`, `exception:TypeError`), ou un échec du navigateur (`popup_blocked`, `clipboard_failed`) |
| `display_mode`                                 | `failed` (navigateur)                                                             | `standalone` (app installée) ou `browser` : iOS bloque les onglets différemment                                                                                                                                                                                        |
| `stripe_code`, `decline_code`, `intent_status` | `failed` de `create_deposit_hold`, `succeeded` de `request_deposit_authorization` | Ce que Stripe a dit d'une empreinte refusée (`card_declined`, `insufficient_funds`, `requires_action`…), `null` quand il n'a rien dit. Aucune donnée personnelle                                                                                                       |

Depuis le 2026-12-11 :

- **`error_code` porte la vraie raison.** Avant, chaque action envoyait un code fixe
  (`create_deposit_hold_failed`, `payment_request_failed`, `record_payment_failed`,
  `access_url_failed`…) : les échecs antérieurs ne se ventilent pas. Concerne l'empreinte
  (création, encaissement, libération), la demande de paiement, l'enregistrement, le retour de
  caution, les dommages, la suppression d'un paiement et le lien d'accès client.
- **Le serveur envoie `reservation_action_failed` pour `create_deposit_hold`**, avec `error_code`
  et les codes Stripe : les refus venus de l'API ou d'un agent comptent aussi. Pas pour une
  réservation test, comme `succeeded`.
- **Une nouvelle autorisation demandée au client n'est plus un échec.** Quand une empreinte est
  refusée sur une carte enregistrée sur un compte Stripe que la boutique a quitté, le client reçoit
  un lien pour autoriser la caution à nouveau. C'est maintenant `reservation_action_succeeded` avec
  `action: request_deposit_authorization`, `outcome` (`authorization_link_emailed` ou
  `authorization_link_shown`, le lien montré à la boutique), `hold_error_code` et les codes Stripe.
  Le serveur et le navigateur l'envoient tous deux (`source` les distingue).
- **« Voir en tant que client »** ouvre l'onglet pendant le clic, puis lui donne le lien. Si le
  navigateur bloque quand même l'onglet : `failed` avec `error_code: popup_blocked`, et un toast
  « Ouvrir ». Un clic sur ce bouton envoie `succeeded` avec `recovered_from: popup_blocked`.

### Boutons à icône de la fiche : `data-attr`

Les boutons sans texte de la fiche portent `data-attr="reservation-detail.<quoi>"`, l'attribut que
l'autocapture PostHog lit par défaut : un clic se filtre par ce sélecteur plutôt que par la classe
ou la position. Valeurs : `back`, `header-more-actions`, `header-edit`, `header-send-email`,
`header-download-contract`, `payment-record-rental`, `payment-record-deposit`,
`payment-row-actions`, `payment-history-toggle`, `stripe-payment-row-actions`, `invoice-recheck`,
`request-payment-copy-link`, `timeline-technical-detail-toggle`, `timeline-expand-toggle`,
`unit-note-info`, `partner-remove` (`header-send-email` ne s'affiche
plus que dans les démos ; l'e-mail est dans le menu Actions).

Le comptoir (depuis le 11 déc. 2026) ajoute : la transition `counter-accept`,
`counter-confirm-quote`, `counter-mark-prepared`, `counter-mark-picked-up`,
`counter-confirm-return`, `counter-give-back-deposit`, `counter-release-hold`,
`counter-cash-balance`, `counter-generate-invoice`, `counter-refund` (suffixe `-bar` dans la barre
du téléphone, `-more` sur leur chevron), `counter-hand-over-now`, `counter-cash` (et
`cash-card`, `cash-transfer`, `cash-check`, `cash-other-amount`, `cash-request-link` sous son
chevron), les lignes d'argent `money-rental-total`, `money-paid`, `money-overpaid`, `money-due`,
`money-damages`, `money-refund`, `money-deposit`, `money-invoice`, chaque point ouvert
`point-<id>` (`point-contract`, `point-deposit`, `point-stock`…, `-more` sur son chevron, et
`<action>` pour ses alternatives), `open-points-more`, `counter-last-event`, l'historique `history-amount` et
`history-automatic-toggle`, chaque entrée du menu
Actions `menu-<id>` (`menu-record-payment`, `menu-send-email`, `menu-archive`…), `copy-number`
(l'icône qui copie le numéro, au survol ; la file n'a plus de flèches depuis le 12 déc. 2026, J et K
la parcourent), `view-customer`, `assign-units`, `item-details-edit`,
`preparation-undo` (et `preparation-mark-ready`, seulement quand le comptoir large replie son propre « Marquer prêt » sous « +N »), `toggle-price-breakdown`, les documents `documents-download-contract`,
`invoice-generate`, `invoices-toggle`, `invoice-download`, `inspection-start`,
`inspection-compare`, `inspection-view`, `inspection-resume` (un brouillon à reprendre ; et sous
leur chevron `inspection-view-departure`, `inspection-view-return`,
`inspection-report-departure`, `inspection-report-return`),
`documents-print-preparation-sheet`, `notes-edit`, `notes-save`, `tulip-contract`,
`advisor-conversation`, le panneau des paiements `ledger-record-payment`,
`payment-request-payment` et `payment-request-deposit` (les liens de paiement et de caution, dans
tous les statuts depuis le 17 déc. 2026, comme en prod), et la barre du téléphone
`quick-record-payment`, `quick-partial-return`. La comparaison des états des lieux porte
`inspection-compare.back` et `inspection-compare.changes` (la liste des changements).

Le lieu de chaque trajet, souligné dans la phrase sous le numéro (12 déc. 2026), ouvre ses cartes :
`place-pickup`, et `place-return` seulement quand le retour se fait ailleurs que le départ (au même
endroit, la phrase dit « au même endroit », sans lien : le lieu du départ ouvre déjà les mêmes
cartes), et leurs options `place-<pickup|return>-google-maps`, `-apple-maps`, `-copy`. En lecture
seule, le lieu reste en gras, sans soulignement ni cartes.

Les raccourcis de la fiche (⌘↵ transition, P paiement, E modifier, C contrat, . Actions, J/K
suivante et précédente, H historique) envoient `keyboard_shortcut_triggered` avec
`shortcut_id: reservation.<transition|recordPayment|edit|contract|actions|next|previous|history>`.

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
