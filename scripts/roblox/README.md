# BSS Player Snapshot v1 — collecte des statistiques du joueur (Roblox / Lua)

`collect_player_stats.lua` lit, **côté client**, les données que le jeu expose déjà au joueur (hive, abeilles, stuff porté, monnaie, buffs, menu Système, inventaire ouvert) et produit un bloc texte prêt à coller dans le chat de **Bee Swarm Intelligence**. L'agent analyse ce bloc, injecte la ruche et le stuff dans le contexte et répond en utilisant les vraies données du joueur (calculs, optimisation, combos, conseils).

> ⚠️ L'utilisation d'un exécuteur de scripts dans Roblox peut enfreindre les conditions d'utilisation du jeu. Ce script ne fait que **lire** des instances accessibles côté client (aucune modification du jeu, aucun contournement d'anti-triche, aucune requête réseau) ; à utiliser en connaissance de cause.

## Utilisation

1. En jeu, dans sa ruche :
   - **ouvrir le menu Système** (icône engrenage en haut à gauche) : les lignes de statistiques sont générées à l'ouverture ; c'est ce qui permet au script de lire les stats détaillées (White/Red/Blue Pollen, Convert Rate, Critical Chance, Defense, etc.) ;
   - *(optionnel)* ouvrir l'inventaire (Backpack) pour inclure les objets dans le snapshot ;
   - *(optionnel)* ouvrir la fiche d'une abeille (popup) pour tenter de lire une mutation précise / les Drives de Digital Bee.
2. Coller le contenu de `collect_player_stats.lua` dans l'exécuteur et lancer.
3. Le script :
   - affiche le bloc dans la console ;
   - le copie dans le presse-papiers (`setclipboard` si l'exécuteur le fournit) ;
   - l'écrit dans `bss_player_snapshot.txt` (si `writefile` est disponible) ;
   - ouvre une petite fenêtre avec le texte et un bouton **« Copier le snapshot »**.
4. Coller le bloc dans le chat de l'IA, suivi de la question (ou avant). Exemples :
   - `[snapshot] Calcule ma ruche avec le stuff détecté.`
   - `[snapshot] Optimise ma ruche Blue pour le miel.`
   - `[snapshot] Quelles sont mes faiblesses et mes prochains objectifs ?`

Sans question, le bloc seul déclenche le calcul de la ruche fournie.

## Ce que le script lit

| Section | Source dans le jeu | Notes |
| --- | --- | --- |
| Ruche / abeilles | `Workspace.Honeycombs[hive].Cells` (via `player.Honeycomb`, `Owner == player` ou attribut `HiveID`) | type via `CellType.Value` / `Bee.Value.Name` ; niveau via `LevelPart.SurfaceGui.TextLabel.Text` ; Gifted via `GiftedCell` ; Beequip via `BeequipType.Value` ; verrou via `CellLocked.Value` |
| Mutations | couleur du numéro de niveau (`TextColor3`) + attributs/valeurs `Mutation*` s'ils existent | la couleur identifie 8 familles : `convert` (orange), `attack` (rouge), `gather` (vert clair), `energy` (marron), `instant` (jaune), `movespeed` (cyan), `critical` (vert), `ability` (violet). Orange/rouge/vert clair regroupent chacun « +% » et « +flat » : sans valeur lisible, la mutation est signalée mais **non injectée** dans les calculs |
| Radioactivité | `Faceplate.RadioactiveAttachment` / `RadioactiveGlow` | simple indicateur |
| Stuff équipé | Accessoires du personnage : `Dark Scythe`, `Demon Mask`, `Crimson Guard`, `Cobalt Guard`, `Coconut Belt`, `Coconut Canister`, `Left/Right Gummy Boot`… | converti en identifiants de l'application (`tool=dark-scythe`, `mask=demon-mask`, etc.) grâce à la table des 65 équipements intégrée |
| Monnaie / sac | `Player.CoreStats` : `Honey`, `Pollen`, `Capacity` | valeurs courantes |
| Buffs | `PlayerGui.ScreenGui.Bonuses` (icônes + compteurs/textes) | brut (`BUFF …`) |
| Stats détaillées | `PlayerGui.ScreenGui.Menus.Children.System` | **nécessite que le menu Système ait été ouvert** ; sortie brute `RAW_STATS …` |
| Inventaire | `PlayerGui.ScreenGui.BackpackGui` | **nécessite que le Backpack ait été ouvert** ; sortie brute `RAW_ITEMS …` |
| Popup abeille | `PlayerGui.ScreenGui.BeeStats` | sortie brute `RAW_BEE_POPUP …` (mutation, Drives) |
| Beequips | `BeequipType.Value` sur chaque cellule (`Pink_Shades`, `Electric_Candle`…) | listés dans le snapshot et le résumé ; **non modélisés** par le calculateur (avertissement explicite, aucun chiffre inventé) |
| Attributs | `GetAttributes()` de `player`, du personnage, de `HumanoidRootPart`, de la ruche | `ATTR …` (souvent la source de stats cachées ou de buffs)

## Format du bloc

```text
=== BSS PLAYER SNAPSHOT v1 ===
player=<pseudo>
generated=<date UTC>
place_id=<placeId>
currency_honey=… currency_pollen=… currency_capacity=…
player_pos=x,y,z
STUFF tool=<id> bag=<id> mask=<id> leftGuard=<id> rightGuard=<id> belt=<id> boots=<id>
hive_model=… hive_id=… hive_slots=… hive_bees=…
HIVE_CELL c=<1-5> r=<1-10> bee=<id> name=<nom> level=<n> gifted=<0|1> mutation=<id|famille|-> mutation_value=<n|-> beequip=<…|-> radioactive=<0|1>
ATTR <source>.<clé>=<valeur>
BUFF <nom> | <textes>
RAW_STATS <texte du menu Système>
RAW_ITEMS <texte du Backpack>
RAW_BEE_POPUP <texte du popup>
NOTE <remarque du script>
=== END BSS PLAYER SNAPSHOT ===
```

L'analyse côté application (`server/agent/player-snapshot.ts`) :
- sépare le bloc de la question ;
- résout les abeilles (`bee=tadpole` → id `tadpole`), les niveaux, Gifted, mutations, le stuff (validation de l'emplacement : un masque placé dans `mask` doit être un masque, etc.) ;
- fusionne la ruche et le stuff dans le contexte du chat (les coordonnées `c/r` sont conservées : les Hive Combos sont donc détectés comme dans le Hive Builder) ;
- transmet les stats brutes, buffs, objets et attributs au prompt (mode LLM) et les rappelle dans la réponse (mode déterministe) sous « Données du joueur lues dans le snapshot » ;
- signale sans les inventer les données manquantes (mutations sans valeur, abeilles inconnues, stuff non détecté).

## Corrections de la v1.1

- **Textes du script 100 % ASCII** (notes, fenêtre de copie, motifs `norm()`) : plus de mojibake « SystÃ¨me » quand l'exécuteur lit le fichier en Latin-1/ANSI au lieu d'UTF-8.
- **Menu Système** : si le panneau `Menus.Children.System` est vide, le script tente d'ouvrir l'onglet `System Tab` via `firesignal` (quand l'exécuteur le fournit), attend 0,2 s, relit le panneau, puis cherche en repli les lignes de stats dans tout le menu `Menus`. Si rien n'est trouvé, la `NOTE` le dit explicitement.
- Le reste du format `BSS PLAYER SNAPSHOT v1` est inchangé (aucune modification à faire côté application).

## Limites connues

- **Mutations** : le jeu n'affiche la valeur exacte que sous forme de couleur + numéro de niveau. Le script tente les attributs (`Mutation*`) mais, s'ils n'existent pas, la valeur n'est pas accessible : la mutation est listée (famille) et le calcul l'ignore en le disant. Pour un calcul exact, précisez la valeur dans votre question (ex. « la Tabby a Gather +20 % ») ou via le Hive Builder.
- **Stats Système** : générées à l'ouverture du menu ; sans cette étape le bloc contient `NOTE Menu Système vide…`.
- **Stuff** : nécessite un personnage chargé (pas en écran de chargement / mort). Les bottes apparaissent comme `Left/Right Gummy Boot` et sont reconnues.
- **Inventaire** : uniquement si le Backpack a été ouvert (l'inventaire est côté client, non répliqué sur le personnage).
- **Champ courant** : non déduit automatiquement (pas de zone de champ lisible de façon fiable) ; précisez-le dans la question si nécessaire.
- Le script ne doit être lancé que sur **votre** client et ne contourne aucune protection du jeu.
