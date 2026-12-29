import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { makeTestContext } from "./helpers.ts";
import { createApp } from "../server/app.ts";

const ctx = makeTestContext();
let server: Server;
let base = "";

beforeAll(async () => {
  const app = createApp(ctx.services, ctx.config);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as AddressInfo;
  base = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  ctx.db.close();
});

async function getJson(path: string) {
  const res = await fetch(`${base}${path}`);
  const body = await res.json();
  return { status: res.status, body };
}

async function postJson(path: string, payload: unknown) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await res.json();
  return { status: res.status, body };
}

describe("API — lecture", () => {
  it("GET /api/health", async () => {
    const { status, body } = await getJson("/api/health");
    expect(status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.llmConfigured).toBe(false);
    expect(body.counts.knowledge).toBe(146);
  });

  it("GET /api/overview expose presets, stuff, mutations et nectars", async () => {
    const { status, body } = await getJson("/api/overview");
    expect(status).toBe(200);
    expect(body.presets.length).toBe(4);
    expect(body.loadoutSlots.length).toBe(7);
    expect(body.mutations.length).toBe(11);
    expect(body.nectars.length).toBe(5);
    expect(body.counts.quests).toBe(480);
  });

  it("GET /api/knowledge (liste et recherche)", async () => {
    const list = await getJson("/api/knowledge");
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(146);
    expect(list.body.categories.length).toBeGreaterThan(5);
    const search = await getJson("/api/knowledge?q=field%20boost");
    expect(search.status).toBe(200);
    expect(search.body.mode).toBe("hybrid-bm25-lexical");
    expect(search.body.entries[0].id).toBe("field-boost");
    const status = await getJson("/api/knowledge?status=" + encodeURIComponent("confirmé"));
    expect(status.body.entries.every((e: { status: string }) => e.status === "confirmé")).toBe(true);
  });

  it("GET /api/knowledge/:id et 404", async () => {
    const ok = await getJson("/api/knowledge/gifted-bee");
    expect(ok.status).toBe(200);
    expect(ok.body.name).toMatch(/Gifted/i);
    expect(ok.body.sources.length).toBeGreaterThan(0);
    const missing = await getJson("/api/knowledge/introuvable");
    expect(missing.status).toBe(404);
  });

  it("GET /api/sources", async () => {
    const { status, body } = await getJson("/api/sources");
    expect(status).toBe(200);
    expect(body.total).toBe(137);
    expect(body.types.length).toBeGreaterThan(1);
    const filtered = await getJson("/api/sources?type=wiki");
    expect(filtered.body.sources.every((s: { type: string }) => s.type === "wiki")).toBe(true);
  });

  it("GET /api/bees, filtres et fiche avec stats", async () => {
    const all = await getJson("/api/bees");
    expect(all.body.total).toBe(46);
    expect(all.body.counts.color.Blue).toBe(11);
    expect(all.body.mutations.length).toBe(11);
    const blue = await getJson("/api/bees?color=Blue");
    expect(blue.body.total).toBe(11);
    const search = await getJson("/api/bees?q=tabby");
    expect(search.body.bees[0].id).toBe("tabby");
    const detail = await getJson("/api/bees/tabby?level=11&gifted=true");
    expect(detail.status).toBe(200);
    // Tabby niveau 11 Gifted : 10 × (1 + 0,05 × 10) × 1,5 = 22,5 (collecte +5 %/niveau confirmée)
    expect(detail.body.stats.gather.amountPerGather).toBeCloseTo(22.5, 6);
    const missing = await getJson("/api/bees/unknown-bee");
    expect(missing.status).toBe(404);
  });

  it("GET /api/equipment, /api/fields, /api/amulets, /api/beequips", async () => {
    const eq = await getJson("/api/equipment?kind=boots");
    expect(eq.body.total).toBe(5);
    expect(eq.body.hiveSlots.length).toBe(25);
    const item = await getJson("/api/equipment/dark-scythe");
    expect(item.body.name).toBe("Dark Scythe");
    const fields = await getJson("/api/fields");
    expect(fields.body.total).toBe(23);
    expect(fields.body.petals.length).toBe(13);
    const amulets = await getJson("/api/amulets");
    expect(amulets.body.total).toBe(11);
    expect(amulets.body.supremeStar).toBeTruthy();
    const beequips = await getJson("/api/beequips");
    expect(beequips.body.total).toBe(27);
  });

  it("GET /api/combos avec filtres", async () => {
    const all = await getJson("/api/combos");
    expect(all.body.total).toBe(204);
    expect(Object.keys(all.body.groups).length).toBeGreaterThan(5);
    const mutation = await getJson("/api/combos?mutation=1");
    expect(mutation.body.total).toBe(56);
    expect(mutation.body.combos.every((c: { mutation: string | null }) => !!c.mutation)).toBe(true);
    const detail = await getJson("/api/combos/combo-001");
    expect(detail.body.name).toBe("Battle Momentum");
  });

  it("GET /api/mobs, /api/quests, /api/items, /api/recipes, /api/leveling", async () => {
    const mobs = await getJson("/api/mobs");
    expect(mobs.body.total).toBe(17);
    const crab = mobs.body.mobs.find((m: { name: string }) => m.name === "Coconut Crab");
    expect(crab.healthOptions).toEqual([250000]);
    const quests = await getJson("/api/quests");
    expect(quests.body.total).toBe(12);
    expect(quests.body.npcs.find((n: { id: string }) => n.id === "black-bear").questCount).toBe(93);
    const items = await getJson("/api/items");
    expect(items.body.total).toBe(115);
    const recipes = await getJson("/api/recipes");
    expect(Object.keys(recipes.body.recipes).length).toBeGreaterThanOrEqual(16);
    expect(recipes.body.reviewed).toBeTruthy();
    const leveling = await getJson("/api/leveling");
    expect(leveling.body.bondToReach["25"]).toBeTruthy();
  });
});

describe("API — calculs et plans", () => {
  it("POST /api/calculate", async () => {
    const { status, body } = await postJson("/api/calculate", {
      cells: [
        { beeId: "tabby", gifted: true, level: 11, c: 1, r: 1 },
        { beeId: "basic", gifted: true, level: 1, c: 2, r: 1 },
      ],
      loadout: {},
      fieldId: "pine-tree-forest",
      fieldBoostStacks: 2,
      slots: 25,
    });
    expect(status).toBe(200);
    expect(body.stats.beeCount).toBe(2);
    expect(body.fieldBoost.factor).toBe(3);
    expect(body.field.id).toBe("pine-tree-forest");
    expect(body.bees).toHaveLength(2);
    expect(body.assumptions.length).toBeGreaterThan(2);
  });

  it("POST /api/calculate accepte les cellules vides", async () => {
    const { status, body } = await postJson("/api/calculate", {
      cells: [
        { c: 1, r: 1, beeId: null, gifted: false, level: 1 },
        { c: 2, r: 1, beeId: "music", gifted: false, level: 5 },
      ],
      loadout: {},
    });
    expect(status).toBe(200);
    expect(body.stats.beeCount).toBe(1);
  });

  it("POST /api/calculate rejette les données invalides", async () => {
    const { status, body } = await postJson("/api/calculate", { cells: "pas un tableau" });
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
    expect(Array.isArray(body.issues)).toBe(true);
  });

  it("POST /api/calculate/nectar", async () => {
    const { status, body } = await postJson("/api/calculate/nectar", { nectar: "Comforting", hours: 24, planter: "Petal Planter" });
    expect(status).toBe(200);
    expect(body.buffs.length).toBe(3);
    expect(body.planterMultiplier).toBe(1.5);
    const bad = await postJson("/api/calculate/nectar", { nectar: "Inconnu", hours: 2 });
    expect(bad.status).toBe(400);
  });

  it("POST /api/optimize", async () => {
    const { status, body } = await postJson("/api/optimize", {
      color: "Blue",
      objective: "honey",
      slots: 10,
      level: 12,
      currentHive: ["buoyant", "buoyant", "music"],
      maxPerType: 4,
    });
    expect(status).toBe(200);
    expect(body.hiveAfter.length).toBe(10);
    expect(body.scoreAfter).toBeGreaterThanOrEqual(body.scoreBefore);
    expect(body.meta.notGlobalOptimum).toBe(true);
  });

  it("POST /api/plan/leveling, resources, quests, combat", async () => {
    const leveling = await postJson("/api/plan/leveling", { beeId: "tabby", fromLevel: 1, toLevel: 10, useGiftedPuppy: true });
    expect(leveling.status).toBe(200);
    expect(leveling.body.beeName).toBe("Tabby Bee");
    expect(leveling.body.treats).toBeGreaterThan(0);

    const resources = await postJson("/api/plan/resources", { target: "Coconut Canister", owned: { "Royal Jelly": 50 } });
    expect(resources.status).toBe(200);
    expect(resources.body.targetType).toBe("equipment");
    expect(resources.body.missingRaw["Royal Jelly"]).toBeGreaterThan(0);

    const quests = await postJson("/api/plan/quests", { npc: "spirit-bear", limit: 10 });
    expect(quests.status).toBe(200);
    expect(quests.body.totalMatched).toBeGreaterThan(0);

    const combat = await postJson("/api/plan/combat", {
      mob: "Coconut Crab",
      cells: [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }],
      loadout: {},
      mobLevel: 1,
    });
    expect(combat.status).toBe(200);
    expect(combat.body.expectedWaveDamage).toBeCloseTo(4, 6);
    // Sans mobLevel explicite : niveau 12 du Coconut Crab → précision 1/2^11, damage ≈ 0,00195 (arrondi 0).
    const defaultLevel = await postJson("/api/plan/combat", {
      mob: "Coconut Crab",
      cells: [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }],
      loadout: {},
    });
    expect(defaultLevel.status).toBe(200);
    expect(defaultLevel.body.mobLevel).toBe(12);
    expect(defaultLevel.body.hitChancePct).toBeCloseTo(0.049, 3); // 100 / 2048 = 0,048828 %, arrondi à 3 décimales
    const unknownMob = await postJson("/api/plan/combat", { mob: "Dragon", cells: [] });
    expect(unknownMob.status).toBe(404);
  });

  it("POST /api/compare", async () => {
    const { status, body } = await postJson("/api/compare", {
      configs: [
        { name: "Tabby x2", cells: [{ c: 1, r: 1, beeId: "tabby" }, { c: 2, r: 1, beeId: "tabby" }] },
        { name: "Basic x2", cells: [{ c: 1, r: 1, beeId: "basic" }, { c: 2, r: 1, beeId: "basic" }] },
      ],
    });
    expect(status).toBe(200);
    expect(body.configs.length).toBe(2);
    expect(body.winners.capacity).toBe("Tabby x2");
    const tooFew = await postJson("/api/compare", { configs: [{ name: "Seule", cells: [] }] });
    expect(tooFew.status).toBe(400);
  });

  it("POST /api/chat (mode déterministe)", async () => {
    const { status, body } = await postJson("/api/chat", { message: "comment fonctionne le field boost ?" });
    expect(status).toBe(200);
    expect(body.mode).toBe("deterministic");
    expect(body.intent).toBe("knowledge");
    expect(body.answer).toContain("Field Boost");
    expect(body.sources.length).toBeGreaterThan(0);
    const empty = await postJson("/api/chat", { message: "" });
    expect(empty.status).toBe(400);
  });

  it("route inconnue → 404 JSON", async () => {
    const { status, body } = await getJson("/api/route-inexistante");
    expect(status).toBe(404);
    expect(body.error).toContain("introuvable");
  });
});
