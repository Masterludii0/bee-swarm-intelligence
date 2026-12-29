import { describe, expect, it } from "vitest";
import { makeTestContext } from "./helpers.ts";
import {
  DEFAULT_LOADOUT,
  calculateHive,
  computeBeeStats,
  computeFieldCapacity,
  computeHiveStats,
  fieldPollenFactor,
} from "../shared/stats.ts";
import type { HiveEntry } from "../shared/types.ts";

const ctx = makeTestContext();
const { data, seeds } = ctx;
const bee = (id: string) => seeds.bees.find((b) => b.id === id)!;

describe("computeHiveStats", () => {
  it("une ruche vide sans stuff donne des facteurs neutres", () => {
    const s = computeHiveStats([], {}, data);
    expect(s.beeCount).toBe(0);
    expect(s.capacity.total).toBe(0);
    expect(s.pollen.globalFactor).toBe(1);
    expect(s.conversion.convertRateFactor).toBe(1);
    expect(s.combat.criticalChancePct).toBe(0);
    // Critical Power de base = 200 % (×2), confirmé par BSSwiki (28 déc. 2026).
    expect(s.combat.criticalPowerPct).toBe(200);
    expect(s.combat.superCritPowerPct).toBe(100);
    expect(s.warnings.join(" ")).toContain("Ruche vide");
  });

  it("le stuff par défaut fournit capacité, pollen et conversions", () => {
    const s = computeHiveStats([], DEFAULT_LOADOUT, data);
    expect(s.capacity.base).toBeGreaterThan(1_000_000);
    expect(s.capacity.total).toBeCloseTo(s.capacity.base * s.capacity.multiplier, 6);
    expect(s.capacity.multiplier).toBeGreaterThan(1);
    expect(s.conversion.convertRateFactor).toBeGreaterThan(1);
    expect(s.conversion.atHiveMultiplier).toBeGreaterThan(1);
    expect(s.pollen.globalFactor).toBeGreaterThan(1);
    expect(s.combat.criticalChancePct).toBeGreaterThan(0);
    expect(s.combat.criticalPowerPct).toBeGreaterThan(200);
    expect(s.combat.defensePct).toBeLessThanOrEqual(60);
    expect(s.combat.defensePct).toBeGreaterThan(0);
  });

  it("applique le bonus Gifted une seule fois par type d'abeille", () => {
    const one = computeHiveStats([{ beeId: "basic", gifted: true }], {}, data);
    expect(one.pollen.globalFactor).toBeCloseTo(1.2, 10);
    expect(one.uniqueGiftedTypes).toBe(1);
    const two = computeHiveStats(
      [
        { beeId: "basic", gifted: true },
        { beeId: "basic", gifted: true },
      ],
      {},
      data,
    );
    expect(two.pollen.globalFactor).toBeCloseTo(1.2, 10);
    expect(two.uniqueGiftedTypes).toBe(1);
    expect(two.giftedCount).toBe(2);
    expect(two.warnings.some((w) => w.includes("ne se cumule pas"))).toBe(true);
  });

  it("additionne les bonus Gifted de types différents", () => {
    const s = computeHiveStats(
      [
        { beeId: "music", gifted: true },
        { beeId: "carpenter", gifted: false },
      ],
      {},
      data,
    );
    expect(s.pollen.beeGatherPollenPct).toBe(25);
    expect(s.pollen.beeGatherPollenFactor).toBeCloseTo(1.25, 10);
    expect(s.pollen.toolPollenFactor).toBe(1); // Carpenter non Gifted
    const both = computeHiveStats(
      [
        { beeId: "music", gifted: true },
        { beeId: "carpenter", gifted: true },
      ],
      {},
      data,
    );
    expect(both.pollen.beeGatherPollenPct).toBe(25);
    // Carpenter Gifted : « x1.25 Tool Pollen » est un multiplicateur, pas un pourcentage additif.
    expect(both.pollen.toolPollenPct).toBe(0);
    expect(both.pollen.toolPollenFactor).toBeCloseTo(1.25, 10);
  });

  it("signale un équipement placé dans le mauvais emplacement", () => {
    const s = computeHiveStats([], { tool: "coconut-canister" }, data);
    expect(s.warnings.some((w) => w.includes("ne va pas dans l'emplacement"))).toBe(true);
    expect(s.capacity.total).toBe(0);
  });

  it("ignore les abeilles inconnues avec un avertissement", () => {
    const s = computeHiveStats([{ beeId: "bee-inexistante", gifted: true }], {}, data);
    expect(s.beeCount).toBe(0);
    expect(s.warnings.some((w) => w.includes("Abeille inconnue"))).toBe(true);
  });
});

describe("computeBeeStats", () => {
  it("Tabby niveau 1 non Gifted : collecte 10/4 s et conversion 160/3 s", () => {
    const hive = computeHiveStats([], {}, data);
    const s = computeBeeStats(bee("tabby"), { level: 1, gifted: false }, hive, data);
    expect(s.gather.amountPerGather).toBeCloseTo(10, 10);
    expect(s.gather.perSecond).toBeCloseTo(2.5, 10);
    expect(s.convert.amountPerCycle).toBeCloseTo(160, 10);
    expect(s.convert.perSecond).toBeCloseTo(160 / 3, 10);
    expect(s.attack).toBeCloseTo(4, 10);
    expect(s.energy).toBeCloseTo(28, 10);
  });

  it("Tabby niveau 11 Gifted : collecte ×1,5 (niveau, +5 %/niveau) ×1,5 (Gifted) ; production ×1,5 (niveau, +10 %) ×1,5", () => {
    const hive = computeHiveStats([], {}, data);
    const s = computeBeeStats(bee("tabby"), { level: 11, gifted: true }, hive, data);
    // 10 × (1 + 0,05 × 10) × 1,5 = 10 × 1,5 × 1,5 = 22,5 par collecte (4 s) → 5,625/s
    expect(s.gather.amountPerGather).toBeCloseTo(22.5, 10);
    expect(s.gather.perSecond).toBeCloseTo(5.625, 10);
    // 160 × (1 + 0,10 × 10) × 1,5 = 160 × 2 × 1,5 = 480 par cycle de 3 s
    expect(s.convert.amountPerCycle).toBeCloseTo(480, 10);
    expect(s.attack).toBeCloseTo(6, 10);
  });

  it("les valeurs des seeds incluent déjà les modificateurs propres (Diamond : +920 Convert Amount → 1000 / 4 s)", () => {
    const hive = computeHiveStats([], {}, data);
    const s = computeBeeStats(bee("diamond"), { level: 1, gifted: false }, hive, data);
    expect(bee("diamond").gatherAmount).toBe(10);
    expect(bee("diamond").convertAmount).toBe(1000); // 80 de base + 920 (ownedStatModifiers déjà inclus)
    expect(s.gather.amountPerGather).toBeCloseTo(10, 10);
    expect(s.convert.amountPerCycle).toBeCloseTo(1000, 10);
    expect(s.convert.perSecond).toBeCloseTo(250, 10);
  });

  it("applique le bonus de couleur (+50 %) au prorata de la part de la couleur dans le champ", () => {
    const hive = computeHiveStats([], {}, data);
    const pine = seeds.fields.find((f) => f.id === "pine-tree-forest")!;
    expect(pine.colorShares.blue).toBeCloseTo(0.85, 6);
    const inPine = computeBeeStats(bee("diamond"), { level: 1, gifted: false }, hive, data, { field: pine });
    expect(inPine.gather.colorBonusFactor).toBeCloseTo(1 + 0.5 * 0.85, 10);
    const outside = computeBeeStats(bee("diamond"), { level: 1, gifted: false }, hive, data);
    expect(outside.gather.colorBonusFactor).toBe(1);
    // Une abeille Colorless n'a jamais de bonus de couleur.
    const tabby = computeBeeStats(bee("tabby"), { level: 1, gifted: false }, hive, data, { field: pine });
    expect(tabby.gather.colorBonusFactor).toBe(1);
  });

  it("applique les mutations de collecte plates et en pourcentage", () => {
    const hive = computeHiveStats([], {}, data);
    const flat = computeBeeStats(bee("tabby"), { level: 1, gifted: false, mutation: { id: "gather-flat", value: 5 } }, hive, data);
    expect(flat.gather.amountPerGather).toBeCloseTo(15, 10);
    const pct = computeBeeStats(bee("tabby"), { level: 1, gifted: false, mutation: { id: "gather-percent", value: 20 } }, hive, data);
    expect(pct.gather.amountPerGather).toBeCloseTo(12, 10);
  });

  it("le taux par défaut (+5 %) ne produit pas de note ; un taux personnalisé (+10 %) est signalé", () => {
    const hive = computeHiveStats([], {}, data);
    const base = computeBeeStats(bee("tabby"), { level: 11, gifted: false }, hive, data);
    expect(base.gather.amountPerGather).toBeCloseTo(15, 10);
    expect(base.notes.some((n) => n.includes("personnalisé"))).toBe(false);
    const legacy = computeBeeStats(bee("tabby"), { level: 11, gifted: false }, hive, data, { gatherPerLevel: 0.10 });
    expect(legacy.gather.amountPerGather).toBeCloseTo(20, 10);
    expect(legacy.notes.some((n) => n.includes("personnalisé"))).toBe(true);
  });
});

describe("calculateHive", () => {
  it("calcule une ruche simple avec champ et field boost", () => {
    const cells: HiveEntry[] = [
      { beeId: "tabby", gifted: true, level: 11, c: 1, r: 1 },
      { beeId: "basic", gifted: true, level: 1, c: 2, r: 1 },
    ];
    const res = calculateHive({ cells, loadout: {}, fieldId: "pine-tree-forest", fieldBoostStacks: 2 }, data);
    expect(res.stats.beeCount).toBe(2);
    expect(res.stats.uniqueGiftedTypes).toBe(2);
    // Basic Gifted : ×1.2 pollen ; Tabby Gifted : +50 % Critical Power (base 200 % → 250 %)
    expect(res.stats.pollen.globalFactor).toBeCloseTo(1.2, 10);
    expect(res.stats.combat.criticalPowerPct).toBeCloseTo(250, 10);
    expect(res.field?.id).toBe("pine-tree-forest");
    expect(res.fieldBoost.factor).toBe(3);
    const tabby = res.bees.find((b) => b.beeId === "tabby")!;
    // Niveau 11 Gifted : 10 × 1,5 × 1,5 = 22,5 par collecte / 4 s = 5,625/s × pollen global 1,2 × field boost 3 = 20,25/s
    expect(tabby.effectiveGatherPerSecond).toBeCloseTo(5.625 * 1.2 * 3, 10);
    expect(res.assumptions.length).toBeGreaterThanOrEqual(3);
    expect(res.assumptions.join(" ")).toContain("+5 %");
    expect(res.assumptions.join(" ")).toContain("Critical Power de base = 200 %");
  });

  it("la capacité de champ pondère les bonus de capacité colorée", () => {
    const res = calculateHive(
      { cells: [], loadout: { ...DEFAULT_LOADOUT }, fieldId: "pepper-patch" },
      data,
    );
    const stats = res.stats;
    const fcap = computeFieldCapacity(stats, seeds.fields.find((f) => f.id === "pepper-patch")!);
    expect(res.fieldCapacity).not.toBeNull();
    expect(res.fieldCapacity!.effectiveCapacity).toBeCloseTo(fcap.effectiveCapacity, 6);
    expect(res.fieldCapacity!.effectiveCapacity).toBeGreaterThanOrEqual(stats.capacity.total);
  });

  it("fieldPollenFactor combine pollen global, couleurs et bonus de champ spécifique", () => {
    const res = calculateHive({ cells: [], loadout: DEFAULT_LOADOUT, fieldId: "coconut" }, data);
    const f = seeds.fields.find((x) => x.id === "coconut")!;
    const s = res.stats;
    const mix = s.pollen.whiteFactor * f.colorShares.white + s.pollen.redFactor * f.colorShares.red + s.pollen.blueFactor * f.colorShares.blue;
    const specific = s.pollen.fieldFactors["coconut"] ?? 1;
    expect(fieldPollenFactor(s, f)).toBeCloseTo(s.pollen.globalFactor * mix * specific, 10);
  });

  it("chaque abeille de la grille est listée dans l'ordre", () => {
    const cells: HiveEntry[] = [
      { beeId: "music", gifted: false, level: 5, c: 1, r: 1 },
      { beeId: "carpenter", gifted: true, level: 7, c: 2, r: 1 },
      { beeId: "tabby", gifted: false, level: 3, c: 3, r: 1 },
    ];
    const res = calculateHive({ cells, loadout: {}, beeIndex: 1 }, data);
    expect(res.bees.map((b) => b.beeId)).toEqual(["music", "carpenter", "tabby"]);
    expect(res.selectedBee?.beeId).toBe("carpenter");
    expect(res.selectedBee?.level).toBe(7);
  });
});
