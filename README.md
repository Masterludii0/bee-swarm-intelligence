# Bee Swarm Intelligence

Agent IA et poste de pilotage pour **Bee Swarm Simulator** : base de connaissances structurée et sourcée (147 fiches, 138 sources), moteur de calcul déterministe, recherche hybride (RAG), optimiseur de ruche multi-départ et planificateurs (ressources, quêtes, combat, progression), avec un chat qui répond en français ou en anglais selon la langue du joueur.

> **Principe directeur** — l'agent cite ses sources, distingue les faits des hypothèses, demande les données manquantes (surtout la ruche réelle du joueur) et n'invente jamais une formule ou une statistique absente de la base. Les calculs sont déterministes et reproductibles ; le LLM (s'il est configuré) ne sert qu'à formuler la réponse à partir d'outils et de fiches.

---

## Sommaire

1. [Aperçu des fonctionnalités](#aperçu-des-fonctionnalités)
2. [Démarrage rapide](#démarrage-rapide)
3. [Configuration (`.env`)](#configuration-env)
4. [Architecture](#architecture)
5. [Données, sources et base de connaissances](#données-sources-et-base-de-connaissances)
6. [Moteur de calcul : formules vérifiées, hypothèses et incertitudes](#moteur-de-calcul--formules-vérifiées-hypothèses-et-incertitudes)
7. [Optimiseur de ruche](#optimiseur-de-ruche)
8. [API HTTP](#api-http)
9. [Commandes et scripts](#commandes-et-scripts)
10. [Tests et vérifications](#tests-et-vérifications)
11. [Mettre à jour la base de connaissances](#mettre-à-jour-la-base-de-connaissances)
12. [Collecter les statistiques réelles du joueur (script Lua Roblox)](#collecter-les-statistiques-réelles-du-joueur-script-lua-roblox)
13. [Limites connues](#limites-connues)

---

## Aperçu des fonctionnalités

| Page | Rôle |
| --- | --- |
| **Chat IA** | Assistant conversationnel (français / anglais). Mode **déterministe local** par défaut (routage d'intentions + outils + base) ou **LLM compatible OpenAI** avec repli déterministe. Le contexte de la ruche (composition, stuff, champ) est transmis à chaque message ; sans ruche fournie, l'agent le dit explicitement et ne l'invente pas. |
| **Knowledge Base** | 147 fiches sourcées : description, fonctionnement, stats, formules, valeurs, conditions, interactions, synergies, restrictions, exemples, sources, statut, confiance, date de vérification. Recherche hybride BM25 (FTS5) + lexicale. |
| **Abeilles** | 46 abeilles (dont 11 Event) + 11 mutations, chacune avec une fiche de connaissance dédiée (`bee-<id>`). Recherche, filtres, fiche détaillée avec simulation niveau 1–25 et Gifted. |
| **Buffs & Combos** | 204 Hive Combos BSSMeta (statut *expérimental*, dispositions exactes, groupes documentés dans la Knowledge Base), calculateur de nectars, champs / pétales / Field Boost, mutations. |
| **Équipement** | 65 objets de stuff (dont 13 à passifs avec fiche dédiée `equipment-<id>`), 11 amulettes + Supreme Star Amulet, 27 beequips Beesmas, 25 paliers d'emplacements de ruche. |
| **Hive Builder** | Grille 5 colonnes × 5 à 10 rangées (25 à 50 emplacements), palette, presets, niveau, Gifted, mutations, stuff, champ et Field Boost. Calcul en direct, persistance `localStorage`, instantanés. |
| **Stats Calculator** | Résultats détaillés (capacité, pollen, conversion, combat, utilité, combos, contributions, hypothèses), effets manuels, référence des formules vérifiées. |
| **Build Optimizer** | Recherche locale multi-départ : montée gloutonne par emplacement, échanges de positions 2-opt, amorces par Hive Combos compatibles puis affinage. Budget 6 500 évaluations. **Estimation heuristique**, pas un optimum global. |
| **Comparateur** | Compare 2 à 8 configurations (ruche actuelle + instantanés) sur un tableau de métriques, avec surlignage des meilleures valeurs et hypothèses. |
| **Resource Planner** | Coût complet d'un équipement ou d'une recette : ingrédients directs, expansion récursive en bruts, miel nécessaire / manquant, inventaire possédé. |
| **Quest Planner** | 480 quêtes des 12 PNJ : filtres PNJ / palier / mot-clé / champ, tâches et récompenses, drapeaux d'ambiguïté. |
| **Combat Planner** | Estimation contre 17 monstres/boss : précision selon l'écart de niveau (1 / 2^(niveauMob − niveauAbeille)), espérance critiques **et Super-Crits**, vagues nécessaires, défense, respawn (Vicious Gifted), butin. Niveau de mob modifiable. |
| **Progression** | Calculateur de leveling (bond, Treats, miel, Gifted Puppy), tables de référence et feuille de route d'optimisation. |
| **Sources** | 138 sources vérifiées (wiki beeswarmsimulatorwiki.com, BSSwiki.org, BSSMeta), légende des statuts et garanties de transparence. |

---

## Démarrage rapide

Prérequis : **Node.js ≥ 24** (testé sur Node 26.13.1 / npm 11.20.0), Python 3.10+ uniquement pour régénérer les seeds. Base SQLite via le module natif `node:sqlite` (FTS5 inclus, aucune compilation native).

```bash
npm install          # dépendances
npm run seed         # crée / ré-ensemence data/bss.db depuis data/seed/*.json
npm run dev          # API (http://localhost:8787) + Vite (http://localhost:5173)
```

Production / démonstration locale :

```bash
npm run build        # tsc --noEmit && vite build -> dist/
npm start            # Express sert l'API et le frontend compilé sur http://localhost:8787
```

Le serveur reconstruit la base au premier démarrage si `data/bss.db` est absente. Sans clé LLM, l'agent fonctionne en **mode déterministe** : routage d'intentions, appels d'outils (calculs, plans, recherche) et réponses structurées avec sources.

---

## Configuration (`.env`)

Copier `.env.example` vers `.env` et ajuster si besoin :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `PORT` | Port HTTP du serveur | `8787` |
| `BSS_DB_PATH` | Chemin de la base SQLite | `./data/bss.db` |
| `LLM_BASE_URL` | Endpoint compatible OpenAI | `https://api.openai.com/v1` |
| `LLM_API_KEY` | Clé API. **Vide = mode déterministe local** | — |
| `LLM_MODEL` | Modèle utilisé pour la rédaction / le choix d'outils | `gpt-4.1-mini` |
| `LLM_TEMPERATURE` | Température de génération | `0.2` |
| `LLM_TIMEOUT_MS` | Délai maximal d'un appel LLM (repli déterministe au-delà) | `45000` |
| `LLM_FALLBACK_MODELS` | Modèles de repli séparés par des virgules, essayés en cas de 429/5xx du fournisseur | — |
| `LLM_MAX_STEPS` | Nombre maximal de tours de l'agent (outils + conclusion forcée) | `12` |
| `LLM_LOOP_TIMEOUT_MS` | Budget total d'une réponse LLM en ms (au-delà : conclusion forcée sans outils, puis repli déterministe) | `45000` |
| `EMBEDDINGS_*` | Embeddings distants facultatifs. Sans configuration : BM25 + vecteurs lexicaux locaux, aucun appel réseau | — |

Tout endpoint compatible OpenAI convient (OpenAI, OpenRouter, Groq, Ollama, LM Studio…). En cas d'erreur ou de timeout du LLM, la réponse bascule automatiquement sur le moteur déterministe.

**IA gratuite (sans payer)** :
- **OpenRouter — modèles `:free`** : `LLM_BASE_URL=https://openrouter.ai/api/v1`, `LLM_API_KEY=sk-or-v1-…` (clé gratuite créée sur openrouter.ai), `LLM_MODEL` = un modèle gratuit compatible outils (ex. `nvidia/nemotron-3-ultra-550b-a55b:free`). C'est la configuration utilisée en production sur Vercel ; en cas de limite du fournisseur, la réponse bascule en mode déterministe.
- **Pollinations (sans clé)** : `LLM_BASE_URL=https://text.pollinations.ai/openai`, `LLM_MODEL=openai`, clé vide. Reconnu comme configuré sans clé, mais limité à 1 réponse toutes les 45 s (par réseau).
- **Ollama / LM Studio (local)** : `LLM_BASE_URL=http://localhost:11434/v1`, `LLM_API_KEY=local` (clé factice non vide), `LLM_MODEL=…`.

---

## Architecture

```
bee-swarm-intelligence/
├─ shared/                 Moteur partagé (pur TypeScript, sans dépendance runtime)
│  ├─ types.ts             Types de toutes les données et réponses
│  ├─ formulas.ts          Formules vérifiées (niveaux, critiques/Super-Crits, capacité de champ, Field Boost, précision, Loot Luck, conversion unique, nectar…)
│  ├─ effects.ts           Interprétation des lignes d'effets des objets/abeilles, libellés de stats
│  ├─ stats.ts             Calcul complet d'une ruche (capacité, pollen, conversion, combat, utilité, combos)
│  ├─ combos.ts            Détection des Hive Combos (positions exactes, mutations, pré-filtre rapide)
│  ├─ presets.ts           Presets de ruche Blue / Red / White / Mixed et stuffs de référence
│  ├─ planner.ts           Nectar, leveling, ressources, quêtes, combat (précision + critiques + Super-Crits), comparaison
│  └─ optimizer.ts         Recherche locale multi-départ (glouton + échanges 2-opt + amorces combos)
├─ server/                 API Express 5 (TypeScript, exécuté via tsx)
│  ├─ config.ts            Chargement .env + configuration
│  ├─ seeds.ts             Lecture et validation des seeds JSON
│  ├─ db/database.ts       Schéma SQLite, FTS5, (ré)ensemencement idempotent
│  ├─ rag/retriever.ts     Recherche hybride BM25 + lexicale (+ expansions, bonus de titre/tags/phrase, pénalité des fiches générées hors sujet)
│  ├─ services.ts          Façade applicative (accès données, calculs, vue d'ensemble)
│  ├─ agent/               Prompt système, outils (tools), client LLM, agent déterministe/LLM
│  ├─ routes/api.ts        Routes REST + validation zod
│  └─ app.ts / index.ts    Assemblage Express, statique `dist/`, démarrage
├─ src/                    Frontend React 19 + Vite 7
│  ├─ state/HiveContext    État partagé (ruche, stuff, champ, boost, presets, instantanés, navigation, toasts)
│  ├─ components/          Grille de ruche, éditeur de stuff, vues de stats, composants UI
│  ├─ pages/               Une page par outil (voir tableau ci-dessus)
│  ├─ lib/                 Client API, formatage, rendu Markdown sûr (sans innerHTML)
│  └─ styles.css           Thème sombre responsive
├─ data/seed/*.json        Seeds normalisés (source de vérité des données)
├─ data/bss.db             Base SQLite générée (ignorée par git)
├─ scripts/research/       Pipeline de collecte et de normalisation (Python, reproductible)
│  ├─ knowledge_seed.py    Fiches curées historiques + générateur d'amulettes
│  ├─ knowledge_ext_docs.py / knowledge_ext_docs2.py  Extension documentaire (sources, fiches, enrichissements)
│  └─ knowledge_ext.py     Génération des fiches dérivées (46 abeilles, 13 équipements à passifs, 8 groupes de combos, champs)
├─ scripts/update-knowledge.ts  Validation + mise à jour des fiches dans SQLite
├─ tests/                  Vitest : 13 fichiers, 168 tests
├─ scripts/roblox/         Script Lua de collecte (BSS Player Snapshot v1) + README
└─ research_raw/           Artefacts bruts de recherche (ignoré par git)
```

**Séparation des responsabilités** : les connaissances et valeurs de jeu vivent dans `data/seed/*.json` et SQLite ; la logique de calcul dans `shared/` ; l'agent, la configuration API/modèles et les routes dans `server/` ; le prompt système ne contient aucune connaissance de jeu codée en dur (il décrit seulement le rôle, les règles de citation et les outils, avec un rappel des faits vérifiés à ne pas contredire).

### Flux d'une question au chat

1. `POST /api/chat` reçoit le message, l'historique (10 derniers messages) et le contexte de ruche.
2. **Sans LLM** : routage par mots-clés → outil(s) approprié(s) → réponse structurée avec sources, statuts, confiance et avertissements. Un calcul ou une optimisation sans ruine fournie est signalé comme tel (demande de composition ou départ explicite sur le preset).
3. **Avec LLM** : le modèle reçoit le prompt système + le contexte + les outils ; chaque outil renvoie des données déterministes. Si le LLM échoue, repli sur le moteur déterministe.
4. La réponse expose `sources`, `retrieved`, `toolCalls`, `warnings`, `suggestions`, `mode` (`deterministic` / `llm`), `language` et `intent`.

---

## Données, sources et base de connaissances

### Sources (138, toutes citées)

- **Wiki communautaire** `https://beeswarmsimulatorwiki.com/` — pages système et mécaniques (Stats, Bond, Critical Hits, System Page, Field Boost, Capacité, Instant Conversion, Goo, Pollination, Sprouts, Stickers, Passive Abilities, etc.), pages d'équipement et les 46 fiches d'abeilles.
- **BSSwiki.org** `https://www.bsswiki.org/` — wiki secondaire édité le 28 décembre 2026, utilisé pour trancher les divergences : base Critical Power 200 %, `+5 %` de collecte par niveau (réduction historique documentée), formules pollen/dégâts des Super-Crits, précision `1 / 2^(niveauMob − niveauAbeille)`, Loot Luck `1 − (1 − base)^luck`, stacking additif/multiplicatif/UIC séquentiel.
- **BSSMeta** `https://bssmeta.org/` — données JSON (équipement, champs, amulettes, beequips, 204 combos, monstres, quêtes, objets, recettes, leveling, Supreme Star) et guides 2026 (Blue/Red/White Hive Guides, Hive Meta, Hive Builds, Boosting, Mutations & Gifted, Planters…). Les recommandations de guides sont marquées **expérimental** ou **recommandation communautaire**.

### Contenu des seeds

| Données | Volume | Fichier |
| --- | --- | --- |
| Abeilles / mutations | 46 (dont 11 Event) / 11 | `bees.json` |
| Équipement / emplacements | 65 objets / 25 paliers (slots 26–50) | `equipment.json` |
| Champs / pétales | 17 normaux + 6 spéciaux / 13 | `fields.json` |
| Amulettes / Supreme Star | 11 / 1 | `amulets.json` |
| Beequips | 27 + glossaire + sources | `beequips.json` |
| Hive Combos | 204 (8 groupes) | `combos.json` |
| Monstres | 17 | `mobs.json` |
| Quêtes | 12 PNJ, 480 quêtes | `quests.json` |
| Objets / recettes | 115 / 20 (+ coûts d'équipement) | `items.json`, `recipes.json` |
| Leveling | bond par niveau, friandises, bonus | `leveling.json` |
| Connaissances | **147 fiches** (68 curées + 79 dérivées : 46 abeilles, 13 équipements à passifs, 8 groupes de combos, 1 tableau des champs, 11 amulettes) | `knowledge.json` |
| Sources | **138** | `sources.json` |

### Format d'une fiche de connaissance

Chaque entrée porte : `id`, `name`, `category`, `summary`, `description`, `howItWorks`, `stats`, `formulas`, `values`, `multipliers`, `conditions`, `interactions`, `synergies`, `restrictions`, `examples`, `sources` (clé + titre + URL), `verifiedAt`, `ingestedAt`, `gameVersion`, `confidence`, `status`, `tags`, `derived`.

Statuts : `confirmé`, `expérimental`, `dataminé`, `théorique`, `obsolète`. Niveaux de confiance : `élevée`, `moyenne`, `faible`.

### Couverture thématique (audit du 29 décembre 2026)

- **Statistiques & formules** : pollen, miel, capacité, Field Capacity, collecte, production/Convert Rate, conversion instantanée (variantes, ordre, UIC séquentielle), Honey Per Pollen, énergie, vitesse, attaque, critiques et Super-Crits, défense, précision, Loot Luck, Bee Ability Rate, durée/duplication des tokens, goo.
- **Abeilles** : 46 fiches individuelles (stats, capacités, passifs, Gifted, préférences de champs, obtention, synergies) + fiches transverses (Gifted, mutations, stratégie mutations/Gifted, hive bonus, rôles).
- **Buffs, tokens & passifs** : table des buffs de tokens (Focus, Melody, Rage, Haste, Inspire, Boost, Baby Love, Tabby Love, Puppy Love, Precision, Precise Mark…), passifs d'accessoires (compteurs, recharges, prérequis), passifs étoiles de la Supreme Star Amulet, consommables de boosting.
- **Équipement & ressources** : catégories, fiches des 13 objets à passifs, waxing des beequips, Sticker Stack, Stickers, planters, nectars, blooms, pétales, sprouts, converters, Movement Collection.
- **Builds** : mécaniques avancées Blue (Balloon Blessing, Bubble Bloat, Pop Star, Tide Popper), Red (Scorching Star, Dark Heat, Precise/Spicy/Vector, Star Saw), White (Goo, Gummy Star/Gummyballer, Vector/Precise/Baby), comparaison des quatre couleurs, progression.
- **Combats** : précision selon le niveau, défense, Loot Luck, butin, respawn Vicious Gifted.

### Base SQLite, FTS5 et RAG

- Tables relationnelles + `knowledge` + `knowledge_fts` (FTS5, `unicode61 remove_diacritics 2`).
- `server/rag/retriever.ts` : BM25 + TF-IDF lexical, synonymes FR→EN (dont couleurs : rouge→red, bleu→blue, blanc→white), suppression des mots vides de question, bonus de phrase exacte / mots-clés du titre / tags, légère pénalité des fiches générées (`bee-*`, `equipment-*`, `amulet-*`, `combos-*`) lorsqu'elles ne sont pas l'entité demandée. Embeddings distants optionnels.

---

## Moteur de calcul : formules vérifiées, hypothèses et incertitudes

Toutes les hypothèses restantes sont explicitées dans les résultats (`assumptions`, `warnings`, `meta`) et dans la page **Stats Calculator**.

### Formules vérifiées (corrigées le 29 décembre 2026)

| Élément | Formule / valeur | Preuve |
| --- | --- | --- |
| Collecte par niveau | `base × (1 + 0,05 × (niveau − 1)) × 1,5 si Gifted` | Bond (17 déc. 2026) ; BSSwiki Bond (28 déc. 2026) : « Gather reduced from +10% to +5% on April 5, 2019 ». La page Stats (5 déc. 2026) qui affiche +10 % est **obsolète** (l'ancien taux reste accessible via `gatherPerLevel`). |
| Production / conversion | `(baseConvert + bonus) × (1 + 0,10 × (niveau − 1)) × Convert Rate × 1,5 si Gifted` | Stats ; exemples System Page (80/4 s + 20 Convert Amount = 100 ; 200 % Convert Rate = 160 ; +200 % HCC = 320 à la ruche). |
| Énergie | `base × (1 + 0,05 × (niveau − 1)) × Polar Power + Energy Mutation` | Stats ; BSSwiki. |
| Movespeed | `base × (1 + 0,03 × (niveau − 1)) × (1 + Ninja + Playtime)` | Stats. |
| Attaque | `(base + bonus plats) × Attack Multiplier × 1,5 si Gifted` ; l'attaque de base ne dépend pas du niveau | Stats ; BSSwiki Bee Attack (exemple Brave Gifted : (5+1+1)×1,5 = 10,5). |
| **Critical Power** | **Base 200 % (×2)** ; critique = `× Critical Power / 100` | BSSwiki Critical Hits (« base 200% Critical Power ») ; Critical Hits (300 % → ×3). Le moteur utilisait 100 % par erreur auparavant. |
| **Super-Crit pollen** | `critique × (1 + Super-Crit Power / 100)` → ×2 à 100 % de SC Power | Critical Hits ; System Page ; BSSwiki. |
| **Super-Crit dégâts** | `critique × (1 + 0,33 × Super-Crit Power / 100)` → ×1,33 à 100 % de SC Power | System Page ; BSSwiki (« 33 % as effective as pollen »). Les dégâts progressent 33 % aussi vite que le pollen quand le SC Power augmente. |
| **Espérance par attaque** | `Attaque × [(1−cc) + cc(1−sc)(CP/100) + cc·sc(CP/100)(1 + 0,33·SCP/100)]` | Utilisée par le Combat Planner, le Comparateur et l'optimiseur. |
| **Précision** | `1 / 2^(niveauMob − niveauAbeille)` (100 % si abeille ≥ mob) | BSSwiki Bee Attack ; Bond. Intégrée au Combat Planner (`mobLevel` optionnel, défaut = niveau le plus haut de la fiche). |
| Capacité | `(sac + ajouts statiques) × (1 + Σ bonus % / 100) × multiplicateurs` | L'ordre ajouts plats → multiplicateur reste une **hypothèse** (la wiki ne le précise pas). |
| Capacité de champ | `capacité × (1 + Σ part_couleur × bonus_couleur / 100 + bonus_champ / 100)` ; la valeur affichée « 180 % » inclut la base 100 % (bonus +80 %) | Exemples System Page : 15 M × 1,8 = 27 M (Spider, 100 % blanc), 150 % → 22,5 M, 200 % → 30 M. Interpolation linéaire en champ mixte = **hypothèse**. |
| Field Boost | `×(1 + 1,00 × stacks)` plafonné à ×4, 15 min, 4 stacks max | Field Boost (25 sept. 2026). Le 4e stack n'ajoute rien (incertitude wiki signalée). |
| Défense | `dégâts subis × (1 − Défense / 100)`, plafond 60 % hors Emergency Coconut Shield (100 % temporaire) | System Page ; Passive Abilities. |
| Loot Luck | `1 − (1 − chanceBase)^(1 + Loot Luck / 100)` | Loot Luck ; BSSwiki Stats. |
| Conversion instantanée unique | `1 − Π(1 − uᵢ)` (séquentielle) ; les variantes standards s'appliquent aussi séquentiellement au pollen restant | Instant Conversion ; BSSwiki Stats. |
| Nectar | `min + (max − min) × (t / 86400)^0,7` | Nectar (dataminé 19 déc. 2024). |
| Mutations | borne haute = `min + (max − min) × (niveau − 1) / 24` ; flat avant multiplicateurs, % après tous les autres modificateurs | Mutation ; BSSMeta (Mutations & Gifted). |

### Incertitudes restantes (documentées, non masquées)

- **Ordre de calcul de la capacité** : les ajouts plats sont supposés sommés avant le Capacity Multiplier (`ORDER_ASSUMPTION`).
- **Interpolation linéaire de la capacité de champ** en champ mixte : la wiki ne donne que des exemples 100 % monochromes.
- **4e stack de Field Boost** : le wiki cite à la fois « limite 400 % ou ×4 » et « 4 stacks » → facteur plafonné ×4.
- **Maxima de statistiques critiques** : la System Page (28 déc. 2026) cite des maxima hors défis/événements (Critical Chance 96 %, Critical Power 2 259 %, Super-Crit Chance 57 %, Super-Crit Power 2 190 %) mais la page Critical Hits et BSSwiki documentent des cumuls supérieurs (>100 % de Critical Chance, 2 558 % de Critical Power en Robo Bear Challenge, Super-Crit Chance 62–68 %, Super-Crit Power 2 378 %). Le moteur **n'applique aucun plafond de formule** sur ces statistiques ; ces valeurs sont documentaires.
- **Super Smoothie** : la page objet donne ×1,5 Convert Rate / +20 % IC / +6 % Crit, la page Buffs ×2 / +12 % / +7 % → divergence signalée dans la fiche « Consommables et buffs de boosting ».
- **Niveau des mobs** : fourchettes (ex. Mantis 4–6) ; le Combat Planner retient par défaut le niveau le plus haut, modifiable via le champ « Niveau du mob » ou `mobLevel` dans l'API.

### Autres conventions

- `Capacity Multiplier` et `Convert Rate` sont des facteurs : 200 % = ×2.
- Les valeurs `gatherAmount`/`convertAmount` des seeds sont celles du niveau 1 (modificateurs propres inclus) : ne pas les ré-appliquer.
- Plafonds appliqués par le moteur : défense 60 % (hors Emergency Coconut Shield) ; Critical/Super-Crit non plafonnés.
- Les arrondis d'affichage ne modifient pas les calculs ; le Combat Planner expose 4 décimales pour les dégâts par vague (utile quand la précision est faible).

---

## Optimiseur de ruche

> **Contrainte de jeu appliquée** : chaque **abeille Event** (Bear, Cobalt, Crimson, Digital, Festive, Gummy, Photon, Puppy, Tabby, Vicious, Windy) est **unique** — au maximum 1 exemplaire par ruche (BSSwiki Event Bees, 28 déc. 2026, fiche `event-bees`). L'optimiseur ne propose donc jamais 2 Festive Bee ou plus ; les autres raretés restent limitées par `maxPerType` (4 par défaut pour une demande « ruche méta »).

`shared/optimizer.ts` — recherche locale **multi-départ** déterministe, budget 6 500 évaluations :

1. **Montée gloutonne par emplacement** (coordinate ascent, 2 passes max) : pour chaque emplacement, essaie chaque candidat et garde le meilleur gain de score logarithmique multi-critères.
2. **Échanges de positions 2-opt** (2 passes max) : à composition constante, échange deux emplacements — les positions comptant pour les Hive Combos, cela peut activer (ou casser) un combo sans changer les abeilles.
3. **Amorces par Hive Combos** : pour chaque combo compatible avec la couleur, les candidats, `giftedAll`, `allowEvents`, `maxPerType` et la grille (positions exactes, sans rotation ni miroir, combos à mutation exclus), force les abeilles du combo sur la meilleure ruche courante, évalue l'amorce, puis affine les 2 meilleures avec les étapes 1–2.
4. **Attribution des changements** : la liste `changes` est la différence finale par emplacement ; chaque `gain` est un gain marginal exact (retrait de l'emplacement depuis l'état final, budget d'évaluation dédié).

Le résultat est le meilleur état rencontré (la ruche de départ est toujours incluse : le score ne peut pas se dégrader). `meta` expose `method`, `seedsTried`, `activeCombos`, `notGlobalOptimum: true`, la source et le statut (« estimation heuristique — non testée en jeu »). Les mutations ne sont pas modélisées et les combos exigeant une mutation sont ignorés.

---

## API HTTP

Base : `http://localhost:8787/api` — réponses JSON, erreurs `{ error }`, validation zod sur les POST.

### Lecture

| Route | Description |
| --- | --- |
| `GET /health` | État, mode agent, compteurs |
| `GET /overview` | Compteurs, statuts/catégories de fiches, presets, stuff par défaut, champs de référence, nectars, mutations, grille |
| `GET /knowledge?q=&category=&status=&limit=` | Liste / recherche hybride des fiches (plafond 250) |
| `GET /knowledge/:id` | Fiche complète (ex. `bee-tabby`, `critical-hits`, `blue-hive-mechanics`, `combos-attack`) |
| `GET /sources?q=&type=` | Sources (+ types disponibles) |
| `GET /bees?q=&color=&rarity=` · `/bees/:id?level=&gifted=` | Abeilles / stats simulées d'une abeille |
| `GET /fields` | Champs et pétales |
| `GET /equipment?q=&kind=` · `/equipment/:id` | Stuff |
| `GET /amulets` · `/amulets/:id` | Amulettes + Supreme Star Amulet |
| `GET /beequips` | Beequips + glossaire + sources des builds |
| `GET /combos?q=&group=&size=` · `/combos/:id` | Hive Combos |
| `GET /mobs` | Monstres et valeurs de PV possibles |
| `GET /quests` | PNJ et quêtes |
| `GET /items` · `GET /recipes` | Objets, recettes, coûts d'équipement |
| `GET /leveling` | Données de leveling |
| `GET /presets` | Presets de ruche et stuffs |
| `GET /meta/effect-modes` | Modes d'effets acceptés par le moteur |

### Calculs et plans (POST)

| Route | Corps (résumé) |
| --- | --- |
| `POST /calculate` | `{ cells, slots, loadout, fieldId, fieldBoostStacks, beeIndex?, extraEffects? }` |
| `POST /calculate/nectar` | `{ nectar, hours, planter? }` |
| `POST /optimize` | `{ color, objective, slots, level, giftedAll, allowEvents, maxPerType?, currentHive?, candidates?, loadout? }` |
| `POST /plan/leveling` | `{ beeId?, fromLevel, toLevel, currentBond?, treatPrice?, bondFromTreatsPct?, useGiftedPuppy? }` |
| `POST /plan/resources` | `{ target, owned?, honey?, craftDepth? }` |
| `POST /plan/quests` | `{ npc?, stage?, search?, field?, limit? }` |
| `POST /plan/combat` | `{ mob, cells, slots, loadout, fieldId?, targetHealth?, mobLevel? }` |
| `POST /compare` | `{ loadout, configs: [{ name, cells, slots, loadout, fieldId? }] }` — 2 à 8 configurations |
| `POST /chat` | `{ message, history?, context? }` — `context` : `{ cells, slots, loadout, fieldId }` |

---

## Commandes et scripts

| Commande | Effet |
| --- | --- |
| `npm run dev` | API (`tsx watch server/index.ts`) + Vite (port 5173, proxy `/api` → 8787) |
| `npm run dev:server` / `npm run dev:web` | Serveur ou frontend seul |
| `npm run seed` | Ré-ensemence `data/bss.db` (idempotent) |
| `npm run build` | Vérification TypeScript + build Vite dans `dist/` |
| `npm start` | Serveur Express + frontend compilé sur le port 8787 |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Suite Vitest |
| `npm run update:knowledge [-- --check \| --full]` | Valide les fiches puis met à jour `knowledge` / `knowledge_fts` / `sources` (ou valide seulement, ou ré-ensemence tout) |

### Pipeline de recherche (reproductible)

```bash
python scripts/research/fetch_bees.py        # télécharge les pages wiki des abeilles
python scripts/research/fetch_equipment.py   # télécharge les pages wiki d'équipement
python scripts/research/parse_bees.py        # -> data/seed/bees.raw.json
python scripts/research/build_seeds.py       # -> data/seed/*.json (tous les seeds normalisés, base de connaissances incluse)
npm run seed && npm run update:knowledge -- --check
```

Les artefacts bruts (JSON BSSMeta, HTML/JS de recherche, textes wiki, logs) sont rangés dans `research_raw/`, ignoré par git. `build_seeds.py` les y trouve automatiquement.

---

## Tests et vérifications

- **Vitest** : **13 fichiers, 168 tests** — formules (dont exemples System Page), effets, stats/ruche, combos, planificateurs, RAG, API, optimiseur (dont découverte d'un Hive Combo par les amorces), agent déterministe (FR/EN, discipline de données joueur), rendu Markdown, base de connaissances (structure, sources, couverture des 46 abeilles, fiches avancées, faits vérifiés), exemples documentés validés dans le moteur, **snapshot joueur BSS Player Snapshot v1** (parsing, mutations, stuff, positions exactes des Hive Combos, intégration chat/prompt).
- `npx tsc --noEmit` et `npm run build` passent sans erreur.
- `npm run update:knowledge -- --check` : 147 fiches, 138 sources, aucune erreur de validation.
- Interface vérifiée dans Chromium : les 14 pages, la Knowledge Base avec 147 fiches, la recherche, le Combat Planner (niveau de mob), le chat et les outils.

---

## Mettre à jour la base de connaissances

1. Sources de vérité :
   - fiches curées historiques : `scripts/research/knowledge_seed.py` (`KB`, `SOURCES`) ;
   - extension documentaire : `scripts/research/knowledge_ext_docs.py` (`EXTRA_SOURCES`, `CURATED`) et `knowledge_ext_docs2.py` (`CURATED_MORE`, `ENRICH`) ;
   - fiches dérivées : `scripts/research/knowledge_ext.py` (abeilles, équipements à passifs, groupes de combos, champs), générées depuis `data/seed/*.json`.
2. Régénérer : `python scripts/research/build_seeds.py`.
3. Valider : `npm run update:knowledge -- --check` — signale les champs manquants, identifiants dupliqués, sources sans URL, clés de source inconnues, statuts/confiances non reconnus.
4. Appliquer : `npm run seed` (tout) ou `npm run update:knowledge` (fiches + sources seulement).
5. Dates : collecte vérifiée le `2026-12-29` ; BSSwiki consulté le `2026-12-29` (pages éditées le `2026-12-28`) ; dates BSSMeta conservées (`2026-11-20` à `2026-11-26`, combos `2026-12-25`, Supreme Star `2026-11-24`, recettes revues le `2026-11-20`).

---

## Collecter les statistiques réelles du joueur (script Lua Roblox)

`scripts/roblox/collect_player_stats.lua` est un script Lua/Luau à exécuter côté client qui lit les données déjà exposées au joueur et produit un bloc **`=== BSS PLAYER SNAPSHOT v1 ===` … `=== END BSS PLAYER SNAPSHOT ===`** prêt à coller dans le chat.

- **Lu par le script** : ruche (`Workspace.Honeycombs[hive].Cells` : abeille, niveau, Gifted, mutation via la couleur du niveau ou les attributs, Beequip, verrou), stuff porté (Accessoires du personnage → `tool`, `bag`, `mask`, `leftGuard`, `rightGuard`, `belt`, `boots`), monnaie/sac (`Player.CoreStats`), buffs actifs (`ScreenGui.Bonuses`), stats du menu Système (`Menus.Children.System`, si ouvert), inventaire (`BackpackGui`, si ouvert), popup d'abeille, attributs du joueur / personnage / ruche.
- **Sortie** : console + presse-papiers (`setclipboard` si disponible) + fichier `bss_player_snapshot.txt` (si `writefile` existe) + fenêtre avec bouton « Copier le snapshot ».
- **Mode d'emploi** : ouvrir le menu Système (engrenage) et éventuellement le Backpack, lancer le script, coller le bloc dans le chat puis poser la question (ex. « Optimise ma ruche Blue pour le miel »). Sans question, le bloc seul déclenche le calcul de la ruche.
- **Côté application** : `server/agent/player-snapshot.ts` sépare le bloc de la question, résout les abeilles, niveaux, mutations et équipements, puis fusionne ruche + stuff dans le contexte du chat **en conservant les coordonnées `c/r`** (les Hive Combos sont donc détectés comme dans le Hive Builder). Les stats brutes, buffs, objets et attributs sont transmis au prompt LLM et rappelés dans la réponse déterministe sous « Données du joueur lues dans le snapshot ». Les mutations dont la valeur n'est pas lisible (couleur seule) sont signalées sans être inventées ; de même, si le stuff n'est pas détecté, aucun stuff par défaut n'est supposé.
- **Import dans l'interface** : bouton « Importer un snapshot » (barre supérieure, accueil ou chat) → `POST /api/snapshot/parse` remplit la ruche (50 abeilles, niveaux, Gifted, mutations chiffrées, positions exactes), le stuff, le champ, et enregistre un **profil joueur local** (localStorage) avec les **stats structurées de la System Page** (`parseSystemStats` : Conversion, Criticals, Pollen By Color/Source, Instant Conversion, Honey, Attack, Goo, Capacity, Hive Totals). Le chat joint automatiquement le snapshot au message (option « Joindre mon snapshot »).
- **Amulettes** : le script Lua ne lit pas les amulettes (non exposées côté client dans une forme exploitable ; leurs bonus sont déjà comptés dans les totaux de la System Page). La modale d'import contient un champ **Amulettes** (nom exact + stats affichées en jeu, une par ligne) stocké dans le profil local et transmis à chaque message (`playerAmulets`). L'IA déterministe comme le prompt LLM refusent d'inventer des amulettes : sans saisie, ils expliquent la limite et demandent la liste.
- **Analyse déterministe** : la question « Analyse ma ruche : forces, faiblesses, prochaines étapes » confronte le calcul ruche + stuff aux stats en jeu (qui font foi) et signale les manques réels (mutations sans valeur, beequips non modélisés, champ absent).
- Détails et limites : `scripts/roblox/README.md`.

Exemple minimal de bloc (extrait) :

```text
=== BSS PLAYER SNAPSHOT v1 ===
player=Masterludii0
hive_slots=50
currency_honey=123456789012
STUFF tool=dark-scythe bag=coconut-canister mask=demon-mask leftGuard=crimson-guard rightGuard=cobalt-guard belt=coconut-belt boots=gummy-boots
HIVE_CELL c=1 r=1 bee=tadpole name=Tadpole level=12 gifted=1 mutation=- mutation_value=- beequip=- radioactive=0
RAW_STATS White Pollen
RAW_STATS 350%
=== END BSS PLAYER SNAPSHOT ===
```

---

## Site web : interface, Vercel et GitHub

- **Interface** : page d'accueil (hero, profil joueur, chiffres de la base, fonctionnalités, étapes), navigation par groupes, barre supérieure avec **pastille profil** et bouton **Importer un snapshot**, modale d'import (coller → analyser → résumé + métriques + avertissements), chat avec actions rapides (« Analyser ma ruche », « Optimiser pour le miel », « Hive Combos actifs »), 14 outils. Design sombre doré, responsive mobile/desktop, police Sora/Inter, favicon et métadonnées de partage.
- **GitHub** : dépôt public [`Masterludii0/bee-swarm-intelligence`](https://github.com/Masterludii0/bee-swarm-intelligence).
- **Vercel** : site en production sur <https://bee-swarm-intelligence.vercel.app>. Configuration dans `vercel.json` :
  - frontend Vite statique (`dist/`), navigation par hash (`#/page`) donc aucune réécriture SPA nécessaire ;
  - toutes les routes `/api/*` sont réécrites vers une **fonction serverless unique** `api/index.js`, générée par `scripts/build-api.mjs` (esbuild) depuis `scripts/vercel-entry.ts` — nécessaire car Vercel ne transpile pas les imports `.ts` relatifs hors du bundle ;
  - base **SQLite en mémoire** (`BSS_DB_PATH=:memory:`), ensemencée depuis `data/seed/**` à chaque démarrage à froid (`includeFiles`), donc aucun stockage persistant requis ;
  - variables d'environnement de production : `LLM_BASE_URL` (OpenRouter), `LLM_API_KEY` (clé gratuite OpenRouter), `LLM_MODEL` (`nvidia/nemotron-3-ultra-550b-a55b:free`), `LLM_TIMEOUT_MS=60000`.
- **Déploiement** : `npx vercel --prod --yes` (CLI connectée au compte `masterludii0`). Le build exécute `tsc --noEmit && vite build && node scripts/build-api.mjs`. En local, le site reste servi par `npm start` sur `http://localhost:8787`.
- **Mode LLM** : le prompt système liste désormais les cellules de la ruche (coordonnées, abeille, niveau, Gifted, mutation) pour que le modèle puisse appeler `calculate_hive`/`optimize_hive` avec les vraies données, et les stats System Page sont injectées comme référence. En cas d'erreur/limite du fournisseur gratuit, repli automatique sur le moteur déterministe (réponse exacte).

---

## Version locale personnelle pour OpenCode (PC)

En plus du site, une intégration **OpenCode** personnelle est disponible sur ce PC (agent `bss-expert`, commandes `/bss*`, serveur MCP local `bss` avec 12 outils) :

- **Serveur MCP** `scripts/mcp-bss.ts` → bundle autonome `scripts/mcp/bss-mcp.mjs` (`npm run build:mcp`) : base SQLite en mémoire depuis `data/seed` (147 fiches / 138 sources), **profil joueur local** `data/player/snapshot.txt` (+ `data/player/amulets.txt`, ignorés par Git), outils `bss_get_player_profile`, `bss_parse_player_snapshot`, `bss_search_knowledge`, `bss_lookup_entity`, `bss_list_valid_bees`, `bss_calculate_hive`, `bss_optimize_hive`, `bss_plan_combat`, `bss_plan_leveling`, `bss_plan_resources`, `bss_plan_quests`, `bss_calculate_nectar`.
- **Agent OpenCode** `~/.config/opencode/agents/bss-expert.md` (mode primaire, lecture seule, prompt d'expert BSS : outils obligatoires, ids valides uniquement, Event uniques, System Page = référence, procédure de recherche méta) et **commandes** `/bss`, `/bss-analyse`, `/bss-meta`, `/bss-calcule`, `/bss-snapshot`, `/bss-combat` dans `~/.config/opencode/commands/`. Sources versionnées dans `integrations/opencode/`.
- **Config MCP** ajoutée dans `~/.config/opencode/opencode.json` (`mcp.servers.bss`, `codemode: false`, `protocol: legacy`). Vérifié : `mcp list` → `bss connected`, agent `bss-expert` et commandes chargés.
- Détails et réinstallation : `integrations/opencode/README.md`.

---

## Limites connues

- **Incertitudes documentées** (voir section moteur) : ordre de calcul de la capacité, interpolation linéaire de la capacité de champ, 4e stack de Field Boost, maxima de critiques qui varient selon les pages, valeurs divergentes du Super Smoothie, fourchettes de niveau des mobs.
- **Optimiseur** : heuristique multi-départ bornée (6 500 évaluations), non globale ; ne modélise ni mutations, ni récompenses de découverte, ni revenus réels (score logarithmique).
- **Combat** : ne modélise ni capacités, ni invocations, ni dégâts de zone, ni soins, ni cadence d'attaque ; l'espérance inclut critiques et Super-Crits mais pas le pollen Super-Crit converti instantanément.
- **Hive Combos, presets, builds de beequips, amulettes, guides de builds** : recommandations communautaires (expérimental / dérivé), non testées en jeu par l'outil ; les effets de combos non numériques restent descriptifs.
- **Recherche RAG** : sans embeddings distants, elle reste lexicale (BM25 + recouvrement de termes + synonymes) ; les paraphrases éloignées peuvent échapper au classement.
- **Fiches d'abeilles générées** : les statistiques et capacités viennent des pages wiki (niveau 1, modificateurs propres inclus) ; elles ne remplacent pas une vérification en jeu après une mise à jour du jeu.
