"""Fetch the 46 bee pages from the Bee Swarm Simulator Wiki (research only)."""
import json
import os
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "research_raw", "research_bee_pages")
os.makedirs(OUT, exist_ok=True)

with open(os.path.join(ROOT, "research_raw", "bssmeta_hive-catalog.json"), encoding="utf-8-sig") as f:
    catalogue = json.load(f)

for bee in catalogue["bees"]:
    path = os.path.join(OUT, bee["id"] + ".html")
    if os.path.exists(path) and os.path.getsize(path) > 5000:
        continue
    slug = bee["name"].lower().replace(" ", "-")
    url = f"https://beeswarmsimulatorwiki.com/wiki/{slug}/"
    try:
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (research; BSS knowledge base)"})
        data = urllib.request.urlopen(request, timeout=30).read()
        with open(path, "wb") as out:
            out.write(data)
        print(bee["id"], len(data))
    except Exception as exc:  # noqa: BLE001
        print("FAIL", bee["id"], url, exc)
    time.sleep(0.15)
