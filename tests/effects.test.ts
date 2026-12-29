import { describe, expect, it } from "vitest";
import {
  addFlat,
  addMul,
  addPct,
  aggregateEffects,
  effectsFromCombos,
  formatEffect,
  normalizeStatLabel,
  parseEffectLine,
  parseGiftedBonus,
  statFactor,
  statLabel,
} from "../shared/effects.ts";
import { loadSeeds } from "../server/seeds.ts";
import type { HiveCombo } from "../shared/types.ts";

const seeds = loadSeeds();

describe("normalisation des libellés", () => {
  it("mappe les statistiques courantes", () => {
    expect(normalizeStatLabel("Pollen")).toBe("pollen");
    expect(normalizeStatLabel("Blue Field Capacity")).toBe("blueFieldCapacity");
    expect(normalizeStatLabel("Pollen From Bee Gathering")).toBe("beeGatherPollen");
    expect(normalizeStatLabel("Convert Rate At Hive")).toBe("hiveConvertRate");
    expect(normalizeStatLabel("Convert Rate")).toBe("convertRate");
    expect(normalizeStatLabel("Honey Per Pollen")).toBe("honeyPerPollen");
    expect(normalizeStatLabel("Critical Chance")).toBe("criticalChance");
    expect(normalizeStatLabel("Critical Power")).toBe("criticalPower");
    expect(normalizeStatLabel("Super-Crit Chance")).toBe("superCritChance");
    expect(normalizeStatLabel("Super-Crit Power")).toBe("superCritPower");
    expect(normalizeStatLabel("Instant Conversion")).toBe("instantConversion");
    expect(normalizeStatLabel("Defense")).toBe("defense");
    expect(normalizeStatLabel("Loot Luck")).toBe("lootLuck");
    expect(normalizeStatLabel("Capacity")).toBe("capacity");
    expect(normalizeStatLabel("Move Speed")).toBe("movespeed");
  });

  it("normalise les libellés de champs (alias singulier/pluriel, patchs)", () => {
    expect(normalizeStatLabel("Pine Tree Forest Pollen")).toBe("fieldPollen.pine-tree-forest");
    expect(normalizeStatLabel("Pine Tree Forest Field Capacity")).toBe("fieldCapacity.pine-tree-forest");
    expect(normalizeStatLabel("Pineapple Patch Pollen")).toBe("fieldPollen.pineapple-patch");
    expect(normalizeStatLabel("Pepper Patch Pollen")).toBe("fieldPollen.pepper-patch");
    expect(normalizeStatLabel("Coconut Field Capacity")).toBe("fieldCapacity.coconut");
  });
});

describe("parseEffectLine", () => {
  it("reconnaît les multiplicateurs x1.2", () => {
    const e = parseEffectLine("x1.2 Pollen")!;
    expect(e.stat).toBe("pollen");
    expect(e.mode).toBe("mul");
    expect(e.value).toBe(1.2);
  });

  it("reconnaît les pourcentages", () => {
    const e = parseEffectLine("+25% Pollen From Bee Gathering")!;
    expect(e.stat).toBe("beeGatherPollen");
    expect(e.mode).toBe("pct");
    expect(e.value).toBe(25);
    expect(statLabel("beeGatherPollen")).toMatch(/Pollen/i);
  });

  it("convertit x1.25 Blue Field Capacity en +25 %", () => {
    const e = parseEffectLine("x1.25 Blue Field Capacity")!;
    expect(e.stat).toBe("blueFieldCapacity");
    expect(e.mode).toBe("mul");
    expect(e.value).toBe(1.25);
  });

  it("gère les lignes textuelles et les lignes nulles", () => {
    const e = parseEffectLine("Holds 1,000,000 Pollen")!;
    expect(e.mode).toBe("text");
    expect(e.value).toBe("Holds 1,000,000 Pollen");
    expect(parseEffectLine("")).toBeNull();
    expect(parseGiftedBonus("Haste lobs Buzz Bomb")[0].mode).toBe("text");
  });

  it("parse tous les Gifted Hive Bonus des abeilles sans exception", () => {
    for (const bee of seeds.bees) {
      const effects = parseGiftedBonus(bee.giftedHiveBonus);
      expect(effects.length, bee.id).toBeGreaterThan(0);
      for (const e of effects) {
        expect(e.stat.length, `${bee.id}: ${bee.giftedHiveBonus}`).toBeGreaterThan(0);
      }
    }
  });

  it("parse les Gifted Hive Bonus en plusieurs effets", () => {
    const effects = parseGiftedBonus("x1.2 Pollen, +10% Blue Field Capacity");
    expect(effects).toHaveLength(2);
    expect(effects[0].stat).toBe("pollen");
    expect(effects[1].stat).toBe("blueFieldCapacity");
  });

  it("formate un effet lisible", () => {
    expect(formatEffect(parseEffectLine("+25% Pollen")!)).toContain("25");
    expect(formatEffect(parseEffectLine("x1.2 Pollen")!)).toContain("1.2");
  });
});

describe("aggregateEffects", () => {
  it("additionne les % et multiplie les multiplicateurs", () => {
    const agg = aggregateEffects([
      { effect: parseEffectLine("+25% Pollen From Bee Gathering")!, source: "Music Bee", sourceType: "gifted" },
      { effect: parseEffectLine("+25% Pollen From Bee Gathering")!, source: "Music Bee 2", sourceType: "gifted" },
      { effect: parseEffectLine("x1.2 Pollen")!, source: "Basic Bee", sourceType: "gifted" },
      { effect: parseEffectLine("x1.1 Pollen")!, source: "Test", sourceType: "custom" },
      { effect: { stat: "capacity", mode: "flat", value: 500_000 }, source: "Bag", sourceType: "equipment" },
    ]);
    expect(addPct(agg, "beeGatherPollen")).toBe(50);
    expect(addMul(agg, "pollen")).toBeCloseTo(1.32, 10);
    expect(statFactor(agg, "pollen")).toBeCloseTo(1.32, 10);
    expect(addFlat(agg, "capacity")).toBe(500_000);
    expect(agg.contributions).toHaveLength(5);
  });

  it("normalise les multiplicateurs de capacité de champ coloré en pourcentage", () => {
    const agg = aggregateEffects([
      { effect: parseEffectLine("x1.25 Blue Field Capacity")!, source: "Test", sourceType: "equipment" },
      { effect: parseEffectLine("+10% Blue Field Capacity")!, source: "Test 2", sourceType: "gifted" },
    ]);
    expect(agg.pct.blueFieldCapacity).toBeCloseTo(35, 10);
    expect(agg.mul.blueFieldCapacity).toBeUndefined();
  });
});

describe("effectsFromCombos", () => {
  it("extrait les effets chiffrés et liste les effets descriptifs non parsés", () => {
    const combos = seeds.combos as HiveCombo[];
    const target = combos.find((c) => c.id === "combo-011")!;
    const res = effectsFromCombos([target]);
    // "+10% Focus Duration" n'est pas une statistique modélisée → texte descriptif
    expect(res.unparsed.length + res.effects.length).toBeGreaterThan(0);
  });

  it("extrait un effet chiffré reconnu quand il existe", () => {
    const combo: HiveCombo = {
      ...seeds.combos[0],
      id: "test-combo",
      name: "Test Combo",
      effects: ["+10% Pollen", "x1.1 Capacity"],
    };
    const res = effectsFromCombos([combo]);
    const stats = res.effects.map((e) => e.stat);
    expect(stats).toContain("pollen");
    expect(stats).toContain("capacity");
  });
});
