# Louez — direction artistique

Back-office (tableau de bord, mise en route, connexion). Les boutiques gardent la palette de chaque loueur.
Le code vit dans `packages/ui/src/styles/globals.css`, sections « Louez — the back-office art direction », « Lumières » et « Formes ». La portée est `.theme-lagon`, nom historique de la portée du back-office.

## L'idée

Un outil calme, net et technique, avec des moments de lumière.
L'interface est en noir et blanc, sur une pierre chaude. La marque passe par des dégradés à grain saturés, posés rarement : connexion, bannières, états vides, assistant.
L'inspiration est ElevenLabs : peu de couleur dans l'interface, de la couleur dans les images, des contrôles en pilule et une finition plate.

## Couleurs : l'encre partout, la couleur pour les notifications

| Rôle | Jeton | Valeur | Sert à |
| --- | --- | --- | --- |
| **Encre** | `--action`, `--primary`, `--foreground`, `--ring` | `#100e0b` (clair) / `#f3f1ed` (sombre) | Les actions principales, **et le choisi** : page en cours, jour choisi, case cochée, lien, focus |
| **Pierre** | `--pierre-*` | `#f3f1ed` (sol), `#6e6b68` (texte secondaire) | Le sol de la navigation et du cadre, les survols, les puits, les bordures, les lavis de sélection |
| **Notification** (Outremer) | `--notification` | `#4435f8` (clair) / `#5d6aff` (sombre) | **Uniquement les notifications** : le point de la cloche, les compteurs des onglets, les points « non lu », la pastille « nouveau » |

Règles :
- Survol = pierre. Choisi = encre (ou pierre plus foncée pour une surface). Action = encre. Notification = Outremer.
- La couleur de l'interface ne vient plus que des Lumières (bannières, Nouveautés, avatars, orbe) et des notifications.
- Les couleurs d'état (succès, attention, erreur, information, statuts de réservation) restent sémantiques, en pastilles douces. Les graphiques gardent leurs couleurs de données.
- Les tuiles d'icônes qui nomment une section sont en pierre, icône encre. Seule une alerte garde son rouge.
- Une action peut prendre la couleur « attention » quand elle passe outre un avertissement (confirmer un départ malgré une réserve).
- Un lien dans un paragraphe est souligné (le soulignement, pas la couleur, le distingue). Un lien seul se reconnaît à sa place et à sa flèche.
- Aujourd'hui, dans un calendrier, est souligné (un disque voudrait dire « choisi »).

Contrastes mesurés : texte sur blanc 19:1 ; texte secondaire 5,3:1 sur blanc et 4,7:1 sur le sol ; blanc sur Outremer 600 6,8:1.

## Badges et statuts

Une seule forme pour toutes les pastilles : pilule de 22 px, texte 12 px en 500, un seul repère (point de 6 px ou icône au trait de 12 px) à 6 px du texte. Trois lectures, portées par le fond et le repère, jamais par la forme :

| Lecture | Rendu | Exemples |
| --- | --- | --- |
| **Statut** | Pierre, texte encre, **point** de couleur | En attente, Devis, Confirmée, En cours, Terminée, Annulée |
| **Fait** | Pierre, texte encre, **icône** en encre secondaire | Par téléphone, Marketplace, Payé, Contrat signé |
| **À faire** | **Lavis** attention ou erreur, texte et icône de la même teinte | Contrat non signé, Partiel, Non payé |

Couleurs des points (teintes prises dans les Lumières) :

| État | Point |
| --- | --- |
| En attente, à vérifier | ambre (Soleil) |
| Devis envoyé | violet (Lavande) |
| Confirmée | vert (Menthe) |
| En cours | bleu (Glacier) |
| Terminée, expirée, devis refusé | pierre neutre |
| Annulée, refusée | rouge (Rubis) |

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

| Famille | Forme | Hauteurs |
| --- | --- | --- |
| Boutons, champs d'une ligne, listes déroulantes, onglets, bascules, badges | **Pilule** | 32 / 36 / 40 / 44 px (36 par défaut, la hauteur des champs) |
| Zones de texte | 16 px | — |
| Cartes | 16 px | — |
| Menus, popovers, listes | 12 px, lignes 8 px | — |
| Infobulles | 8 px, encre | — |
| Dialogues | 20 px | — |

## Boutons

| Variante | Rendu |
| --- | --- |
| `default` | Pilule **encre**, texte blanc, plate. Survol un cran plus clair. |
| `outline` | Pilule blanche, anneau d'un demi-pixel et souffle d'ombre. Survol : anneau plus sombre. |
| `secondary` | Pilule pierre. |
| `ghost` | Rien au repos, pierre au survol. |
| `destructive` | Texte rouge, lavis rouge au survol. |
| `link` | Texte encre. |

Focus : anneau encre de 2 px décollé de 2 px (17:1 sur le sol), visible sur l'encre grâce au décollement blanc.
Interdit : dégradé ou reflet sur un bouton, ombre teintée, icône qui se soulève.

## Onglets

Une seule famille : l'onglet choisi est une **pilule blanche** avec son anneau.
- Dans un puits (`default`), le puits est pierre.
- Sans puits (l'ancien `underline`), la pilule se pose sur la page, comme les filtres d'ElevenLabs.

## Calendrier

Jour choisi : disque encre. Période : lavis pierre. Aujourd'hui : chiffre souligné, sans fond, car un fond veut dire « choisi ».

## Élévation

Plat.
- `shadow-card` : un filet.
- `shadow-raised` (menus, popovers) : anneau d'un demi-pixel et ombre neutre douce.
- `shadow-overlay` (dialogues) : la même, plus profonde.
- Jamais d'ombre colorée.

## Mise en page

Deux tons : le **sol** (pierre, `--sidebar`) porte la navigation et le cadre ; le **contenu** est une feuille blanche posée dessus.
La navigation n'a ni carte ni verre. Ses icônes sont au trait (Nucleo UI Outline 18).
- **Page en cours** : la pierre deux crans plus foncée (`--sidebar-current`, 7,5 % d'encre ; 10 % de blanc la nuit), libellé en 500, icône encre. Le survol est un cran (4,5 %).
  - Accessibilité : l'état ne repose pas sur une teinte. L'icône passe de la pierre à l'encre (3,6:1 entre les deux états), le libellé prend du poids, l'entrée porte `aria-current="page"`. Dans le rail, la section porte l'état quand la page en cours est une de ses sous-pages. Focus : anneau encre.
- **Boutique** : une carte de la pierre elle-même, un cran plus foncée et cernée d'un filet, soulevée au survol et menu ouvert ; le logo est dans une tuile blanche avec son anneau.
- **Mise en route** : une carte sur sa propre Lumière sombre et chaude, **Éveil** (`sky-eveil` : terre d'ombre → rouille → terre cuite, la chaleur de la pierre), texte blanc (blanc à 75 % : 7:1 et plus), arc de l'anneau blanc. La même image le jour et la nuit.
- **Recherche** de l'en-tête : un champ blanc avec son anneau d'un demi-pixel (la pilule `outline`), pour ne pas se lire comme un trou vers la pierre.

## Lumières — les dégradés de la marque

Des dégradés flous, filés et grainés, **posés et ternes** : des couleurs sourdes, sombres d'un côté, os ou sable de l'autre, dans des accords inattendus (pétrole et sable, aubergine et pêche, terre d'ombre et ocre, sauge et moutarde). L'étalon est **Éveil**, la Lumière de Mise en route. Jamais de couleur pure ni de blanc franc. Chacun fait environ 20 Ko (`apps/web/public/images/textures/`), sous un grain vivant : une tuile de bruit en `overlay` qui reste nette à toutes les tailles.

| Lumière | Classe | Couleurs | Moments |
| --- | --- | --- | --- |
| **Aube** | `sky sky-blue` | pétrole → sauge → ocre sable → argile | Connexion, arrivée, boutique, nouveautés |
| **Prisme** | `sky sky-pink` | aubergine → mauve poudré → os → ardoise | L'assistant IA |
| **Braise** | `sky sky-green` | terre d'ombre → cuir → ocre → lin | Argent, abonnement, offres |
| **Minuit** | `sky sky-night` | encre → ardoise → gris os | Moments sombres |
| **Nacre** | `sky sky-nacre` | lilas, pêche, sauge, presque blancs | Sous du texte courant (conversation vide de l'assistant) : texte secondaire ≥ 4,5:1 |

### Horizons — les bannières

Des Lumières dessinées en panoramique (`sky sky-horizon sky-horizon-aube|prisme|braise`), dans la direction de la Pivoine : une diagonale en nuées filées, profonde en haut à gauche sous le texte, qui s'ouvre vers un coin clair en bas à droite, sous la clé. Une seule famille de teintes, sourde : Aube pétrole → sauge → sable → argile ; Prisme aubergine → mauve → os → pêche ; Braise terre d'ombre → cuir → ocre → lin. L'image est étirée à la carte, jamais rognée. Une seule image sert le jour et la nuit (la nuit, le voile des Lumières l'atténue d'un cran).
- Le texte se pose en blanc (`sky-words`), mesuré au pixel le plus clair de sa colonne : 9,9:1 (Aube), 10,7:1 (Prisme), 10,6:1 (Braise) pour le titre ; le texte secondaire est blanc à 78 %. Les boutons et badges posés dessus retrouvent l'encre de la page.
- Sur téléphone, la Lumière redevient une bande au-dessus du texte, qui se lit en encre sur la carte blanche.

### La collection — une Lumière par carte

Douze Lumières de plus, toutes sourdes : Lagune (pétrole, sable), Glacier (ardoise, os), Aurore (forêt, sauge, prune), Pivoine (lie-de-vin, rose poudré), Menthe (sauge, moutarde pâle), Terre (terre d'ombre, lin, lilas gris), Orage (graphite), Lavande (violet gris, argile), Corail (rouille, sable), Soleil (moutarde, lilas gris), Cobalt (encre bleue, os), Rubis (sang de bœuf, taupe) (`sky sky-<nom>`).
- **Nouveautés** : chaque annonce sans vidéo ni image a sa propre Lumière, choisie par sa place dans le journal (elle la garde quel que soit le filtre, et deux voisines ne se ressemblent jamais). Une annonce avec une démo montre la démo, sans dégradé. C'est la seule page où plusieurs Lumières se côtoient.
- **Avatars** : une personne sans photo reçoit un fragment, agrandi cinq fois, d'une Lumière douce (une ou deux teintes qui se fondent, jamais l'arc-en-ciel), choisi par son identifiant, avec le grain.

Règles :
- Une Lumière par écran au plus, sauf la page Nouveautés.
- Jamais sous un texte courant. Un texte posé dessus est mesuré au pire pixel, sinon il va sur une pilule ou une carte blanche.
- `sky-soft` pose un voile clair (lueur plutôt qu'affiche) ; `sky-fade` et `sky-fade-up` fondent la Lumière dans la surface.
- **Les Lumières vivent**, sans qu'on les touche. Leurs couleurs coulent dans la carte (la lumière, dessinée bien plus grande que sa boîte et rognée, voyage et tourne doucement : 22 s aller puis retour) pendant que leurs teintes respirent de quelques degrés (17 s, hors phase, pour qu'on ne sente jamais la boucle). Deux voisines ne bougent jamais ensemble. Une Lumière qui porte du texte (horizons, Mise en route, connexion, bienvenue, Nacre) coule dans un champ plus étroit : le côté profond reste sous le texte, blanc au-dessus de 10:1 sur toute la boucle. Au survol, elle se penche aussi vers le pointeur (4 %, `SkyPointer`). Transform et filter seulement (le compositeur), immobile si le système demande moins d'animation ; `sky-still` fige une Lumière (les avatars).
- Le générateur `docs/design/lumieres/lumieres.py` (bruit déformé, interpolation OKLCH, filé anisotrope) et ses réglages `specs.json` produisent des images sans grain ; le grain est ajouté en CSS.

### Compositions

- **Bande de couverture des dialogues** (`<DialogHeader sky>`) : une bande Lumière en haut, qui s'arrête au milieu de la tuile d'icône. Le titre et le texte restent sur blanc. La croix de fermeture est posée sur une pilule blanche.
- **La clé blanche** (`DialogIcon`, états vides) : une tuile blanche de 16 px, avec un anneau d'un demi-pixel et un souffle d'ombre, qui porte l'**icône verre d'une seule teinte, l'encre des boutons** : l'encre `#100e0b` vue à travers une vitre givrée neutre (comme le jeu d'origine l'était en Outremer) ; la nuit, comme les boutons, l'encre claire sous une vitre fumée sombre. Le relief reste, la couleur appartient aux Lumières. Les pages vides gardent leur composition (le sujet et deux compagnons). Une section vide ou une recherche sans résultat, qui n'ont pas d'icône verre, prennent la même clé avec l'icône au trait en encre (`EmptyKey`, 48 px pour une section). Une seule Lumière par écran, même quand plusieurs cartes sont vides.
- **Carte d'état d'une réservation** (`StatusCover`) : une bande de la Lumière de l'état en haut de la carte (8 px, concentrique), l'icône de l'état sur la clé blanche à cheval sur son bord, le texte sur la carte blanche. En attente : Soleil ; paiement ou location en cours : Glacier ; confirmée : Menthe ; terminée : Lagune ; annulée ou refusée : Rubis ; devis envoyé : Lavande ; devis refusé : Orage.
- **Tuiles d'offre de l'accueil** : une fenêtre Lumière pleine (8 px, concentrique à la carte de 16 px), avec la clé blanche flottante.
- **L'orbe de l'assistant, « Minuit »** : un disque d'encre — l'encre des actions — où brille une lumière de la marque (`orb-minuit.webp` : indigo, violet, rose, abricot), sous le grain. Ni reflet ni 3D. Elle vit par sa lumière : au repos, elle fait lentement le tour du disque (18 s) ; au survol, elle monte vers le centre et grandit ; elle tourne vite quand l'assistant réfléchit, enfle quand il parle, s'éteint quand il est fatigué ou en veille. CSS pur, sans WebGL.

## Mode sombre

Sol `#0f0e0d`, feuille `#161513`, cartes `#1b1a18`. L'action et le choisi s'inversent : encre claire `#f3f1ed`, texte encre. La notification prend l'Outremer 500.
