"""Parse the fetched wiki bee pages into a normalized JSON seed.

Research-only helper. Output: data/seed/bees.json
"""
import json
import os
import re
from bs4 import BeautifulSoup

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PAGES = os.path.join(ROOT, "research_raw", "research_bee_pages")
OUT = os.path.join(ROOT, "data", "seed")
os.makedirs(OUT, exist_ok=True)

with open(os.path.join(ROOT, "research_raw", "bssmeta_hive-catalog.json"), encoding="utf-8-sig") as f:
    catalog = json.load(f)


def clean(text: str) -> str:
    text = text.replace("\xa0", " ").replace("’", "'")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text.strip()


def parse_bee(entry):
    bee_id = entry["id"]
    slug = entry["name"].lower().replace(" ", "-")
    html = open(os.path.join(PAGES, bee_id + ".html"), encoding="utf-8").read()
    soup = BeautifulSoup(html, "html.parser")
    main = soup.find("main") or soup
    for tag in main(["script", "style", "nav", "footer"]):
        tag.decompose()
    text = clean(main.get_text("\n", strip=True))
    lines = text.split("\n")
    flat = re.sub(r"\s+", " ", text)
    url = f"https://beeswarmsimulatorwiki.com/wiki/{slug}/"

    def after(label, offset=1):
        for i, line in enumerate(lines):
            if line == label and i + offset < len(lines):
                return lines[i + offset]
        return None

    # updated date
    updated = None
    if "Updated" in lines:
        i = lines.index("Updated")
        updated = lines[i + 1] if i + 1 < len(lines) else None

    rarity = after("Rarity") or entry["rarity"]
    color = after("Color") or entry["color"]
    energy = after("Energy")
    speed = after("Speed")
    attack = after("Attack")

    # description: first quoted line
    description = ""
    for line in lines:
        if line.startswith('"') and line.endswith('"') and len(line) > 10:
            description = line.strip('"')
            break

    # Stats block
    stats_flat = re.sub(r"\s+", " ", stats_part) if False else flat
    collect = re.search(r"Collects\s+([\d,.]+)\s+pollen\s+in\s+([\d.]+)\s+seconds?\b", flat, re.I)
    make = re.search(r"Makes\s+([\d,.]+)\s+honey\s+in\s+([\d.]+)\s+seconds?\b", flat, re.I)
    gather_amount = float(collect.group(1).replace(",", "")) if collect else None
    gather_seconds = float(collect.group(2)) if collect else None
    convert_amount = float(make.group(1).replace(",", "")) if make else None
    convert_seconds = float(make.group(2)) if make else None

    # Gifted hive bonus / abilities
    stats_part = text.split("\nStats\n", 1)[1] if "\nStats\n" in text else text
    abilities_part = ""
    if "\nAbilities\n" in stats_part:
        after_stats = stats_part.split("\nAbilities\n", 1)[1]
        marker = re.search(r"\n[A-Z][^\n]*? has a base pollen collection", after_stats)
        abilities_part = after_stats[: marker.start()] if marker else after_stats.split("\nPollen Collection")[0]
    gift_marker = "🌟\nGifted Hive Bonus"
    gifted_bonus = None
    if gift_marker in stats_part:
        tail = stats_part.split(gift_marker, 1)[1]
        # remove leading ": " and stop at Abilities heading if any
        tail = tail.lstrip("\n :")
        lines_g = tail.split("\n")
        buf = []
        for ln in lines_g:
            if ln == "Abilities" or ln.startswith("Unlike ") or ln.startswith("Abilities"):
                break
            buf.append(ln)
            if ln.endswith(".") or len(buf) > 3:
                break
        gifted_bonus = re.sub(r"\s+", " ", " ".join(buf)).strip(" :").rstrip(".").strip()
    else:
        m = re.search(r"(?:Gifted Hive Bonus|Gifted Bonus)\s*\n?:?\s*([^\n]+)", stats_part)
        if m:
            gifted_bonus = m.group(1).strip(" :")

    stats_flavor = ""
    if make:
        m2 = re.search(r"Makes\s+[\d,.]+\s+honey\s+in\s+[\d.]+\s+seconds?\.\s*(.+?)\s*(?:🌟|Gifted Hive Bonus)", flat, re.I)
        if m2:
            stats_flavor = re.sub(r"\s+", " ", m2.group(1)).strip().replace(" ,", ",")

    # Abilities list
    abilities = []
    abil_text = abilities_part.strip()
    if abil_text and not abil_text.startswith("None"):
        parts = re.split(r"\n(?=\[[^\]]+\]\n)", "\n" + abil_text)
        for part in parts:
            part = part.strip()
            m = re.match(r"\[([^\]]+)\]\n?(.*)", part, re.S)
            if not m:
                continue
            name, desc = m.group(1).strip(), re.sub(r"\s+", " ", m.group(2)).strip()
            abilities.append({"name": name.replace("🌟", "").strip(), "description": desc, "gifted": name.startswith("🌟")})
    elif abil_text.startswith("None"):
        abilities_part = "None."

    # Obtain / acquisition: intro after first heading before favorites
    obtain_lines = []
    started = False
    for ln in lines:
        if ln == entry["name"] or ln == entry["name"] + " Original":
            continue
        if re.match(rf"^{re.escape(entry['name'])} (is|was) ", ln) or re.match(rf"^{re.escape(entry['name'])}'s ", ln):
            started = True
        if started:
            if ln in ("Stats",) or ln.startswith("Like all other Event bees") or "favorite treat is" in ln or "favorite treat" in ln:
                break
            obtain_lines.append(ln)
    # Prefer the clean opening sentence(s) from the flattened intro.
    obtain = ""
    if f"{entry['name']} is " in flat:
        tail = flat.split(f"{entry['name']} is ", 1)[1]
        obtain = entry["name"] + " is " + tail
        for stop in [" Like all other Event bees", " favorite treat is", " favorite treat are", " Stats Collects", " Stats Makes"]:
            idx = obtain.find(stop)
            if idx > 0:
                obtain = obtain[:idx]
        obtain = re.sub(r"\s+[A-Z][A-Za-z' ]{0,35}Bee's\s*$", "", obtain)
        obtain = re.sub(r"\s+\.", ".", obtain).replace(" ,", ",").strip()
    if len(obtain) > 560:
        cut = obtain.find(". ", 180)
        obtain = obtain[: cut + 1] if cut > 0 else obtain[:560]

    favorite_treat = None
    m = re.search(rf"favorite [Tt]reat (?:is|are)\s+(.+?)(?=\s*\.|\s+{re.escape(entry['name'])}\s+(?:likes|does))", flat)
    if m:
        favorite_treat = re.sub(r"\s+", " ", m.group(1)).strip()
        favorite_treat = re.sub(r"^not\s+", "", favorite_treat)
    likes, dislikes = [], []

    def split_fields(value: str):
        value = re.sub(r"^the\s+", "", value.strip())
        value = re.sub(r"^and\s+", "", value)
        value = value.replace(" ,", ",")
        return [re.sub(r"^the\s+", "", x.strip()) for x in re.split(r",\s*(?:and\s+)?|\s+and\s+", value) if x.strip()]

    # Normalize spaces before periods and around commas.
    norm = re.sub(r"\s+\.", ".", flat).replace(" ,", ",")
    m = re.search(r"likes the\s+(.+?)\.\s+It dislikes the\s+(.+?)\.", norm)
    if m:
        likes, dislikes = split_fields(m.group(1)), split_fields(m.group(2))
    else:
        m = re.search(r"likes the\s+(.+?)\.\s+It does not dislike any field", norm)
        if m:
            likes = split_fields(m.group(1))
        else:
            m = re.search(r"dislikes the\s+(.+?)\.", norm)
            if m:
                dislikes = split_fields(m.group(1))

    ref = entry["reference"]
    out = {
        "id": bee_id,
        "name": entry["name"],
        "slug": slug,
        "rarity": rarity,
        "color": color,
        "event": rarity == "Event",
        "description": description,
        "energy": None if energy and energy.lower() == "unlimited" else float(energy) if energy else None,
        "energyUnlimited": bool(energy and energy.lower() == "unlimited"),
        "speed": float(speed) if speed else None,
        "attack": float(attack) if attack else None,
        "gatherAmount": gather_amount,
        "gatherSeconds": gather_seconds,
        "convertAmount": convert_amount,
        "convertSeconds": convert_seconds,
        "giftedHiveBonus": gifted_bonus or ref.get("gifted", ""),
        "statsFlavor": stats_flavor,
        "abilities": abilities,
        "abilitiesRaw": re.sub(r"\s+", " ", abil_text).strip(),
        "favoriteTreat": favorite_treat,
        "likes": likes,
        "dislikes": dislikes,
        "obtain": obtain,
        "image": f"/assets/bees/{bee_id}.png",
        "source": url,
        "wikiUpdated": updated,
        "wikiReference": {
            "attack": ref.get("attack"),
            "speed": ref.get("speed"),
            "energy": ref.get("energy"),
            "abilities": ref.get("abilities"),
            "passives": ref.get("passives"),
            "gifted": ref.get("gifted"),
        },
    }
    return out


bees = [parse_bee(entry) for entry in catalog["bees"]]
with open(os.path.join(OUT, "bees.raw.json"), "w", encoding="utf-8") as f:
    json.dump(bees, f, ensure_ascii=False, indent=2)

for b in bees:
    print(b["id"], "|", b["rarity"], b["color"], "| G", b["gatherAmount"], "/", b["gatherSeconds"], "C", b["convertAmount"], "/", b["convertSeconds"], "| A", b["attack"], "| abilities", len(b["abilities"]), "|", b["giftedHiveBonus"], "| treat", b["favoriteTreat"], "| likes", len(b["likes"]))
