# Version locale personnelle pour OpenCode (PC d'Ethanaël)

Cette intégration installe un **expert Bee Swarm Simulator personnel** dans OpenCode, adossé au moteur
déterministe et à la base sourcée du projet, avec accès au **profil joueur local** (snapshot + amulettes).
Aucun appel réseau n'est nécessaire : la base SQLite tourne en mémoire à partir de `data/seed`.

## Ce qui est installé (global, pour tous les projets OpenCode)

| Élément | Chemin |
| --- | --- |
| Agent primaire `bss-expert` | `~/.config/opencode/agents/bss-expert.md` |
| Commandes `/bss*` | `~/.config/opencode/commands/bss*.md` |
| Serveur MCP local `bss` | `~/.config/opencode/opencode.json` → `mcp.servers.bss` |

Copies versionnées dans ce dépôt : `integrations/opencode/agents/` et `integrations/opencode/commands/`.

### Serveur MCP `bss`

- Binaire autonome : `scripts/mcp/bss-mcp.mjs` (généré par `npm run build:mcp` depuis `scripts/mcp-bss.ts`).
- Config OpenCode : `type: local`, `codemode: false` (outils directs `bss_*`), `protocol: legacy`.
- Outils exposés (12) :
  - `bss_get_player_profile` — lit `data/player/snapshot.txt` + `data/player/amulets.txt`
  - `bss_parse_player_snapshot(text, save)` — analyse / enregistre un snapshot collé
  - `bss_search_knowledge(query, limit)` — RAG sourcé (147 fiches, 138 sources)
  - `bss_lookup_entity(type, name)` — fiche exacte (abeille, équipement, combo, champ, mob, amulette, beequip)
  - `bss_list_valid_bees(...)` — les 46 abeilles valides (anti-hallucination)
  - `bss_calculate_hive(bees?, fieldId?, fieldBoostStacks?, loadout?)` — sans `bees` : ruche du snapshot
  - `bss_optimize_hive(color?, objective?, slots?, level?, giftedAll?, maxPerType?, allowEvents?, currentHive?, candidates?)`
  - `bss_plan_combat`, `bss_plan_leveling`, `bss_plan_resources`, `bss_plan_quests`, `bss_calculate_nectar`

## Profil joueur local

- `data/player/snapshot.txt` : bloc `BSS PLAYER SNAPSHOT v1` (créé par le script Lua
  `scripts/roblox/collect_player_stats.lua`). À mettre à jour en collant un nouveau bloc via
  `/bss-snapshot <bloc>` ou en remplaçant le fichier.
- `data/player/amulets.txt` : une amulette par ligne, saisie manuelle (le script ne lit pas les amulettes ;
  leurs bonus sont déjà dans les stats System Page). Exemple :
  `Moon Amulet : +6% Honey Per Pollen, +180 000 Capacity`.
- Ces deux fichiers sont **ignorés par Git** (profil personnel, jamais poussé sur GitHub).

## Utilisation dans OpenCode

- Choisir l'agent **BSS Expert** (`bss-expert`) dans le sélecteur d'agents, ou lancer une commande :
  - `/bss <question>` — demande libre ;
  - `/bss-analyse` — analyse complète de la ruche (forces, faiblesses, combos, étapes) ;
  - `/bss-meta rouge miel` — recherche approfondie + vraie ruche méta (couleur, objectif) ;
  - `/bss-calcule` — stats de la ruche actuelle + comparaison System Page ;
  - `/bss-snapshot <bloc>` — enregistrer un nouveau snapshot ;
  - `/bss-combat <mob>` — plan de combat.
- L'agent peut aussi utiliser le serveur `browse` (Brave connecté) pour consulter en direct
  `beeswarmsimulatorwiki.com`, `bsswiki.org` ou `bssmeta.org` si un fait manque dans la base locale.

## Réinstaller sur ce PC

1. `npm install` puis `npm run build:mcp` dans `bee-swarm-intelligence`.
2. Copier `integrations/opencode/agents/bss-expert.md` vers `~/.config/opencode/agents/` et
   `integrations/opencode/commands/*.md` vers `~/.config/opencode/commands/`.
3. Dans `~/.config/opencode/opencode.json`, ajouter sous `mcp.servers` :

```json
"bss": {
  "type": "local",
  "command": ["C:\\Program Files\\nodejs\\node.exe", "G:\\Documents\\Projet par défaut\\bee-swarm-intelligence\\scripts\\mcp\\bss-mcp.mjs"],
  "cwd": "G:\\Documents\\Projet par défaut\\bee-swarm-intelligence",
  "environment": {
    "BSS_SNAPSHOT_FILE": "G:\\Documents\\Projet par défaut\\bee-swarm-intelligence\\data\\player\\snapshot.txt",
    "BSS_AMULETS_FILE": "G:\\Documents\\Projet par défaut\\bee-swarm-intelligence\\data\\player\\amulets.txt"
  },
  "pool": true,
  "codemode": false,
  "protocol": "legacy"
}
```

4. Vérifier : `opencode-cli mcp list` (ou `/mcps` dans OpenCode) → `bss connected`.
