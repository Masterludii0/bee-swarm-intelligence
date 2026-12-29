"""Compléments documentaires : mécaniques de builds colorés, comparaison, mutations,
et enrichissements des fiches existantes (audit du 2026-12-29)."""
from __future__ import annotations

F = lambda name, expression, note=None: (name, expression, note)
V = lambda label, value: (label, value)

# ============================================================================
# Nouvelles fiches curées (builds et stratégie)
# ============================================================================

CURATED_MORE: list[dict] = [
    {
        "id": "event-bees",
        "name": "Abeilles Event (Event Bees) — une seule copie par ruche",
        "category": "Abeilles",
        "summary": "11 abeilles Event (7 Colorless, 2 Red, 2 Blue) : chaque ruche ne peut contenir qu'UNE seule copie d'une abeille Event donnée. Impossible d'avoir 2 Festive Bee, 2 Tabby Bee, etc.",
        "description": "Les abeilles Event forment une rareté à part : 11 types (Bear, Cobalt, Crimson, Digital, Festive, Gummy, Photon, Puppy, Tabby, Vicious, Windy). Elles s'obtiennent uniquement via leur Event Bee Egg (Ticket Tent, quêtes, boutiques, Robux) et jamais via une Royal Jelly ou un œuf classique. Règle de jeu essentielle pour toute composition de ruche : chaque ruche ne peut détenir qu'au plus un exemplaire de chaque abeille Event (BSSwiki Event Bees, 28 déc. 2026 : « Each hive may hold at most one copy of any given Event bee »). Les autres raretés (Common, Rare, Epic, Legendary, Mythic) peuvent être dupliquées ; leur Gifted Hive Bonus ne se cumule toutefois qu'une fois par type.",
        "howItWorks": "Obtenir un Event Bee Egg débloque de façon permanente une Event Bee Jelly réutilisable dans l'inventaire, ce qui permet de récupérer l'abeille si elle est transformée (la transformation réinitialise Gifted et mutation). Comme les Event bees n'ont pas de friandise préférée, elles ne deviennent Gifted que via Star Treat (100 %), Gingerbread Bear (1 %) ou Aged Gingerbread Bear (1,1 %).",
        "stats": [
            "Total : 11 abeilles Event — 7 Colorless (Bear, Digital, Gummy, Photon, Puppy, Tabby, Windy), 2 Red (Crimson, Festive), 2 Blue (Cobalt, Vicious)",
            "Maximum par ruche : 1 exemplaire de chaque abeille Event",
            "Obtention : Event Bee Egg (Ticket Tent, quêtes, boutiques, Robux) — jamais en Royal Jelly classique",
            "Gifted : Star Treat 100 %, Gingerbread Bear 1 %, Aged Gingerbread Bear 1,1 % uniquement",
        ],
        "values": [
            V("Abeilles Event (ids)", "bear, cobalt, crimson, digital, festive, gummy, photon, puppy, tabby, vicious, windy"),
            V("Ticket Tent", "Cobalt 250 Tickets · Crimson 250 Tickets · Festive 500 Tickets · Photon 500 Tickets · Puppy 500 Tickets · Tabby 500 Tickets"),
            V("Hors Ticket Tent", "Bear (Robux 800 ou Voucher) · Gummy (2 500 Gumdrops) · Vicious (250 Stingers) · Windy (Spirit Petal + Cloud Vials) · Digital (Robo Bear's Shop, Diamond Cog Amulet)"),
            V("First Edition", "7 Event bees (Bear, Tabby, Gummy, Puppy, Festive, Windy, Digital) ; purement cosmétique, aucun effet sur les stats"),
        ],
        "conditions": [
            "Une seule copie par abeille Event et par ruche : une composition avec 2 Festive Bee (ou 2 de n'importe quelle Event bee) est impossible en jeu.",
            "Les Event bees ne sortent pas des Royal Jellies ni des œufs classiques.",
        ],
        "restrictions": [
            "Ne jamais proposer plus d'un exemplaire d'une abeille Event dans une ruche (contrairement aux Mythic/Legendary/Epic/Rare/Common qui peuvent être dupliquées).",
            "Transformer une Event bee avec une Royal Jelly/œuf réinitialise son statut Gifted et sa mutation (la Jelly permet de la remettre).",
            "Les Event bees Gifted ne donnent leur Gifted Hive Bonus qu'une fois par type, comme toutes les abeilles.",
        ],
        "interactions": [
            "Les Event bees Gifted comptent dans les bonus de ruche uniques (ex. Tabby +50 % Critical Power, Bear +10 % Pollen, Festive ×1,25 Convert Rate at Hive).",
            "Les Hive Combos BSSMeta peuvent exiger une abeille Event précise (une seule case à occuper par type Event).",
            "Le passif « Furry Friends » ou d'autres effets « Event Bee Pollen » s'appliquent aux abeilles Event.",
        ],
        "examples": [
            "Ruche avec Festive Bee : au maximum 1 Festive (Gifted ou non) ; les 49 autres cases doivent être d'autres types (Spicy, Precise, Vector, etc.).",
            "Une ruche listant 36 × Festive Bee est invalide : le jeu plafonne chaque abeille Event à 1 exemplaire par ruche.",
        ],
        "sources": ["bsswiki.event-bees", "wiki.hive", "wiki.gifted"],
        "status": "confirmé",
        "confidence": "élevée",
        "tags": ["event", "event bee", "unicité", "festive", "tabby", "gummy", "bear", "windy", "vicious", "digital", "puppy", "photon", "cobalt", "crimson", "rule"],
    },
    {
        "id": "blue-hive-mechanics",
        "name": "Mécanique avancée de la ruche Blue : Balloon Blessing, Bubble Bloat et Pop Star",
        "category": "Progression",
        "summary": "Blue repose sur Buoyant/Tadpole (ballons, grenouilles, Baby Love), Diamond (Honey Gift+, Shimmering Honey), Bubble/Frosty/Bucko (Blue Boosts), Music (Focus/Melody) et Pop Star → Bubble Bloat → Diamond Mask/Tide Popper.",
        "description": "La ruche Blue (recommandée en premier par les guides BSSMeta) est la moins chère à jouer et la plus régulière. Elle gagne du miel en convertissant à la ruche avec un Convert Rate at Hive et une Blue Field Capacity très élevés (Bubble Bloat) tout en accumulant des Balloon Blessing qui augmentent la capacité (jusqu'à ×4) et le Honey at Hive (jusqu'à ×2,5).",
        "howItWorks": "Boucle de jeu : les Buoyant Bees gonflent les ballons (Inflate Balloons, Surprise Party si Gifted) et augmentent la capacité ; les Tadpole Bees posent des Blue Boosts et invoquent des grenouilles qui font des bulles (Gathering Bubbles+ : 65 % de chance, 85 % si Gifted) ; les Diamond Bees posent des Blue Boosts, donnent des Honey Gift+ (250 × niveau²) et Shimmering Honey (+25 % de miel à la ruche, +2,5 % par niveau, doublé si Gifted) ; Bubble et Frosty Bees lancent des Blue Bombs (Bubble : 35 % / 50 % Gifted de bulles en collectant). Pop Star (SSA) déclenche Bubble Bloat (×1 Blue Field Capacity et ×1 Hive Convert Rate par stack, jusqu'à ×6, 2,5 h) et une aura de Blue Pollen (×2, jusqu'à ×4,5 en éclatant des bulles). Le Diamond Mask ajoute Diamond Drain (conversion + pollinisation bleue) et de l'Instant Blue Conversion ; le Tide Popper transforme les bulles éclatées en Tide Power (vitesse d'outil ×1,01 par stack, jusqu'à ×2,5) et en Tide Blessing (jusqu'à +20 % Blue Pollen, Honey from Tokens, Hive Convert Rate, Bee Gather et Tool Pollen). Les Music Bees fournissent Focus (+3 % crit/stack) et Melody (+100 % Critical Power).",
        "stats": [
            "Balloon Blessing : ×1,03 Capacity et ×1,015 Honey at Hive par stack ; max ×4 et ×2,5 ; 1 h (durée cumulable)",
            "Bubble Bloat : ×1 Blue Field Capacity et ×1 Hive Convert Rate par stack, max ×6, jusqu'à 2,5 h",
            "Pop Star : +×1,25 Blue Field Capacity permanent ; aura 45 s : 10 % Instant Blue Conversion, ×2 → ×4,5 Blue Pollen",
            "Tide Power : ×1,01 Collector Tool Speed par stack, max ×2,50 ; Tide Blessing : +1 % par stack jusqu'à +20 % (5 stats bleues), +3 s par ballon touché (+6 s ballon doré)",
            "Diamond Bee Shimmering Honey : +25 % de miel à la ruche (+2,5 % par niveau), ×2 si Gifted",
            "Buoyant Gifted : Surprise Party (ballons dorés + tokens) ; Balloon Enthusiast : ×3 convert amount depuis les ballons, attaque ×3 avec Balloon Blessing",
            "Tadpole Gifted : Baby Love (+×2 pollen, +50 % Loot Luck) ; grenouille : 5× l'attaque de la Tadpole",
        ],
        "formulas": [
            F("Balloon Blessing", "Capacity ×1,03 par stack (max ×4) ; Honey at Hive ×1,015 par stack (max ×2,5)", "Buffs & Debuffs (16 déc. 2026) ; obtenu en convertissant complètement un ballon à la ruche."),
            F("Bubble Bloat", "Blue Field Capacity ×1 par stack, Hive Convert Rate ×1 par stack ; plafond ×6", "Chaque bulle éclatée pendant Pop Star ajoute 1 stack (+4 s ; bulle dorée +6 s ; bulle d'autrui +1 s)."),
            F("Diamond Bee (Shimmering Honey)", "Miel à la ruche × (1 + 0,25 + 0,025 × (niveau − 1)) ; ×2 si Gifted", "Description de capacité (wiki)."),
            F("Gathering Bubbles", "Bubble Bee : 35 % (50 % Gifted) ; Tadpole Bee : 65 % (85 % Gifted) ; pollen de bulle : 4 rouge / 6 blanc / 8 bleu × (1 + 15 % par type d'abeille bleue Gifted + 5 % par niveau) sur 29 fleurs", "Passive Abilities."),
        ],
        "values": [
            V("Cœur de ruche (guides 2026)", "15–18 Buoyant, 7–10 Tadpole, 3–4 Music, puis 4 → 10–13 Diamond selon Balloon Blessing ; 1 de chaque support (Ninja, Bubble, Bucko, Commander, Frosty…)"),
            V("Ruche No Alts Full-Dia (BSGH, avant combos)", "15 Buoyant, 8 Tadpole, 10 Diamond, 3 Music + 1 de chacun de 14 autres types, tout Gifted"),
            V("Nouvelle ruche avec Hive Combos (26 déc. 2026)", "4 Music et Frosty remplacent Commander et Looker ; combos Emboldening Song (+25 % Capacity quand Melody est actif), True Blue (+10 % Blue Pollen, Blue Bomb Pollen, Blue Field Capacity), Hyper Pop (Melody fait apparaître 2 bulles, plus de Bubble Pollen), Furry Friends (+10 % Capacity, +10 % Event Bee Pollen ; mutation Energy requise sur Stubborn, Tadpole, Music Gifted)"),
            V("Stuff clé", "Diamond Mask, Tide Popper (plus tard), Coconut Belt/Coconut Clogs ; SSA Pop Star + Star Shower (Pop Shower) ou Pop Star + Guiding Star (Pop Guiding)"),
            V("Prérequis", "Balloon Blessing ~65× pour Semi-Diamond, ~80× pour No Alts Full-Dia ; 2 comptes Tadpole pour la version Glitter Extend ; 500 Blue + 500 White Drives et 70–80 Glitched Drives pour Digital Bee"),
        ],
        "multipliers": ["Bubble Bloat : ×6 max (facteur)", "Pop Star : ×4,5 Blue Pollen max", "Balloon Blessing : ×4 Capacity, ×2,5 Honey at Hive max"],
        "conditions": ["Le Balloon Blessing monte à chaque ballon entièrement converti à la ruche (1 h, cumulable).", "Bubble Bloat ne s'obtient qu'en éclatant des bulles pendant Pop Star.", "Les Tadpole Bees invoquent des grenouilles qui ne consomment pas d'énergie et ignorent la précision."],
        "interactions": ["Tide Popper + Pop Star/Bubble Bloat + Diamond Mask : bulles → Bubble Bloat + Tide Power + Diamond Drain.", "Buoyant Bees + Diamond Bees : plus de Balloon Blessing augmente la capacité, donc la valeur des ballons et des Diamond Bees.", "Music Bees + Pop Star : Focus/Melody alimentent les critiques pendant les fenêtres de boost."],
        "synergies": ["Buoyant + Tadpole + Diamond", "Music + Frosty + Bubble (Blue Boosts/Bubbles)", "Tide Popper + Pop Star", "Diamond Mask + Diamond Bee"],
        "restrictions": ["Ruche coûteuse en Gifted et en Balloon Blessing pour performer.", "La nouvelle ruche à combos (Dec 25–26, 2026) n'est pas testée en profondeur ; ne pas la copier 1:1."],
        "examples": ["Bubble Bloat ×6 + Diamond Mask + Tide Popper : capacité de champ bleue ×6 et Convert Rate at Hive ×6 avant les autres multiplicateurs.", "Un Balloon convertit à la ruche avec 30 stacks de Balloon Blessing : Capacity ×1,03³⁰ plafonnée ×4 et Honey at Hive ×1,015³⁰ plafonné ×2,5."],
        "sources": ["bssmeta.hive-meta", "bssmeta.hive-builds", "bssmeta.boosting", "wiki.buffs", "wiki.passives", "wiki.gear.diamond-mask", "wiki.gear.tide-popper", "wiki.gear.coconut-belt"],
        "status": "expérimental", "confidence": "moyenne", "tags": ["blue", "méta", "balloon blessing", "pop star", "bubble bloat", "tide popper"],
    },
    {
        "id": "red-hive-mechanics",
        "name": "Mécanique avancée de la ruche Red : Scorching Star, Dark Heat et précision",
        "category": "Progression",
        "summary": "Red combine Precise (Target Practice, Sniper, Precision, Precise Mark), Spicy (Inferno, Rage, Flame Fuel), Vector (Triangulate, Marks), Digital (Glitch, Drives), Scorching Star + Star Saw et Dark Scythe (Dark Heat).",
        "description": "La ruche Red est destinée aux joueurs qui aiment booster activement et combattre les boss. Les guides la jugent chère (Red Extract, Stingers) et exigente : niveau 20, SSA Scorching Star + Star Saw, Dark Scythe, Digital Bee avec 500 drives rouges et 500 blanches, au moins un alt Fuzzy.",
        "howItWorks": "Spicy Bees génèrent un anneau de 6 flammes (Inferno) et 2 Fire Bees temporaires, ainsi que Rage (+1 attaque par stack, 4 stacks) ; le Flame Fuel Gifted prolonge les flammes de 50 % et convertit instantanément 50 000 pollen + (10 + 5 % par stack de Field Boost) % du Convert Amount à la ruche. Precise Bees posent Target Practice : 3 cibles (dont la cible violette « la plus lointaine »), donnant Precision (+2 % Super-Crit Chance par stack, 10 stacks) et Precise Mark (+7 % Critical Chance et +7 % Super-Crit Chance par stack, 3 stacks). Le passif Sniper de Precise Bee inflige ×2 dégâts, calcule la précision comme si l'abeille avait 1 niveau de plus (2 si Gifted), avec un minimum de 5 %, et chaque critique réduit sa recharge de 50 % (75 % pour un Super-Crit). Vector Bees posent Pollen Mark+ (+50 % pollen dans la zone, 3 stacks) et Triangulate (collecte les tokens et le pollen dans un triangle). Scorching Star (aura 45 s, tous les 30 boost tokens) donne 50 % Instant Flame Conversion, ×2 Red Pollen et Convert Rate, +5 Conversion Links ; près des flammes, l'aura monte jusqu'à ×5 et +30 Conversion Links, puis convertit tout le sac à la fin. Le Dark Scythe transforme les flammes en Dark Flames : chaque Dark Flame donne Dark Heat (+10 % Instant Red Ability Conversion et ×1,05 Super-Crit Power, chaque flamme supplémentaire ajoute +1 % et ×0,05, plafond ×6 et 109 %) et les Dark Flames font pousser les Scorching Stars 33 % plus vite. Star Saw (après 3 Stingers, le 3e remboursé) attaque pendant 30 s.",
        "stats": [
            "Scorching Star : +×1,25 Red Field Capacity permanent ; 45 s : 50 % Instant Flame Conversion, +5 Conversion Links, ×2 Red Pollen et Convert Rate (max ×5 et +30 liens près des flammes)",
            "Dark Heat : +10 % Instant Red Ability Conversion et ×1,05 Super-Crit Power par Dark Flame, chaque flamme additionnelle +1 % et ×0,05 ; plafond ×6 et 109 %",
            "Inferno (Spicy) : 6 flammes + 2 Fire Bees (15 s + 1 s/niveau) ; Flame Fuel (Gifted, 15 s) : flammes +50 % de durée et conversion instantanée de 50 000 + (10 + 5 % par stack de Field Boost) % du Convert Amount à la ruche",
            "Target Practice (Precise) : Precision +2 % Super-Crit Chance/stack (max +20 %, 1 min) ; Precise Mark +7 % Critical Chance et +7 % Super-Crit Chance/stack (max 3 stacks, +21 % chacun)",
            "Sniper (Precise) : ×2 dégâts, précision +1 niveau (+2 si Gifted), minimum 5 % ; critique → recharge ÷2, Super-Crit → recharge ÷4",
            "Rage : +1 Bee Attack par stack (4 stacks max), 45 s ; Rage Gifted (+10 % Bee Attack) depuis le 23 mai 2024",
            "Digital Bee : Glitch (corruption 20 s + 1 s/niveau), Mind Hack (stun 3 s, +25 % de dégâts subis +0,1 % par Glitched Drive), Drives ; Field Corruption +8–20 % de duplication",
            "Star Saw : 30 s après 3 Stingers (3e remboursé) ; 15 % du Total Attack par tick, 3 pollen (+0,5/100 Total Attack) sur 5 fleurs 10×/s",
        ],
        "formulas": [
            F("Dark Heat", "Super-Crit Power × (1,05 + 0,05 × (nombre de Dark Flames − 1)), plafonné à ×6 ; Instant Red Ability Conversion = +10 % + 1 % × (flammes − 1), plafonné à 109 %", "Wiki Dark Scythe ; Buffs & Debuffs."),
            F("Flame Fuel (Gifted Spicy)", "Conversion instantanée = 50 000 + (0,10 + 0,05 × stacks de Field Boost) × Convert Amount à la ruche", "Description de capacité (wiki) ; « 10 + 5 per Field Boost stack »."),
            F("Rage", "Bee Attack +1 × stacks (max 4) ; Rage Bee Gifted : +10 % Bee Attack", "Buffs & Debuffs ; BSSwiki Bee Attack."),
            F("Star Saw", "Dégâts par tick = 15 % × Total Attack ; pollen par tick = 3 + 0,5 × (Total Attack / 100) sur 5 fleurs, 10 ticks/s", "Passive Abilities."),
        ],
        "values": [
            V("Starter Hive (BSGH Red)", "11 Precise, 11 Spicy, 9 Vector, 3 Carpenter, 2 Tadpole, 2 Baby, 2 Riley + 1 de chacun de 10 autres types"),
            V("Endgame", "12 Spicy, 11 Vector, 1 Carpenter, Commander à la place de Lion et Shocked"),
            V("Prérequis", "Niveau 20+, SSA 5/5 Scorching Star + Star Saw, Dark Scythe, Digital Bee avec 500 Red et 500 White Drives, ≥ 1 compte alternatif Fuzzy ; sans alt, le guide juge Red peu efficace"),
            V("Stuff clé", "Demon Mask, Dark Scythe, Riley/Crimson Guard (crit), Cobalt Guard (+100 % Critical Power), Stingers"),
        ],
        "multipliers": ["Dark Heat : ×6 Super-Crit Power max", "Scorching Star : ×5 Red Pollen et Convert Rate max", "Star Saw : 15 % du Total Attack par tick"],
        "conditions": ["Dark Heat exige que les Dark Flames restent actifs ; chaque flamme donne le buff même sans la toucher.", "Scorching Star grandit plus vite près des flammes et des Dark Flames.", "Le Dark Scythe collecte les flammes (trajectoire de scoop) pour les convertir en Dark Flames."],
        "interactions": ["Dark Scythe + Spicy/Inferno + Scorching Star : boucle flammes → Dark Heat → Super-Crit Power + croissance accélérée.", "Precise + Tabby Gifted + Cobalt Guard + Crimson Guard : critiques et Super-Crits.", "Stinger + Star Saw : 3 Stingers déclenchent le saw (le 3e remboursé)."],
        "synergies": ["Scorching Star + Star Saw", "Precise + Spicy + Vector", "Dark Scythe + Demon Mask + Fire Mask", "Digital Bee + Drives"],
        "restrictions": ["Très cher : Red Extract, Stingers, Pain Tools.", "Le guide BSGH Red est partiellement daté ; recouper avec les notes Meta Bee."],
        "examples": ["6 Dark Flames : Dark Heat = ×(1,05 + 0,25) = ×1,30 Super-Crit Power et +15 % Instant Red Ability Conversion.", "Aura Scorching Star avec 6 flammes proches : monte progressivement vers ×5 Red Pollen / Convert Rate et 30 Conversion Links."],
        "sources": ["bssmeta.hive-meta", "bssmeta.hive-builds", "bssmeta.boosting", "wiki.buffs", "wiki.gear.dark-scythe", "wiki.gear.demon-mask", "wiki.passives", "bsswiki.critical"],
        "status": "expérimental", "confidence": "moyenne", "tags": ["red", "méta", "scorching star", "dark heat", "precise", "spicy", "vector"],
    },
    {
        "id": "white-hive-mechanics",
        "name": "Mécanique avancée de la ruche White : Goo, Gummy Star et Gummyballer",
        "category": "Progression",
        "summary": "White (endgame, la plus chère) combine 18–19 Vector, 7–8 Precise, 4–5 Baby (Baby Love), des supports (Honey, Carpenter, Digital, Photon…), Gummyballer, Gummy Mask, Coconut Belt et Gummy Star → goo massif et pics de miel.",
        "description": "La ruche White est réservée aux joueurs de fin de jeu disposant d'environ 2 Qd de miel et d'au moins 2 comptes alternatifs. Elle produit les plus gros pics de miel pendant les boosts grâce au goo, au Gummyballer et à Gummy Star, mais ne pardonne pas l'improvisation : ne pas en faire sa première ruche colorée.",
        "howItWorks": "Les 18–19 Vector Bees posent des Pollen Mark+ (+50 % pollen dans la zone, jusqu'à 3 stacks) et triangulent le champ ; les 7–8 Precise Bees ajoutent Precision, Precise Mark et Sniper ; 4–5 Baby Bees entretiennent Baby Love (+×2 pollen, +50 % Loot Luck). Le Gummyballer récolte le goo (et le consomme) : il gagne le buff Gummyball (×1,01 White Pollen par stack, max ×1,1, 12 s) et le Gummyball Combo (+1 stack à +30 par objet touché : 2 par mur de champ, 1 par token d'ability, 3 par honey token, 8 par mark, 30 par precise mark ; ×1,1 White Pollen et ×1,01 Goo par stack, max ×11 Goo, 8 s). Gummy Star (2 % par gumdrop ou 75e garanti, recharge 1 min) donne 10 % Instant White et Goo Conversion pendant 45 s, fait grandir l'étoile avec le goo collecté (jusqu'à ×2 White Pollen et Goo) puis éclate en honey tokens (1,5 % par type d'abeille Colorless Gifted du goo collecté) et gumdrop tokens. Gummy Mask (Gummy Morph, Coin Scatter, +75 % Goo, +25 % Pollen, ×1,5 Capacity, ×1,5 White Field Capacity, +30 % Defense) et Gummy Boots (Goo Trail, Coconut Haste) complètent le stuff ; les Fuzzy Bees vont sur les comptes alternatifs, pas sur la ruche principale.",
        "stats": [
            "Gummyball : ×1,01 White Pollen par stack (max ×1,1), 12 s",
            "Gummyball Combo : ×1,1 White Pollen et ×1,01 Goo par stack, max ×11 Goo, 8 s ; stacks : +2 mur, +1 token d'ability, +3 honey token, +8 mark, +30 precise mark",
            "Gummy Star : +×1,25 White Field Capacity permanent ; 45 s : 10 % Instant White et Goo Conversion, jusqu'à ×2 White Pollen et Goo ; butin final = 1,5 % × types Colorless Gifted × goo collecté",
            "Gummy Mask : +75 % Goo, +10 % Goo Conversion, ×1,25 White Pollen, +25 % Pollen, ×1,5 Capacity, ×1,5 White Field Capacity, +30 % Defense, +20 % Bee Ability Rate ; Gummy Morph (30 gumdrops ou 10 tokens Gummy Bee) et Coin Scatter (20 Mark tokens, requis Honey Mask)",
            "Gummy Boots : Goo Trail (5 fleurs recouvertes en marchant) + Coconut Haste (Noix de coco → 1 Haste + 2 s Coconut Surge : ×1,5 Bee Movespeed, +10 Player Movespeed)",
            "Miel bonus du goo : p × √(f / 200)",
            "Défense : Gummy Mask +30 %, plafond 60 % hors Emergency Coconut Shield",
        ],
        "formulas": [
            F("Gummyballer / Combo", "White Pollen ×1,01 par stack de Gummyball (max ×1,1) ; Gummyball Combo ×1,1 White Pollen et ×1,01 Goo par stack (Goo max ×11)", "Buffs & Debuffs (16 déc. 2026) ; buffs obtenus en collectant du goo avec le Gummyballer."),
            F("Gummy Star", "Butin final = 1,5 % × (types d'abeilles Colorless Gifted) × goo collecté pendant l'aura ; White Pollen et Goo jusqu'à ×2", "Passive Abilities."),
            F("Miel du goo", "Miel bonus = p × √(f / 200)", "Wiki Goo."),
        ],
        "values": [
            V("Ruche standard (Definitive White)", "19 Vector, 7 Precise, 4 Baby, 1 de chacun de 19 supports et 1 emplacement flexible vide ; variante 18 Vector + 5e Baby"),
            V("Support (extrait)", "Honey, Carpenter, Digital, Photon… ; ne pas jouer Ninja ; Fuzzy sur les alts"),
            V("Prérequis", "≈ 2 Qd de miel et ≥ 2 comptes alternatifs ; Gummyballer (≈ 10 T miel + matériaux) et Coconut Belt ; SSA Gummy Star + Star Saw 5/5"),
            V("Variante RBC", "17 Vector, 9 Precise, 5 Spicy, 4 Tadpole"),
        ],
        "multipliers": ["Gummyballer : Goo ×11 max", "Gummy Star : ×2 White Pollen et Goo", "Gummy Mask : ×1,5 Capacity, ×1,5 White Field Capacity"],
        "conditions": ["Le Gummyballer consomme le goo qu'il collecte.", "Gummy Star se déclenche par gumdrops (2 % par usage, 75e garanti) avec 1 min de recharge.", "Baby Love dure 30 s et doit être rafraîchi par les Baby Bees / Tadpole Gifted."],
        "interactions": ["Goo + Gummy Star + Gummyballer + Gummy Mask/Boots : synergie centrale White.", "Gummy Morph améliore le goo et le Gummy Bee ; Goo Trail recouvre les fleurs pour le Gummyballer.", "Vector + Precise : Marks et Precise Marks alimentent Gummyball Combo (+8/+30 stacks) et les dégâts."],
        "synergies": ["Gummyballer + Gummy Star + Gummy Mask", "Vector + Precise + Baby", "Coconut Belt (Petal Storm, Combo Coconuts, +102 % Loot Luck)"],
        "restrictions": ["La couleur la plus chère ; ne pas commencer par White.", "Sans alt Fuzzy, le guide déconseille la ruche White.", "Gummyballer très lent (cooldown long) et coûteux."],
        "examples": ["Un Gummyball Combo à 100 stacks : ×1,1¹⁰⁰ White Pollen (plafonné ×1,1 pour le Gummyball, mais le combo monte jusqu'à ×11 Goo) ; les Precise Marks ajoutent +30 stacks chacune."],
        "sources": ["bssmeta.hive-meta", "bssmeta.hive-builds", "bssmeta.boosting", "wiki.buffs", "wiki.passives", "wiki.goo", "wiki.gear.gummy-mask", "wiki.gear.gummy-boots", "wiki.gear.gummyballer", "wiki.gear.coconut-belt"],
        "status": "expérimental", "confidence": "moyenne", "tags": ["white", "méta", "goo", "gummy", "gummyballer", "endgame"],
    },
    {
        "id": "builds-comparison",
        "name": "Comparer Blue, Red, White et Mixed : coûts, prérequis et arbitrages",
        "category": "Progression",
        "summary": "Mixed d'abord (jusqu'au SSA et aux quêtes de Spirit Bear) ; Blue = abordable et régulier ; Red = actif et orienté boss, cher en Stingers/Red Extract ; White = endgame, goo et pics de miel, très cher.",
        "description": "Les guides communautaires 2026 (BSSMeta Hive Meta et Hive Builds) convergent : rester Mixed au début, puis Blue comme première couleur pour la majorité des joueurs ; Red pour ceux qui aiment le jeu actif et les boss ; White en dernier, avec de grosses réserves et des comptes alternatifs.",
        "howItWorks": "Chaque couleur repose sur un moteur distinct : Blue sur Balloon Blessing + Bubble Bloat + Diamond Bees ; Red sur Scorching Star + Dark Heat + Precise/Spicy/Vector ; White sur Goo + Gummy Star + Gummyballer + Vector/Precise/Baby ; Mixed sur Music + Carpenter + Commander + Tabby, avec 25 à 35 abeilles puis 45+.",
        "stats": [
            "Mixed : 3–4 Music Bees, Carpenter Bees, Commander, Tabby ; reste polyvalent pour les quêtes de Bear",
            "Blue : 15–18 Buoyant, 7–10 Tadpole, 3–4 Music, 4→10–13 Diamond ; Diamond Mask, Tide Popper ; SSA Pop Shower/Pop Guiding",
            "Red : ~11 Precise, 11 Spicy, 9 Vector, 3 Carpenter, 2 Tadpole, 2 Baby, 2 Riley + supports ; Demon Mask, Dark Scythe ; Scorching Star + Star Saw",
            "White : 18–19 Vector, 7–8 Precise, 4–5 Baby + 19 supports + 1 emplacement libre ; Gummyballer, Coconut Belt ; Gummy Star + Star Saw",
        ],
        "values": [
            V("Coût relatif", "Blue < Red < White (White ≈ 2 Qd de miel + matériaux Gummyballer ≈ 10 T ; Dark Scythe/Tide Popper ≈ 2,5 T ; Coconut Belt ≈ 7,5 T)"),
            V("Prérequis Blue", "SSA Pop Star, Balloon Blessing ~65–80×, Diamond Mask, Tide Popper plus tard"),
            V("Prérequis Red", "Niveau 20+, SSA Scorching Star + Star Saw, Dark Scythe, Digital Bee 500 drives rouges/blanches, ≥ 1 alt Fuzzy"),
            V("Prérequis White", "≈ 2 Qd de miel, ≥ 2 alts, Gummyballer, Coconut Belt, SSA Gummy Star + Star Saw"),
            V("Quand changer", "Après le Supreme Star Amulet et la plupart des quêtes de Spirit Bear ; première couleur : Blue"),
        ],
        "conditions": ["Les guides ne recommandent pas de copier une ruche 1:1 : amulettes, beequips, alts et niveau décident de la variante.", "Les ruches à Hive Combos (25–26 déc. 2026) sont nouvelles et non testées en profondeur."],
        "interactions": ["Les événements saisonniers (Beesmas, Honeyday) et les comptes alternatifs (fuzzy alts, tadpole alts) changent l'ordre optimal."],
        "synergies": ["Passer de Mixed à Blue, puis éventuellement Red ou White une fois les prérequis atteints."],
        "restrictions": ["White ne doit pas être la première ruche colorée.", "Red sans compte alternatif est jugé peu performant par le guide BSGH."],
        "examples": ["Un joueur sans alt et avec ~80× de Balloon Blessing vise la ruche Blue « No Alts Full-Dia » (15 Buoyant, 8 Tadpole, 10 Diamond, 3 Music + 13 supports)."],
        "sources": ["bssmeta.hive-meta", "bssmeta.hive-builds", "bssmeta.boosting", "bssmeta.progression", "bssmeta.hive-combos"],
        "status": "expérimental", "confidence": "moyenne", "tags": ["builds", "blue", "red", "white", "mixed", "comparaison", "coûts"],
    },
    {
        "id": "mutations-gifted-strategy",
        "name": "Stratégie mutations et Gifted : tirages, priorités et combos",
        "category": "Abeilles",
        "summary": "Les mutations plates s'ajoutent avant les multiplicateurs et les % s'appliquent après ; leur borne haute croît avec le niveau (max 25) et les tirages sont biaisés vers le bas : monter avant de muter.",
        "description": "Une mutation modifie une statistique d'une abeille (le numéro de niveau change de couleur) ; le statut Gifted donne ×1,5 collecte/conversion/attaque, un bonus de ruche unique par type, Inspire et la capacité Gifted.",
        "howItWorks": "Mutations : 8 statistiques possibles (Attack, Convert Amount, Gather Amount, Energy, Bee Ability Rate, Movespeed, Critical Chance, Instant Conversion). Force maximale : croît avec le niveau, atteinte au niveau 25 (borne haute = min + (max − min) × (niveau − 1)/24) ; tirages biaisés vers le bas → monter l'abeille avant de tenter. Les mutations plates s'ajoutent avant les multiplicateurs, les % multiplient la statistique finale. Obtention : Atomic Treat (garantie) ; Bitterberry 0,1 % (1/1 000) sur abeille normale, 1 % sur abeille radioactive ; Royal Jelly / Star Jelly 0,02 % (1/5 000) ou 1 % sur radioactive ; friandises et Moon Charms 0,004 % (1/25 000) sur radioactive uniquement ; une abeille devient radioactive en mangeant des Neonberries. Gifted : friandise préférée (Rare 1/8 000, Epic 1/10 000, Common/Legendary 1/12 000, Mythic 1/24 000), Star Treat (garanti, +1 000 bond), Gingerbread Bear 1 %, Aged Gingerbread Bear 1,1 %, œuf/Royal Jelly 0,4 % (1/250) ; Star Jelly garantit un Gifted aléatoire. Deux Gifted du même type ne cumulent pas leur bonus de ruche ; des types différents, si. Une seule mutation par abeille ; Royal Jelly/œuf sur une abeille mutée lui fait presque toujours perdre sa mutation.",
        "stats": [
            "Gather Amount % : 10–30 % (L1 20 % → L25 30 %) ; flat 2–10 (L1 6 → L25 10)",
            "Convert Amount % : 10–30 % (L1 15 % → L25 30 %) ; flat 20–80 (L1 40 → L25 80)",
            "Attack % : 5–20 % (L1 10 % → L25 20 %) ; flat 1–2",
            "Energy % : 10–40 % (L1 30 % → L25 40 %)",
            "Instant Conversion : 8–20 % (L1 14 % → L25 20 %) ; Movespeed flat 2–6 (L1 4 → L25 6)",
            "Critical Chance : 1–3 % (L1 1 % → L25 3 %) ; Ability Rate : 1–5 % (L1 2 % → L25 5 %)",
            "Chances de mutation : Atomic Treat garantie ; Bitterberry 0,1 % (1 % radioactive) ; RJ/Star Jelly 0,02 % (1 % radioactive) ; friandises/Moon Charm 0,004 % (radioactive uniquement)",
            "Gifted : ×1,5 personnel ; bonus de ruche unique par type ; Inspire ; capacité Gifted",
        ],
        "formulas": [
            F("Borne haute d'une mutation", "borneHaute = borneMin + (borneMax − borneMin) × (niveau − 1) / (25 − 1)", "Wiki Mutation ; atteint son maximum au niveau 25."),
            F("Ordre des mutations", "stat = (base × facteurs niveau/Gifted/Convert Rate + ajouts plats) × (1 + % de mutation / 100)", "Confirmé par BSSMeta (Mutations & Gifted) : flat avant multiplicateurs, % après tous les autres modificateurs."),
            F("Gifted personnel", "Gather, Convert et Attack ×1,5", "Page Stats ; Gifted Bee."),
        ],
        "values": [
            V("Mutations recommandées par les guides", "Energy sur Stubborn/Tadpole/Music Gifted pour Hyper Pop (combo Blue) ; les guides Blue/Red/White privilégient les mutations sur les abeilles clés plutôt qu'en masse"),
            V("Gifted prioritaires (guides)", "Tabby Bee (Event le mieux noté), légendaires dès que possible ; garder Star Treats pour les abeilles de la ruche cible"),
            V("Sérum radioactif", "Neonberry rend l'abeille radioactive (ouvre les chances de mutation des friandises)"),
        ],
        "conditions": ["Une abeille radioactive est nécessaire pour les chances de mutation via friandises/Moon Charm.", "Une mutation par abeille."],
        "interactions": ["Les mutations % de Gather/Convert interagissent multiplicativement avec les facteurs de niveau et Gifted.", "Les Gifted Hive Bonuses se cumulent entre types différents."],
        "synergies": ["Gifted Tabby + Critical Power", "Mutations Energy + Hyper Pop", "Atomic Treat + niveau 25"],
        "restrictions": ["Royal Jelly / œuf fait perdre mutation et Gifted (presque toujours).", "Les tirages sont biaisés vers la borne basse."],
        "examples": ["Convert Amount % au niveau 13 : borne haute = 10 + 20 × 12/24 = 20 % ; au niveau 25 : 30 %."],
        "sources": ["wiki.mutation", "wiki.gifted", "bssmeta.mutations", "bssmeta.hive-combos", "wiki.crit"],
        "status": "confirmé", "confidence": "moyenne", "tags": ["mutations", "gifted", "stratégie", "tirages", "combos"],
    },
]


# ============================================================================
# Enrichissements de fiches existantes
# ============================================================================

ENRICH: dict[str, dict] = {
    "gather-amount": {
        "howItWorks": "Formule confirmée : base × (1 + 0,05 × (niveau − 1)) × 1,5 si Gifted × (1 + Bee Gather Pollen / 100) × (1 + 50 % si fleur de la couleur de l'abeille). Le +5 % par niveau est la valeur actuelle (Bond, 17 déc. 2026 ; BSSwiki Bond, 28 déc. 2026 : « Gather reduced from +10% to +5% on April 5, 2019 »). La page Stats (5 déc. 2026) affiche encore +10 % : c'est l'ancienne valeur, conservée ici comme divergence documentée. Le multiplicateur de taille de fleur (×1 à ×5) s'applique au pollen effectivement récolté sur la fleur.",
        "replace": {
            "formulas": [
                F("Gather Amount (valeur confirmée)", "Base × (1 + 0,05 × (niveau − 1)) × (1,5 si Gifted) × (1 + Bee Gather Pollen / 100) × (1,5 si fleur de la couleur de l'abeille)", "Taux +5 % : Bond (17 déc. 2026) et BSSwiki (28 déc. 2026). La page Stats (5 déc. 2026) indique +10 % : valeur obsolète depuis le 5 avril 2019, conservée dans la fiche bond-levels pour mémoire."),
            ],
        },
        "examples": ["Tabby niveau 11 Gifted : 10 × (1 + 0,05 × 10) × 1,5 = 22,5 par cycle de 4 s (5,625/s), contre 30 avec l'ancien +10 %."],
        "sources": ["bsswiki.bond", "bsswiki.stats"],
    },
    "leveling-bond-treats": {
        "description": "Le bond est l'expérience d'une abeille (niveau 1 à 25). Il s'obtient en collectant du pollen (selon que l'abeille aime, est neutre ou déteste le champ), en donnant des friandises, en battant des mobs, via Puppy Love et Beesmas Feast. Chaque niveau au-dessus de 1 donne +5 % de collecte, +10 % de conversion, +5 % d'énergie et +3 % de vitesse ; le niveau améliore aussi la précision contre les mobs (1 / 2^(niveauMob − niveauAbeille)).",
        "howItWorks": "Friandises : Treat standard 10 bond (10 000 miel), autres friandises 25/50/100/250/500/1 000 bond ; la friandise préférée double le bond et peut rendre Gifted ou muter. Le bond est stocké par emplacement et survit à une Royal Jelly. Bond total de 1 à 25 : 10 Qd par abeille. La collecte gagne +5 % par niveau (confirmé par Bond le 17 déc. 2026 et BSSwiki le 28 déc. 2026 : valeur réduite de +10 % à +5 % le 5 avril 2019) ; la page Stats (5 déc. 2026) qui indique encore +10 % est obsolète. Bond From Treats max +33 % (Gifted Puppy +20 %, Moon Amulet +10 %, Reindeer Antlers +3 %). Puppy Love donne 10 bond par niveau de Puppy Bee.",
        "replace": {
            "formulas": [
                F("Collecte par niveau", "× (1 + 0,05 × (niveau − 1))", "Confirmé : Bond (17 déc. 2026) ; BSSwiki (28 déc. 2026). La page Stats (5 déc. 2026) indique +10 % : ancienne valeur, non suivie par le moteur."),
                F("Conversion par niveau", "× (1 + 0,10 × (niveau − 1))", "Confirmé."),
                F("Énergie par niveau", "× (1 + 0,05 × (niveau − 1))", "Confirmé."),
                F("Vitesse par niveau", "× (1 + 0,03 × (niveau − 1))", "Confirmé."),
                F("Précision", "1 / 2^(niveauMob − niveauAbeille), plafonnée à 100 %", "BSSwiki Bee Attack."),
                F("Coût en miel d'un palier pour un groupe d'abeilles", "((10 × bond du palier × nombre d'abeilles) ÷ (Bond From Treats / 100) − Treats en stock) × 10 000", "BSSwiki Bond."),
            ],
        },
        "values": [
            V("Bond total 1 → 25", "10 Qd (10 000 000 000 000 000) par abeille"),
            V("Bond From Treats max", "+33 % (Gifted Puppy +20 %, Moon Amulet +10 %, Reindeer Antlers +3 %)"),
            V("Friandise standard", "10 bond pour 10 000 miel (1 000 miel par bond de base)"),
        ],
        "examples": ["Tabby niveau 11 Gifted : collecte 10 × (1 + 0,05 × 10) × 1,5 = 22,5 par cycle de 4 s ; conversion 160 × 2 × 1,5 = 480 par cycle de 3 s."],
        "sources": ["bsswiki.bond", "bsswiki.stats", "wiki.gifted"],
    },
    "critical-hits": {
        "name": "Critical Hits et Super-Crits (coups critiques)",
        "tags": ["critical chance", "critical power", "super-crit chance", "super-crit power", "critical hits", "critical"],
        "description": "Les coups critiques augmentent le pollen collecté et les dégâts d'attaque. Leur fréquence dépend de Critical Chance (puis de Super-Crit Chance pour les Super-Crits) ; leur force de Critical Power (puis Super-Crit Power). La puissance critique de base est de 200 % (un critique inflige ×2), pas 100 %.",
        "howItWorks": "Un coup critique multiplie pollen et dégâts par Critical Power / 100 (300 % = ×3 ; base 200 % = ×2). Un Super-Crit est un critique qui a réussi un second jet de Super-Crit Chance : le pollen critique est multiplié par (1 + Super-Crit Power / 100) — soit ×2 à 100 % de Super-Crit Power — et les dégâts critiques par (1 + 0,33 × Super-Crit Power / 100) — soit ×1,33 à 100 % ; « les Super-Crits n'augmentent les dégâts qu'à 33 % de l'effet du pollen ». Le pollen d'un Super-Crit est converti instantanément. La System Page (28 déc. 2026) cite des maxima observés hors défis/événements : Critical Chance 96 % (>100 % en défi), Critical Power 2 259 %, Super-Crit Chance 57 % (63 % en RBC), Super-Crit Power 2 190 % ; mais la page Critical Hits (27 déc. 2026) et BSSwiki (28 déc. 2026) documentent des cumuls supérieurs (plus de 100 % de Critical Chance, 2 558 % de Critical Power en Robo Bear Challenge, Super-Crit Chance 62–68 %, Super-Crit Power 2 378 %). Le moteur n'applique donc aucun plafond de formule à ces statistiques.",
        "replace": {
            "formulas": [
                F("Critical Power", "Dégâts/pollen critiques = valeur × (Critical Power / 100) ; base 200 % (×2)", "BSSwiki Critical Hits & Stats (28 déc. 2026) ; page Critical Hits : 300 % → ×3."),
                F("Pollen Super-Crit", "Pollen critique × (1 + Super-Crit Power / 100)", "À 100 % de Super-Crit Power : ×2 par rapport à un critique normal, puis conversion instantanée."),
                F("Dégâts Super-Crit", "Dégâts critiques × (1 + 0,33 × Super-Crit Power / 100)", "À 100 % : +33 % par rapport à un critique normal ; 33 % de l'effet pollen."),
                F("Espérance par attaque", "Attaque × [(1 − cc) + cc × (1 − sc) × (Critical Power / 100) + cc × sc × (Critical Power / 100) × (1 + 0,33 × Super-Crit Power / 100)]", "cc = Critical Chance, sc = Super-Crit Chance (probabilités). Utilisée par le Combat Planner, le Comparateur et l'optimiseur."),
            ],
        },
        "values": [
            V("Critical Power de base", "200 % (×2)"),
            V("Super-Crit Power de base", "100 % (Super-Crit : ×2 pollen, ×1,33 dégâts par rapport à un critique)"),
            V("Maxima System Page (hors défis/événements)", "Critical Chance 96 % ; Critical Power 2 259 % ; Super-Crit Chance 57 % ; Super-Crit Power 2 190 %"),
            V("Records documentés (Critical Hits / BSSwiki)", "Critical Chance > 100 % (105 % listés) ; Critical Power 2 558 % en RBC ; Super-Crit Chance 62 % hors défi / 68 % en RBC ; Super-Crit Power 2 378 % en RBC"),
            V("Sources de Critical Chance", "Focus +3 %/stack (max +30 %), Precise Mark +7 %/stack (max +21 %), Crimson Guard +10 %, SSA +1–7 %, Supreme Ant Amulet +3 %, Commander Gifted +3 %, Super Smoothie +6 %, Green Jelly Bean +5 %, Green Bloom Petal +1 % (max +10 %)"),
            V("Sources de Super-Crit Chance", "Precise Gifted +3 %, Precision +2 %/stack (max +20 %), Precise Mark +7 %/stack (max +21 %), Tabby Blessing+ +1 %, Super Smoothie +1 %, Violet Bloom Petal +5 % (max +10 %)"),
        ],
        "conditions": ["Un Super-Crit exige d'abord un critique.", "Tabby Bee Gifted (Scratch) critique toujours, même avec 0 % de Critical Chance.", "Precise Bee Sniper : critique → recharge ÷2 ; Super-Crit → recharge ÷4."],
        "interactions": ["Super-Crit pollen = conversion instantanée (utile contre le débordement de sac).", "Rage ne donne pas de Super-Crit ; The Furious (combo) ajoute +1 % de Super-Crit Chance par stack de Rage (max +5 %).", "Cogmowers et Golden Cogmowers (Robo Bear Challenge) prennent la moitié des dégâts critiques."],
        "examples": [
            "100 % de Critical Chance, 50 % de Super-Crit Chance, Critical Power 200 %, Super-Crit Power 100 % : espérance = 0,5 × 2 + 0,5 × 2 × 1,33 = 2,33 × l'attaque.",
            "Sans Super-Crit : 25 % de chance critique et 300 % de Critical Power → espérance 0,75 × 1 + 0,25 × 3 = 1,5 × l'attaque.",
        ],
        "sources": ["bsswiki.critical", "bsswiki.stats", "bsswiki.bee-attack"],
    },
    "production-conversion": {
        "howItWorks": "Production = (Convert Amount + Convert Amount Bonus) × (1 + 0,10 × (niveau − 1)) × Convert Rate × 1,5 si Gifted. Convert Amount et Convert Rate sont deux stats distinctes : Convert Amount ajoute une valeur plate avant multiplicateurs ; Convert Rate multiplie la conversion (200 % = ×2). Convert Rate at Hive ne s'applique qu'à la conversion à la ruche. Exemples System Page : Basic Bee niveau 1 (80 miel / 4 s) avec 20 Convert Amount → 100 / 4 s ; avec 200 % Convert Rate → 160 / 4 s ; avec 200 % Convert Rate et 200 % Convert Rate at Hive → 320 / 4 s à la ruche mais 160 / 4 s ailleurs. Le Honey Per Pollen multiplie ensuite le miel produit.",
        "examples": ["Basic Bee 80/4 s + 20 Convert Amount = 100/4 s (System Page).", "Basic Bee 80/4 s + 200 % Convert Rate = 160/4 s.", "Avec 200 % Convert Rate et 200 % HCC : 320/4 s à la ruche, 160/4 s hors ruche."],
        "sources": ["bsswiki.stats"],
    },
    "capacity": {
        "howItWorks": "Formule : capacité de base = (pollen du sac + ajouts statiques) × Capacity Multiplier, puis application des multiplicateurs de capacité. La wiki ne précise pas si les ajouts statiques (ceintures, gardes, Sticker Stack) sont sommés avant ou après le Capacity Multiplier : le moteur choisit de les sommer avant (hypothèse signalée). Les bonus de capacité de champ coloré (White/Red/Blue Field Capacity) élèvent la capacité dans le champ selon la part des fleurs de la couleur : capacité de champ = capacité × (1 + Σ part_couleur × bonus_couleur / 100 + bonus spécifique / 100). La valeur affichée « White Field Capacity 180 % » inclut la base de 100 %. Exemple System Page : 15 000 000 de capacité et 180 % de White Field Capacity dans Spider Field (100 % blanc) → 27 000 000 ; 150 % de Red Field Capacity dans un champ 100 % rouge → 22 500 000 ; 200 % de Blue Field Capacity dans un champ 100 % bleu → 30 000 000.",
        "sources": ["bsswiki.stats"],
    },
    "field-capacity": {
        "howItWorks": "La Field Capacity augmente le Capacity Multiplier dans un champ donné. Deux formes : (1) la capacité de champ coloré (White/Red/Blue Field Capacity), exprimée en pourcentage total incluant la base de 100 % (ex. 180 % = facteur ×1,8 dans un champ 100 % de cette couleur) ; (2) la capacité spécifique d'un champ (ex. Coconut Canister ×1,25 dans Coconut Field, Pinecone +8–15 % Pine Tree Capacity). Les bonus s'additionnent en pourcentage au-dessus de la base 100 %, puis la part de chaque couleur dans le champ pondère le bonus : capacité effective = capacité × (1 + Σ part_couleur × bonus_couleur / 100 + bonus_champ / 100). Le Gummy Mask (×1,5 White Field Capacity) équivaut à +50 % et Gifted Exhausted Bee à +20 %, soit 170 % au total dans un champ 100 % blanc.",
        "examples": ["15 000 000 de capacité, 180 % de White Field Capacity (base 100 % + 80 %) dans Spider Field (100 % blanc) = 15 000 000 × 1,8 = 27 000 000 (System Page).", "Gummy Mask (×1,5) + Gifted Exhausted (+20 %) dans un champ 100 % blanc : 1 + 0,50 + 0,20 = 1,70 → capacité ×1,70."],
        "sources": ["bsswiki.stats"],
    },
    "field-boost": {
        "howItWorks": "Un Field Boost est un buff cumulable qui augmente de 100 % le pollen gagné dans un champ précis, de toutes sources. Chaque stack vaut +100 % en additif et le maximum est de 400 % ou ×4. Chaque nouvelle application remet la durée à 15 minutes, ce qui permet d'enchaîner les sources (Field Booster, Coconut Dispenser, Glitter, Field Dice / Smooth Dice / Loaded Dice, cadeaux aux PNJ, codes). Les Field Winds (30 min) sont distincts et se cumulent.",
        "restrictions": ["4 stacks maximum. Le texte wiki mentionne à la fois une limite de 400 % (×4) et « 4 stacks » : le facteur du moteur est plafonné à ×4 (1 stack ×2, 2 ×3, 3 ×4, 4 ×4) ; le 4e stack n'ajoute donc rien au-delà du plafond (incertitude documentée). Les Field Winds durent 30 min contre 15 min."],
        "examples": ["Glitter puis Field Booster sur le même champ : 2 stacks → +200 % → ×3 pendant 15 min (durée remise à 15 min).", "3 stacks → ×4 ; 4 stacks → ×4 (plafond)."],
    },
    "ability-tokens": {
        "howItWorks": "Presque toutes les abeilles génèrent des tokens, sauf Basic Bee non Gifted et Brave Bee sans Beequip. Catégories de spawn : Gather (quand l'abeille récolte), Battle (quand elle attaque), Idle (quand elle ne fait rien). Chaque token a un cooldown d'utilisation, un cooldown de tentative et une probabilité de succès ; la Bee Ability Rate les modifie (200 % = deux fois plus de tokens). Les tokens sont côté client, expirent s'ils ne sont pas ramassés, et les tokens d'abeilles émettent des étincelles dorées (les butins non).",
        "formulas": [F("Temps moyen entre tokens", "t = useCooldown + attemptCooldown × (1 / attemptSuccessRate)", "Modèle dataminé/supposé (Ability Tokens, 19 déc. 2024).")],
        "interactions": ["L'Ability Token Lifespan prolonge leur présence au sol ; l'Ability Duplication Chance crée un token bonus activé après 1 s."],
        "sources": ["bsswiki.stats"],
    },
    "passive-abilities": {
        "howItWorks": "Les passifs se déclenchent soit en continu, soit après un compteur d'actions (30e token Haste pour Haste Pulser, 25e token Bomb pour Bubble Bombs, 30e token bleu pour Diamond Drain, 15e token rouge pour Ignite, 25e Battle token pour X-Flame, 20e Mark token pour Coin Scatter…). Certains ont une recharge et un prérequis (Coin Scatter exige Honey Mask, Bubble Bombs exige Bubble Mask, Ignite exige Fire Mask, Petal Storm exige Petal Belt). Les passifs étoiles de la Supreme Star Amulet (Guiding Star, Star Shower, Pop Star, Gummy Star, Scorching Star, Star Saw) sont détaillés dans une fiche dédiée.",
        "synergies": ["Voir les fiches « Passifs d'accessoires » et « Passifs étoiles de la Supreme Star Amulet »."],
    },
    "combat": {
        "howItWorks": "Combat : chaque abeille attaque les mobs à portée. La précision dépend de l'écart de niveau : 1 / 2^(niveauMob − niveauAbeille). Les dégâts d'une attaque = (attaque de base + bonus plats) × Attack Multiplier × 1,5 si Gifted, puis jet critique (Critical Power, base 200 %) et Super-Crit (Super-Crit Chance, dégâts ×(1 + 0,33 × Super-Crit Power / 100)). La défense réduit les dégâts subis (max 60 % hors Emergency Coconut Shield) et le Loot Luck améliore les chances de butin selon 1 − (1 − base)^(1 + Loot Luck / 100).",
        "formulas": [
            F("Précision", "1 / 2^(niveauMob − niveauAbeille), plafonnée à 100 %", "BSSwiki Bee Attack ; Bond."),
            F("Dégâts par vague (Combat Planner)", "Σ(attaque × précision) × espérance critiques + Super-Crits", "Voir fiche Critical Hits."),
        ],
        "sources": ["bsswiki.bee-attack", "bsswiki.critical", "wiki.loot-luck"],
    },
    "mutation": {
        "interactions": ["Les mutations de collecte/conversion en % s'appliquent après tous les autres modificateurs (facteur de niveau, Gifted, Convert Rate) ; les mutations plates s'ajoutent avant (confirmé par BSSMeta, guide Mutations & Gifted)."],
        "examples": ["Convert Amount % au niveau 25 : 30 % ; au niveau 1 : 10 % (borne haute)."],
        "sources": ["bsswiki.stats"],
    },
    "bee-overview": {
        "description": "Bee Swarm Simulator compte 46 types d'abeilles (Common, Rare, Epic, Legendary, Mythic et Event), réparties en trois couleurs : Colorless, Blue et Red. Chaque type possède ses statistiques de base, ses capacités (tokens actifs ou passifs), un Gifted Hive Bonus et, pour certaines, une capacité Gifted supplémentaire. Une fiche structurée `bee-<id>` est générée pour chacune des 46 abeilles à partir des données du wiki (statistiques, capacités, bonus Gifted, préférences de champs, obtention).",
        "values": [V("Documentation par abeille", "46 fiches dédiées bee-<id> (statistiques de base, capacités, Gifted, préférences, obtention, exemples de calcul)")],
    },
    "hive-bonus": {
        "description": "Chaque type d'abeille possède un Gifted Hive Bonus (ex. Basic Bee ×1,2 Pollen) qui s'applique à toute la ruche dès qu'au moins une abeille de ce type est Gifted. Deux abeilles Gifted du même type ne cumulent pas le bonus ; des types différents avec le même effet, si (les pourcentages s'additionnent, les multiplicateurs se multiplient). Les 46 bonus sont listés dans les fiches bee-<id> générées et appliqués par le moteur (avertissement en cas de doublon).",
        "examples": ["2 Tabby Gifted : un seul +50 % Critical Power appliqué.", "Basic Gifted (×1,2 Pollen) + Bear Gifted (+10 % Pollen) : ×1,2 × 1,10 = ×1,32 pollen."],
    },
    "hive-combo": {
        "description": "Un Hive Combo est un motif de 2 à 6 abeilles placées à des positions précises de la grille 5 colonnes. Quand le motif est complet (abeilles, statut Gifted et mutation éventuelle requis), il s'active et donne un bonus permanent à la ruche, en plus d'une récompense de découverte (Stingers, Star Jelly, Micro-Converters…). Les combos ne peuvent pas se chevaucher : une abeille déjà membre d'un combo actif ne peut pas former un autre combo tant que le premier n'est pas défait. Les 204 combos BSSMeta (statut expérimental, non testés en jeu) sont regroupés en 8 catégories : attack, capacity, conversion, inspire, nectar, pollen, stacks, tokens (voir fiches combos-*). La détection du moteur utilise les positions exactes, sans rotation ni miroir.",
        "synergies": ["Fiches dédiées combos-attack, combos-capacity, combos-conversion, combos-inspire, combos-nectar, combos-pollen, combos-stacks, combos-tokens."],
    },
    "meta-blue": {
        "howItWorks": "Cœur : 15–18 Buoyant Bees et 7–10 Tadpole Bees, 3–4 Music Bees. Ajouter des Diamond Bees au fur et à mesure que la Balloon Blessing monte (4 au début, jusqu'à 10–13). Compléter avec une de chaque abeille de support (Ninja, Bubble, Bucko, Commander, Frosty). Le moteur bleu : Balloon Blessing (Capacity ×4 max, Honey at Hive ×2,5 max) + Pop Star → Bubble Bloat (×6 Blue Field Capacity et Hive Convert Rate) + Diamond Mask (Diamond Drain, Instant Blue Conversion) + Tide Popper (bulles → Tide Power/Tide Blessing) + Music (Focus/Melody). Voir la fiche « Mécanique avancée de la ruche Blue » pour les formules et les nouvelles ruches à Hive Combos (Emboldening Song, True Blue, Hyper Pop, Furry Friends).",
        "sources": ["bssmeta.hive-builds", "bsswiki.stats"],
    },
    "meta-red": {
        "howItWorks": "Cœur : ~11 Precise, 11 Spicy, 9 Vector, 3 Carpenter, 2 Tadpole, 2 Baby, 2 Riley + une de chaque support (Tabby, Crimson, Photon, Digital…). Le moteur Red : Scorching Star (aura ×2 → ×5 Red Pollen et Convert Rate, +5 → +30 Conversion Links, conversion totale du sac à la fin) + Dark Scythe (Dark Flames → Dark Heat : ×1,05 → ×6 Super-Crit Power, +10 → 109 % Instant Red Ability Conversion ; +33 % de croissance des Scorching Stars) + Flame Fuel (Spicy Gifted) + Precision/Precise Mark + Star Saw. Voir la fiche « Mécanique avancée de la ruche Red ».",
        "sources": ["bssmeta.hive-builds", "bsswiki.critical"],
    },
    "meta-white": {
        "howItWorks": "Cœur : 18–19 Vector, 7–8 Precise, 4–5 Baby, une de chaque support (Honey, Carpenter, Digital, Photon…), 1 emplacement libre. Le moteur White : Goo + Gummy Star (45 s, White/Goo Conversion, jusqu'à ×2 White Pollen et Goo, butin final en honey tokens) + Gummyballer (Gummyball et Gummyball Combo : jusqu'à ×11 Goo, ×1,1 White Pollen) + Gummy Mask (Gummy Morph, Coin Scatter, ×1,5 White Field Capacity) + Gummy Boots (Goo Trail) + Coconut Belt (+102 % Loot Luck). Les Fuzzy Bees vont sur les comptes alternatifs. Voir la fiche « Mécanique avancée de la ruche White ».",
        "sources": ["bssmeta.hive-builds"],
    },
    "meta-mixed-early": {
        "howItWorks": "Base Mixed : 3–4 Music Bees (Focus + Melody), des Carpenter Bees (Honey Mark+ / Pollen Mark), Commander (Focus + Buzz Bomb), Tabby (Tabby Love) et des abeilles utilitaires. Rester Mixed tant que les quêtes de Bear demandent toutes les couleurs et que le Supreme Star Amulet n'est pas débloqué ; les guides conseillent de Gift les légendaires dès que possible et notent Tabby Bee comme la meilleure Event. Passer à une couleur (souvent Blue) après le SSA et la plupart des quêtes de Spirit Bear. Voir « Comparer Blue, Red, White et Mixed » pour les arbitrages.",
        "sources": ["bssmeta.hive-builds"],
    },
    "progression": {
        "synergies": ["Fiches liées : Bond & niveaux, Emplacements de ruche, Comparer Blue/Red/White/Mixed, Mécaniques Blue/Red/White."],
    },
    "honey-per-pollen": {
        "howItWorks": "Le Honey Per Pollen (HPP) est un multiplicateur final : le miel produit = miel de base × (HPP / 100). Il s'applique à la conversion à la ruche, à la conversion instantanée, aux Instant Converters et aux Micro-Converters. Base 100 %. Sources : Moon Amulet (+2 à +8 %), Gifted Gummy Bee (+5 %), Goo Badge (+2 à +10 %), Wealth Clock (×1,01 à ×1,05), chaque nectar actif (×1,01 à ×1,05) et divers buffs. Les bonus de HPP s'additionnent généralement en pourcentage au-dessus de 100 %.",
        "formulas": [F("Miel final", "Miel = Miel de base × (Honey Per Pollen / 100)", "S'applique à toutes les voies de conversion.")],
        "examples": ["200 % de HPP : 1 000 miel de base deviennent 2 000 miel.", "5 nectars actifs à ×1,05 de HPP : 1,05⁵ ≈ ×1,276 sur le miel converti."],
        "sources": ["bsswiki.stats", "wiki.nectar"],
    },
    "attack": {
        "howItWorks": "L'attaque d'une abeille suit deux étapes : (1) somme des attaques plates — Attaque de base + Bee Attack régulier + Bee Attack de couleur (Red/Blue/Colorless) + mutations/beequips ; (2) multiplication par l'Attack Multiplier puis ×1,5 si Gifted. L'attaque de base ne dépend pas du niveau. Exemple BSSwiki : Brave Bee Gifted (base 5) + +1 (Brave Gifted) + +1 (Porcelain Port-O-Hive) = 7, ×1,5 = 10,5. Rage ajoute +1 attaque plate par stack (4 stacks max) ; un Stinger multiplie l'attaque par ×1,5 pendant 30 s. Les dégâts finaux sont ensuite soumis à la précision (1 / 2^(niveauMob − niveauAbeille)), aux critiques et aux Super-Crits.",
        "formulas": [F("Attaque finale", "Attaque = (Attaque de base + Bee Attack + Bee Attack de couleur + mutations/beequips) × Attack Multiplier × (1,5 si Gifted)", "BSSwiki Bee Attack (28 déc. 2026).")],
        "examples": ["Brave Bee Gifted : (5 + 1 + 1) × 1,5 = 10,5 (BSSwiki).", "Basic Bee (1) + 4 Bee Attack = puissance de 5 Basic Bees (System Page)."],
        "sources": ["bsswiki.bee-attack", "bsswiki.critical"],
    },
    "energy": {
        "howItWorks": "L'énergie est le nombre d'actions (collecte sur une fleur ou attaque) qu'une abeille peut faire avant de retourner se reposer 30 secondes à la ruche. Générer des tokens ne coûte pas d'énergie. Formule : base × (1 + 0,05 × (niveau − 1)) × Polar Power + mutation d'énergie. Polar Power donne +×1,05 d'énergie maximale par stack (permanent, quêtes de Polar Bear). Certaines abeilles ont une énergie illimitée (Photon Bee, Exhausted Bee, abeilles invoquées) ; bornes de base : Lion et Buoyant 60 (maximum fini), Tadpole 10 (minimum). Un reset renvoie les abeilles à la ruche sans recharger l'énergie ; un second reset alors qu'elles sont dedans produit un energy reset.",
        "values": [V("Énergie de base maximale (finie)", "Lion Bee et Buoyant Bee : 60"), V("Énergie de base minimale", "Tadpole Bee : 10"), V("Énergies illimitées", "Photon Bee, Exhausted Bee, abeilles invoquées")],
        "sources": ["bsswiki.stats"],
    },
    "star-amulet": {
        "synergies": ["Passifs étoiles détaillés dans la fiche « Passifs étoiles de la Supreme Star Amulet » (Guiding Star, Star Shower, Pop Star, Gummy Star, Scorching Star, Star Saw)."],
        "examples": ["Avec 45 types Gifted découverts, la qualité d'une Star Amulet non-Supreme est maximale (1) ; pour la Supreme, 50 types seraient nécessaires alors que le jeu n'en compte que 46."],
    },
    "tools": {
        "interactions": ["Dark Scythe : convertit les flammes en Dark Flames (Dark Heat) et interagit avec Scorching Star.", "Tide Popper : les bulles éclatées donnent Tide Power (vitesse d'outil) et Tide Blessing (stats bleues) ; interagit avec Pop Star.", "Gummyballer : collecte le goo (Gummyball, Gummyball Combo) et interagit avec Gummy Star et les Marks."],
        "sources": ["wiki.gear.dark-scythe", "wiki.gear.tide-popper", "wiki.gear.gummyballer"],
    },
    "blooms-petals": {
        "howItWorks": "Un bloom apparaît dans un champ et disparaît après 20 secondes : récolter assez de pollen autour de lui le fait éclater et libère des pétales colorés. Chaque pétale donne du miel et un buff court (rouge : ×1,25 à ×2 Red Pollen selon les champs ; vert : +1 % Critical Chance par pétale, max +10 % à 100 ; violet : +5 % Super-Crit Chance à 1 pétale, max +10 % à 100 ; bleu : stats bleues). Les buffs de pétales s'accumulent en enchaînant les éclosions.",
        "conditions": ["Un bloom non éclaté dans les 20 s fane.", "Les buffs de pétales (vert/violet) sont des cumuls sur 100 pétales : +10 % Critical Chance / +10 % Super-Crit Chance."],
        "sources": ["wiki.crit", "wiki.system"],
    },
}
