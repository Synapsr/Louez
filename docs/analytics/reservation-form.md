# Analytics — Formulaire de nouvelle réservation

Le formulaire d'une réservation faite à la main (`/dashboard/reservations/new`, piste A de la
refonte : une page sans cartes, « Quand », « Quoi », « Pour qui », livraison, notes et
partenaire repliés, récapitulatif et boutons dans la colonne de droite). Objectif : savoir ce
qui sert (durées rapides, nouveau client tapé sur place, quantités), où le loueur passe du
temps et où il abandonne, ce que `dashboard_reservation_created` seul ne dit pas.

## Événements navigateur

Propriétés de base : `analytics_area: core_product`, `analytics_version: 1`,
`feature: reservation_creation`, `surface: dashboard`, `store_id`, le groupe `store`, et
`source` (d'où la création a été ouverte, comme `dashboard_reservation_creation_started`)
(`apps/web/app/(dashboard)/dashboard/reservations/new/hooks/use-reservation-form-analytics.ts`).
Des codes, des nombres et des secondes seulement : jamais un client, un produit ni un montant.

| Événement                              | Quand                                                                                        | Propriétés propres                                                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `reservation_form_viewed`              | Le formulaire s'affiche                                                                      | —                                                                                                                                                                  |
| `reservation_form_quick_duration_used` | Une durée rapide est choisie sous les dates                                                  | `chip` (`half_day`, `one_day`, `two_days`, `one_week`)                                                                                                             |
| `reservation_form_customer_mode`       | Un client existant est choisi, ou les champs du nouveau client s'ouvrent (une fois par mode) | `mode` (`existing`, `new`)                                                                                                                                         |
| `reservation_form_section_opened`      | Une section repliée s'ouvre                                                                  | `section` (`delivery`, `notes`, `partner`)                                                                                                                         |
| `reservation_form_submitted`           | La réservation ou le devis est créé                                                          | `intent` (`reservation`, `quote`), `lines`, `new_customer`, `seconds`, `customer_mode`, `quick_durations`, `sections_opened`, `quantity_typed`, `quantity_stepped` |
| `reservation_form_abandoned`           | Le formulaire est quitté avec quelque chose de rempli (page fermée, autre page ouverte)      | `seconds`, `customer_mode`, `quick_durations`, `sections_opened`, `quantity_typed`, `quantity_stepped`                                                             |

`quantity_typed` et `quantity_stepped` comptent les changements de quantité d'une ligne : un
écart de ±1 compte comme « − / + », tout autre écart comme un chiffre tapé (un chiffre tapé qui
ne change que d'une unité compte donc comme un pas). L'abandon part en `sendBeacon`, une seule
fois, jamais après une création.

## Repères `data-attr`

Posés sur les commandes principales, pour que l'autocapture, les cartes de chaleur et les
replays les nomment sans dépendre des libellés (traduits) :

| `data-attr`                         | Commande                                      |
| ----------------------------------- | --------------------------------------------- |
| `reservation-dates`                 | Les champs de départ et de retour             |
| `reservation-quick-duration-<chip>` | Une durée rapide                              |
| `reservation-product-add`           | « Ajouter un produit »                        |
| `reservation-custom-item`           | « Sur mesure »                                |
| `reservation-line-quantity`         | La quantité d'une ligne (champ et − / +)      |
| `reservation-customer-search`       | La recherche de client                        |
| `reservation-new-customer-open`     | « Ajouter un nouveau client »                 |
| `reservation-new-customer`          | Les champs du nouveau client                  |
| `reservation-new-customer-create`   | « Créer le client »                           |
| `reservation-delivery`              | La livraison (repliée ou ouverte)             |
| `reservation-section-notes`         | Le pli « Notes internes »                     |
| `reservation-section-partner`       | Le pli « Partenaire »                         |
| `reservation-send-confirmation`     | La case « Envoyer la confirmation au client » |
| `reservation-create`                | « Créer la réservation »                      |
| `reservation-quote`                 | « Envoyer un devis »                          |

Les événements existants (`dashboard_reservation_creation_started`,
`dashboard_reservation_step_validation_failed`, `dashboard_reservation_capacity_blocked`,
`dashboard_reservation_overbooking_confirmed`, `dashboard_reservation_creation_failed`, et
`dashboard_reservation_created` côté serveur) ne changent pas.
