"""Build normalized JSON seeds for bee-swarm-intelligence from researched sources.

Inputs (research artifacts, rangés dans research_raw/ ignoré par git) :
  data/seed/bees.raw.json                 (parsed wiki bee pages)
  research_raw/bssmeta_*.json             (downloaded BSSMeta datasets)
  research_raw/research_bssmeta/guides_*  (downloaded BSSMeta guides)
  research_raw/research_wiki/*.txt        (wiki page texts)

Les chemins historiques à la racine du projet restent acceptés en repli.
Outputs: data/seed/*.json
"""
from __future__ import annotations

import json
import os
import re
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RAW = os.path.join(ROOT, "research_raw")
SEED = os.path.join(ROOT, "data", "seed")
os.makedirs(SEED, exist_ok=True)
CHECKED = "2026-12-29"
WIKI = "https://beeswarmsimulatorwiki.com/wiki/"
BSSMETA = "https://bssmeta.org/"

MISSING = object()


def resolve(name):
    """Chemin d'un artefact de recherche : racine du projet puis research_raw/."""
    direct = os.path.join(ROOT, name)
    if os.path.exists(direct):
        return direct
    return os.path.join(RAW, name)


def load(name, default=MISSING):
    path = resolve(name)
    if not os.path.exists(path):
        if default is not MISSING:
            return default
        raise FileNotFoundError(path)
    with open(path, encoding="utf-8-sig") as f:
        return json.load(f)


def dump(name, data):
    path = os.path.join(SEED, name)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    size = len(data) if isinstance(data, (list, dict)) else 0
    print(f"wrote {name} ({size} top-level items)")


def guide_text(doc):
    soup = BeautifulSoup(doc, "html.parser")
    main = soup.find("main") or soup
    for tag in main(["script", "style", "nav", "footer"]):
        tag.decompose()
    return main, re.sub(r"\n{2,}", "\n", main.get_text("\n", strip=True))


def read_text(path):
    html = open(resolve(path), encoding="utf-8").read()
    return guide_text(html)


def num(value):
    return float(str(value).replace(",", "").replace("×", "").replace("x", "").strip())


# ----------------------------------------------------------------------------
# Equipment (BSSMeta gear guide tables)
# ----------------------------------------------------------------------------

STAT_KEYS = {
    "pollen": "pollen",
    "red pollen": "redPollen",
    "blue pollen": "bluePollen",
    "white pollen": "whitePollen",
    "capacity": "capacity",
    "convert rate": "convertRate",
    "convert rate at hive": "hiveConvertRate",
    "blue bee convert rate": "blueConvertRate",
    "red bee convert rate": "redConvertRate",
    "convert amount": "convertAmount",
    "instant conversion": "instantConversion",
    "instant red conversion": "instantRedConversion",
    "instant blue conversion": "instantBlueConversion",
    "instant white conversion": "instantWhiteConversion",
    "instant flame conversion": "instantFlameConversion",
    "instant bomb conversion": "instantBombConversion",
    "instant bubble conversion": "instantBubbleConversion",
    "honey per pollen": "honeyPerPollen",
    "honey at hive": "honeyAtHive",
    "honey from tokens": "honeyFromTokens",
    "bee attack": "beeAttack",
    "attack multiplier": "attackMult",
    "red bee attack": "redBeeAttack",
    "blue bee attack": "blueBeeAttack",
    "colorless bee attack": "colorlessBeeAttack",
    "defense": "defense",
    "bee ability rate": "beeAbilityRate",
    "critical chance": "criticalChance",
    "critical power": "criticalPower",
    "super-crit chance": "superCritChance",
    "super-crit power": "superCritPower",
    "loot luck": "lootLuck",
    "bee gather pollen": "beeGatherPollen",
    "pollen from bees": "beeGatherPollen",
    "pollen from bee gathering": "beeGatherPollen",
    "tool pollen": "toolPollen",
    "pollen from tools": "toolPollen",
    "gifted bee pollen": "giftedBeePollen",
    "goo": "goo",
    "goo conversion": "gooConversion",
    "bomb pollen": "bombPollen",
    "buzz bomb pollen": "buzzBombPollen",
    "red bomb pollen": "redBombPollen",
    "blue bomb pollen": "blueBombPollen",
    "flame pollen": "flamePollen",
    "bubble pollen": "bubblePollen",
    "red field capacity": "redFieldCapacity",
    "blue field capacity": "blueFieldCapacity",
    "white field capacity": "whiteFieldCapacity",
    "coconut field capacity": "coconutFieldCapacity",
    "player movespeed": "playerMovespeed",
    "bee movespeed": "beeMovespeed",
    "jump power": "jumpPower",
    "movement collection": "movementCollection",
    "ability token lifespan": "abilityTokenLifespan",
    "bubble duration": "bubbleDuration",
    "flame duration": "flameDuration",
    "mark duration": "markDuration",
    "bond from treats": "bondFromTreats",
    "bond from battle": "bondFromBattle",
    "ticket chance": "ticketChance",
    "monster respawn time": "mobRespawn",
    "mob respawn time": "mobRespawn",
    "bee ability pollen": "abilityPollen",
    "event bee ability pollen": "eventAbilityPollen",
    "mark ability pollen": "markAbilityPollen",
    "nectar": "nectar",
}

FIELD_NAMES = [
    "sunflower", "dandelion", "mushroom", "blue flower", "clover", "spider", "bamboo",
    "strawberry", "pineapple", "stump", "cactus", "pumpkin", "pine tree", "rose",
    "mountain top", "coconut", "pepper", "ant", "hub", "mixed brick", "blue brick",
    "red brick", "white brick",
]


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def label_to_stat(label):
    key = label.strip().lower().replace("  ", " ")
    key = key.replace("pollen from bee gathering", "bee gather pollen")
    if key in STAT_KEYS:
        return STAT_KEYS[key]
    m = re.match(r"^(.+?)(?: field)? pollen$", key)
    if m:
        base = m.group(1).replace(" field", "").strip()
        if base in FIELD_NAMES:
            return f"fieldPollen.{slugify(base)}"
    return None


def parse_stat_line(line):
    raw = line.strip().rstrip(".")
    if not raw:
        return None
    low = raw.lower()
    m = re.match(r"^\+?\s*passive:?\s*(.+)$", raw, re.I)
    if m:
        body = m.group(1).strip()
        need = None
        mn = re.search(r"\(needs?\s+([^)]+)\)", body, re.I)
        if mn:
            need = mn.group(1).strip()
            body = body[: mn.start()].strip()
        return {"stat": "passive", "mode": "passive", "name": body, "requirement": need, "raw": raw}
    if low.startswith("[") and low.endswith("]"):
        return {"stat": "slotDetail", "mode": "text", "value": raw.strip("[]"), "raw": raw}
    m = re.match(r"^holds\s+([\d,]+)\s+pollen", raw, re.I)
    if m:
        return {"stat": "capacity", "mode": "flat", "value": num(m.group(1)), "raw": raw}
    m = re.match(r"^([\d,.]+)\s+pollen capacity", raw, re.I)
    if m:
        return {"stat": "capacity", "mode": "flat", "value": num(m.group(1)), "raw": raw}
    m = re.match(r"^([\d,.]+)\s+pollen per second", raw, re.I)
    if m:
        return {"stat": "toolRate", "mode": "flat", "value": num(m.group(1)), "raw": raw}
    m = re.match(r"^(x|×)\s*([\d.]+)\s+(.+)$", raw, re.I)
    if m:
        label = m.group(3).strip()
        key = label_to_stat(label)
        if key is None:
            return {"stat": "text", "mode": "text", "value": raw, "raw": raw}
        return {"stat": key, "mode": "mul", "value": float(m.group(2)), "label": label, "raw": raw}
    m = re.match(r"^([+-])\s*([\d,.]+)\s*(%?)\s*(.*)$", raw)
    if m:
        sign = -1.0 if m.group(1) == "-" else 1.0
        value = sign * num(m.group(2))
        pct = m.group(3) == "%"
        label = m.group(4).strip()
        key = label_to_stat(label)
        if key is None:
            return {"stat": "text", "mode": "text", "value": raw, "raw": raw}
        if key == "beeAttack" and pct:
            key = "attackMult"
        if key == "playerMovespeed" and pct:
            key = "playerMovespeedPct"
        return {"stat": key, "mode": "pct" if pct else "flat", "value": value, "label": label, "raw": raw}
    if "pollen" in low and ("second" in low or "flowers" in low):
        return {"stat": "toolRateNote", "mode": "text", "value": raw, "raw": raw}
    return {"stat": "text", "mode": "text", "value": raw, "raw": raw}


def parse_honey(text):
    m = re.match(r"^([\d,.]+)\s*([KMBT])?\s+Honey\b", text.strip(), re.I)
    if not m:
        return None, None
    value = num(m.group(1))
    mult = {"K": 1e3, "M": 1e6, "B": 1e9, "T": 1e12}.get((m.group(2) or "").upper(), 1)
    return value * mult, f"{m.group(1)}{m.group(2) or ''} Honey"


EQUIPMENT_TABLES = [
    (0, "Tools", "tool"),
    (1, "Bags", "bag"),
    (2, "Hats and masks", "mask"),
    (3, "Guards", "guard"),
    (4, "Belts", "belt"),
    (5, "Boots", "boots"),
]


def parse_equipment():
    main, _ = read_text("research_bssmeta/guides_gear.html")
    tables = main.find_all("table")
    equipment = []
    for ti, category, kind in EQUIPMENT_TABLES:
        rows = tables[ti].find_all("tr")
        for tr in rows[1:]:
            cells = tr.find_all(["td", "th"])
            if len(cells) < 4:
                continue
            name = cells[0].get_text(" ", strip=True)
            stat_lines = [s.strip() for s in cells[1].get_text("\n", strip=True).split("\n") if s.strip()]
            cost_lines = [s.strip() for s in cells[2].get_text("\n", strip=True).split("\n") if s.strip()]
            source = cells[3].get_text(" ", strip=True)
            effects, passives, slot_detail, raw_stats, texts = [], [], None, [], []
            for line in stat_lines:
                # Some bag cells combine capacity and Convert Rate in one sentence:
                # "Holds 10,000 pollen. +30% Convert Rate" -> split into two effects.
                parts = [line]
                mcomb = re.match(r"^(Holds\s+[\d,]+\s+pollen)\.\s*(.+)$", line, re.I)
                if mcomb:
                    parts = [mcomb.group(1), mcomb.group(2)]
                for part in parts:
                    eff = parse_stat_line(part)
                    if not eff:
                        continue
                    if eff["stat"] == "slotDetail":
                        slot_detail = eff["value"]
                    elif eff["stat"] == "passive":
                        passives.append({"name": eff["name"], "requirement": eff.get("requirement")})
                        raw_stats.append(part)
                    else:
                        effects.append(eff)
                        raw_stats.append(part)
                        if eff["mode"] == "text":
                            texts.append(eff.get("value") or part)
            honey, honey_label = None, None
            ingredients, requirements = [], []
            for line in cost_lines:
                h, hl = parse_honey(line)
                if h is not None and honey is None:
                    honey, honey_label = h, line
                    continue
                mi = re.match(r"^([\d,.]+)\s+(.+)$", line)
                if mi and not re.search(r"quest|egg|default|%", line, re.I):
                    ingredients.append({"item": mi.group(2).strip(), "quantity": num(mi.group(1))})
                else:
                    requirements.append(line)
            if honey is None and any(re.search(r"honey", l, re.I) for l in cost_lines):
                # e.g. "0 Honey(Default tool)" is handled by parse_honey; keep the rest as requirements
                pass
            equipment.append({
                "id": slugify(name),
                "name": name,
                "kind": kind,
                "category": category,
                "slotDetail": slot_detail,
                "stats": raw_stats,
                "passives": passives,
                "effects": effects,
                "costRaw": cost_lines,
                "honey": honey,
                "ingredients": ingredients,
                "requirements": requirements,
                "source": source,
                "url": f"{BSSMETA}guides/gear",
                "verifiedAt": CHECKED,
            })
    slots_table = tables[6].find_all("tr")
    hive_slots = []
    for tr in slots_table[1:]:
        cells = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
        if len(cells) >= 3 and cells[0].isdigit():
            hive_slots.append({"slot": int(cells[0]), "price": num(cells[1]), "total": num(cells[2])})
    return equipment, hive_slots


# ----------------------------------------------------------------------------
# Fields (BSSMeta fields guide tables)
# ----------------------------------------------------------------------------

def parse_fields():
    main, _ = read_text("research_bssmeta/guides_fields.html")
    tables = main.find_all("table")
    fields = []
    for ti in (0, 1):
        for tr in tables[ti].find_all("tr")[1:]:
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
            if len(cells) < 4:
                continue
            name, colors, size, req = cells[:4]
            fit = cells[4] if len(cells) > 4 else None
            mc = re.search(r"([\d.]+)%\s*white\s*/\s*([\d.]+)%\s*red\s*/\s*([\d.]+)%\s*blue", colors)
            ms = re.search(r"(\d+)\s*[×x]\s*(\d+)", size)
            mf = re.search(r"(\d+)\s+flowers", size)
            mreq = re.search(r"(\d+)", req)
            white, red, blue = (float(mc.group(1)), float(mc.group(2)), float(mc.group(3))) if mc else (0.0, 0.0, 0.0)
            if mc:
                white, red, blue = white / 100, red / 100, blue / 100
            fields.append({
                "id": slugify(name.replace(" Field", "")),
                "name": name,
                "colorShares": {"white": white, "red": red, "blue": blue},
                "size": {"label": size, "cols": int(ms.group(1)) if ms else None, "rows": int(ms.group(2)) if ms else None, "flowers": int(mf.group(1)) if mf else None},
                "beesRequired": int(mreq.group(1)) if mreq else 0,
                "requirementLabel": req,
                "hiveFit": fit,
                "access": "normal" if ti == 0 else "special",
                "source": f"{BSSMETA}guides/fields",
                "verifiedAt": CHECKED,
            })
    petals = []
    if len(tables) > 2:
        for tr in tables[2].find_all("tr")[1:]:
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["td", "th"])]
            if len(cells) >= 3:
                petals.append({"color": cells[0], "effect": cells[1], "fields": cells[2]})
    return fields, petals


# ----------------------------------------------------------------------------
# Amulets (BSSMeta amulets guide)
# ----------------------------------------------------------------------------

AMULET_NAMES = [
    ("Moon Amulet", "Moon"), ("Ant Amulet", "Ant"), ("King Beetle Amulet", "King Beetle"),
    ("Shell Amulet", "Shell"), ("Stick Bug Amulet", "Stick Bug"), ("Cog Amulet", "Cog"),
    ("Bronze Star Amulet", "Bronze Star"), ("Silver Star Amulet", "Silver Star"),
    ("Gold Star Amulet", "Gold Star"), ("Diamond Star Amulet", "Diamond Star"),
    ("Supreme Star Amulet", "Supreme Star"),
]


def parse_amulets():
    _, text = read_text("research_bssmeta/guides_amulets.html")
    lines = [l.strip() for l in text.split("\n") if l.strip()]
    amulets = []
    for name, short in AMULET_NAMES:
        try:
            start = next(i for i, l in enumerate(lines) if l == name and i > 0 and lines[i - 1] in ("Generator", "Challenge", "Boss", "Star"))
        except StopIteration:
            print("amulets: not found", name)
            continue
        end = len(lines)
        for other, _ in AMULET_NAMES:
            if other == name:
                continue
            for j in range(start + 1, len(lines) - 1):
                if lines[j] == other and lines[j - 1] in ("Generator", "Challenge", "Boss", "Star"):
                    end = min(end, j - 1)
                    break
        seg = lines[start - 1:end]
        kind, title = seg[0], seg[1]
        desc = seg[2] if len(seg) > 2 else ""
        obtain = seg[3] if len(seg) > 3 else ""
        other = any(lines[j] == "Wiki source" for j in range(start, end))
        targets = {}
        reviewed_for = []
        example = None
        possible = []
        mode = None
        pending_color = None
        for line in seg[2:]:
            if line.startswith("Reviewed community targets:"):
                reviewed_for = [s.strip() for s in line.split(":", 1)[1].split(",") if s.strip()]
                continue
            if line.startswith("Stats to look for"):
                mode = "targets"
                pending_color = None
                continue
            if line.startswith("Possible lines"):
                mode = "possible"
                pending_color = None
                me = re.search(r"\(([^)]+)\)", line)
                example = me.group(1) if me else None
                continue
            if line == "Wiki source" or line.startswith("Community tip"):
                if line.startswith("Community tip"):
                    targets.setdefault("_tip", line.replace("Community tip: ", ""))
                mode = None
                pending_color = None
                continue
            if mode == "targets":
                m = re.match(r"^(Blue|Red|White|Mixed):\s*(.*)$", line)
                if m:
                    rest = m.group(2).strip()
                    if rest:
                        targets[m.group(1)] = [s.strip() for s in rest.split(",") if s.strip()]
                        pending_color = None
                    else:
                        pending_color = m.group(1)
                elif pending_color:
                    targets[pending_color] = [s.strip() for s in line.split(",") if s.strip()]
                    pending_color = None
            elif mode == "possible":
                m = re.match(r"^(.+?):\s*(\+.+|[x×].+|\d.*)$", line)
                if m:
                    possible.append({"stat": m.group(1).strip(), "range": m.group(2).strip()})
        amulets.append({
            "id": slugify(short),
            "name": name,
            "shortName": short,
            "type": kind.lower(),
            "description": desc,
            "obtain": obtain,
            "reviewedFor": reviewed_for,
            "targets": {k: v for k, v in targets.items() if not k.startswith("_")},
            "communityTip": targets.get("_tip"),
            "exampleTier": example,
            "possibleLines": possible,
            "source": f"{BSSMETA}guides/amulets",
            "verifiedAt": CHECKED,
        })
    return amulets


# ----------------------------------------------------------------------------
# Knowledge helpers
# ----------------------------------------------------------------------------

def normalize_bees():
    raw = load("data/seed/bees.raw.json")
    catalog = {b["id"]: b for b in load("bssmeta_hive-catalog.json")["bees"]}
    bees = []
    for bee in raw:
        cat = catalog[bee["id"]]
        ref = bee.get("wikiReference", {})
        abilities = bee.get("abilities") or []
        obtain = (bee.get("obtain") or "").strip()
        obtain = re.sub(r"\s+", " ", obtain)
        bees.append({
            "id": bee["id"],
            "name": bee["name"],
            "slug": bee["slug"],
            "rarity": bee["rarity"],
            "color": bee["color"],
            "event": bee["rarity"] == "Event",
            "description": bee["description"],
            "energy": bee["energy"],
            "energyUnlimited": bee["energyUnlimited"],
            "speed": bee["speed"],
            "attack": bee["attack"],
            "gatherAmount": bee["gatherAmount"],
            "gatherSeconds": bee["gatherSeconds"],
            "convertAmount": bee["convertAmount"],
            "convertSeconds": bee["convertSeconds"],
            "giftedHiveBonus": (bee["giftedHiveBonus"] or "").strip().rstrip("."),
            "ownedStatModifiers": bee.get("statsFlavor") or "",
            "abilities": [{"name": a["name"], "description": a["description"], "gifted": bool(a.get("gifted"))} for a in abilities],
            "favoriteTreat": bee["favoriteTreat"],
            "likes": bee["likes"],
            "dislikes": bee["dislikes"],
            "obtain": obtain,
            "wikiUpdated": bee.get("wikiUpdated"),
            "source": bee["source"],
            "dataset": {
                "bssmetaHref": cat.get("href"),
                "reference": ref,
            },
            "notes": "gatherAmount/convertAmount sont les valeurs affichées au niveau 1 sur le wiki (modificateurs propres de l'abeille inclus).",
        })
    return bees


def normalize_beequips():
    data = load("bssmeta_beequips.json")
    sources = data.get("sources", {})
    out = []
    for b in data["beequips"]:
        pool = []
        for row in b.get("pool", []):
            scope, stat, rng, maximum = (list(row) + [None, None, None, None])[:4]
            pool.append({"scope": "bee" if scope == "b" else "hive", "stat": stat, "range": rng, "max": maximum})
        builds = {}
        for color, bd in (b.get("builds") or {}).items():
            if not isinstance(bd, dict):
                continue
            builds[color] = {
                "tier": bd.get("tier"),
                "count": bd.get("count"),
                "runOn": bd.get("runOn"),
                "targets": bd.get("targets") or [],
                "notes": bd.get("notes"),
                "sourceKeys": bd.get("src") or [],
            }
        out.append({
            "id": b["id"],
            "name": b["name"],
            "beesmas": bool(b.get("beesmas")),
            "pool": pool,
            "builds": builds,
            "source": f"{BSSMETA}guides/beequips",
            "verifiedAt": data.get("reviewed", CHECKED),
        })
    return out, sources, data.get("glossary", [])


def normalize_combos():
    data = load("bssmeta_hive-combos.json")
    out = []
    for i, c in enumerate(data["combos"]):
        slots = c.get("slots") or []
        cols = [s["c"] for s in slots]
        rows = [s["r"] for s in slots]
        grid = []
        for r in range(min(rows), max(rows) + 1):
            line = ""
            for col in range(min(cols), max(cols) + 1):
                cell = next((s for s in slots if s["c"] == col and s["r"] == r), None)
                if cell is None:
                    line += "."
                else:
                    name = cell["bee"]
                    line += (name[0] if len(name) == 1 else name[:2]) if True else name
            grid.append(line)
        out.append({
            "id": f"combo-{i + 1:03d}",
            "name": c["name"],
            "group": c.get("group", "other"),
            "effects": c.get("effects") or [],
            "mutation": c.get("mutation"),
            "reward": c.get("reward"),
            "slots": slots,
            "size": len(slots),
            "shape": {"cols": max(cols) - min(cols) + 1, "rows": max(rows) - min(rows) + 1},
            "needsGifted": any(s.get("gifted") for s in slots),
            "source": f"{WIKI}hive-combo/",
            "secondarySource": f"{BSSMETA}guides/hive-combos",
            "verifiedAt": data.get("lastChecked", CHECKED),
            "status": "expérimental",
            "note": "Liste communautaire (BSSMeta) non testée en jeu ; les combos peuvent être rééquilibrés.",
        })
    return out


def normalize_mobs():
    data = load("bssmeta_mobs.json")
    return {
        "mobs": data["mobs"],
        "note": data.get("_note"),
        "sources": data.get("_sources") or [f"{BSSMETA}guides/mobs"],
        "verifiedAt": data.get("lastUpdated", CHECKED),
    }


NPC_NAMES = {
    "black-bear": "Black Bear", "mother-bear": "Mother Bear", "panda-bear": "Panda Bear",
    "science-bear": "Science Bear", "dapper-bear": "Dapper Bear", "polar-bear": "Polar Bear",
    "onett": "Onett", "spirit-bear": "Spirit Bear", "gifted-riley-bee": "Gifted Riley Bee",
    "gifted-bucko-bee": "Gifted Bucko Bee", "brown-bear": "Brown Bear", "robo-bear": "Robo Bear",
}


def normalize_quests():
    data = load("bssmeta_quests.json")
    npcs = []
    for npc_id, body in data.items():
        groups = []
        total = 0
        for gi, g in enumerate(body.get("groups", [])):
            title = g.get("title", f"Groupe {gi + 1}")
            stage = None
            ms = re.search(r"Stage\s+(\d+)", title)
            if ms:
                stage = int(ms.group(1))
            raw_quests = g.get("quests", [])
            if isinstance(raw_quests, dict):
                raw_quests = [raw_quests]
            quests = []
            for q in raw_quests:
                if not isinstance(q, dict):
                    q = {"name": str(q), "tasks": [], "reward": []}
                quests.append({
                    "n": q.get("n"), "name": q.get("name"), "tasks": q.get("tasks") or [],
                    "reward": q.get("reward") or [], "flag": q.get("flag"),
                })
            total += len(quests)
            group = {"stage": stage, "title": title, "quests": quests}
            if g.get("note"):
                group["note"] = g["note"]
            if g.get("columns"):
                group["columns"] = g["columns"]
            if g.get("check"):
                group["check"] = g["check"]
            groups.append(group)
        npcs.append({"id": npc_id, "name": NPC_NAMES.get(npc_id, npc_id.replace("-", " ").title()), "questCount": total, "groups": groups})
    return {"npcs": npcs, "totalQuests": sum(n["questCount"] for n in npcs), "source": f"{BSSMETA}guides/quests", "verifiedAt": CHECKED}


def main():
    equipment, hive_slots = parse_equipment()
    fields, petals = parse_fields()
    bees = normalize_bees()
    beequips, beequip_sources, beequip_glossary = normalize_beequips()
    amulets = parse_amulets()
    combos = normalize_combos()
    mobs = normalize_mobs()
    quests = normalize_quests()
    items = load("bssmeta_items.json")
    recipes = load("bssmeta_recipes.json")
    leveling = load("bssmeta_leveling.json")
    supreme = load("bssmeta_supreme-star.json")
    catalog = load("bssmeta_hive-catalog.json")

    dump("bees.json", {"bees": bees, "mutations": catalog.get("mutations"), "meta": {"count": len(bees), "source": "https://beeswarmsimulatorwiki.com/wiki/Bees/", "checkedAt": CHECKED}})
    dump("equipment.json", {"equipment": equipment, "hiveSlots": hive_slots, "meta": {"count": len(equipment), "source": f"{BSSMETA}guides/gear", "checkedAt": CHECKED}})
    dump("fields.json", {"fields": fields, "petals": petals, "meta": {"count": len(fields), "source": f"{BSSMETA}guides/fields", "checkedAt": CHECKED}})
    dump("amulets.json", {"amulets": amulets, "supremeStar": supreme, "meta": {"count": len(amulets), "source": f"{BSSMETA}guides/amulets", "checkedAt": CHECKED}})
    dump("beequips.json", {"beequips": beequips, "glossary": beequip_glossary, "sources": beequip_sources, "meta": {"count": len(beequips), "reviewed": "2026-11-21"}})
    dump("combos.json", {"combos": combos, "meta": {"count": len(combos), "groups": sorted(set(c["group"] for c in combos)), "source": f"{BSSMETA}guides/hive-combos", "checkedAt": CHECKED}})
    dump("mobs.json", mobs)
    dump("quests.json", quests)
    dump("items.json", {"items": items.get("items", items), "checked": items.get("checked"), "source": f"{BSSMETA}database/items"})
    dump("recipes.json", {"recipes": recipes.get("recipes"), "equipmentCosts": recipes.get("equipment"), "reviewed": recipes.get("reviewed"), "source": recipes.get("source")})
    dump("leveling.json", {"leveling": leveling})
    dump("catalog.json", {"bees": catalog.get("bees"), "meta": {"source": "bssmeta hive-catalog"}})

    # Knowledge base + sources registry
    import sys
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from knowledge_seed import build_knowledge, source_registry, KB
    knowledge = build_knowledge(
        {"amulets": amulets},
        {"bees": bees, "equipment": equipment, "combos": combos, "fields": fields, "petals": petals, "supreme": supreme},
    )
    curated_count = sum(1 for k in knowledge if not k.get("derived"))
    derived_count = len(knowledge) - curated_count
    dump("knowledge.json", {
        "entries": knowledge,
        "meta": {"count": len(knowledge), "checkedAt": CHECKED, "curated": curated_count, "derived": derived_count},
    })
    registry = source_registry()
    dump("sources.json", {"sources": registry, "meta": {"count": len(registry), "checkedAt": CHECKED}})

    counts = {
        "knowledge": len(knowledge), "knowledgeCurated": curated_count, "knowledgeDerived": derived_count, "sources": len(registry),
        "bees": len(bees), "equipment": len(equipment), "fields": len(fields), "amulets": len(amulets),
        "beequips": len(beequips), "combos": len(combos), "mobs": len(mobs["mobs"]), "npcs": len(quests["npcs"]),
        "quests": quests["totalQuests"], "hiveSlots": len(hive_slots),
        "beesWithAbilities": sum(1 for b in bees if b["abilities"]),
        "beesMissingGather": [b["id"] for b in bees if b["gatherAmount"] is None],
        "beesMissingConvert": [b["id"] for b in bees if b["convertAmount"] is None],
        "beesMissingObtain": [b["id"] for b in bees if not b["obtain"] or len(b["obtain"]) < 25],
        "equipmentWithoutEffects": [e["name"] for e in equipment if not e["effects"] and not e["passives"]],
    }
    print(json.dumps(counts, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
