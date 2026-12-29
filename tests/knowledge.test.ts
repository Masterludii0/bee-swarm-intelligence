import { afterAll, describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import { allKnowledge, retrieveKnowledge } from "../server/rag/retriever.ts";
import { loadSeeds } from "../server/seeds.ts";
import type { KnowledgeEntry } from "../shared/types.ts";

const ctx = makeTestContext();
const seeds = loadSeeds();
const entries: KnowledgeEntry[] = allKnowledge(ctx.db);
const byId = new Map(entries.map((e) => [e.id, e]));
const sourceIds = new Set(seeds.sources.map((s) => s.id));

afterAll(() => ctx.db.close());

const VALID_STATUSES = new Set(["confirmé", "expérimental", "dataminé", "théorique", "obsolète"]);
const VALID_CONFIDENCES = new Set(["élevée", "moyenne", "faible"]);

describe("base de connaissances étendue (audit du 2026-12-29)", () => {
  it("couvre 146 fiches et 137 sources, et toutes les sources citées existent", () => {
    expect(entries).toHaveLength(146);
    expect(seeds.sources).toHaveLength(137);
    expect(new Set(seeds.sources.map((s) => s.id)).size).toBe(137);
    const unknown: string[] = [];
    for (const e of entries) {
      for (const s of e.sources) {
        if (!s.key || !sourceIds.has(s.key)) unknown.push(`${e.id} → ${s.key}`);
        expect(s.url, `${e.id} : URL de source`).toMatch(/^https?:\/\//);
      }
    }
    expect(unknown).toEqual([]);
  });

  it("chaque fiche possède les champs obligatoires, un statut/confiance valides et au moins une source", () => {
    for (const e of entries) {
      expect(e.id, "id").toBeTruthy();
      expect(e.name, `${e.id} name`).toBeTruthy();
      expect(e.category, `${e.id} category`).toBeTruthy();
      expect(e.description.length, `${e.id} description`).toBeGreaterThan(20);
      expect(e.howItWorks.length, `${e.id} howItWorks`).toBeGreaterThan(10);
      expect(e.summary.length, `${e.id} summary`).toBeGreaterThan(10);
      expect(e.verifiedAt, `${e.id} verifiedAt`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(VALID_STATUSES.has(e.status), `${e.id} statut ${e.status}`).toBe(true);
      expect(VALID_CONFIDENCES.has(e.confidence), `${e.id} confiance ${e.confidence}`).toBe(true);
      expect(e.sources.length, `${e.id} sources`).toBeGreaterThan(0);
      expect(Array.isArray(e.tags)).toBe(true);
    }
    // Les statuts non confirmés sont minoritaires mais réellement utilisés.
    expect(entries.filter((e) => e.status === "expérimental").length).toBeGreaterThanOrEqual(15);
    expect(entries.filter((e) => e.status === "dataminé").length).toBeGreaterThanOrEqual(10);
  });

  it("documente les 46 abeilles : stats, capacités, Gifted, préférences et obtention", () => {
    for (const bee of seeds.bees) {
      const e = byId.get(`bee-${bee.id}`);
      expect(e, `fiche bee-${bee.id}`).toBeDefined();
      expect(e!.derived).toBe(true);
      expect(e!.sources.some((s) => s.key === `wiki.bee.${bee.id}`), `${bee.id} source dédiée`).toBe(true);
      const stats = e!.stats.join(" | ");
      expect(stats, `${bee.id} Gifted`).toContain("Gifted Hive Bonus");
      expect(stats, `${bee.id} collecte`).toContain("Collecte");
      expect(stats, `${bee.id} conversion`).toContain("Conversion");
      expect(e!.values.some((v) => v.label.startsWith("Collecte de base")), `${bee.id} valeur collecte`).toBe(true);
      for (const a of bee.abilities) {
        expect(e!.values.some((v) => v.value.includes(a.name) || v.label.includes(a.name)), `${bee.id} capacité ${a.name}`).toBe(true);
      }
      expect(e!.howItWorks, `${bee.id} obtention`).toContain((bee.obtain || "").slice(0, 30));
    }
    // Cas particuliers : Brave sans capacité, Baby (attaque 0), Tabby (Tabby Love), Buoyant (Surprise Party Gifted).
    expect(byId.get("bee-tabby")!.summary).toContain("+50% Critical Power");
    expect(byId.get("bee-buoyant")!.values.some((v) => v.label.includes("Surprise Party"))).toBe(true);
    expect(byId.get("bee-baby")!.restrictions.join(" ")).toContain("ne peut pas cibler");
  });

  it("documente les 13 équipements à passifs, les 8 groupes de Hive Combos (204), les 23 champs et 13 pétales", () => {
    const withPassives = seeds.equipment.filter((e) => e.passives.length > 0);
    expect(withPassives).toHaveLength(13);
    for (const item of withPassives) {
      const e = byId.get(`equipment-${item.id}`);
      expect(e, `fiche equipment-${item.id}`).toBeDefined();
      for (const p of item.passives) {
        expect(e!.values.some((v) => v.label.includes(p.name)), `${item.id} passif ${p.name}`).toBe(true);
        expect(e!.howItWorks, `${item.id} passif cité`).toContain(p.name);
      }
    }
    const comboEntries = entries.filter((e) => e.id.startsWith("combos-"));
    expect(comboEntries).toHaveLength(8);
    const comboValueCount = comboEntries.reduce((sum, e) => sum + e.values.length, 0);
    expect(comboValueCount).toBe(seeds.combos.length);
    for (const e of comboEntries) {
      expect(e.status).toBe("expérimental");
      expect(e.sources.some((s) => s.key === "bssmeta.hive-combos")).toBe(true);
    }
    const fields = byId.get("fields-reference")!;
    expect(fields.values).toHaveLength(23);
    expect(fields.stats).toContain("13 pétales");
    expect(fields.howItWorks).toContain("Pétales");
  });

  it("contient les nouvelles fiches de mécaniques avancées et de builds", () => {
    const required = [
      "bond-levels", "hit-accuracy", "defense", "loot-luck", "bee-ability-rate", "token-lifespan-duplication",
      "ability-token-buffs", "passives-reference", "star-passives", "consumables-boosts", "waxing-beequips",
      "stickers-stack", "flowers-sizes-pollination", "sprouts", "goo-mechanics", "instant-conversion-detail",
      "converters", "movement-collection", "honeyday-candles", "blue-hive-mechanics", "red-hive-mechanics",
      "white-hive-mechanics", "builds-comparison", "mutations-gifted-strategy",
    ];
    for (const id of required) expect(byId.has(id), `fiche ${id}`).toBe(true);
    for (const id of ["blue-hive-mechanics", "red-hive-mechanics", "white-hive-mechanics", "builds-comparison"]) {
      expect(byId.get(id)!.status).toBe("expérimental");
      expect(byId.get(id)!.sources.some((s) => s.key.startsWith("bssmeta."))).toBe(true);
    }
    // Détails vérifiables dans les fiches avancées.
    expect(byId.get("blue-hive-mechanics")!.howItWorks).toContain("Bubble Bloat");
    expect(byId.get("blue-hive-mechanics")!.howItWorks).toContain("Surprise Party");
    expect(byId.get("red-hive-mechanics")!.howItWorks).toContain("Dark Heat");
    expect(byId.get("red-hive-mechanics")!.howItWorks).toContain("Star Saw");
    expect(byId.get("white-hive-mechanics")!.howItWorks).toContain("Gummyball Combo");
    const star = byId.get("star-passives")!;
    expect(star.stats.join(" ")).toContain("Scorching Star");
    expect(star.stats.join(" ")).toContain("Star Saw");
    expect(star.stats.join(" ")).toContain("Gummy Star");
    expect(star.values.some((v) => v.label.includes("Tirage Supreme"))).toBe(true);
    expect(byId.get("ability-token-buffs")!.stats.join(" ")).toContain("Focus");
  });

  it("a corrigé les faits vérifiés : +5 %/niveau, Critical Power 200 %, Super-Crit ×2/×1,33, précision, Loot Luck", () => {
    const bond = byId.get("bond-levels")!;
    expect(bond.formulas.some((f) => f.expression.includes("0,05"))).toBe(true);
    expect(bond.howItWorks).toContain("Bond");
    expect(bond.sources.map((s) => s.key)).toEqual(expect.arrayContaining(["bsswiki.bond", "wiki.bond"]));

    const crit = byId.get("critical-hits")!;
    expect(crit.name).toContain("Critical Hits");
    expect(crit.description).toContain("200 %");
    expect(crit.formulas.some((f) => f.expression.includes("1 + Super-Crit Power / 100"))).toBe(true);
    expect(crit.formulas.some((f) => f.expression.includes("1 + 0,33 × Super-Crit Power / 100"))).toBe(true);
    expect(crit.howItWorks).toContain("BSSwiki");
    expect(crit.formulas.some((f) => f.expression.includes("sc ×") || f.expression.includes("(1 − sc)"))).toBe(true);

    expect(byId.get("hit-accuracy")!.formulas[0].expression).toContain("1 / 2^(niveauMob − niveauAbeille)");
    expect(byId.get("loot-luck")!.formulas[0].expression).toContain("1 − (1 − chanceBase)");
    expect(byId.get("instant-conversion-detail")!.formulas.some((f) => f.expression.includes("(1 − v₁)"))).toBe(true);
    expect(byId.get("gather-amount")!.howItWorks).toContain("+5 %");
    expect(byId.get("gather-amount")!.howItWorks).toContain("Stats");
    expect(byId.get("gather-amount")!.formulas.find((f) => f.name.includes("confirmée"))!.expression).toContain("0,05");
    // L'ancienne fiche « Niveau, bond et friandises » ne doit plus afficher +10 % comme règle active.
    const leveling = byId.get("leveling-bond-treats")!;
    expect(leveling.formulas.find((f) => f.name === "Collecte par niveau")!.expression).toContain("0,05");
    expect(leveling.formulas.some((f) => f.expression.includes("0,10") && /Gather|Collecte/i.test(f.name))).toBe(false);
    expect(leveling.howItWorks).toContain("obsolète");
    expect(byId.get("defense")!.howItWorks).toContain("60 %");
  });

  it("la recherche hybride retrouve les nouvelles fiches et les fiches d'abeilles", () => {
    expect(retrieveKnowledge(ctx.db, "comment fonctionne le field boost", 3)[0].entry.id).toBe("field-boost");
    expect(retrieveKnowledge(ctx.db, "how does loot luck work", 3)[0].entry.id).toBe("loot-luck");
    expect(retrieveKnowledge(ctx.db, "pop star bubble bloat", 3).map((r) => r.entry.id)).toContain("blue-hive-mechanics");
    expect(retrieveKnowledge(ctx.db, "scorching star dark heat", 3).map((r) => r.entry.id)).toContain("red-hive-mechanics");
    expect(retrieveKnowledge(ctx.db, "gummyballer goo gummy star", 3).map((r) => r.entry.id)).toContain("white-hive-mechanics");
    expect(retrieveKnowledge(ctx.db, "shield from mob damage defense", 3).map((r) => r.entry.id)).toContain("defense");
    expect(retrieveKnowledge(ctx.db, "tabby bee tabby love", 5).map((r) => r.entry.id)).toContain("bee-tabby");
    expect(retrieveKnowledge(ctx.db, "pollen haze fuzzy bee", 5).map((r) => r.entry.id)).toContain("bee-fuzzy");
    expect(retrieveKnowledge(ctx.db, "blue hive meta", 3)[0].entry.id).toBe("meta-blue");
    expect(retrieveKnowledge(ctx.db, "meilleure ruche rouge", 5).map((r) => r.entry.id)).toContain("meta-red");
  });

  it("les entrées enrichies conservent leurs sources d'origine et ajoutent les sources vérifiées", () => {
    expect(byId.get("critical-hits")!.sources.map((s) => s.key)).toEqual(expect.arrayContaining(["wiki.crit", "bsswiki.critical"]));
    expect(byId.get("combat")!.sources.map((s) => s.key)).toEqual(expect.arrayContaining(["bsswiki.bee-attack", "wiki.loot-luck"]));
    expect(byId.get("star-amulet")!.sources.length).toBeGreaterThanOrEqual(3);
  });
});
