import { describe, expect, it } from "vitest";
import {
  CRITICAL_POWER_BASE_PCT,
  GATHER_PER_LEVEL,
  GATHER_PER_LEVEL_BOND_PAGE,
  GATHER_PER_LEVEL_STATS_PAGE,
  MAX_FIELD_BOOST_STACKS,
  SUPER_CRIT_POWER_BASE_PCT,
  attackFormula,
  capacityTotal,
  criticalPowerFactor,
  defenseMitigation,
  energyFormula,
  expectedHitDamage,
  fieldBoostFactor,
  fieldCapacity,
  gatherFormula,
  hitChance,
  levelFactor,
  lootChance,
  movespeedFormula,
  mutationHighAtLevel,
  nectarMultiplier,
  productionFormula,
  starAmuletQuality,
  superCritMultipliers,
  uniqueInstantConversionPct,
} from "../shared/formulas.ts";
import { loadSeeds } from "../server/seeds.ts";

const seeds = loadSeeds();

describe("facteurs de niveau et Gifted", () => {
  it("applique +5 % de collecte par niveau (valeur confirmée) et conserve +10 % pour la production", () => {
    expect(GATHER_PER_LEVEL).toBe(0.05);
    expect(GATHER_PER_LEVEL_BOND_PAGE).toBe(0.05);
    // Ancienne valeur de la page Stats (5 déc. 2026), remplacée le 5 avril 2019 dans le jeu.
    expect(GATHER_PER_LEVEL_STATS_PAGE).toBe(0.10);
    expect(levelFactor(1)).toBe(1);
    expect(levelFactor(2)).toBeCloseTo(1.05, 10);
    expect(levelFactor(11)).toBeCloseTo(1.5, 10);
    expect(levelFactor(21)).toBeCloseTo(2, 10);
    expect(levelFactor(25)).toBeCloseTo(2.2, 10);
    // Avec l'ancien taux de la page Stats :
    expect(levelFactor(11, GATHER_PER_LEVEL_STATS_PAGE)).toBeCloseTo(2, 10);
    expect(levelFactor(25, GATHER_PER_LEVEL_STATS_PAGE)).toBeCloseTo(3.4, 10);
  });

  it("applique +5 % pour l'énergie et +3 % pour la vitesse", () => {
    expect(levelFactor(21, 0.05)).toBeCloseTo(2, 10);
    expect(levelFactor(11, 0.03)).toBeCloseTo(1.3, 10);
  });

  it("formule Gather = base × facteur niveau (+5 %) × 1,5 si Gifted", () => {
    // Tabby Bee : 10 par collecte toutes les 4 s, niveau 1
    expect(gatherFormula(10, 1, false)).toBe(10);
    expect(gatherFormula(10, 1, true)).toBe(15);
    // Niveau 11 : facteur 1 + 0,05 × 10 = 1,5
    expect(gatherFormula(10, 11, true)).toBeCloseTo(22.5, 10);
    expect(gatherFormula(10, 11, false)).toBeCloseTo(15, 10);
  });

  it("formule Production = (base + bonus) × niveau (+10 %) × Convert Rate × 1,5 si Gifted", () => {
    // Exemple System Page : Basic Bee 80 miel/4 s + 20 Convert Amount → 100 / 4 s
    expect(productionFormula(80, 20, 1, false, 100)).toBeCloseTo(100, 10);
    // Exemple System Page : Basic Bee avec 200 % Convert Rate → 160 / 4 s
    expect(productionFormula(80, 0, 1, false, 200)).toBeCloseTo(160, 10);
    // Tabby Bee : 160 par cycle de 3 s au niveau 1
    expect(productionFormula(160, 0, 1, false, 100)).toBe(160);
    expect(productionFormula(160, 40, 1, false, 100)).toBe(200);
    expect(productionFormula(160, 0, 1, false, 150)).toBe(240);
    expect(productionFormula(160, 0, 1, true, 100)).toBe(240);
    expect(productionFormula(160, 0, 11, true, 150)).toBeCloseTo(720, 10);
  });

  it("exemple System Page : Basic Bee niveau 1, 200 % Convert Rate et 200 % Convert Rate at Hive", () => {
    // 160 miel hors ruche, 320 à la ruche.
    const outside = productionFormula(80, 0, 1, false, 200);
    expect(outside).toBeCloseTo(160, 10);
    expect(outside * 2).toBeCloseTo(320, 10);
  });

  it("formules énergie, vitesse et attaque", () => {
    // Energy = base × (1 + 0,05 × (niveau − 1)) × Polar Power + Energy Mutation
    expect(energyFormula(28, 21, 1, 0)).toBeCloseTo(56, 10);
    expect(energyFormula(28, 21, 1.5, 10)).toBeCloseTo(94, 10);
    expect(movespeedFormula(16.1, 11, 30, 10)).toBeCloseTo(16.1 * 1.3 * 1.4, 10);
    expect(attackFormula(10, 5, 1.25, true)).toBeCloseTo(28.125, 10);
    // Exemple BSSwiki Bee Attack : Brave Bee Gifted (5) + Brave Gifted (+1) + Porcelain (+1) = 7 × 1,5 = 10,5
    expect(attackFormula(5, 1 + 1, 1, true)).toBeCloseTo(10.5, 10);
  });
});

describe("capacité", () => {
  it("capacité = (base + ajouts plats) × multiplicateur", () => {
    expect(capacityTotal(1_000_000, 250_000, 100, 1.5)).toBeCloseTo(3_750_000, 6);
  });

  it("exemple System Page : 15 000 000 de capacité et 180 % de White Field Capacity (100 % de base + 80 %) dans un champ 100 % blanc = 27 000 000", () => {
    // La valeur affichée « 180 % de White Field Capacity » inclut la base de 100 % :
    // le bonus additif saisi ici est donc +80 %. 15 000 000 × 1,8 = 27 000 000.
    const r = fieldCapacity(15_000_000, { white: 80, red: 0, blue: 0 }, { white: 1, red: 0, blue: 0 }, 0);
    expect(r.colorBonusPct).toBeCloseTo(80, 10);
    expect(r.effective).toBeCloseTo(27_000_000, 6);
    // Exemples System Page équivalents : Red 150 % (base + 50 %) → 22,5 M ; Blue 200 % (base + 100 %) → 30 M.
    expect(fieldCapacity(15_000_000, { white: 0, red: 50, blue: 0 }, { white: 0, red: 1, blue: 0 }, 0).effective).toBeCloseTo(22_500_000, 6);
    expect(fieldCapacity(15_000_000, { white: 0, red: 0, blue: 100 }, { white: 0, red: 0, blue: 1 }, 0).effective).toBeCloseTo(30_000_000, 6);
  });

  it("capacité de champ = capacité × (1 + bonus couleur pondéré + bonus spécifique)", () => {
    const field = seeds.fields.find((f) => f.id === "pepper-patch")!;
    expect(field.colorShares.red).toBe(0.85);
    const r = fieldCapacity(1_000_000, { white: 100, red: 200, blue: 0 }, field.colorShares, 50);
    expect(r.colorBonusPct).toBeCloseTo(185, 6); // 100×0,15 + 200×0,85 = 15 + 170
    expect(r.effective).toBeCloseTo(1_000_000 * (1 + 1.85 + 0.5), 6);
  });
});

describe("Field Boost", () => {
  it("ajoute +100 % par stack et plafonne à ×4", () => {
    expect(fieldBoostFactor(0)).toBe(1);
    expect(fieldBoostFactor(1)).toBe(2);
    expect(fieldBoostFactor(2)).toBe(3);
    expect(fieldBoostFactor(3)).toBe(4);
    expect(MAX_FIELD_BOOST_STACKS).toBe(4);
    expect(fieldBoostFactor(4)).toBe(4);
    expect(fieldBoostFactor(9)).toBe(4);
    expect(fieldBoostFactor(-2)).toBe(1);
  });
});

describe("critiques et super-critiques (valeurs vérifiées le 2026-12-29)", () => {
  it("Critical Power : base 200 % (×2) et 300 % → facteur ×3", () => {
    expect(CRITICAL_POWER_BASE_PCT).toBe(200);
    expect(SUPER_CRIT_POWER_BASE_PCT).toBe(100);
    expect(criticalPowerFactor(200)).toBe(2);
    expect(criticalPowerFactor(300)).toBe(3);
    // Wiki Critical Hits : « si 300 % de Critical Power, alors un coup critique est 3 fois plus fort »
    expect(criticalPowerFactor(300)).toBe(3);
  });

  it("Super-Crit pollen = critique × (1 + Super-Crit Power / 100) — ×2 pollen critique à 100 %", () => {
    // Critique 300 %, SC Power 100 % → 3 × 2 = 6
    expect(superCritMultipliers(300, 100).pollen).toBeCloseTo(6, 10);
    // Critique 200 %, SC Power 100 % → 2 × 2 = 4 (un Super-Crit de base = 2 × un critique normal)
    expect(superCritMultipliers(200, 100).pollen).toBeCloseTo(4, 10);
    // SC Power 200 % → critique × 3
    expect(superCritMultipliers(200, 200).pollen).toBeCloseTo(6, 10);
  });

  it("Super-Crit dégâts = critique × (1 + 0,33 × Super-Crit Power / 100) — +33 % à 100 %", () => {
    // Critique 200 %, SC Power 100 % → 2 × 1,33
    expect(superCritMultipliers(200, 100).damage).toBeCloseTo(2 * 1.33, 10);
    // Critique 300 %, SC Power 200 % → 3 × (1 + 0,33 × 2) = 4,98
    expect(superCritMultipliers(300, 200).damage).toBeCloseTo(3 * 1.66, 10);
    // « Les Super-Crits n'augmentent les dégâts qu'à 33 % de l'effet du pollen » (System Page, BSSwiki) :
    // chaque point de SC Power ajoute 1 × critique au pollen et 0,33 × critique aux dégâts.
    const sc100 = superCritMultipliers(100, 100);
    const sc200 = superCritMultipliers(100, 200);
    expect(sc200.pollen - sc100.pollen).toBeCloseTo(1, 10);
    expect(sc200.damage - sc100.damage).toBeCloseTo(0.33, 10);
  });

  it("dégâts moyens attendus avec chance de critique (sans Super-Crit)", () => {
    expect(expectedHitDamage(100, 0, 300)).toBe(100);
    expect(expectedHitDamage(100, 25, 300)).toBeCloseTo(150, 10);
    expect(expectedHitDamage(100, 100, 300)).toBeCloseTo(300, 10);
    // Base 200 % : un critique garanti double les dégâts.
    expect(expectedHitDamage(100, 100, 200)).toBeCloseTo(200, 10);
  });

  it("dégâts moyens attendus avec Super-Crit (double crit : chance critique puis chance Super-Crit)", () => {
    // 100 % critique, 50 % Super-Crit, Critical Power 200 %, SC Power 100 % :
    // 0,5 × (2 × 1) + 0,5 × (2 × 1,33) = 2,33
    expect(expectedHitDamage(100, 100, 200, 50, 100)).toBeCloseTo(233, 10);
    // 20 % critique, 10 % Super-Crit, CP 200 %, SCP 200 % :
    // 0,8 × 1 + 0,18 × 2 + 0,02 × 2 × 1,66 = 0,8 + 0,36 + 0,0664 = 1,2264
    expect(expectedHitDamage(100, 20, 200, 10, 200)).toBeCloseTo(122.64, 10);
    // Sans chance Super-Crit, retombe sur la formule critique simple.
    expect(expectedHitDamage(100, 25, 300, 0, 100)).toBeCloseTo(150, 10);
  });

  it("précision : 1 / 2^(niveauMob − niveauAbeille), 100 % si l'abeille est au niveau ou au-dessus", () => {
    expect(hitChance(10, 10)).toBe(1);
    expect(hitChance(12, 10)).toBe(1);
    expect(hitChance(10, 11)).toBe(0.5);
    expect(hitChance(10, 12)).toBe(0.25);
    expect(hitChance(10, 13)).toBe(0.125);
    expect(hitChance(10, 15)).toBeCloseTo(0.03125, 10);
  });

  it("Loot Luck : 1 − (1 − chanceBase)^(1 + Loot Luck / 100)", () => {
    expect(lootChance(0.02, 0)).toBeCloseTo(0.02, 12);
    // +100 % de Loot Luck = une « roll » supplémentaire : 2 % → 1 − 0,98² = 3,96 %
    expect(lootChance(0.02, 100)).toBeCloseTo(1 - 0.98 ** 2, 12);
    expect(lootChance(0.02, 102)).toBeCloseTo(1 - 0.98 ** 2.02, 12);
    expect(lootChance(0, 500)).toBe(0);
    expect(lootChance(1, 500)).toBe(1);
  });

  it("conversion instantanée unique : application séquentielle (deux × 50 % → 75 %, pas 100 %)", () => {
    expect(uniqueInstantConversionPct([50, 50])).toBeCloseTo(75, 10);
    expect(uniqueInstantConversionPct([20, 30])).toBeCloseTo(44, 10);
    expect(uniqueInstantConversionPct([])).toBe(0);
    expect(uniqueInstantConversionPct([100])).toBe(100);
  });

  it("la défense est plafonnée à 60 % (hors Emergency Coconut Shield)", () => {
    expect(defenseMitigation(25)).toBe(0.75);
    expect(defenseMitigation(60)).toBe(0.4);
    expect(defenseMitigation(90)).toBe(0.4);
  });
});

describe("nectar et mutations", () => {
  it("nectar : min + (max - min) × (t / 86400)^0,7", () => {
    expect(nectarMultiplier(1.2, 2, 0)).toBe(1.2);
    expect(nectarMultiplier(1.2, 2, 86400)).toBe(2);
    expect(nectarMultiplier(1.2, 2, 43200)).toBeCloseTo(1.692, 3);
    expect(nectarMultiplier(1.2, 2, 999999)).toBe(2);
  });

  it("bornes hautes des mutations interpolées linéairement jusqu'au niveau 25", () => {
    const convertPct = seeds.mutations.find((m) => m.id === "convert-percent")!;
    const first = mutationHighAtLevel(convertPct, 1);
    const last = mutationHighAtLevel(convertPct, 25);
    expect(first).toBe(convertPct.min);
    expect(last).toBe(convertPct.maxByLevel[convertPct.maxByLevel.length - 1]);
    expect(mutationHighAtLevel(convertPct, 13)).toBeGreaterThan(first);
    expect(mutationHighAtLevel(convertPct, 13)).toBeLessThan(last);
  });

  it("qualité d'une Star Amulet", () => {
    expect(starAmuletQuality(45, false)).toBe(1);
    expect(starAmuletQuality(50, true)).toBe(1);
    expect(starAmuletQuality(9, false)).toBeCloseTo(0.2, 10);
    expect(starAmuletQuality(60, false)).toBe(1);
  });
});
