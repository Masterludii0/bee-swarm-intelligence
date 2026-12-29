"""Génération de l'extension de la base de connaissances à partir des seeds.

Appelé par knowledge_seed.build_knowledge(amulets, datasets). Trois blocs :
1. sources supplémentaires (wiki, BSSwiki, BSSMeta, fiches par abeille/équipement) ;
2. fiches curées (knowledge_ext_docs / knowledge_ext_docs2) ;
3. fiches dérivées : 46 abeilles, équipements à passifs, groupes de Hive Combos, champs ;
4. enrichissement des fiches existantes (ENRICH).
"""
from __future__ import annotations

import datetime as _dt
import re

from knowledge_ext_docs import EXTRA_SOURCES, CURATED, CHECKED, GAME_VERSION
from knowledge_ext_docs2 import CURATED_MORE, ENRICH

W = "https://beeswarmsimulatorwiki.com/wiki/"

WIKI_BEES_LIST = {
    "title": "Bees (catalogue wiki)", "url": W + "bees/", "publisher": "BSS Wiki", "type": "wiki", "updated": "2026-12-29",
}

COMBO_GROUPS = {
    "attack": "Attaque",
    "capacity": "Capacité",
    "conversion": "Conversion",
    "inspire": "Inspiration",
    "nectar": "Nectar",
    "pollen": "Pollen",
    "stacks": "Stacks",
    "tokens": "Tokens",
}

_MONTHS = {
    "January": 1, "February": 2, "March": 3, "April": 4, "May": 5, "June": 6, "July": 7,
    "August": 8, "September": 9, "October": 10, "November": 11, "December": 12,
}


def _iso_date(text: str | None) -> str:
    """« September 25, 2026 » -> « 2026-09-25 » (repli : date de vérification)."""
    if not text:
        return CHECKED
    m = re.match(r"\s*([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})", text)
    if not m or m.group(1) not in _MONTHS:
        return CHECKED
    try:
        return _dt.date(int(m.group(3)), _MONTHS[m.group(1)], int(m.group(2))).isoformat()
    except ValueError:
        return CHECKED


def _num(value: float | int | None) -> str:
    if value is None:
        return "—"
    if isinstance(value, float) and not value.is_integer():
        return f"{value:.4f}".rstrip("0").rstrip(".")
    return str(int(value))


def _pct(value: float) -> str:
    return f"{value:.2f}".rstrip("0").rstrip(".") + " %"


# ---------------------------------------------------------------------------
# Sources
# ---------------------------------------------------------------------------

def register_sources(sources: dict, datasets: dict | None = None) -> None:
    """Ajoute les sources supplémentaires (et les fiches par abeille / équipement)."""
    sources.update(EXTRA_SOURCES)
    sources.setdefault("wiki.bees-list", WIKI_BEES_LIST)
    if not datasets:
        return
    for bee in datasets.get("bees", []):
        key = f"wiki.bee.{bee['id']}"
        if key not in sources and bee.get("source"):
            sources[key] = {
                "title": f"{bee['name']} — fiche abeille (wiki)",
                "url": bee["source"],
                "publisher": "BSS Wiki",
                "type": "wiki",
                "updated": _iso_date(bee.get("wikiUpdated")),
                "note": "Statistiques de base (niveau 1), capacités, Gifted Hive Bonus, préférences de champs, obtention.",
            }
    for item in datasets.get("equipment", []):
        if not item.get("passives"):
            continue
        key = f"wiki.gear.{item['id']}"
        if key not in sources:
            sources[key] = {
                "title": f"{item['name']} — page wiki",
                "url": f"{W}{item['id']}/",
                "publisher": "BSS Wiki",
                "type": "wiki",
                "updated": "2026-09-25",
                "note": "Page consultée le 29 déc. 2026 ; date de dernière modification de la page non vérifiée individuellement.",
            }


# ---------------------------------------------------------------------------
# Fiches curées
# ---------------------------------------------------------------------------

def curated_entries(K) -> list[dict]:
    out = []
    for spec in list(CURATED) + list(CURATED_MORE):
        spec = dict(spec)
        if "howItWorks" in spec:
            spec["how"] = spec.pop("howItWorks")
        out.append(K(**spec))
    return out


# ---------------------------------------------------------------------------
# Fiches dérivées : abeilles
# ---------------------------------------------------------------------------

def bee_entries(K, F, V, bees: list[dict]) -> list[dict]:
    out = []
    for bee in bees:
        gather = float(bee.get("gatherAmount") or 0)
        gsec = float(bee.get("gatherSeconds") or 4)
        conv = float(bee.get("convertAmount") or 0)
        csec = float(bee.get("convertSeconds") or 4)
        attack = float(bee.get("attack") or 0)
        energy = bee.get("energy")
        speed = bee.get("speed")
        rarity = bee.get("rarity") or "?"
        color = bee.get("color") or "?"
        gifted = bee.get("giftedHiveBonus") or "aucun"
        abilities = bee.get("abilities") or []
        src_key = f"wiki.bee.{bee['id']}"
        tags = ["abeille", rarity.lower(), color.lower()]
        if bee.get("event"):
            tags.append("event")

        summary = (
            f"{bee['name']} — abeille {rarity} {color}{' Event' if bee.get('event') else ''}. "
            f"Niveau 1 : {_num(gather)} pollen/{_num(gsec)} s ({_pct(gather / gsec if gsec else 0)}/s), "
            f"{_num(conv)} miel/{_num(csec)} s ({_pct(conv / csec if csec else 0)}/s), attaque {_num(attack)}, "
            f"énergie {'illimitée' if bee.get('energyUnlimited') else _num(energy)}, vitesse {_num(speed)}. "
            f"Gifted : {gifted}."
        )
        desc = (bee.get("description") or "").strip()
        ability_text = " ".join(
            f"{'[Gifted] ' if a.get('gifted') else ''}{a['name']} : {a.get('description', '').strip()}"
            for a in abilities
        ) if abilities else "Aucune capacité à token : cette abeille ne génère pas de token d'abilité (sauf via un Beequip pour Brave/Basic)."

        how = (
            f"Rôle : abeille {rarity} {color}. Collecte {_num(gather)} pollen par cycle de {_num(gsec)} s et convertit "
            f"{_num(conv)} miel par cycle de {_num(csec)} s au niveau 1 (modificateurs propres inclus). "
            + (f"Bonus de couleur : sur une fleur {color.lower()} en champ, +50 % de collecte au prorata de la part de cette couleur dans le champ. " if color in ("Blue", "Red") else "Abeille Colorless : aucun bonus de collecte de couleur, même sur les fleurs blanches. ")
            + f"Capacités ({len(abilities)}) : {ability_text} "
            + f"Obtention : {(bee.get('obtain') or '—').strip()}"
        )

        stats = [
            f"Rareté : {rarity}",
            f"Couleur : {color}" + (" (Event)" if bee.get("event") else ""),
            f"Énergie : {'illimitée' if bee.get('energyUnlimited') else _num(energy)}",
            f"Vitesse (Movespeed) : {_num(speed)}",
            f"Attaque de base : {_num(attack)}" + (" (ne peut pas attaquer)" if attack <= 0 else ""),
            f"Collecte : {_num(gather)} par cycle de {_num(gsec)} s ({_pct(gather / gsec if gsec else 0)}/s au niveau 1)",
            f"Conversion : {_num(conv)} par cycle de {_num(csec)} s ({_pct(conv / csec if csec else 0)}/s au niveau 1)",
            f"Gifted Hive Bonus : {gifted}",
            f"Friandise préférée : {bee.get('favoriteTreat') or '—'}",
            f"Champs aimés : {', '.join(bee.get('likes') or []) or '—'}",
            f"Champs détestés : {', '.join(bee.get('dislikes') or []) or '—'}",
        ]
        if bee.get("ownedStatModifiers"):
            stats.append(f"Modificateurs propres (déjà inclus dans les valeurs de base) : {bee['ownedStatModifiers']}")

        formulas = [
            F("Collecte (niveau n)", f"{_num(gather)} × (1 + 0,05 × (n − 1)) × 1,5 si Gifted × (1 + Bee Gather Pollen / 100) × multiplicateurs de fleur et de champ", "Taux confirmé +5 %/niveau (Bond 17 déc. 2026 ; BSSwiki 28 déc. 2026)."),
            F("Conversion (niveau n)", f"{_num(conv)} × (1 + 0,10 × (n − 1)) × Convert Rate × 1,5 si Gifted × (1 + Convert Amount % / 100)", "Production : +10 % par niveau."),
            F("Attaque (niveau n)", f"{_num(attack)} × Attack Multiplier × 1,5 si Gifted (+ bonus plats d'attaque avant multiplicateur)", "L'attaque ne change pas avec le niveau (sauf bonus)."),
            F("Énergie / vitesse", f"Énergie {_num(energy)} × (1 + 0,05 × (n − 1)) × Polar Power + Energy Mutation ; vitesse {_num(speed)} × (1 + 0,03 × (n − 1)) × (1 + Ninja + Playtime)", "L'énergie illimitée n'est pas concernée."),
        ]
        values = [
            V("Collecte de base (niv. 1)", f"{_num(gather)} / {_num(gsec)} s ({_pct(gather / gsec if gsec else 0)}/s)"),
            V("Conversion de base (niv. 1)", f"{_num(conv)} / {_num(csec)} s ({_pct(conv / csec if csec else 0)}/s)"),
            V("Attaque / énergie / vitesse", f"{_num(attack)} / {'illimitée' if bee.get('energyUnlimited') else _num(energy)} / {_num(speed)}"),
            V("Gifted Hive Bonus", gifted),
            V("Friandise préférée", bee.get("favoriteTreat") or "—"),
            V("Obtention", (bee.get("obtain") or "—").strip()),
        ]
        for a in abilities:
            label = f"Capacité{' Gifted' if a.get('gifted') else ''} : {a['name']}"
            values.append(V(label, (a.get("description") or "").strip()))

        examples = [
            f"Niveau 1 non Gifted : collecte {_num(gather)} / {_num(gsec)} s ; conversion {_num(conv)} / {_num(csec)} s ; attaque {_num(attack)}.",
            f"Niveau 25 Gifted (sans autre bonus) : collecte {_num(round(gather * 2.2 * 1.5, 2))} / {_num(gsec)} s ; conversion {_num(round(conv * 3.4 * 1.5, 2))} / {_num(csec)} s ; attaque {_num(round(attack * 1.5, 2))}.",
        ]
        interactions = [
            "Collecte : multiplicateurs de fleur (×1 à ×5), Field Boost du champ, Pollen global/couleur, Bee Gather Pollen.",
            "Conversion : Convert Rate, Convert Rate at Hive, Honey Per Pollen, Convert Amount (bonus et mutations).",
            "Niveau : le bond s'accumule dans le champ (bonus si champ aimé, minimum si détesté) et via les Treats, mobs et Puppy Love.",
        ]
        synergies = [f"Aime : {', '.join(bee.get('likes') or []) or '—'}", f"Déteste : {', '.join(bee.get('dislikes') or []) or '—'}"]
        if bee.get("favoriteTreat"):
            synergies.append(f"Friandise préférée (×2 bond, chance de Gifted) : {bee['favoriteTreat']}")
        synergies.append("Fiches liées : Bond & niveaux, Mutations, Gifted, Critical Hits, Collecte (Gather Amount), Production & Convert Rate.")
        restrictions = ["Une seule mutation par abeille ; Royal Jelly / œuf lui fait presque toujours perdre mutation et statut Gifted."]
        if attack <= 0:
            restrictions.append("Attaque de base nulle : ne peut pas cibler ni endommager les mobs, même avec un bonus d'attaque global.")
        if not abilities:
            restrictions.append("Aucune capacité à token native.")
        conditions = ["Les valeurs de base sont celles du niveau 1, modificateurs propres déjà inclus (ne pas les ré-appliquer)."]

        out.append(K(
            f"bee-{bee['id']}", f"{bee['name']} — fiche détaillée", "Abeilles", summary, desc or summary, how,
            stats=stats, formulas=formulas, values=values, multipliers=[
                "Gifted : ×1,5 collecte, conversion et attaque",
                "Niveau : +5 % collecte, +10 % conversion, +5 % énergie, +3 % vitesse par niveau",
            ],
            conditions=conditions, interactions=interactions, synergies=synergies, restrictions=restrictions,
            examples=examples, sources=[src_key, "wiki.bees-list", "wiki.stats", "wiki.gifted"],
            status="confirmé", confidence="élevée", tags=tags, derived=True, version=GAME_VERSION,
        ))
    return out


# ---------------------------------------------------------------------------
# Fiches dérivées : équipements à passifs
# ---------------------------------------------------------------------------

_KIND_LABELS = {
    "tool": "Outil", "bag": "Sac", "mask": "Masque / chapeau", "guard": "Épaule", "belt": "Ceinture", "boots": "Bottes",
}


def equipment_entries(K, F, V, equipment: list[dict]) -> list[dict]:
    out = []
    for item in equipment:
        passives = item.get("passives") or []
        if not passives:
            continue
        key = f"wiki.gear.{item['id']}"
        kind = _KIND_LABELS.get(item.get("kind"), item.get("kind") or "Équipement")
        passive_names = [p["name"] for p in passives]
        summary = (
            f"{item['name']} ({kind}{', ' + item['slotDetail'] if item.get('slotDetail') else ''}) — "
            f"{', '.join(passive_names)}. Stats : {' · '.join((item.get('stats') or [])[:3]) or '—'}."
        )
        costs = []
        if item.get("honey") is not None:
            costs.append(f"{_num(item['honey'])} miel")
        for ing in item.get("ingredients") or []:
            costs.append(f"{_num(ing.get('quantity'))} × {ing.get('item')}")
        how = (
            f"{item['name']} est un équipement de type {kind} ({item.get('category') or '—'}). "
            f"Obtention : {item.get('source') or '—'}. "
            f"Passifs : " + " ; ".join(
                f"{p['name']}" + (f" (nécessite {p['requirement']})" if p.get("requirement") else "") for p in passives
            ) + ". "
            + (f"Coût : {', '.join(costs)}. " if costs else "")
            + "Le détail des déclencheurs et effets des passifs figure dans la fiche « Passifs d'accessoires »."
        )
        values = [
            V(f"Passif — {p['name']}", f"Prérequis : {p.get('requirement')}" if p.get("requirement") else "Sans prérequis")
            for p in passives
        ]
        if costs:
            values.append(V("Coût", ", ".join(costs)))
        if item.get("source"):
            values.append(V("Obtention", item["source"]))
        out.append(K(
            f"equipment-{item['id']}", f"{item['name']} — fiche équipement", "Équipement", summary,
            f"{item['name']} : " + " ; ".join(item.get("stats") or []) + ".",
            how,
            stats=list(item.get("stats") or []), values=values,
            conditions=[f"Passif conditionné : {p['name']} exige {p['requirement']}." for p in passives if p.get("requirement")],
            interactions=["Les effets de l'objet s'appliquent dès qu'il est équipé dans son emplacement valide (un mauvais emplacement est ignoré par le moteur)."],
            synergies=[f"Passif : {p['name']}" for p in passives] + ([f"Nécessite : {p['requirement']}" for p in passives if p.get("requirement")]),
            examples=([f"Coût complet : {', '.join(costs)}."] if costs else []) + [f"Stats : {' · '.join(item.get('stats') or [])}."],
            sources=[key, "wiki.passives", "bssmeta.gear"],
            status="confirmé", confidence="moyenne", tags=["équipement", item.get("kind") or "gear", "passif"], derived=True,
            version=GAME_VERSION,
        ))
    return out


# ---------------------------------------------------------------------------
# Fiches dérivées : groupes de Hive Combos
# ---------------------------------------------------------------------------

def combo_group_entries(K, F, V, combos: list[dict]) -> list[dict]:
    out = []
    by_group: dict[str, list[dict]] = {}
    for c in combos:
        by_group.setdefault(c.get("group") or "other", []).append(c)
    for group in sorted(by_group):
        items = by_group[group]
        label = COMBO_GROUPS.get(group, group)
        sizes = sorted({int(c.get("size") or len(c.get("slots") or [])) for c in items})
        gifted_needed = sum(1 for c in items if c.get("needsGifted"))
        mutation_needed = sum(1 for c in items if c.get("mutation"))
        values = []
        for c in sorted(items, key=lambda x: (x.get("size") or 0, x.get("name") or "")):
            req = f"{c.get('size')} cases"
            if c.get("needsGifted"):
                req += ", Gifted requis"
            if c.get("mutation"):
                req += f", mutation {c['mutation']}"
            eff = " ; ".join(c.get("effects") or [])
            rew = c.get("reward") or {}
            reward = f" — récompense : {rew.get('amount')} × {rew.get('item')}" if rew.get("item") else ""
            values.append(V(f"{c['name']} ({req})", eff + reward))
        examples = []
        for c in sorted(items, key=lambda x: (x.get("size") or 0, x.get("name") or ""))[:3]:
            cells = " ".join(
                f"({s['c']},{s['r']}) {s['bee']}{' ★' if s.get('gifted') else ''}" for s in (c.get("slots") or [])
            )
            examples.append(f"{c['name']} : {cells} → {' ; '.join(c.get('effects') or [])}")
        out.append(K(
            f"combos-{group}", f"Hive Combos — groupe {label} ({len(items)} combos)", "Buffs & combos",
            f"{len(items)} Hive Combos du groupe {label} sur les 204 listés par BSSMeta (25 déc. 2026) : tailles {', '.join(str(s) for s in sizes)} cases, "
            f"{gifted_needed} exigent au moins un emplacement Gifted, {mutation_needed} exigent une mutation.",
            f"Groupe {label} des Hive Combos (données BSSMeta du 25 déc. 2026, statut expérimental : liste communautaire non testée en jeu). "
            f"Chaque combo s'active quand les abeilles occupent exactement les positions indiquées sur la grille à 5 colonnes, avec le statut Gifted et la mutation exigés. "
            f"Les combos ne se chevauchent pas : une abeille déjà membre d'un combo actif ne peut pas en former un autre. "
            f"Récompense de découverte : objet indiqué (Stingers, Star Jelly, Micro-Converters, etc.).",
            "Positions lues ligne par ligne sur la grille 5 colonnes : l'emplacement (colonne c, rangée r) correspond à l'index (r − 1) × 5 + c. "
            "La détection du moteur utilise les positions exactes du seed, sans rotation ni miroir. "
            "Les effets sont convertis en statistiques quand la formulation est reconnue (pollen, capacité, Critique, etc.) ; sinon ils restent listés comme effets descriptifs. "
            "Les combos à mutation exigent qu'au moins un emplacement du motif porte la mutation indiquée (le Hive Builder permet de la définir par case).",
            stats=[f"{len(items)} combos", f"Tailles : {', '.join(str(s) for s in sizes)} cases", f"{gifted_needed} avec exigence Gifted", f"{mutation_needed} avec mutation requise"],
            values=values, conditions=[
                "Les abeilles doivent occuper exactement les positions du motif (sans rotation ni miroir).",
                "Un combo actif bloque les combos qui partageraient une de ses cases.",
                "Les combos nécessitant une mutation ne s'activent que si la mutation requise est portée sur un emplacement du motif.",
            ],
            interactions=["Les effets des combos s'ajoutent aux effets du stuff et des bonus Gifted (HiveStats.activeCombos).", "Les positions comptent : déplacer une abeille peut casser un combo ou en activer un autre."],
            synergies=["Hive Builder pour visualiser les cases actives", "Optimiseur : échanges 2-opt et amorces par combos"],
            restrictions=["Données communautaires BSSMeta non testées en jeu ; les effets peuvent être rééquilibrés.", "Un même emplacement ne peut appartenir qu'à un seul combo actif."],
            examples=examples, sources=["wiki.hive-combo", "bssmeta.hive-combos"],
            status="expérimental", confidence="moyenne", tags=["hive combos", "combos", label.lower()], derived=True,
            verified="2026-12-25", version=GAME_VERSION,
        ))
    return out


# ---------------------------------------------------------------------------
# Fiches dérivées : champs et pétales
# ---------------------------------------------------------------------------

def field_entries(K, F, V, fields: list[dict], petals: list[dict]) -> list[dict]:
    values = []
    for f in sorted(fields, key=lambda x: (x.get("access") != "normal", x.get("name") or "")):
        shares = f.get("colorShares") or {}
        size = (f.get("size") or {}).get("label") or "?"
        values.append(V(
            f"{f['name']} ({'spécial' if f.get('access') == 'special' else 'normal'})",
            f"parts blanc/rouge/bleu : {round((shares.get('white') or 0) * 100)} / {round((shares.get('red') or 0) * 100)} / {round((shares.get('blue') or 0) * 100)} % ; "
            f"taille {size} ; abeilles requises {f.get('beesRequired', 0)} ; accès : {f.get('requirementLabel') or '—'} ; profil de ruche : {f.get('hiveFit') or '—'}",
        ))
    petal_text = " ".join(
        f"{p.get('color')} : {p.get('effect')} ({p.get('fields')})" for p in petals
    )
    return [K(
        "fields-reference", "Champs et pétales — tableau de référence", "Bases",
        f"23 champs (17 normaux + 6 spéciaux) avec parts de couleur blanc/rouge/bleu, taille, abeilles requises et accès ; {len(petals)} pétales de champ.",
        "Chaque champ est décrit par la proportion de fleurs blanches, rouges et bleues : cette part pondère le pollen de couleur et la capacité de champ coloré (White/Red/Blue Field Capacity). "
        "Les champs spéciaux exigent des abeilles précises ou un événement ; les champs normaux s'ouvrent avec 0, 10, 20, 25, 30 ou 35 abeilles selon le cas.",
        "Tableau généré depuis les données de champs BSSMeta (vérifiées le 29 déc. 2026) : parts de couleur utilisées pour interpoler capacité et pollen de champ ; la pondération linéaire selon la part est une hypothèse de modélisation (la wiki ne fournit que des exemples 100 % monochromes). "
        f"Pétales : {petal_text or '—'}",
        stats=[f"{len(fields)} champs", f"{len(petals)} pétales"],
        formulas=[F("Capacité de champ", "capacité × (1 + Σ part_couleur × bonus_couleur / 100 + bonus_champ / 100)", "Interpolation linéaire (hypothèse).")],
        values=values, conditions=["Les parts de couleur conditionnent le bonus de collecte (+50 %) des abeilles Blue/Red et la Field Capacity colorée."],
        interactions=["Le Field Boost cible un champ précis.", "Le Field Capacity spécifique d'un champ (ex. Coconut ×1,25) ne s'applique que dans ce champ."],
        examples=["Pine Tree Forest (85 % bleu) : un bonus Blue Field Capacity de +100 % donne 100 × 0,85 = +85 % de capacité dans ce champ."],
        sources=["wiki.fields", "wiki.field-capacity", "bssmeta.fields"],
        status="confirmé", confidence="moyenne", tags=["champs", "pétales", "parts de couleur", "référence"], derived=True, version=GAME_VERSION,
    )]


def derived_entries(K, F, V, datasets: dict) -> list[dict]:
    out = []
    out.extend(bee_entries(K, F, V, datasets.get("bees") or []))
    out.extend(equipment_entries(K, F, V, datasets.get("equipment") or []))
    out.extend(combo_group_entries(K, F, V, datasets.get("combos") or []))
    if datasets.get("fields"):
        out.extend(field_entries(K, F, V, datasets.get("fields") or [], datasets.get("petals") or []))
    return out


# ---------------------------------------------------------------------------
# Enrichissement des fiches existantes
# ---------------------------------------------------------------------------

def _to_formula(entry) -> dict:
    if isinstance(entry, dict):
        return entry
    name, expression = entry[0], entry[1]
    note = entry[2] if len(entry) > 2 else None
    return {"name": name, "expression": expression, "note": note}


def enrich_entries(entries: list[dict], S) -> None:
    by_id = {e["id"]: e for e in entries}
    for eid, patch in ENRICH.items():
        entry = by_id.get(eid)
        if entry is None:
            continue
        for field, value in patch.items():
            if field == "replace":
                # Remplacement complet d'un champ (ex. formules obsolètes corrigées).
                for target, items in value.items():
                    if target == "formulas":
                        entry["formulas"] = [_to_formula(x) for x in items]
                    elif target == "values":
                        entry["values"] = [
                            {"label": x["label"], "value": x["value"]} if isinstance(x, dict) else {"label": x[0], "value": x[1]}
                            for x in items
                        ]
                    else:
                        entry[target] = items
                continue
            if field == "sources":
                existing = {s.get("key") for s in entry["sources"]}
                for key in value:
                    if key not in existing:
                        entry["sources"].extend(S(key))
                        existing.add(key)
            elif field == "formulas":
                existing = {(f.get("name"), f.get("expression")) for f in entry["formulas"]}
                for item in value:
                    f = _to_formula(item)
                    if (f["name"], f["expression"]) not in existing:
                        entry["formulas"].append(f)
                        existing.add((f["name"], f["expression"]))
            elif field == "values":
                existing = {v.get("label") for v in entry["values"]}
                for item in value:
                    label, val = (item["label"], item["value"]) if isinstance(item, dict) else (item[0], item[1])
                    if label not in existing:
                        entry["values"].append({"label": label, "value": val})
                        existing.add(label)
            elif isinstance(value, str):
                entry[field] = value
            elif isinstance(value, (list, tuple)):
                current = list(entry.get(field) or [])
                for item in value:
                    if item not in current:
                        current.append(item)
                entry[field] = current
