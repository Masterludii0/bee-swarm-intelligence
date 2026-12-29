import { describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import {
  calculateNectar,
  compareConfigurations,
  planCombat,
  planLeveling,
  planQuests,
  planResources,
} from "../shared/planner.ts";
import { HIVE_PRESETS, presetToCells } from "../shared/presets.ts";
import type { HiveEntry } from "../shared/types.ts";

const ctx = makeTestContext();
const { seeds, services, data } = ctx;

describe("planLeveling", () => {
  it("calcule le bond cumulé du niveau 1 au niveau 25", () => {
    const res = planLeveling({ fromLevel: 1, toLevel: 25, treatPrice: 1000 }, seeds.leveling);
    expect(res.levels).toHaveLength(24);
    const expectedBond = Object.values(seeds.leveling.bondToReach).reduce((a, b) => a + b, 0);
    expect(res.bondNeeded).toBe(expectedBond);
    expect(res.treats).toBe(Math.ceil(expectedBond / 10));
    expect(res.honeys).toBe(res.treats * 1000);
    expect(res.levels[0]).toMatchObject({ level: 2, bond: 10 });
    expect(res.levels[res.levels.length - 1].cumulative).toBe(expectedBond);
  });

  it("tient compte du bond déjà accumulé et du Gifted Puppy", () => {
    const base = planLeveling({ fromLevel: 10, toLevel: 11, currentBond: 0 }, seeds.leveling);
    expect(base.bondNeeded).toBe(seeds.leveling.bondToReach["11"]);
    const withBond = planLeveling({ fromLevel: 10, toLevel: 11, currentBond: 1_199_990 }, seeds.leveling);
    expect(withBond.treats).toBe(1);
    const puppy = planLeveling({ fromLevel: 1, toLevel: 25, useGiftedPuppy: true }, seeds.leveling);
    expect(puppy.bondFromTreatsPct).toBe(20);
    expect(puppy.treatBond).toBeCloseTo(12, 10);
    expect(puppy.treats).toBe(Math.ceil(puppy.bondNeeded / 12));
    expect(puppy.notes.join(" ")).toContain("Puppy");
  });

  it("gère les niveaux identiques", () => {
    const res = planLeveling({ fromLevel: 10, toLevel: 10 }, seeds.leveling);
    expect(res.bondNeeded).toBe(0);
    expect(res.treats).toBe(0);
    expect(res.levels).toHaveLength(0);
  });
});

describe("planResources", () => {
  it("développe récursivement le coût du Dark Scythe", () => {
    const res = planResources({ target: "Dark Scythe" }, { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts }, seeds.equipment);
    expect(res.targetType).toBe("equipment");
    expect(res.target).toBe("Dark Scythe");
    expect(res.honeyNeeded).toBe(2_500_000_000_000);
    expect(res.raw["Pineapples"]).toBe(440_000);
    expect(res.raw["Royal Jelly"]).toBe(385_400);
    expect(res.raw["Neonberries"]).toBe(1_850);
    expect(res.raw["Coconuts"]).toBe(3_000);
    // Les ingrédients craftables ne doivent pas rester dans les bruts.
    expect(res.raw["Hard Wax"]).toBeUndefined();
    expect(res.raw["Red Extract"]).toBeUndefined();
    expect(res.raw["Stingers"]).toBe(150); // pas de recette → brut
    expect(res.honeyMissing).toBe(2_500_000_000_000);
    expect(Object.keys(res.missingRaw).length).toBeGreaterThan(5);
  });

  it("déduit l'inventaire possédé du déficit", () => {
    const res = planResources(
      { target: "Swirled Wax", owned: { "Royal Jelly": 3000, Honey: 0 }, honey: 500 },
      { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts },
      seeds.equipment,
    );
    expect(res.targetType).toBe("recipe");
    expect(res.raw["Royal Jelly"]).toBeGreaterThan(3333);
    expect(res.missingRaw["Royal Jelly"]).toBe(res.raw["Royal Jelly"] - 3000);
    expect(res.direct["Hard Wax"]).toBe(3);
    expect(res.direct["Purple Potion"]).toBe(6);
  });

  it("accepte un nom d'équipement par slug et les recettes singulier/pluriel", () => {
    const viaId = planResources({ target: "coconut-canister" }, { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts }, seeds.equipment);
    expect(viaId.target).toBe("Coconut Canister");
    const recipe = planResources({ target: "Star Jelly" }, { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts });
    expect(recipe.targetType).toBe("recipe");
    // Star Jelly = 100 Royal Jelly + 3 Glitter ; 1 Glitter = 25 Moon Charm + 1 Magic Bean ;
    // 1 Moon Charm = 1 Royal Jelly + 5 Pineapples + 5 Gumdrops ; 1 Gumdrops = 3 Pineapples + 3 Strawberries + 3 Blueberries.
    expect(recipe.raw["Royal Jelly"]).toBe(175); // 100 + 3 × 25 × 1
    expect(recipe.raw["Pineapples"]).toBe(1500); // 75 × 5 + 375 × 3
    expect(recipe.raw["Strawberries"]).toBe(1125);
    expect(recipe.raw["Blueberries"]).toBe(1125);
    expect(recipe.raw["Magic Bean"]).toBe(3);
    // Les ingrédients craftables intermédiaires sont entièrement développés.
    expect(recipe.raw["Glitter"]).toBeUndefined();
    expect(recipe.raw["Moon Charm"]).toBeUndefined();
    expect(recipe.raw["Gumdrops"]).toBeUndefined();
  });

  it("signale une cible inconnue sans inventer de recette", () => {
    const res = planResources({ target: "Objet Imaginaire" }, { recipes: seeds.recipes, equipmentCosts: seeds.equipmentCosts });
    expect(res.notes.join(" ")).toContain("non reconnue");
    expect(res.raw["Objet Imaginaire"]).toBe(1);
  });
});

describe("planQuests", () => {
  it("liste les 93 quêtes de Black Bear", () => {
    const res = planQuests({ npc: "black-bear", limit: 200 }, seeds.npcs);
    expect(res.totalMatched).toBe(93);
    expect(res.npcName).toBe("Black Bear");
    expect(res.groups.length).toBeGreaterThan(1);
  });

  it("filtre par champ et par texte", () => {
    const res = planQuests({ field: "coconut", limit: 500 }, seeds.npcs);
    expect(res.totalMatched).toBeGreaterThan(0);
    for (const g of res.groups) {
      for (const q of g.quests) {
        expect(q.tasks.some((t) => t.toLowerCase().includes("coconut"))).toBe(true);
      }
    }
    const search = planQuests({ npc: "spirit-bear", search: "pollen", limit: 50 }, seeds.npcs);
    expect(search.totalMatched).toBeGreaterThan(0);
  });

  it("respecte la limite d'affichage", () => {
    const res = planQuests({ npc: "black-bear", limit: 5 }, seeds.npcs);
    const shown = res.groups.reduce((s, g) => s + g.quests.length, 0);
    expect(shown).toBe(5);
    expect(res.notes.join(" ")).toContain("sur 93");
  });
});

describe("planCombat", () => {
  it("estime les dégâts par vague avec la formule d'espérance des critiques", () => {
    const cells: HiveEntry[] = [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }];
    const res = planCombat({ mob: "Coconut Crab", cells, loadout: {}, slots: 25, mobLevel: 1 }, { ...data, mobs: seeds.mobs });
    // Tabby : attaque 4 ; aucun critique avec stuff vide (Critical Chance 0 %, Critical Power 200 % de base)
    expect(res.expectedWaveDamage).toBeCloseTo(4, 6);
    expect(res.expectedAttacksNeeded).toBe(Math.ceil(250_000 / 4));
    expect(res.targetHealth).toBe(250_000);
    expect(res.assumptions.length).toBeGreaterThanOrEqual(3);
    expect(res.stats.combat.criticalPowerPct).toBe(200);
  });

  it("applique la précision selon l'écart de niveau : 1 / 2^(niveauMob − niveauAbeille)", () => {
    const cells: HiveEntry[] = [{ beeId: "tabby", gifted: false, level: 1, c: 1, r: 1 }];
    // Mantis : niveau 4–6 → le plus haut (6) est retenu par défaut : 1 / 2^5 = 3,125 %
    const res = planCombat({ mob: "Mantis", cells, loadout: {}, slots: 25 }, { ...data, mobs: seeds.mobs });
    expect(res.mobLevel).toBe(6);
    expect(res.hitChancePct).toBeCloseTo(3.125, 6);
    expect(res.expectedWaveDamage).toBeCloseTo(4 / 32, 6);
    // Pour un mob de niveau 4 : 1 / 2^3 = 12,5 %
    const lower = planCombat({ mob: "Mantis", cells, loadout: {}, slots: 25, mobLevel: 4 }, { ...data, mobs: seeds.mobs });
    expect(lower.mobLevel).toBe(4);
    expect(lower.hitChancePct).toBeCloseTo(12.5, 6);
    expect(lower.expectedWaveDamage).toBeCloseTo(0.5, 6);
    // Une abeille au niveau du mob (ou au-dessus) touche toujours : 100 %.
    const same = planCombat(
      { mob: "Mantis", cells: [{ beeId: "tabby", gifted: false, level: 6, c: 1, r: 1 }], loadout: {}, slots: 25 },
      { ...data, mobs: seeds.mobs },
    );
    expect(same.hitChancePct).toBe(100);
    expect(same.expectedWaveDamage).toBeCloseTo(4, 6);
  });

  it("prend en compte les critiques du stuff par défaut (base 200 %)", () => {
    const cells: HiveEntry[] = [{ beeId: "tabby", gifted: true, level: 12 }];
    const res = planCombat({ mob: "Coconut Crab", cells, loadout: undefined, slots: 25, mobLevel: 12 }, { ...data, mobs: seeds.mobs });
    expect(res.criticalChancePct).toBeGreaterThan(0);
    // Tabby Gifted : +50 % → 250 % minimum, avant les autres bonus du stuff par défaut.
    expect(res.criticalPowerPct).toBeGreaterThanOrEqual(250);
    expect(res.expectedWaveDamage).toBeGreaterThan(4);
    // Cohérence interne : le calcul publié correspond à la formule d'espérance (critique + Super-Crit).
    expect(res.expectedWaveDamage).toBeCloseTo(res.effectiveAttackSum * (1 + (res.criticalChancePct / 100) * (res.criticalPowerPct / 100 - 1)), 1);
  });

  it("gère les PV multiples et refusent les mobs inconnus", () => {
    const res = planCombat({ mob: "Mantis", cells: [], loadout: {} }, { ...data, mobs: seeds.mobs });
    expect(res.healthOptions).toEqual([115, 140, 165]);
    expect(res.targetHealth).toBe(165);
    expect(() => planCombat({ mob: "Dragon", cells: [] }, { ...data, mobs: seeds.mobs })).toThrow(/inconnu/i);
  });

  it("détecte Gifted Vicious pour le respawn", () => {
    const res = planCombat(
      { mob: "Mantis", cells: [{ beeId: "vicious", gifted: true }], loadout: {} },
      { ...data, mobs: seeds.mobs },
    );
    expect(res.giftedVicious).toBe(true);
    expect(res.respawnEstimate).toBe(res.mob.giftedVicious);
  });
});

describe("nectar", () => {
  it("calcule les buffs au maximum après 24 h", () => {
    const res = calculateNectar("Comforting", 24, "Petal Planter");
    expect(res.hours).toBe(24);
    expect(res.planter).toBe("Petal Planter");
    expect(res.planterMultiplier).toBe(1.5);
    const bluePollen = res.buffs.find((b) => b.label === "Blue Pollen")!;
    expect(bluePollen.value).toBe(1.5);
    expect(bluePollen.formatted).toBe("×1.5");
    expect(res.buffs.find((b) => b.label === "Colorless Bee Convert Rate")!.value).toBe(2);
    expect(res.honeyPerPollenPct).toBeCloseTo(105, 6);
  });

  it("varie selon la durée restante et gère les planters communs", () => {
    const mid = calculateNectar("Comforting", 12, null);
    expect(mid.buffs[0].value).toBeCloseTo(1.692, 3);
    const paper = calculateNectar("Comforting", 24, "paper planter");
    expect(paper.planterMultiplier).toBe(0.75);
    // Un planter non listé pour ce nectar n'est pas inventé.
    const unknownPlanter = calculateNectar("Comforting", 24, "Candy Planter");
    expect(unknownPlanter.planter).toBeNull();
    expect(unknownPlanter.planterMultiplier).toBe(1);
  });

  it("rejette un nectar inconnu", () => {
    expect(() => calculateNectar("Bubblegum", 1)).toThrow(/inconnu/i);
  });
});

describe("compareConfigurations", () => {
  it("compare les presets et identifie un gagnant par métrique", () => {
    const presets = HIVE_PRESETS.slice(0, 2);
    const configs = presets.map((p) => ({
      name: p.name,
      cells: presetToCells(p).filter((c): c is typeof c & { beeId: string } => !!c.beeId),
      slots: p.slots,
      loadout: p.loadout,
    }));
    const res = compareConfigurations(configs, data);
    expect(res.configs).toHaveLength(2);
    expect(res.winners.capacity).toBeTruthy();
    expect(res.configs[0].totals.capacity).toBeGreaterThan(0);
    expect(res.assumptions.length).toBe(3);
  });

  it("refuse une comparaison vide", () => {
    expect(() => compareConfigurations([], data)).toThrow();
  });

  it("les services résolvent les noms et exposent un overview cohérent", () => {
    expect(services.resolveBeeId("Tabby")).toBe("tabby");
    expect(services.resolveBeeId("tabby bee")).toBe("tabby");
    expect(services.resolveEquipmentId("Dark Scythe")).toBe("dark-scythe");
    expect(services.resolveFieldId("Pine Tree Forest")).toBe("pine-tree-forest");
    const o = services.overview();
    expect(o.counts.knowledge).toBe(146);
    expect(o.counts.bees).toBe(46);
    expect(o.knowledgeByStatus["confirmé"]).toBeGreaterThan(0);
  });
});
