# Louez — direction artistique

Back-office (tableau de bord, mise en route, connexion). Les boutiques gardent la palette de chaque loueur.
Le code vit dans `packages/ui/src/styles/globals.css`, sections « Louez — the back-office art direction », « Lumières » et « Formes ». La portée est `.theme-lagon`, nom historique de la portée du back-office.

## L'idée

Un outil calme, net et technique, avec des moments de lumière.
L'interface est en noir et blanc, sur une pierre chaude. La marque passe par des dégradés à grain saturés, posés rarement : connexion, bannières, états vides, assistant.
L'inspiration est ElevenLabs : peu de couleur dans l'interface, de la couleur dans les images, des contrôles en pilule et une finition plate.

## Trois rôles de couleur, pas un de plus

| Rôle | Jeton | Valeur | Sert à |
| --- | --- | --- | --- |
| **Encre** | `--action`, `--foreground` | `#100e0b` | Les actions principales (« Nouvelle réservation », « Ajouter un produit »), le texte |
| **Pierre** | `--pierre-*` | `#f3f1ed` (sol), `#6e6b68` (texte secondaire) | Le sol de la navigation et du cadre, les survols, les puits, les bordures |
| **Outremer** (indigo électrique) | `--primary`, `--outremer-*` | `#4435f8` (600) | Uniquement **le choisi et les mises en avant** : la page en cours, le jour choisi, une case cochée, un lien, le focus, une pastille de nouveauté |

L'Outremer est un vrai outremer, le pigment : un bleu qui tire sur le violet (teinte OKLCH 274). Il ne se lit jamais comme le bleu par défaut d'un outil, et il s'accorde aux Lumières (indigo → rose → abricot).

Règles :
- L'Outremer ne remplit jamais une grande surface et ne décore jamais. S'il est partout, il ne désigne plus rien.
- Survol = pierre. Choisi = outremer. Action = encre.
- Les couleurs d'état (succès, attention, erreur, statuts de réservation) restent sémantiques, en pastilles douces.
- Les tuiles d'icônes qui nomment une section sont en pierre, icône encre. Seule une alerte garde son rouge.
- Une action peut prendre la couleur « attention » quand elle passe outre un avertissement (confirmer un départ malgré une réserve).

Contrastes mesurés : texte sur blanc 19:1 ; texte secondaire 5,3:1 sur blanc et 4,7:1 sur le sol ; Outremer 600 en texte 6,8:1 ; blanc sur Outremer 600 6,8:1.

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
| `link` | Texte outremer. |

Focus : anneau Outremer de 2 px décollé de 2 px, visible sur l'encre comme sur le blanc.
Interdit : dégradé ou reflet sur un bouton, ombre teintée, icône qui se soulève.

## Onglets

Une seule famille : l'onglet choisi est une **pilule blanche** avec son anneau.
- Dans un puits (`default`), le puits est pierre.
- Sans puits (l'ancien `underline`), la pilule se pose sur la page, comme les filtres d'ElevenLabs.

## Calendrier

Jour choisi : disque Outremer. Période : lavis Outremer 50. Aujourd'hui : chiffre Outremer, sans fond, car un fond veut dire « choisi ».

## Élévation

Plat.
- `shadow-card` : un filet.
- `shadow-raised` (menus, popovers) : anneau d'un demi-pixel et ombre neutre douce.
- `shadow-overlay` (dialogues) : la même, plus profonde.
- Jamais d'ombre colorée.

## Mise en page

Deux tons : le **sol** (pierre, `--sidebar`) porte la navigation et le cadre ; le **contenu** est une feuille blanche posée dessus.
La navigation n'a ni carte ni verre. Ses icônes sont au trait (Nucleo UI Outline 18).
- **Page en cours** : une pilule lavée d'Outremer (`--sidebar-current`, 10 % sur la pierre, 17 % de l'Outremer 400 la nuit), libellé encre en 500, icône Outremer, et un **trait Outremer de 3 px** à gauche (sous l'icône dans le rail). Le survol reste pierre.
  - Accessibilité : le lavis seul ne fait que 1,2:1 sur la pierre et le changement de teinte de l'icône 1,3:1. L'état ne doit pas reposer sur la couleur (WCAG 1.4.1 / 1.4.11), d'où le trait : 6:1 sur la pierre, 5:1 sur le lavis. Libellé encre sur lavis 14,6:1 (13,3:1 la nuit), icône 5,1:1 (5,7:1). L'entrée porte `aria-current="page"`. Dans le rail, la section porte l'état quand la page en cours est une de ses sous-pages.
  - Focus clavier : anneau Outremer 500, 3,7:1 sur la pierre et 3,2:1 sur le lavis (4,6:1 la nuit).
- **Boutique** : une ligne sans carte, posée sur la pierre ; le logo est dans une tuile blanche avec son anneau. Pierre au survol et menu ouvert.
- **Mise en route** : la seule carte blanche de la navigation, pour ne jamais concurrencer la page en cours.
- **Recherche** de l'en-tête : un champ blanc avec son anneau d'un demi-pixel (la pilule `outline`), pour ne pas se lire comme un trou vers la pierre.

## Lumières — les dégradés de la marque

Des dégradés flous, filés et grainés, saturés. Chacun fait environ 20 Ko (`apps/web/public/images/textures/`), sous un grain vivant : une tuile de bruit en `overlay` qui reste nette à toutes les tailles.

| Lumière | Classe | Couleurs | Moments |
| --- | --- | --- | --- |
| **Aube** | `sky sky-blue` | outremer → rose → abricot | Connexion, arrivée, boutique, nouveautés |
| **Prisme** | `sky sky-pink` | outremer → lilas → nacre | L'assistant IA |
| **Braise** | `sky sky-green` | braise → abricot → crème | Argent, abonnement, offres |
| **Minuit** | `sky sky-night` | encre → filet outremer | Moments sombres |
| **Nacre** | `sky sky-nacre` | Prisme pâle, nacré | Sous du texte courant (conversation vide de l'assistant) : texte secondaire ≥ 4,5:1 |

### Horizons — les bannières

Des Lumières dessinées en panoramique (`sky sky-horizon sky-horizon-aube|prisme|braise`), posées : deux teintes d'une même famille, jamais l'arc-en-ciel. Blanc froid à gauche sous le texte (jamais de crème, qui rappellerait la pierre), la couleur monte à droite : Aube indigo profond → pervenche, Prisme indigo → lilas, Braise rouille → corail. L'image est étirée à la carte, jamais rognée, pour que la couleur reste à droite quelle que soit la forme de la carte. La nuit, un jumeau sombre prend le relais (sombre sous le texte), sans voile.
- Le texte se pose directement dessus, mesuré au pixel le plus chaud de sa colonne : titre encre 9:1 et plus, ligne secondaire en encre à 80 % (5:1 et plus), lien Outremer 5:1 et plus. La colonne de texte s'arrête avant que la couleur monte (60 % de la carte).
- Sur téléphone, la Lumière redevient une bande au-dessus du texte, qui se lit sur la carte blanche.

### La collection — une Lumière par carte

Douze Lumières de plus : Lagune, Glacier, Aurore, Pivoine, Menthe, Terre, Orage, Lavande, Corail, Soleil, Cobalt, Rubis (`sky sky-<nom>`).
- **Nouveautés** : chaque annonce sans vidéo ni image a sa propre Lumière, choisie par sa place dans le journal (elle la garde quel que soit le filtre, et deux voisines ne se ressemblent jamais). Une annonce avec une démo montre la démo, sans dégradé. C'est la seule page où plusieurs Lumières se côtoient.
- **Avatars** : une personne sans photo reçoit un fragment, agrandi cinq fois, d'une Lumière douce (une ou deux teintes qui se fondent, jamais l'arc-en-ciel), choisi par son identifiant, avec le grain.

Règles :
- Une Lumière par écran au plus, sauf la page Nouveautés.
- Jamais sous un texte courant. Un texte posé dessus est mesuré au pire pixel, sinon il va sur une pilule ou une carte blanche.
- `sky-soft` pose un voile clair (lueur plutôt qu'affiche) ; `sky-fade` et `sky-fade-up` fondent la Lumière dans la surface ; `sky-drift` la fait respirer lentement, et s'arrête si le système demande moins d'animation.
- Le générateur `docs/design/lumieres/lumieres.py` (bruit déformé, interpolation OKLCH, filé anisotrope) et ses réglages `specs.json` produisent des images sans grain ; le grain est ajouté en CSS.

### Compositions

- **Bande de couverture des dialogues** (`<DialogHeader sky>`) : une bande Lumière en haut, qui s'arrête au milieu de la tuile d'icône. Le titre et le texte restent sur blanc. La croix de fermeture est posée sur une pilule blanche.
- **La clé blanche** (`DialogIcon`, états vides) : une tuile blanche de 16 px, avec un anneau d'un demi-pixel et un souffle d'ombre. Elle porte l'icône verre ou l'icône au trait en encre. Il n'y a qu'une seule Lumière par écran, même quand plusieurs cartes sont vides.
- **Tuiles d'offre de l'accueil** : une fenêtre Lumière pleine (8 px, concentrique à la carte de 16 px), avec la clé blanche flottante.
- **L'orbe de l'assistant, « Minuit »** : un disque d'encre — l'encre des actions — où brille une lumière de la marque (`orb-minuit.webp` : indigo, violet, rose, abricot), sous le grain. Ni reflet ni 3D. Elle vit par sa lumière : elle tourne quand l'assistant réfléchit, enfle quand il parle, s'éteint quand il est fatigué ou en veille. CSS pur, sans WebGL.

## Mode sombre

Sol `#0f0e0d`, feuille `#161513`, cartes `#1b1a18`. L'action s'inverse : pilule claire, texte encre. L'Outremer garde le 600 pour les remplissages et prend le 400 pour le texte.
