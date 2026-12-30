# Louez — direction artistique

Back-office (tableau de bord, mise en route, connexion). Les boutiques gardent la palette de chaque loueur.
Le code vit dans `packages/ui/src/styles/globals.css`, sections « Louez — the back-office art direction », « Ciels » et « Formes ». La portée est `.theme-lagon`, nom historique de la portée du back-office.

## L'idée

Un outil calme, net et technique, avec des moments de lumière.
L'interface est en noir et blanc, sur une pierre chaude. La marque passe par des dégradés à grain saturés, posés rarement : connexion, bannières, assistant.
L'inspiration est ElevenLabs : peu de couleur dans l'interface, de la couleur dans les images, des contrôles en pilule et une finition plate.

## Couleurs : l'encre partout, la couleur pour les notifications

| Rôle                        | Jeton                                                                                                                                             | Valeur                                                          | Sert à                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Encre**                   | `--primary`, `--foreground`, `--ring` (survol : `--primary-hover`)                                                                                | `#100e0b` (clair) / `#f3f1ed` (sombre)                          | Les actions principales, **et le choisi** : page en cours, jour choisi, case cochée, lien, focus                                    |
| **Pierre**                  | `--neutral-1` à `--neutral-10` (Graphical), lus par `--background`, `--card`, `--muted`, `--muted-foreground`, `--border`, `--input`, `--control` | `#f3f1ed` (sol), `#6e6b68` (texte secondaire)                   | Le sol de la navigation et du cadre, les zones, les bordures, le bord des cases et interrupteurs (`--neutral-7`)                    |
| **Survol**                  | `--accent` = `--neutral-10-transparent`                                                                                                           | l'encre à 5 % (clair) / 8 % (sombre), translucide               | Le survol des boutons fantômes, des lignes de menu et de navigation, des onglets : visible sur le blanc comme sur la pierre         |
| **Notification** (Outremer) | `--info` = `--color-1` ; en texte `--info-ink`                                                                                                    | `#4435f8` (clair) / `#5d6aff` (sombre) ; texte sombre `#879bff` | **Uniquement les notifications** : le point de la cloche, les compteurs des onglets, les points « non lu », la pastille « nouveau » |

Règles :

- Survol = le calque d'encre translucide (`--accent`). Choisi = encre (ou pierre plus foncée pour une surface). Action = encre. Notification = Outremer.
- La couleur de l'interface ne vient plus que des Ciels (en-têtes, bannières, Nouveautés, avatars), de l'orbe et des notifications.
- Les couleurs d'état (succès, attention, erreur, information, statuts de réservation) restent sémantiques, en pastilles douces. Les graphiques gardent leurs couleurs de données.
- Une couleur d'état écrite en **texte** prend son encre : `--success-ink`, `--warning-ink`, `--destructive-ink`, `--info-ink` (`text-success`, `text-warning`, `text-destructive` et `text-info` les lisent déjà). Le jour, le remplissage mêlé de noir (vert 80 %, ambre 65 %, rouge 85 %) ; la nuit, vert et ambre tels quels, rouge et Outremer mêlés de blanc. Fonds, bordures et icônes gardent le remplissage vif.
- Toutes les couleurs du back-office viennent des 14 de Graphical par mode (`--color-1`, `--neutral-1` à `--neutral-10`, `--success`, `--warning`, `--error`) ou d'un `color-mix` de celles-ci : une retouche dans l'éditeur atteint l'écran.
- Les tuiles d'icônes qui nomment une section sont en pierre, icône encre. Seule une alerte garde son rouge.
- Une action peut prendre la couleur « attention » quand elle passe outre un avertissement bloquant (accepter malgré un manque de stock). Un départ avec des points encore ouverts reste à l'encre : son libellé les compte déjà.
- Un lien dans un paragraphe est souligné (le soulignement, pas la couleur, le distingue). Un lien seul se reconnaît à sa place et à sa flèche.
- Aujourd'hui, dans un calendrier, est souligné (un disque voudrait dire « choisi »).

Contrastes mesurés : texte sur blanc 19:1 ; texte secondaire 5,3:1 sur blanc et 4,7:1 sur le sol ; blanc sur Outremer (`--color-1`) 6,8:1.

## Badges et statuts

Une seule forme pour toutes les pastilles : pilule de 22 px, texte 12 px en 500, un seul repère (point de 6 px ou icône au trait de 12 px) à 6 px du texte. Trois lectures, portées par le fond et le repère, jamais par la forme :

| Lecture     | Rendu                                                           | Exemples                                                  |
| ----------- | --------------------------------------------------------------- | --------------------------------------------------------- |
| **Statut**  | Pierre, texte encre, **point** de couleur                       | En attente, Devis, Confirmée, En cours, Terminée, Annulée |
| **Fait**    | Pierre, texte encre, **icône** en encre secondaire              | Par téléphone, Marketplace, Payé, Contrat signé           |
| **À faire** | **Lavis** attention ou erreur, texte et icône de la même teinte | Contrat non signé, Partiel, Non payé                      |

Couleurs des points (les teintes d'aujourd'hui, gardées telles quelles ; un sélecteur réservé au dev, `?statuts=`, compare les propositions ; entre parenthèses, le ciel que porte la carte d'état) :

| État                            | Point           |
| ------------------------------- | --------------- |
| En attente, à vérifier          | ambre (ambre)   |
| Devis envoyé                    | violet (violet) |
| Confirmée                       | vert (jade)     |
| En cours                        | bleu (bleu)     |
| Terminée, expirée, devis refusé | pierre neutre   |
| Annulée, refusée                | rouge (grenat)  |

- Le libellé dit toujours l'état : la couleur ne fait qu'aider à repérer. Libellés en encre sur pierre (16:1 environ) ; les lavis gardent les teintes d'alerte mises au niveau AA lors de l'audit du 30/11.
- Les compteurs des onglets restent petits et neutres ; seul « En attente » non nul prend la couleur Notification.
- Le calendrier et le planning reprennent les teintes des points (`--reservation-*`).
- Dans le code, la pastille porte `data-badge` et `data-tone` (`status`, `fact`, `alert`) : la règle s'applique même quand une infobulle prend la main sur `data-slot`.

## Typographie

- Une seule famille : **Inter** (variable, auto-hébergée), avec la taille optique automatique. Les titres prennent la coupe « display ».
- Titres h1 et h2 en 500, interlettrage −0,022 em ; h3 en 500, −0,012 em. Pas de semi-gras lourd : `font-semibold` vaut 560 et `font-bold` 620 dans le back-office.
- Corps 420. Chiffres tabulaires pour les montants et les numéros.
- Plus Jakarta Sans n'est plus utilisée dans le back-office.

## Formes

| Famille                                                                    | Forme              | Hauteurs                                                    |
| -------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------- |
| Boutons, champs d'une ligne, listes déroulantes, onglets, bascules, badges | **Pilule**         | 32 / 36 / 40 / 44 px (36 par défaut, la hauteur des champs) |
| Zones de texte                                                             | 16 px              | —                                                           |
| Cartes                                                                     | 12 px              | —                                                           |
| Menus, popovers, listes                                                    | 12 px, lignes 8 px | —                                                           |
| Infobulles                                                                 | 8 px, encre        | —                                                           |
| Dialogues                                                                  | 20 px              | —                                                           |

## Boutons

| Variante      | Rendu                                                                                   |
| ------------- | --------------------------------------------------------------------------------------- |
| `default`     | Pilule **encre**, texte blanc, plate. Survol un cran plus clair.                        |
| `outline`     | Pilule blanche, anneau d'un demi-pixel et souffle d'ombre. Survol : anneau plus sombre. |
| `secondary`   | Pilule pierre.                                                                          |
| `ghost`       | Rien au repos, pierre au survol.                                                        |
| `destructive` | Texte rouge, lavis rouge au survol.                                                     |
| `link`        | Texte encre.                                                                            |

Focus : anneau encre de 2 px décollé de 2 px (17:1 sur le sol), visible sur l'encre grâce au décollement blanc.
Interdit : dégradé ou reflet sur un bouton, ombre teintée, icône qui se soulève.

## Onglets

Une seule famille : l'onglet choisi est une **pilule blanche** avec son anneau.

- Dans un puits (`default`), le puits est pierre.
- Sans puits (l'ancien `underline`), la pilule se pose sur la page, comme les filtres d'ElevenLabs.

## Calendrier

Jour choisi : disque encre. Période : lavis pierre. Aujourd'hui : chiffre souligné, sans fond, car un fond veut dire « choisi ».

## Élévation

Plat. Cinq niveaux, pas un de plus :

- `shadow-none` : rien.
- `shadow-hairline` (survol : `shadow-hairline-hover`) : le bord d'un contrôle sans bordure ou d'un cadre en creux, un anneau d'un demi-pixel et un souffle d'ombre.
- `shadow-card` : une surface au repos, un filet de la couleur des séparateurs (`--border`).
- `shadow-raised` : le survol qui soulève, les menus, popovers, selects et toasts ; anneau d'un demi-pixel et ombre neutre douce.
- `shadow-overlay` : dialogues, panneaux, tiroirs, palette de commandes, barres flottantes, ce qui se pose sur une photo ; la même, plus profonde.
- `shadow-key`, la seule exception : la clé blanche (`IconTile` `key`, `DialogIcon`, `StatusCover`).
- Jamais d'ombre colorée.

Le panneau Shadows de l'éditeur Graphical règle le back-office de jour : ses `s`, `m` et `l` nourrissent `hairline`, `raised` et `overlay` sous leur anneau. La nuit, les ombres restent écrites à la main dans `globals.css` (une ombre Graphical n'a qu'une opacité pour les deux modes ; sur fond sombre il faut 60 à 75 %). Les boutiques gardent les leurs, écrites par Louez.

Exceptions documentées, hors échelle exprès : les bords teintés (tuile de la rangée d'accueil, anneau `tile-tone` des dialogues, bord `currentColor` de la frise) ; les `drop-shadow` sur des formes dessinées (barre d'onglets mobile, épingle de carte, aperçu de boutique) ; les modules CSS d'illustration (`feature-intro`, mascotte IA, visuel du conseiller) ; le mouvement et les outils de `app/globals.css` (halo IA, pulsation, recadrage) ; l'anneau intérieur des photos (`shared-image`) et le bord intérieur des pastilles de couleur. Le focus et la sélection sont des anneaux, pas de l'élévation.

## Mise en page

Deux tons : le **sol** (pierre, `--sidebar`) porte la navigation et le cadre ; le **contenu** est une feuille blanche posée dessus.
La navigation n'a ni carte ni verre. Ses icônes sont au trait (Nucleo UI Outline 18).

- **Page en cours** : la pierre deux crans plus foncée (`--sidebar-current`, 7,5 % d'encre ; 10 % de blanc la nuit), libellé en 500, icône encre. Le survol est un cran (4,5 %).
  - Accessibilité : l'état ne repose pas sur une teinte. L'icône passe de la pierre à l'encre (3,6:1 entre les deux états), le libellé prend du poids, l'entrée porte `aria-current="page"`. Dans le rail, la section porte l'état quand la page en cours est une de ses sous-pages. Focus : anneau encre.
- **Boutique** : une carte de la pierre elle-même, un cran plus foncée et cernée d'un filet ; au survol et menu ouvert, seul le filet fonce ; le logo est dans une tuile blanche avec son anneau.
- **Mise en route** : une carte sur son propre ciel chaud, le Ciel **Terre cuite** vivant (la chaleur de la pierre) sous un voile terre d'ombre, texte blanc (blanc à 75 % compris, mesuré au pixel le plus clair), arc de l'anneau blanc. La même image le jour et la nuit.
- **Recherche** de l'en-tête : un champ blanc avec son anneau d'un demi-pixel (la pilule `outline`), pour ne pas se lire comme un trou vers la pierre.

## Règles de composition

Les règles tirées des retours de Téo du 10 déc. 2026. Le principe : **l'œil avant la règle mathématique**, pour une interface dense calée sur une grille. Elles valent pour chaque écran et chaque composant, et seront complétées au fil des retours.

**Alignement**

- **Optique d'abord.** On aligne le dessin (l'encre de l'icône), pas la zone cliquable. Le glyphe d'un bouton-icône est à la même distance du bord que le bord du bouton d'en face. Un glyphe étroit (chevron) reçoit plus de marge. Les symboles ⌘ ⌥ ⇧ ⌃ sont agrandis à la hauteur des capitales. Une icône fine et grise prend une taille de plus.
- **Colonnes communes.** Une colonne de tête (marque du logo, tuile de boutique, icônes de navigation et de menu) et une colonne de fin (badges, compteurs, chevrons). Un badge qui coiffe un bloc (Ultra) finit sur le bord extérieur de ce bloc.
- **Axes communs.** Une rangée se centre sur la bande voisine : la ligne du logo sur l'en-tête du contenu.
- **En-tête de page.** Les boutons se centrent verticalement sur le bloc titre + description, jamais calés sur le haut du titre (`PageHeader` le fait seul). Le lien de retour se pose au-dessus de l'en-tête, hors de ce bloc.

**Espacement**

- **Marges égales.** Un conteneur ou une rangée a la même marge sur ses quatre côtés.
- **Une vignette à la hauteur de son texte.** Une tuile ou un avatar à côté de deux lignes de texte fait leur hauteur exacte (`line-m` + `line-s`), pour que la marge du haut égale celle de gauche.
- **Dense.** Peu de marge dans un élément, plus d'écart entre les éléments qu'en eux. Le rail replié reste serré.
- **Jamais** de chevauchement, d'élément coupé ni de défilement horizontal.

**Rayons**

- **Concentriques.** Un enfant arrondi dans un parent arrondi et rembourré prend le rayon du parent moins la marge, au minimum `corner-s`.
- Jamais de pilule ou de disque dans un rectangle : un bouton dans une carte ou une rangée est un rectangle arrondi.
- Une forme ne change pas d'un état à l'autre : un bouton scindé garde ses angles extérieurs au survol, pressé et ouvert.

**Fenêtres (dialogue, alerte, panneau, tiroir)**

- **La sortie à gauche.** Dans un pied en ligne, le bouton qui sort sans agir (Fermer, Annuler, Plus tard) est au bord gauche, l'action ou les actions à droite ; une confirmation destructive garde Annuler à gauche, le rouge à droite. Un bouton seul reste à droite. Dans un tiroir de filtres, Réinitialiser (qui ferme aussi) prend la place de gauche, Appliquer reste à droite. Sur téléphone, les boutons s'empilent, l'action en haut. Le pied le fait seul (`lib/modal-footer.ts`) : un `DialogClose`, `AlertDialogClose`, `SheetClose` ou `DrawerClose` y va de lui-même, un `Button` simple qui annule porte `data-dismiss`.
- **Le pied d'un dialogue à Ciel est le pied standard.** Un dialogue en-tête héros (voir « En-tête héros des dialogues ») prend le `DialogFooter` par défaut : une ligne, la sortie à gauche, l'action ou les actions à droite, boutons à la taille par défaut. Plus de pied empilé pleine largeur (`variant="stacked"`, ni colonne faite main) sur ordinateur : il ne reste que dans le tiroir du téléphone, où le pied s'empile de lui-même, l'action en haut.
- **24 px au-dessus du pied.** La dernière ligne du contenu garde la marge latérale de la fenêtre (24 px) au-dessus de la bande du pied, ou au-dessus des boutons d'un pied sans bande.

**Raccourcis et infobulles**

- **Tout raccourci est un `Kbd`.** Une combinaison avec modificateur tient dans une touche (« ⌘ K ») ; une séquence prend une touche par lettre (« N » « R »).
- Le même écart sépare toujours le libellé de la touche (`TooltipContent shortcut`, `MenuShortcut`). Dans un champ, la touche est au bout.
- **Tout bouton-icône a une infobulle** qui le nomme, avec son raccourci s'il en a un.

**Survol**

- **Toute la rangée.** Le survol couvre la rangée entière, actions de fin comprises (le bouton copier vit dans le survol).
- **Le même partout dans un menu.** Ce qui réagit au survol mène quelque part : sinon, pas de survol. L'en-tête du menu de compte est le lien vers le compte.
- **Visible mais discret.** Sur une surface teintée, un voile d'encre à 10 %, pas un fond aussi clair que la surface. Une carte ne se soulève pas : seul son filet fonce.

**Cohérence**

- Les icônes d'une même barre ont la même taille visuelle.
- Dans une carte, l'action principale prend toute la largeur.
- **Photos de produit en 4:3 partout**, vignettes comprises (à la hauteur du texte voisin).
- Les compteurs dans un onglet ou un libellé restent des pastilles rondes : une pilule dans une pilule est concentrique.
- On réutilise ce qui existe : le logo de la page de connexion, les jetons d'espacement et de rayon.

**Pour les agents**

- Vérifier dans le navigateur, chiffres à l'appui : marges calculées des quatre côtés, rayons du parent et de l'enfant, boîtes de l'encre, centres.
- Vérifier en clair et en sombre, barre dépliée et repliée, au repos, au survol et ouvert.

## États vides

Le modèle est celui de l'accueil (`HomeEmptyState`), démontré dans le design system (Motifs Louez → États vides).

- **Le dessin de ce qui remplira la carte** : `EmptyIllustration` (`@louez/ui`), 360 × 225 dessiné à 1:1, des pièces de l'app en squelette sur une grille qui s'efface vers les bords. Quatre variantes : `requests` (rangées de demandes, photo 4:3), `day` (la semaine et l'agenda du jour), `calendar` (le mois), `list` (toute autre liste). Une variante qui manque se dessine dans le même kit, pas ailleurs.
- **Une seule pièce mise en avant**, en encre à 78 % (comme la page en cours de la navigation) ; les autres reculent en descendant. Seule couleur : le nombre en Outremer sur son coin, comme les compteurs de la navigation.
- **Un titre, une phrase**, serrés sous le dessin qui porte son propre air (`gap-xs`) : titre `body-l` gras, phrase en muted.
- **Au plus une action, discrète** : un bouton `outline`, seulement si elle aide. L'action principale vit dans l'en-tête de la page.
- **Plus de tuile** : ni clé blanche, ni ombre, ni bordure autour du média, ni ciel (plusieurs cartes peuvent être vides à la fois). Le dessin est décoratif (`aria-hidden`) : le titre dit l'état.

## Tableaux

Le modèle est la liste des produits (`dashboard/products/products-table.tsx`).

- **Un seul moteur.** Tout tableau de données passe par TanStack Table, monté avec `components/dashboard/shared/data-table.tsx` (`sortableTableFeatures`, `groupableTableFeatures`) ; ses en-têtes triables sont des `TableSortHead` (`DataTableSortHead`).
- **Tri** sur les colonnes qui ont un sens (nom, montant, date, quantité, statut), jamais sur une photo ou une action, dont l'en-tête reste vide (libellé pour les lecteurs d'écran seulement). Un ordre par défaut logique ; un tri qui cache un ordre manuel le dit et offre le retour.
- **Sections** là où elles aident à lire (par catégorie, par jour) : une rangée calme, nom et compte, sur toute la largeur ; le tri s'applique dans chaque section.
- **En-tête collant** sur un long tableau ; **survol de toute la rangée** ; **clavier** : chaque rangée et chaque en-tête triable s'atteignent et s'activent au clavier.
- **Jamais de défilement horizontal** : les colonnes secondaires s'effacent une à une quand la place manque, puis les cartes prennent le relais sur téléphone.
- **États vides et chargement** prévus : l'état vide du modèle (voir plus haut), un filtre sans résultat qui offre le retour, un chargement qui garde la liste précédente à l'écran.
- **À migrer** (pas encore sur ce modèle) : customers-table, purchase-invoices-table, la liste des archives et la vue tableau des réservations, top-products-table et top-customers-table (statistiques), referrals-list, stores-table, ai-assistant-table, product-units-table, l'historique des recharges SMS.

## Ciels — les ciels de la marque

Les quatorze Ciels de Matière (`apps/web/lib/matieres/ciels.ts`), chacun en trois teintes (départ, lumière, fin) : Braise (orange, ciel pâle, bleu), Prune (lie-de-vin, rose, aubergine), Jade (vert jade, menthe, pétrole nuit), Violet (violet, lilas, nuit), Mousse (mousse, sauge claire, forêt), Outremer (outremer, bleu clair, nuit), Bleu (bleu, ciel, nuit), Lagon (pétrole, turquoise pâle, nuit), Ambre (ambre, sable, brun), Terre cuite (rouille, pêche, brun), Corail (corail, saumon pâle, nuit), Grenat (grenat, rose poudré, nuit), Ardoise (ardoise, gris bleu clair, nuit), et Nuit (noir chaud, ambre, noir), dessiné pour l'IA. Les anciennes Lumières (Aube, Prisme, Braise, Minuit, Nacre, Éveil, les Horizons et leurs variantes) ne servent plus.

| Moment                                                                                                | Ciel                                                     |
| ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| La boutique, les locations (dialogues, cartes d'offre de Louez, notifications, bienvenue, onboarding) | **Lagon**                                                |
| L'argent, l'abonnement, les offres (dialogues, carte d'offre reeent, bande de l'abonnement)           | **Ambre**                                                |
| L'assistant IA (dialogues, conversation vide, offre de crédits, carte d'offre des assistants)         | **Nuit** (noir chaud traversé d'ambre, « premium dark ») |
| Mise en route                                                                                         | **Terre cuite**                                          |
| Connexion                                                                                             | un ciel tiré au hasard, sauf Braise                      |

- **Fixe** (partout où plusieurs ciels se côtoient : Nouveautés, avatars, couvertures d'état, notifications, cartes des réglages) : `sky sky-ciel-<nom>` (`sky-ciel-terre-cuite` pour Terre cuite), CSS pur. L'image est la première image du ciel tirée par le runtime Matière, en WebP 960 × 640 (`public/images/textures/ciels/<nom>.webp`) : à refaire quand une palette, une graine ou le look change. Elle ne bouge pas.
- **Vivant** (en tête d'une vue : connexion, en-tête de dialogue, bannière, carte d'offre, Mise en route, Nouveautés, bienvenue, onboarding, conversation vide) : `<Ciel name="…" animated>` (`components/shared/ciel.tsx`) dessine le ciel en WebGL sur la même image fixe, qui sert d'affiche, une fois la page au repos. Le serveur, un système qui demande moins d'animation, un navigateur sans WebGL matériel ou qui ne compile pas en arrière-plan, un contexte perdu en route ou un ciel qui ralentirait la page (un démarrage ou des images trop lents) gardent l'image fixe, qui reste sous le canevas jusqu'à sa première image. Quatre ciels vivants au plus tiennent un contexte WebGL : au-delà, un ciel immobile, sinon celui qui a dessiné il y a le plus longtemps, rend le sien et repart à son prochain mouvement. Les en-têtes de dialogue le portent par `DialogCielProvider` (posé à la racine du tableau de bord).
- **Un seul bouge par vue.** Chaque ciel vivant entre dans une pile quand il paraît à l'écran et en sort quand il le quitte ; seul le dernier venu bouge (l'en-tête d'un dialogue sur la page, le héros d'une page sur la carte Mise en route), les autres tiennent leur image.
- **Toujours le grain.** Fixe ou vivant, le ciel passe sous la même tuile de bruit en `overlay` (`.sky::after`, `grain.png`, 32 %), qui reste nette à toutes les tailles ; le canevas du ciel vivant est posé sous le voile et le grain. La connexion (`/login`, `/signup`, `/change-password`) l'adoucit à 20 % et floute légèrement son image fixe (8 px, `--sky-poster-blur`), fixe ou affiche sous le canevas, jamais le canevas ; l'affiche disparaît une fois le canevas apparu.
- **Cartes d'état d'une réservation** : chaque état porte son ciel (voir Compositions).
- **Nouveautés** : chaque annonce sans vidéo ni image a son propre ciel (douze des treize, sans Braise), choisi par sa place dans le journal (elle le garde quel que soit le filtre, et deux voisines ne se ressemblent jamais). Celle qui ouvre le journal le porte vivant. Une annonce avec une démo montre la démo, sans ciel. C'est la seule page où plusieurs ciels se côtoient en grand.
- **Avatars** : une personne sans photo reçoit un fragment, agrandi cinq fois, d'un ciel doux (Lagon, Bleu, Prune, Jade, Terre cuite, Violet, Corail, Ambre : une ou deux teintes qui se fondent, jamais l'arc-en-ciel), choisi par son identifiant, avec le grain (22 %).

Règles :

- Jamais sous un texte courant sans voile. Un texte posé sur un ciel passe sous un voile (`veil` de `<Ciel>`, ou `--sky-veil`), mesuré au pire pixel : 4,5:1 au moins. Sinon il va sur une pilule ou une carte blanche, ou à côté du ciel (cartes d'offre).
- La nuit, chaque ciel s'assombrit d'un voile (`.dark .sky`, 28 %) ; un voile donné le remplace et porte sa valeur de nuit.
- Un ciel qui se fond dans la surface (conversation vide, notifications) le fait par un masque sur son élément (`mask-image`), pas par une variante.

### Compositions

- **Bande de couverture des dialogues** (`<DialogHeader sky="lagon" | "ambre" | "prune">`) : une bande de Ciel en haut, vivante, qui s'arrête au milieu de la tuile d'icône. Le titre et le texte restent sur blanc. La croix de fermeture est posée sur une pilule blanche.
- **En-tête héros des dialogues** (`<DialogHeader sky="prune" layout="hero" heroKey={<Icône />}>`, le dialogue « Connecter votre assistant IA ») : le Ciel vivant remplit tout le haut du dialogue, bord à bord (176 px, 144 px sur téléphone), ses coins hauts suivent ceux du dialogue ; au centre, une clé de verre de 80 px (près de la moitié du ciel ; 64 px sur un écran bas) en lavis blanc à 16 %, flou d'arrière-plan, filet blanc et chute de `shadow-key`, porte l'icône en blanc ; sur téléphone, la poignée de la feuille passe en blanc sur le ciel ; dessous, titre et texte alignés au début, à 24 px des bords comme le reste du corps. C'est l'en-tête standard de tout dialogue qui porte un Ciel ; son pied est le pied standard en ligne (voir « Fenêtres »), empilé pleine largeur seulement dans le tiroir du téléphone. Deux exceptions gardent la bande : l'invitation aux notifications (`push-primer`), dont l'en-tête montre l'aperçu de la notification là où irait la clé, et l'éditeur de modèle de notification (`notification-template-sheet`), un grand éditeur où 176 px de ciel prendraient la place de l'édition. Un dialogue explicatif dense garde un en-tête simple, sans ciel ni clé (titre et texte alignés au début) : « Des photos qui donnent envie de louer » (`product-image-ai-learn-more`), déjà grand et chargé d'images ; « Choisir des accessoires » (`accessories-picker-dialog`), une longue liste du catalogue, élargi (`sm:max-w-2xl`), ses rangées pleine largeur au survol (`corner-l`, 6 px tout autour, vignette `corner-s`). « Gérer le stock » (`product-form.tsx`, onglet Stock d'un produit suivi à l'unité), le mode de suivi, toutes les unités et la série : son contenu est la section du stock sans carte (un seul bord, celui du tableau), rangées pleine largeur au survol. « Enregistrer un paiement » (`unified-payment-section.tsx`, page d'une réservation), un formulaire dense qu'on remplit vite au comptoir (ce qui est payé, le montant, le moyen) : 176 px de ciel repousseraient le montant sous le pli. « Demander un paiement » (`request-payment-modal.tsx`) garde son Ciel pour l'instant (un envoi au client, un moment plus que de la saisie), à revoir avec Téo. Les choix d'un tel dialogue sont des rangées rectangulaires sur un filet (`corner-s`, le plancher concentrique sous les 24 px de marge), leur clé de logo de même ; le survol fonce le filet, rien ne se soulève.
- **La clé blanche** (`DialogIcon`) : une tuile blanche de 16 px, avec un anneau d'un demi-pixel et un souffle d'ombre, qui porte l'**icône verre d'une seule teinte, l'encre des boutons** : l'encre `#100e0b` vue à travers une vitre givrée neutre (comme le jeu d'origine l'était en Outremer) ; la nuit, comme les boutons, l'encre claire sous une vitre fumée sombre. Le relief reste, la couleur appartient aux Ciels. Les états vides ne la portent plus (voir « États vides ») : les écrans qui ont encore la clé (`EmptyKey`, `DashboardEmptyState`) ou l'illustration de verre (`DashboardPageEmptyState`) passeront au dessin au trait.
- **Carte d'état d'une réservation** (`StatusCover`) : une bande du ciel de l'état (`sky-ciel-<nom>`) en haut de la carte (8 px, concentrique), l'icône de l'état sur la clé blanche à cheval sur son bord, le texte sur la carte blanche. En attente : Ambre ; paiement ou location en cours : Bleu ; confirmée : Jade ; terminée : Lagon ; annulée ou refusée : Grenat ; devis envoyé : Violet ; devis refusé : Ardoise. La bande porte `data-status-cover="<état>"`, pour qu'une feuille de style de dev puisse changer de ciel par état.
- **Cartes d'offre de l'accueil** (`HomeOfferTile`) : une carte blanche basse qui ne réagit pas au pointeur ; ses actions sont de vrais boutons `sm` sous les mots, en rectangle arrondi (`corner-s`, jamais de pilule dans la carte), le principal à l'encre, au plus un secondaire ghost (« Plus tard », « Comment c'est calculé », « Le faire avec l'IA »), calés en bas de la carte. Dès 55rem d'accueil, chaque carte prend la moitié de la rangée, sur les colonnes et l'écart des cartes du dessous ; plus étroit, pleine largeur. Deux au plus côte à côte, de même hauteur : titres alignés en haut, boutons en bas. Une carte seule a, à côté d'elle, la dernière entrée des Nouveautés dans la même forme (son ciel, sa catégorie et sa date, un bouton « Voir » outline qui ouvre l'entrée), ou un emplacement vide en pointillé. Une carte **mise en avant** (la réservation test : `FEATURED_HOME_NEXT_STEPS`, `util.next-step.ts`) prend toute la rangée, rien à côté : fenêtre de 336 × 160 px (mêmes 4 px, même coin de 12 px) et vignette élargie, mots limités à `max-w-prose` (65 caractères de la ligne grise), et dès 52rem de carte les boutons au bout de la ligne, centrés sur la hauteur ; plus étroite, elle se lit comme les autres (bande au-dessus des mots sur téléphone). À gauche, une fenêtre de Ciel (Lagon, Nuit ou Ambre ; à 4 px du bord, coin concentrique de 12 px, 184 px de large, la hauteur des mots et 120 px au moins) porte une vignette par carte (`home-offer-vignettes.tsx`) : quelques pièces d'interface miniatures et blanches, en texte de 10 px, qui débordent exprès de la fenêtre ; l'abonnement montre deux barres chiffrées (ce que la boutique a payé, le prix du plan TTC), l'écart en pointillé vert, et son titre dit l'économie arrondie à l'euro ; le détail au centime est dans le dialogue « Comment c'est calculé », les places reeent son r sur une touche blanche (jamais sur un carré orange) avec un compteur. Seul le ciel de la première carte bouge ; le second et celui des Nouveautés restent fixes. À droite, à 16 px partout, le titre en `body-xl` 500 (21 px même sur téléphone ; le nom de reeent y est son logo dessiné, `ReeentLogo`, ses lettres à la couleur du texte et son r en Lueur) et toujours une ligne grise en `body-m`. Sur téléphone, la fenêtre devient une bande au-dessus des mots. L'attente de reeent garde son ambre plat.
- **L'orbe de l'assistant, « Minuit »** : un disque d'encre — l'encre des actions — où brille une lumière de la marque (`orb-minuit.webp` : indigo, violet, rose, abricot), sous le grain. Ni reflet ni 3D. Elle vit par sa lumière : au repos, elle fait lentement le tour du disque (18 s) ; au survol, elle monte vers le centre et grandit ; elle tourne vite quand l'assistant réfléchit, enfle quand il parle, s'éteint quand il est fatigué ou en veille. CSS pur, sans WebGL.

## Mode sombre

Sol `#0f0e0d`, feuille `#161513`, cartes `#1b1a18`. L'action et le choisi s'inversent : encre claire `#f3f1ed`, texte encre. La notification prend l'Outremer 500.
