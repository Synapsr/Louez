// What waves 0 to 3 of the design-system work left out, for later: the
// plan's exclusions, the packages' skipped items and open reviews, what waves 2
// and 3 left half done or for Téo to decide, and the audit's later items. Paths
// are relative to apps/web unless they start with packages/.

export type BacklogReason = "primitive" | "decision" | "behaviour" | "token" | "review" | "scope";

export type BacklogItem = {
  title: string;
  reason: BacklogReason;
  /** What it takes to do it. */
  needs: string;
  files: readonly string[];
  wave: 2 | 3;
};

export type BacklogGroup = {
  id: string;
  title: string;
  note: string;
  items: readonly BacklogItem[];
};

export const BACKLOG_REASON_LABELS: Record<BacklogReason, string> = {
  primitive: "Nouvelle primitive",
  decision: "Décision de design",
  behaviour: "Change le comportement",
  token: "Pas de jeton",
  review: "Page en attente de retour",
  scope: "Hors périmètre des vagues",
};

export const BACKLOG_GROUPS: readonly BacklogGroup[] = [
  {
    id: "laisse-de-cote-primitives",
    title: "Nouvelles primitives à créer",
    note: "Il manque la pièce dans @louez/ui, ou une variante ou une prop d'une pièce existante. La vague 2 a livré les autres (touch, Field, IconTile, Alert banner, PageHeader, RadioCard, List, SegmentedControl, ButtonGroup, Chip, Progress, Meter, StepMarker, CarouselDots, Card flat et inset, EmptyState, Stat, ActionBar, CopyField, CodeBlock, Kbd) : elles sont rendues plus haut.",
    items: [
      {
        title: "Bouton secondaire sur l'encre",
        reason: "primitive",
        needs:
          "Une variante pour l'action secondaire d'une barre à l'encre (tone=inverse) : le bouton Annuler de FloatingSaveBar est un outline recoloré à la main",
        files: [
          "components/dashboard/floating-save-bar.tsx:119",
          "packages/ui/src/components/button.tsx",
        ],
        wave: 2,
      },
      {
        title: "Squelette d'en-tête de fiche",
        reason: "primitive",
        needs:
          "DetailHeaderSkeleton (retour, vignette, titre, statut) : PageHeaderSkeleton ne dessine pas un en-tête de fiche",
        files: [
          "app/(dashboard)/dashboard/products/[id]/loading.tsx",
          "app/(dashboard)/dashboard/customers/[id]/loading.tsx",
        ],
        wave: 2,
      },
      {
        title: "Liste clé-valeur qui passe à la ligne",
        reason: "primitive",
        needs:
          "Un layout wrap sur DescriptionList (paires côte à côte, renvoyées à la ligne) ; les faits légaux du storefront ont pris stacked faute de mieux",
        files: [
          "app/(dashboard)/dashboard/reservations/[id]/reservation-item-detail-row.tsx:32",
          "faits légaux et conditions du storefront (layout stacked)",
        ],
        wave: 2,
      },
      {
        title: "Descriptions reliées qui manquent",
        reason: "primitive",
        needs:
          "aria-describedby sur InputDuration, id et aria-describedby sur PriceDurationInput, puis useFieldControlProps() dans leurs champs de formulaire ; RadioCardAside comme seconde description (la distance d'un lieu)",
        files: [
          "packages/ui/src/components/input-duration.tsx",
          "components/ui/price-duration-input.tsx",
          "components/form/form-duration.tsx, form-price-duration.tsx",
          "packages/ui/src/components/radio-card.tsx (RadioCardAside)",
          "checkout/components/checkout-location-list.tsx",
        ],
        wave: 2,
      },
      {
        title: "Titre d'état vide en titre",
        reason: "primitive",
        needs:
          "Une prop titleAs (ou render) sur DashboardEmptyState jusqu'à EmptyStateTitle : deux états vides ont perdu leur h3",
        files: [
          "components/dashboard/shared/dashboard-empty-state.tsx:41",
          "app/(dashboard)/dashboard/purchase-invoices/purchase-invoices-empty-state.tsx",
          "app/(dashboard)/dashboard/referrals/referrals-list.tsx",
        ],
        wave: 2,
      },
      {
        title: "Taille tactile hors des contrôles",
        reason: "primitive",
        needs:
          "touch sur InputGroup (LIST_CONTROL, que 4 filtres passent en groupClassName) et un passage de touch dans les menus faits maison",
        files: [
          "components/dashboard/shared/list-toolbar.tsx:9 (LIST_CONTROL)",
          "app/(dashboard)/dashboard/customers/[id]/customer-more-actions.tsx (pointer-coarse:size-11 en className)",
        ],
        wave: 2,
      },
      {
        title: "Champs composés",
        reason: "primitive",
        needs:
          "Rebâtir sur InputGroup : PhoneInput, RichTextEditor, recherche du header storefront",
        files: [
          "components/ui/phone-input.tsx:143",
          "components/ui/rich-text-editor.tsx:100",
          "components/storefront/shell/header-search-capsule-view.tsx:51",
          "components/online-store/fields/store-url-field.tsx:36",
          "components/dashboard/ai-chat/chat-input.tsx:59",
          "components/ui/address-map-modal.tsx:258 (icône sur le texte)",
        ],
        wave: 3,
      },
      {
        title: "Cœur de sélecteur de dates",
        reason: "primitive",
        needs:
          "Un DatePicker commun aux 3 pickers, un seul generateTimeOptions, l'embed sur Calendar en gardant sa motion",
        files: [
          "components/storefront/embed/embed-month-grid.tsx:86",
          "3 pickers, generateTimeOptions défini 2 fois",
        ],
        wave: 3,
      },
      {
        title: "Grilles de timeline et fil d'activité",
        reason: "primitive",
        needs:
          "TimelineGrid commun aux 3 timelines, Timeline d'activité qui fusionne les 3 flux et la progression storefront",
        files: [
          "app/(dashboard)/dashboard/reservations/calendar/planning-timeline.tsx:687",
          "components/dashboard/reservations-timeline/timeline-reservation-bar.tsx:47",
          "app/(dashboard)/dashboard/reservations/[id]/activity-timeline-v2.tsx",
          "app/(dashboard)/dashboard/products/[id]/components/product-activity-feed.tsx",
        ],
        wave: 3,
      },
      {
        title: "Kit de graphiques",
        reason: "primitive",
        needs:
          "Kit Chart sur chart-1 et chart-2 (chart-3 à 5 retirés en vague 3, faute de lecteur) et les --reservation-* pour les séries, un seul tooltip",
        files: ["components/dashboard/rates-editor.tsx:593", "4 recharts ad hoc, 3 tooltips"],
        wave: 3,
      },
      {
        title: "Petites pièces restantes",
        reason: "primitive",
        needs: "ColorField (un seul jeu de préréglages), Breadcrumb, Dropzone",
        files: [
          "components/online-store/fields/primary-color-field.tsx:20",
          "app/(dashboard)/onboarding/branding/brand-color-field.tsx:12",
        ],
        wave: 3,
      },
    ],
  },
  {
    id: "laisse-de-cote-decisions",
    title: "Décisions de design",
    note: "Le code est prêt à bouger, mais il faut d'abord trancher une forme, un ton ou une taille. Les choix par défaut de la vague 2 sont conservateurs, à régler dans Graphical.",
    items: [
      {
        title: "Rendus de la vague 2 à valider",
        reason: "review",
        needs:
          "Regarder dans Graphical les écarts que les lots ont notés : titres de page en text-body-xl sur téléphone, pavés de paiement au look Alert, RadioCard (point à gauche, titre font-heavy, coché bg-accent/50), compteurs de 18 px, puce d'étape courante Outremer, contrôles segmentés en pilule en Lagon, filets divide-border/70, touches Kbd, lavis warning/4, marge basse des bandeaux, couture de deux outline joints (deux filets de 0,5 px en Lagon)",
        files: [
          "packages/ui/src/components/page-header.tsx, radio-card.tsx, badge.tsx, step-marker.tsx",
          "packages/ui/src/components/button-group.tsx (couture outline)",
          "reservations/[id]/unified-payment-section.tsx (pavés en ligne et caution)",
          "settings, onboarding, réservations, produits, IA, storefront : voir les lots B02 à B12",
        ],
        wave: 2,
      },
      {
        title: "Palette des statuts de réservation",
        reason: "decision",
        needs:
          "Choisir entre actuel, ciels, graphical et contraste avec ?statuts=<id> (liste, planning, fiche, compte client) et la comparaison #statuts-palettes ; puis écrire le choix dans globals.css (boutique et .theme-lagon, jour et nuit, points d'état), mettre les Ciels choisis dans StatusCover, et retirer le sélecteur de développement",
        files: [
          "packages/ui/src/styles/globals.css (« Status colours », :root et .dark)",
          "app/(dashboard)/dashboard/reservations/[id]/smart-reservation-actions.tsx (StatusCover light=)",
          "components/dev/status-palettes.ts, status-palettes.css, status-palette-switcher.tsx, status-palettes.generate.mjs",
          "app/layout.tsx (montage du sélecteur)",
        ],
        wave: 3,
      },
      {
        title: "Rendus de la vague 3 à valider",
        reason: "review",
        needs:
          "Regarder en clair et en sombre ce que les lots ont noté : paliers de la jauge de forfait (90 % orange et base ambre plus proches), quatre glissements de badge vers les jetons de réservation (ligne « aucun produit », coche « enregistré », conditions acceptées de la marketplace, compteur de sièges), pouce d'interrupteur de l'aperçu en shadow-hairline, icônes d'intention du recadrage à l'encre -text, pastille warning de DialogIcon (1,6:1 sur blanc, ou l'encre pending-text)",
        files: [
          "app/multi-store/_components/plan-limits-alert.tsx",
          "settings/customer-fields, settings/marketplace, settings/team",
          "products/components/product-image-crop-dialog.tsx",
          "packages/ui/src/components/dialog.tsx (DialogIcon tone=warning)",
        ],
        wave: 3,
      },
      {
        title: "Ombres sur une vidéo ou une photo",
        reason: "decision",
        needs:
          "shadow-overlay (et border-transparent), shadow-raised, shadow-hairline ou exception listée, cas par cas : disque de lecture des Nouveautés, barre de la vidéo (shadow-sm + edge-s), barre de la visionneuse produit (son shadow-sm est parti), bouton du comparateur photo (shadow-overlay efface son ombre sur 32 px), point « recadrée » posé sur une vignette",
        files: [
          "components/dashboard/whats-new-video-player.tsx:99",
          "app/(dashboard)/dashboard/products/components/product-media-fields.tsx:745",
          "app/(dashboard)/dashboard/ai-credits/perks/photo-compare.tsx:92",
          "app/(dashboard)/dashboard/products/components/product-image-crop-dialog.tsx:454",
          "components/dashboard/whats-new (disque de lecture)",
        ],
        wave: 3,
      },
      {
        title: "Bord doublé sous une ombre à filet",
        reason: "decision",
        needs:
          "shadow-raised et shadow-overlay portent leur propre filet : garder ou retirer l'edge-s qui reste dessous (toasts et bulles boutique, tiroir par défaut en Lagon, champs d'adresse, bulle de lien, pastille de disponibilité, guide de démo, aperçu du conseiller)",
        files: [
          "packages/ui/src/components/toast.tsx, tooltip.tsx, drawer.tsx",
          "components/ui/address-input.tsx:572, address-map-modal.tsx:285, rich-text-link-bubble-menu.tsx:61",
          "demo-storefront-guide.tsx:107, advisor-preview-panel.tsx:22, period-panel (pastille)",
        ],
        wave: 3,
      },
      {
        title: "Points et fonds d'avertissement",
        reason: "decision",
        needs:
          "Les points d'avertissement lisent bg-warning-ink (#866100 de jour) et non le fond bg-warning (#f0b100) : garder l'encre, plus proche de l'ancienne valeur, ou passer au fond",
        files: [
          "components/dashboard/unsaved-changes-dot.tsx, reservations-paused-sidebar-item.tsx, store-switcher.tsx",
          "badge reeent « en attente », marqueur « à finir » des réglages",
        ],
        wave: 3,
      },
      {
        title: "Aperçus de boutique dans le back-office",
        reason: "decision",
        needs:
          "Un aperçu qui pose --primary sans .light voit repos et survol du bouton se contredire : donner la classe light à l'aperçu des champs clients (comme product-form-summary-panel), déclarer --primary-hover dans le .dark boutique, et décider si l'aperçu montre la couleur de la boutique (nouveau) ou l'encre (avant)",
        files: [
          "settings/customer-fields/customer-fields-preview-frame.tsx",
          "packages/ui/src/components/button.tsx (in-[.theme-lagon]:hover:bg-primary-hover)",
          "packages/ui/src/styles/globals.css (.dark)",
        ],
        wave: 3,
      },
      {
        title: "Petites décisions d'ombre restantes",
        reason: "decision",
        needs:
          "Zone saturation/luminosité du sélecteur de couleur sans ombre intérieure (un anneau inset casserait le focus) ; anneau ring-1 de la visionneuse jamais rendu (le boxShadow en ligne l'écrase) et ombre littérale de la diapositive active ; départ du dégradé de l'en-tête adaptatif (sans appelant)",
        files: [
          "components/dashboard/variant-color-picker.tsx:201",
          "packages/ui/src/components/media-lightbox.tsx:222, :741",
          "components/dashboard/home/adaptive-header (from-neutral-3 dark:from-white/6)",
        ],
        wave: 3,
      },
      {
        title: "Bouton scindé",
        reason: "decision",
        needs:
          "Hauteur (ButtonGroup garde 40 px en lg, l'ancien SplitButton faisait 44 px en Lagon), trait de séparation (bg-border plein ou filet clair en retrait) ; max-sm:corner-l ne façonne plus les moitiés",
        files: [
          "components/shared/split-button.tsx",
          "components/dashboard/dashboard-header-actions.tsx",
          "app/(dashboard)/dashboard/products/product-form.tsx:1126",
        ],
        wave: 2,
      },
      {
        title: "Pastille de dialogue sur IconTile",
        reason: "decision",
        needs:
          "DialogIcon passe size={null} et garde ses mesures : migrer les appelants qui retaillent l'icône ([&_svg]:size-*), puis lui donner IconTile 2xl",
        files: [
          "packages/ui/src/components/dialog.tsx (DialogIcon)",
          "components/dashboard/home/home-empty-state.tsx",
          "components/dashboard/shared/dashboard-empty-state.tsx",
          "whats-new-entry-window ([&_svg]:size-6)",
        ],
        wave: 2,
      },
      {
        title: "Sélecteur « par page » de la pagination",
        reason: "decision",
        needs:
          "Déclencheur sm de 28 px à côté de boutons de 32 px, et w-18 sans effet face au min-w-36 du SelectTrigger : autre taille ou retouche de la primitive",
        files: ["components/ui/pagination.tsx", "packages/ui/src/components/select.tsx (min-w-36)"],
        wave: 2,
      },
      {
        title: "Quantités aux bornes",
        reason: "decision",
        needs:
          "Avec InputQuantity, − est désactivé à 1 (il retirait la ligne d'une nouvelle réservation ; la corbeille le fait), + au plafond (l'aide « ligne pleine » ne vient plus qu'en tapant) : accepter ou rouvrir la primitive",
        files: [
          "packages/ui/src/components/input-quantity.tsx",
          "app/(dashboard)/dashboard/reservations/new (lignes et articles libres)",
        ],
        wave: 2,
      },
      {
        title: "Surcharges de la connexion",
        reason: "decision",
        needs:
          "Look arrêté le 10 déc. : la connexion garde ses tailles et son lien faits main (pas de touch, pas de link-muted, pas de CarouselDots) ; n'y revenir que si la page rouvre",
        files: [
          "app/(auth)/login/_components/login-otp-step.tsx:77",
          "app/(auth)/login/_components/login-switch-link.tsx:24",
          "app/(auth)/login/_components/login-social-proof.tsx:337",
          "surcharges h-12 des étapes de connexion",
        ],
        wave: 2,
      },
      {
        title: "Thème de /demo",
        reason: "decision",
        needs: "Lagon ou page de marque, et le texte d'erreur du lanceur avec",
        files: ["app/demo/layout.tsx:20", "components/demo (erreur du lanceur)"],
        wave: 2,
      },
      {
        title: "Encadrés qui ne sont pas des alertes",
        reason: "decision",
        needs:
          "Choisir entre carte promo, carte de contenu et note en puits (Card variant=inset existe désormais ; la note « pourquoi » de reeent y est passée)",
        files: [
          "components/storefront/review-prompt-card.tsx",
          "components/storefront/advisor/advisor-cart-addition.tsx",
          "components/dashboard/marketplace-cohort-notice.tsx",
          "components/dashboard/referral-nudge.tsx",
          "app/(dashboard)/dashboard/sms/topup-modal.tsx (offre Pro)",
          "components/dashboard/upgrade-modal.tsx:~251 (isAtLimit)",
          "notes en puits : referral-link, referral-how-it-works, zone de danger du compte",
        ],
        wave: 2,
      },
      {
        title: "Statuts de réservation en boutique",
        reason: "decision",
        needs:
          "Garder completed = tertiary en boutique ou suivre le back-office (success) ; RESERVATION_STATUS_TONE_CLASS n'est plus lu, à retirer",
        files: ["components/storefront/account/reservation-status.constants.ts:52"],
        wave: 2,
      },
      {
        title: "Badges « expired » restants",
        reason: "decision",
        needs:
          "Statut ou fait, site par site (secondary pour un fait) ; ceux de la vague 2 gardés exprès : lieux inactifs, recharge remboursée, abonnement annulé ou inconnu",
        files: [
          "settings/integrations/components/integration-detail-view.tsx",
          "settings/delivery/delivery-settings-form.tsx (locationsInactive)",
          "sms/topup-history.tsx, subscription/subscription-management.tsx",
        ],
        wave: 2,
      },
      {
        title: "Attributs manquants : erreur ou avertissement",
        reason: "decision",
        needs: "Alert error (le style d'avant) ou warning (le texte dit « Warning »)",
        files: ["components/dashboard/unit-tracking-editor.tsx:1574 (missingAttributesWarning)"],
        wave: 2,
      },
      {
        title: "Contraste du compteur d'unités",
        reason: "decision",
        needs: "Badge tertiary sur bg-muted : vérifier le contraste, ou un autre fond",
        files: ["components/storefront/customer-fields/rental-unit-card.tsx"],
        wave: 2,
      },
      {
        title: "Liens des demandes de changement de dates",
        reason: "decision",
        needs: "Garder la couleur atténuée de l'Alert ou remettre text-foreground sur le lien",
        files: ["components/reservations/pending-date-change-requests.tsx"],
        wave: 2,
      },
      {
        title: "Sous-titres tronqués des tuiles de chiffres",
        reason: "decision",
        needs:
          "Garder le truncate de StatDescription dans DashboardStatCard, ou un sous-titre qui passe à la ligne : les aides de /admin/finance finissent en points de suspension",
        files: [
          "components/dashboard/shared/dashboard-stat-card.tsx",
          "app/admin/finance/page.tsx",
          "démos landing (tuiles de stat)",
        ],
        wave: 2,
      },
      {
        title: "Espace partenaire",
        reason: "decision",
        needs: "Garder la couleur de la boutique voulue, ou la passer sur les tokens",
        files: ["components/partners/*", "app/partner/[token]/page.tsx"],
        wave: 2,
      },
      {
        title: "Maquettes e-mail et SMS",
        reason: "decision",
        needs: "La maquette imite un vrai e-mail exprès ; décider ce qu'elle garde de sa palette",
        files: [
          "components/dashboard/notification-template-sheet.tsx",
          "components/dashboard/sms-preview.tsx (démos landing, replaceSmsVariables)",
        ],
        wave: 3,
      },
      {
        title: "Démos marketing sur les vrais cadres",
        reason: "decision",
        needs:
          "Réutiliser SettingsLayoutFrame, l'en-tête de sidebar, EmailPreviewFrame et HomeView avec un thème de boutique fixe",
        files: [
          "components/landing-demos/planning-scene.tsx:111 (AdaptiveHeader, rendu nulle part ailleurs)",
          "scènes storefront : seule storefront-home.tsx applique le thème",
        ],
        wave: 3,
      },
      {
        title: "Croquis de l'éditeur boutique",
        reason: "decision",
        needs:
          "Le rendre dans le scope storefront (buildStoreThemeStyle) au lieu de sa palette zinc privée",
        files: ["components/online-store/editor/*"],
        wave: 3,
      },
    ],
  },
  {
    id: "laisse-de-cote-jetons",
    title: "Jetons manquants",
    note: "Couleurs ou recettes encore littérales, ou règles de thème qui manquent. La vague 2 a posé inverse, stage, destructive-ink, rating, les tons de marque et shadow-key ; la vague 3 a retiré les jetons morts (popover, secondary, well, action, notification, badge-*, rampes Pierre, Outremer et Lagon, louez-*, chart-3 à 5), posé info-ink et primary-hover, branché les ombres de jour sur Graphical et déclaré les ombres Louez dans tailwind-merge.",
    items: [
      {
        title: "Formes Lagon des nouvelles pièces",
        reason: "token",
        needs:
          "Règles .theme-lagon [data-slot] pour action-bar, step-marker, carousel-dot, meter-* et progress-segment (leur allure Lagon vient pour l'instant de variantes in-[.theme-lagon]: dans les recettes)",
        files: ["packages/ui/src/styles/globals.css (« Formes »)"],
        wave: 2,
      },
      {
        title: "Filet des aperçus boutique sombres",
        reason: "token",
        needs:
          "Le .dark de la boutique ne redéclare pas --hairline et --hairline-hover (bâtis sur var(--border) et var(--input)) : un aperçu boutique sombre dans le back-office prend le filet du back-office. Les redéclarer comme :root, .light",
        files: [
          "packages/ui/src/styles/globals.css (.dark)",
          "app/(dashboard)/dashboard/products/[id]/components/product-form-summary-panel.tsx:87",
        ],
        wave: 3,
      },
      {
        title: "Page d'erreur globale",
        reason: "token",
        needs:
          "Page autonome sans thème chargé : couleurs littérales (bg-blue-600) ou CSS minimal des jetons",
        files: ["app/global-error.tsx:39"],
        wave: 2,
      },
      {
        title: "Couleur de thème du navigateur",
        reason: "token",
        needs:
          "Reste littérale (la méta l'exige) : #0a0a0a en sombre alors que le fond Lagon sombre est --neutral-1 (#161513), trancher la valeur",
        files: ["app/(dashboard)/layout.tsx:24 (themeColor)"],
        wave: 2,
      },
      {
        title: "Recettes nommées des primitives",
        reason: "token",
        needs:
          "Nommer focus ring (1, 2 et 3 px coexistent), voile d'overlay, reflet 1 px des contrôles, filet inset, rayons calc(-1px), ton ai du Dialog (l'ombre de clé blanche est devenue shadow-key)",
        files: [
          "packages/ui/src/styles/globals.css",
          "reflet 1 px : 35 copies dans 18 primitives",
          "voile copié 4 fois, dont photo-capture.tsx:244 (bg-black/30)",
          "packages/ui/src/components/dialog.tsx:323 (ton ai en oklch)",
        ],
        wave: 3,
      },
    ],
  },
  {
    id: "laisse-de-cote-comportement",
    title: "Changements de comportement",
    note: "Brancher la pièce du DS changerait ce que fait l'écran, pas seulement son allure, ou la pièce a un défaut de comportement repéré pendant la vague 2.",
    items: [
      {
        title: "Barre flottante fermée encore active",
        reason: "behaviour",
        needs:
          "Fermée, la pilule d'ActionBar floating reste montée, transparente mais pointer-events-auto et dans l'ordre de tabulation : la rendre inerte (inert ou invisible) une fois fermée. FloatingSaveBar est toujours montée en bas des pages du back-office",
        files: [
          "packages/ui/src/components/action-bar.tsx (actionBarPanelVariants)",
          "components/dashboard/floating-save-bar.tsx",
        ],
        wave: 2,
      },
      {
        title: "Coins du bouton scindé, menu ouvert",
        reason: "behaviour",
        needs:
          "ButtonGroup équerre le coin de fin par :last-child ; menu ouvert, Base UI ajoute des FocusGuard après le déclencheur et le chevron perd ses coins arrondis. Viser le bouton suivant (has-[~[data-slot=button]]) plutôt que :last-child",
        files: [
          "packages/ui/src/components/button-group.tsx:48",
          "components/dashboard/dashboard-header-actions.tsx",
          "components/shared/split-button.tsx",
        ],
        wave: 2,
      },
      {
        title: "Carte en puits dans une barre latérale",
        reason: "behaviour",
        needs:
          "has-data-[variant=inset]:bg-sidebar vise tout descendant : une Card variant=inset dans un SidebarProvider passerait tout le cadre en bg-sidebar. Viser has-[[data-slot=sidebar][data-variant=inset]]",
        files: ["packages/ui/src/components/sidebar.tsx:182"],
        wave: 2,
      },
      {
        title: "Extrait de code au clavier",
        reason: "behaviour",
        needs:
          "Le <pre> de CodeBlock défile sans tabIndex : seul un navigateur récent le rend focalisable. tabIndex={0} change l'ordre de tabulation, à décider ; une seconde copie n'est pas réannoncée",
        files: ["packages/ui/src/components/code-block.tsx"],
        wave: 2,
      },
      {
        title: "Erreur de contexte sur l'accueil",
        reason: "behaviour",
        needs:
          "GET /dashboard journalise « useStore must be used within a StoreProvider » depuis la carte des demandes en attente : la monter sous le StoreProvider ou lui passer la boutique",
        files: ["components/dashboard/home/pending-requests-card.tsx"],
        wave: 3,
      },
      {
        title: "Listes de suggestions",
        reason: "behaviour",
        needs: "Rebâtir sur Autocomplete, avec la navigation clavier et la recette POPUP_*",
        files: [
          "components/form/form-reservation-date-picker.tsx:762",
          "components/ui/address-input.tsx:566",
          "components/ui/address-map-modal.tsx:279",
          "settings/review-booster/google-place-search.tsx:262",
          "checkout/components/checkout-company-search-field.tsx:77 (+ admin)",
        ],
        wave: 3,
      },
    ],
  },
  {
    id: "laisse-de-cote-menage",
    title: "Ménage restant",
    note: "Restes repérés pendant les vagues 0 à 3, hors des fichiers que chaque lot possédait.",
    items: [
      {
        title: "Taille tactile : sites restants",
        reason: "scope",
        needs:
          "~50 surcharges de hauteur par largeur d'écran dans ~45 fichiers (sur ~160) : passer touch là où c'est un Button, un Input ou un SelectTrigger, les squelettes suivant leurs champs",
        files: [
          "storefront : boutons h-12 lg:h-10 (confirmation, paiement, erreur, 404, catalogue), filtres et tri h-11 sm:h-9",
          "app/(dashboard)/dashboard/reservations/[id]/unified-payment-section.tsx:1715",
          "reservations/[id]/advisor-conversation-card.tsx:96, products/category-filter-combobox.tsx:97",
          "customers/[id]/customer-detail-header.tsx:45, products/components/product-promotion-dates.tsx:280",
          "ai-assistant/voice/voice-status-card.tsx:68 (un label, pas un contrôle)",
          "loading.tsx des clients, du catalogue et de la fiche produit",
        ],
        wave: 2,
      },
      {
        title: "Choix pas encore sur RadioCard",
        reason: "scope",
        needs:
          "Passer les groupes en RadioCardGroup density=pill (checkout-method-option ne prend que la recette radioCardVariants), et les radios pro/particulier de reeent en RadioCard",
        files: [
          "checkout/components/checkout-method-option.tsx:41",
          "checkout/components/checkout-fulfillment-leg.tsx, checkout-return-scope.tsx",
          "app/(dashboard)/onboarding/reeent/reeent-client-page.tsx:142",
        ],
        wave: 2,
      },
      {
        title: "Erreurs, tuiles et puits faits main restants",
        reason: "scope",
        needs:
          "Seuls les sites listés ont migré : ~60 textes text-destructive hors de FieldError, ~16 disques ronds faits main (clé cadeau de 56 px des parrainages, vue d'ensemble de l'inspection, panier vide, LimitBanner), et les pavés bg-muted de la section paiement et du storefront",
        files: [
          "app/(dashboard)/dashboard/reservations/[id]/unified-payment-section.tsx:972, :1867, :2155",
          "storefront : horaires, reservation-fulfillment-leg, notes articles et caution, page de paiement",
          "components/dashboard/upgrade-modal.tsx:~251, referrals (clé cadeau)",
          "lavis bg-muted/20 à /70 : surtout grilles de timeline et maquettes (vague 3)",
        ],
        wave: 2,
      },
      {
        title: "Rôle d'alerte vide",
        reason: "scope",
        needs: "Passer les role={undefined} restants à role={null} (même rendu, intention lisible)",
        files: [
          "components/dashboard/upgrade-modal.tsx:107",
          "components/dashboard/ai-credits-topup-modal.tsx:187",
          "components/storefront/account/reservation-list-card.tsx:114",
          "components/storefront/advisor/advisor-recommended-card.tsx:22",
        ],
        wave: 2,
      },
      {
        title: "Nouvelles pièces hors de l'index",
        reason: "scope",
        needs:
          "Les pièces de la vague 2 ne s'importent que par sous-chemin (@louez/ui/components/*) : les exporter depuis packages/ui/src/index.ts, ou décider que les sous-chemins sont la règle",
        files: [
          "packages/ui/src/index.ts",
          "button-group, chip, icon-tile, field, radio-card, segmented-control, page-header, list, description-list, empty-state, stat, meter, step-marker, carousel-dots, action-bar, copy-field, code-block, kbd",
        ],
        wave: 2,
      },
      {
        title: "Petits restes des lots",
        reason: "scope",
        needs:
          "Un commentaire périmé parle de points sous la galerie",
        files: [
          "app/(storefront)/[slug]/product/[productId]/product-gallery.tsx:34 (« dots underneath »)",
        ],
        wave: 2,
      },
      {
        title: "Rapports Graphical périmés",
        reason: "scope",
        needs:
          "Relancer l'install Graphical (fichiers générés, à Téo) : ils nomment encore des fichiers supprimés",
        files: [
          "graphical/install/install-report.json (reservation-quantity-input.tsx, reservations-pagination.tsx)",
          "graphical/install/style-inventory.json",
          "graphical/install/analyze-styles.mjs:34 (regex morte)",
        ],
        wave: 2,
      },
      {
        title: "Kit storefront sur cette page",
        reason: "scope",
        needs:
          "Toute la page vit sous .theme-lagon, et ses variantes in-[.theme-lagon]: ne se défont pas dans un bloc imbriqué : rendre SectionHeader, EmptyState, OutcomeHeader, Price, CategoryPill, StickyActionBar et StorefrontSection demande une route sœur sous le thème d'une boutique (buildStoreThemeStyle)",
        files: [
          "components/storefront/ui/*",
          "app/(dev)/dev/design-system/layout.tsx (portée .theme-lagon)",
        ],
        wave: 2,
      },
      {
        title: "Recette visuelle connectée",
        reason: "scope",
        needs:
          "Regarder en clair et en sombre ce que les vagues ont changé sans rendu, sur téléphone (pointeur tactile) et au bureau",
        files: [
          "/multi-store et /admin/finance (en-têtes de tableau, aides tronquées)",
          "FloatingSaveBar, bandeau panier indisponible (nom long)",
          "carte conseiller sur mobile, en-têtes compte et connexion",
          "bandeau de démo en Lagon sombre (inverse suit l'encre : barre claire)",
          "bandeau de blocage des réservations (mode service seulement)",
        ],
        wave: 2,
      },
      {
        title: "Bordure et shadow-card ensemble en boutique",
        reason: "scope",
        needs:
          "Des appelants passent une bordure à <Card>, qui porte désormais shadow-card en boutique : ajouter shadow-none ou retirer la bordure (jamais les deux)",
        files: [
          "app/(storefront)/[slug]/checkout/components/checkout-advisor-verification-panel.tsx:171",
          "advisor-preview-checkout.tsx:39, comparison-view.tsx:344",
          "account-deletion-confirmation.tsx:107",
        ],
        wave: 3,
      },
      {
        title: "Ombres hors échelle restantes",
        reason: "scope",
        needs:
          "19 usages comptés le 10 déc. (liste dans « Arrondis, bordures, ombres », À migrer) : shadow-lg/5 des fenêtres boutique, shadow-sm et shadow-xl des maquettes, trois ombres arbitraires",
        files: [
          "packages/ui/src/components/dialog.tsx, command.tsx, sheet.tsx, drawer.tsx",
          "components/dashboard/sms-preview.tsx, notification-template-sheet.tsx",
          "components/online-store/sketch/*",
        ],
        wave: 3,
      },
      {
        title: "Commentaires et noms périmés",
        reason: "scope",
        needs:
          "Commentaires d'avant la vague 3 ; Badge variant=notification lit désormais --info (le renommer, ou le garder comme compteur) ; un has-focus-visible:border-ring mort dans la recherche des réglages",
        files: [
          "components/dashboard/reservations-paused-sidebar-item.tsx:33",
          "components/dashboard/home/week-day-button.tsx:64, mobile-tab-bar.tsx:67",
          "packages/ui/src/components/badge.tsx (notification)",
          "components/dashboard/settings-nav.tsx (border-ring)",
        ],
        wave: 3,
      },
      {
        title: "Recette visuelle connectée de la vague 3",
        reason: "scope",
        needs:
          "Voir connecté, en clair et en sombre, ce que les lots n'ont vu qu'en code : accueil, barre latérale et barre d'onglets mobile, réglages (anneau d'encre de la recherche au clavier), Nouveautés, statistiques, partenaires, crédits IA (jauges basse et vide), visages de l'assistant, affiche QR, fiches produit et réservation, éditeur de boutique, carte passkey",
        files: [
          "/dashboard, /dashboard/settings, /dashboard/whats-new, /dashboard/analytics",
          "/dashboard/visibility (et /partner/<token>), /dashboard/ai-credits, /dashboard/ai-assistant",
          "/dashboard/products/<id>, /dashboard/reservations/<id> (et edit, inspection)",
        ],
        wave: 3,
      },
      {
        title: "Icônes en direct de lucide-react",
        reason: "decision",
        needs:
          "Règle no-restricted-imports, puis migration dossier par dossier en commençant par les primitives",
        files: [
          "~500 fichiers, le Stepper et 18 primitives",
          "14 épaisseurs de trait dans components/dashboard",
        ],
        wave: 3,
      },
    ],
  },
];

export const BACKLOG_TOTAL = BACKLOG_GROUPS.reduce((total, group) => total + group.items.length, 0);
