# Analytics — Formulaire produit

Le formulaire d'un nouveau produit (`/dashboard/products/new`, une carte : l'essentiel d'abord,
le reste replié, et « Modèles ») et celui d'un produit existant (sa page, ses onglets).
Objectif : savoir ce qui sert, où le loueur passe du temps et où il abandonne, ce que
`product_created` seul ne dit pas.

## Événements navigateur

Propriétés de base : `analytics_area: core_product`, `analytics_version: 1`,
`feature: product_catalog`, `surface: dashboard`, `store_id`, le groupe `store`, et `mode`
(`create`, `edit`, `product_page`) (`apps/web/app/(dashboard)/dashboard/products/hooks/use-product-form-analytics.ts`).
Des codes, des nombres et des secondes seulement : jamais un nom, une description ni un prix.

| Événement                           | Quand                                                                                                           | Propriétés propres                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `product_form_viewed`               | Le formulaire s'affiche                                                                                         | —                                                   |
| `product_form_templates_opened`     | « Modèles » s'ouvre (nouveau produit)                                                                           | —                                                   |
| `product_form_template_applied`     | Un modèle est choisi                                                                                            | `template`, `seconds`                               |
| `product_form_section_opened`       | Une section repliée s'ouvre (nouveau produit)                                                                   | `section`                                           |
| `product_form_pricing_kind_changed` | La tarification change (à la durée, forfait), à la main                                                         | `pricing_kind`                                      |
| `product_form_stock_kind_changed`   | Le suivi du stock change, à la main                                                                             | `stock_option`                                      |
| `product_form_submitted`            | L'enregistrement réussit                                                                                        | `intent`, `seconds`, `template`, `sections_opened`  |
| `product_form_abandoned`            | Le formulaire est quitté avec des changements non enregistrés (page fermée, autre page ouverte, « Annuler ») | `seconds`, `template`, `sections_opened`            |

- `template` : `identical_items`, `numbered_items`, `flat_rate`, `service`, `consumable`, `blank`
  (« Partir de zéro », qui ne change rien) ; `null` sans modèle.
- `section` : `promotion`, `accessories`, `delivery` (la description, le calcul entre deux
  tarifs et la simulation sont visibles d'office).
- `stock_option` : `quantity`, `units`, `consumable`, `untracked`.
- `intent` : `save`, `save-and-duplicate`. Après « Créer et dupliquer », le formulaire reste pour
  le produit suivant : le chronomètre, le modèle et les sections repartent de zéro.
- Un changement fait par un modèle n'envoie pas en plus `*_kind_changed` : l'événement du modèle
  le dit.
- `product_form_abandoned` part au plus une fois par affichage, jamais après un enregistrement,
  en `sendBeacon` quand la page se ferme. Sur la page du produit, le formulaire reste après un
  enregistrement : de nouveaux changements quittés comptent encore.

Sans `NEXT_PUBLIC_POSTHOG_KEY`, rien ne part.

## `product_created` (serveur)

En plus de ses propriétés d'origine : `pricing_kind`, `stock_kind` (`returnable`, `consumable`,
`untracked`), `has_description`, `accessory_count`, `has_promotion`. Le modèle choisi n'y est
pas : il reste dans `product_form_submitted`. Les tarifs saisonniers n'existent pas à la
création (une saison s'ajoute sur un produit enregistré).

## Analyses visées

- Funnel `product_form_viewed` (`mode: create`) → `product_form_submitted`, et le temps médian
  (`seconds`), par `template`.
- Part des abandons et leur moment (`seconds`), avec ou sans section ouverte.
- Sections ouvertes par création : ce qui mérite de sortir du repli, ou d'y rester.
- Répartition `pricing_kind` × `stock_kind` sur `product_created`.

## Related

- [README.md](README.md)
