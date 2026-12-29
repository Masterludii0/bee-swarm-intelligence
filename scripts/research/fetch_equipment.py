"""Fetch equipment, tool and amulet pages from the BSS Wiki (research only)."""
import os
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "research_raw", "research_gear_pages")
os.makedirs(OUT, exist_ok=True)

SLUGS = {
    # hats / masks
    "helmet": "helmet", "propeller-hat": "propeller-hat", "beekeepers-mask": "beekeepers-mask",
    "fire-mask": "fire-mask", "bubble-mask": "bubble-mask", "honey-mask": "honey-mask",
    "strange-goggles": "strange-goggles", "demon-mask": "demon-mask", "diamond-mask": "diamond-mask",
    "gummy-mask": "gummy-mask", "bbm-mask": "bbm-mask", "mondo-bbm-mask": "mondo-bbm-mask",
    # bags
    "pouch": "pouch", "jar": "jar", "backpack": "backpack", "canister": "canister",
    "mega-jug": "mega-jug", "compressor": "compressor", "elite-barrel": "elite-barrel",
    "port-o-hive": "port-o-hive", "red-port-o-hive": "red-port-o-hive", "blue-port-o-hive": "blue-port-o-hive",
    "porcelain-port-o-hive": "porcelain-port-o-hive", "coconut-canister": "coconut-canister",
    # belts
    "belt-pocket": "belt-pocket", "belt-bag": "belt-bag", "mondo-belt-bag": "mondo-belt-bag",
    "honeycomb-belt": "honeycomb-belt", "petal-belt": "petal-belt", "coconut-belt": "coconut-belt",
    # boots
    "basic-boots": "basic-boots", "hiking-boots": "hiking-boots", "beekeepers-boots": "beekeepers-boots",
    "coconut-clogs": "coconut-clogs", "gummy-boots": "gummy-boots",
    # guards
    "bomber-guard": "bomber-guard", "brave-guard": "brave-guard", "hasty-guard": "hasty-guard",
    "looker-guard": "looker-guard", "red-guard": "red-guard", "blue-guard": "blue-guard",
    "elite-red-guard": "elite-red-guard", "elite-blue-guard": "elite-blue-guard",
    "riley-guard": "riley-guard", "bucko-guard": "bucko-guard", "crimson-guard": "crimson-guard",
    "cobalt-guard": "cobalt-guard",
    # tools
    "scooper": "scooper", "rake": "rake", "clippers": "clippers", "magnet": "magnet", "vacuum": "vacuum",
    "super-scooper": "super-scooper", "pulsar": "pulsar", "electro-magnet": "electro-magnet",
    "scissors": "scissors", "honey-dipper": "honey-dipper", "bubble-wand": "bubble-wand",
    "scythe": "scythe", "sticker-seeker": "sticker-seeker", "golden-rake": "golden-rake",
    "spark-staff": "spark-staff", "porcelain-dipper": "porcelain-dipper", "petal-wand": "petal-wand",
    "tide-popper": "tide-popper", "dark-scythe": "dark-scythe", "gummyballer": "gummyballer",
    # amulets
    "moon-amulet": "moon-amulet", "ant-amulet": "ant-amulet", "stick-bug-amulet": "stick-bug-amulet",
    "shell-amulet": "shell-amulet", "cog-amulet": "cog-amulet", "king-beetle-amulet": "king-beetle-amulet",
    "star-amulet": "star-amulet",
}

for slug in SLUGS:
    path = os.path.join(OUT, slug + ".html")
    if os.path.exists(path) and os.path.getsize(path) > 5000:
        continue
    url = f"https://beeswarmsimulatorwiki.com/wiki/{slug}/"
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (research; BSS knowledge base)"})
        data = urllib.request.urlopen(request, timeout=30).read()
        with open(path, "wb") as out:
            out.write(data)
        print(slug, len(data))
    except Exception as exc:  # noqa: BLE001
        print("FAIL", slug, exc)
    time.sleep(0.1)
